import { existsSync, readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Fila de senhas: a migração REAL num Postgres em memória. O resto do banco é
 * um substituto mínimo; com ESQUEMA_REAL=<pg_dump --schema-only> os mesmos
 * testes rodam sobre a estrutura inteira de produção.
 */
vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });
const DIR = "supabase/migrations/";
const ESTA = "20270102_fila_de_senhas.sql";
const DEPOIS = "20270103_fila_desistencias.sql";
const REAL = process.env.ESQUEMA_REAL && existsSync(process.env.ESQUEMA_REAL) ? process.env.ESQUEMA_REAL : null;

function funcao(nome: string): string {
  const re = new RegExp(`create or replace function public\\.${nome}\\s*\\([\\s\\S]*?as (\\$\\w*\\$)[\\s\\S]*?\\1\\s*;`, "gi");
  let ultima = "";
  for (const f of readdirSync(DIR).filter((x) => x.endsWith(".sql") && x !== ESTA && x !== DEPOIS).sort())
    for (const m of readFileSync(DIR + f, "utf8").matchAll(re)) ultima = m[0];
  if (!ultima) throw new Error(`${nome} não encontrada`);
  return ultima;
}

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const SALAO = u(1), DONO = u(2), P1 = u(3), P2 = u(4), CORTE = u(5), BARBA = u(6), LUZES = u(7), PRO1 = u(8), PRO2 = u(9), M0 = u(10);
const CODIGO = "abcdef0123456789";
const chave = (n: number) => String(n).padStart(2, "0").repeat(20);
const fone = (n: number) => `119888800${String(n).padStart(2, "0")}`;

let db: PGlite;
const q = async <T>(sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows;
const v = async <T>(sql: string, p: unknown[] = []) => Object.values((await db.query<Record<string, T>>(sql, p)).rows[0])[0];
const entrar = (uid: string | null) => db.exec(`select set_config('t.uid', '${uid ?? ""}', false)`);

type Minha = { number: number; state: string; ahead: number; est_at: string | null; now: string; member: string; skips: number };
type Info = { open: boolean; allowed: boolean; waiting: number; full: boolean; too_late: boolean; est_at: string | null; now: string; members: string[] };
type Ticket = { id: string; number: number; state: string; est_at: string | null; client: { id: string; name: string } | null; booked_at: string | null; name: string };
type Quadro = { left: { number: number; name: string; called_member_id: string | null; services: string; left_at: string }[]; open: boolean; accepting: boolean; done: number; tickets: Ticket[]; members: { id: string; on: boolean; serving: { id: string; client: string } | null; called: { id: string; can_skip: boolean } | null; next: { client: string } | null }[] };
const abrir = (...m: string[]) => q("select queue_open($1, $2::uuid[])", [SALAO, m.length ? m : [P1, P2]]);
const pegar = (n: number, o: { s?: string[]; m?: string | null; c?: string | null; tel?: string } = {}) =>
  v<Minha>("select public_queue_join($1, $2, $3, $4, $5::uuid[], $6, $7)", [SALAO, o.c === undefined ? CODIGO : o.c, `Pessoa${n} Sobrenome`, o.tel ?? fone(n), o.s ?? [CORTE], o.m ?? null, chave(n)]);
const minha = (n: number) => v<Minha | null>("select public_queue_mine($1, $2)", [SALAO, chave(n)]).catch(() => null);
const info = (o: { c?: string; s?: string[]; m?: string } = {}) => v<Info>("select public_queue_info($1, $2, $3::uuid[], $4)", [SALAO, o.c ?? CODIGO, o.s ?? [CORTE], o.m ?? null]);
const quadro = () => v<Quadro>("select queue_board($1)", [SALAO]);
const chamar = (m = P1, t: string | null = null, forca = false) =>
  v<{ called: boolean; number: number; ticket_id: string; next_client?: string }>("select queue_call_next($1, $2, $3, $4)", [SALAO, m, t, forca]);
const comecar = (t: string, c: string | null = null, novo = false) => v<string>("select queue_start($1, $2, $3)", [t, c, novo]);
const esperar = (min: number) => q("update queue_tickets set called_at = called_at - make_interval(mins => $1) where state = 'called'", [min]);
const pular = (t: string) => v<string>("select queue_skip($1)", [t]);
const minutos = (x: { est_at: string | null; now: string }) => (x.est_at ? Math.round((Date.parse(x.est_at) - Date.parse(x.now)) / 60000) : null);
const ordem = async () => (await quadro()).tickets.filter((t) => t.state === "waiting").map((t) => t.number);
const avisos = () => q<{ ticket: number; kind: string }>("select t.number as ticket, p.body->>'kind' as kind from t_push p join queue_tickets t on t.id = (p.body->>'ticket_id')::uuid order by p.n");
const marcar = (m: string, em: string, min: number, status = "confirmed", cliente: string | null = null) =>
  v<string>(`insert into appointments (salon_id, client_id, member_id, status, starts_at, ends_at, total_price, source)
    values ($1, $5, $2, $6::appointment_status, now() + $3::interval, now() + $3::interval + make_interval(mins => $4), 50, 'panel') returning id`, [SALAO, m, em, min, cliente, status]);
const cliente = (nome: string, tel: string) => v<string>("insert into clients (salon_id, full_name, phone) values ($1, $2, $3) returning id", [SALAO, nome, tel]);

const COMUM = `
  create role anon; create role authenticated; create role service_role;
  create schema if not exists extensions; create extension if not exists pgcrypto schema extensions;
  create schema auth; create schema vault; create schema net;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, phone text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
  create view vault.decrypted_secrets as select 'push_webhook_secret'::text as name, 'x'::text as decrypted_secret;`;
const MINIMO = `
  create type appointment_status as enum ('pending','confirmed','in_progress','completed','cancelled','no_show');
  create type member_role as enum ('owner','manager','receptionist','professional');
  create table salons (id uuid primary key, name text, slug text, owner_id uuid, timezone text, is_active boolean default true, is_demo boolean default false, allow_simultaneous boolean default false);
  create table profiles (id uuid primary key, full_name text);
  create table salon_subscriptions (salon_id uuid, plan text, status text, trial_ends_at timestamptz, current_period_end timestamptz, asaas_subscription_id text);
  create table salon_members (id uuid primary key, salon_id uuid, profile_id uuid, display_name text, role member_role, is_active boolean default true, commission_percent numeric default 0, photo_url text);
  create table salon_member_details (member_id uuid, employment_type text);
  create table permissions (key text primary key, label text, category text);
  create table role_permissions (role member_role, permission_key text, allowed boolean, primary key (role, permission_key));
  create table services (id uuid primary key, salon_id uuid, name text, price numeric, price_type text default 'fixed', duration_min int, processing_time_min int default 0, finish_time_min int default 0,
    is_active boolean default true, allows_home_service boolean default false, commission_percent numeric);
  create table professional_services (salon_id uuid, member_id uuid, service_id uuid);
  create table working_hours (salon_id uuid, member_id uuid, weekday int, start_time time, end_time time);
  create table schedule_blocks (id uuid primary key default gen_random_uuid(), salon_id uuid, member_id uuid, starts_at timestamptz, ends_at timestamptz, appointment_id uuid);
  create table clients (id uuid primary key default gen_random_uuid(), salon_id uuid, profile_id uuid, full_name text, phone text, created_at timestamptz default now());
  create table appointments (id uuid primary key default gen_random_uuid(), salon_id uuid, client_id uuid references clients(id) on delete set null, member_id uuid, status appointment_status, starts_at timestamptz, ends_at timestamptz,
    total_price numeric, notes text, source text, created_by uuid, created_at timestamptz default now(), service_mode text default 'salon', travel_km numeric, travel_fee numeric, home_address text,
    device_token_hash text, reschedule_count int default 0);
  create table appointment_services (id uuid primary key default gen_random_uuid(), salon_id uuid, appointment_id uuid references appointments(id) on delete cascade, service_id uuid, name text, duration_min int, price numeric,
    commission_percent numeric, commission_amount numeric, campaign_id uuid, original_price numeric);
  create table appointment_segments (salon_id uuid, appointment_id uuid references appointments(id) on delete cascade, member_id uuid, starts_at timestamptz, ends_at timestamptz);
  create table notifications (salon_id uuid, recipient_id uuid, type text, title text, body text, data jsonb);
  create function campaign_for_service(uuid, uuid, date) returns table (campaign_id uuid, discount_percent numeric) language sql as $$ select null::uuid, 0::numeric $$;
  create function effective_price(uuid, uuid, numeric, text, date) returns numeric language sql as $$ select $3 $$;
  create function client_has_overlap(uuid, timestamptz, timestamptz) returns boolean language sql as $$ select false $$;
  create function functions_base_url() returns text language sql as $$ select 'http://f'::text $$;
  create function appointment_notice(uuid, text, uuid, boolean) returns jsonb language sql as $$ select '{"title":"t","body":"b"}'::jsonb $$;
  create table t_zap (id uuid, kind text);
  create function whatsapp_enqueue(uuid, text, interval) returns void language sql as $$ insert into t_zap values ($1, $2) $$;
  create function reset_demo_salon(p_salon uuid) returns void language plpgsql as $$ begin
    delete from appointment_services where salon_id = p_salon;
    delete from appointments where salon_id = p_salon; end $$;
  create function my_member_id(p uuid) returns uuid language sql stable as $$ select id from salon_members where salon_id = p and profile_id = auth.uid() $$;
  create function is_salon_member(p uuid) returns boolean language sql stable as $$ select exists (select 1 from salon_members where salon_id = p and profile_id = auth.uid()) $$;
  create function has_permission(p uuid, k text) returns boolean language sql stable as $$
    select coalesce((select m.role = 'owner' or exists (select 1 from role_permissions r where r.role = m.role and r.permission_key = k and r.allowed)
      from salon_members m where m.salon_id = p and m.profile_id = auth.uid()), false) $$;
  create function segments_conflict(p_member uuid, p_start timestamptz, p_end timestamptz) returns boolean language sql stable as $$ select false $$;
  create function _hoje_br() returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
  create function _appt_total_span(p uuid, i uuid[]) returns int language sql stable as $$ select coalesce(sum(duration_min + processing_time_min + finish_time_min), 0)::int from services where salon_id = p and id = any(i) $$;
  create function _appt_check_conflicts(uuid, uuid[], timestamptz) returns void language sql as $$ select $$;
  create function home_service_fee(uuid, numeric) returns numeric language sql as $$ select 0::numeric $$;
  create function format_home_address(jsonb) returns text language sql as $$ select null::text $$;
  create function get_availability(uuid, uuid, date, int, uuid default null) returns setof timestamptz language sql as $$ select null::timestamptz where false $$;
  create function _appt_move(uuid, timestamptz, uuid, boolean, boolean) returns appointments language sql as $$ select * from appointments where id = $1 $$;
  create function _appt_reschedule_notify(appointments, appointments, boolean, boolean) returns void language sql as $$ select $$;`;

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(COMUM);
  if (REAL) {
    const sql = readFileSync(REAL, "utf8").replace(/^\\.*$/gm, "").replace(/^CREATE SCHEMA public;$/m, "").replace(/^(ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin.*|SET transaction_timeout.*)$/gm, "");
    await db.exec(sql);
    await db.exec("set search_path to public, extensions");
  } else {
    await db.exec(MINIMO);
    for (const f of ["device_token_hash", "normalize_br_phone", "_plano_vigente", "public_booking_open", "_exige_agenda_online", "_appt_fill", "book_appointment",
      "public_reschedule_appointment", "notify_appointment_event", "whatsapp_on_appointment"]) await db.exec(funcao(f));
    await db.exec(`create trigger a1 after insert or update of status on appointments for each row execute function notify_appointment_event();
      create trigger a2 after insert or update of status on appointments for each row execute function whatsapp_on_appointment();`);
  }
  await db.exec(`create table public.t_push (n serial, body jsonb);
    create function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql as $$ insert into public.t_push (body) values ($3); select 1::bigint $$;`);
  const sql = readFileSync(DIR + ESTA, "utf8") + readFileSync(DIR + DEPOIS, "utf8");
  await db.exec(sql);
  await db.exec(sql); // rodar duas vezes não pode quebrar nem trocar em dobro
  await db.exec(`
    set session_replication_role = replica;
    insert into profiles (id, full_name) values ('${DONO}', 'Dona'), ('${PRO1}', 'Um'), ('${PRO2}', 'Dois');
    insert into salons (id, name, slug, owner_id, timezone, queue_available, queue_enabled, queue_code) values ('${SALAO}', 'Barbearia', 'barbearia', '${DONO}', 'America/Sao_Paulo', true, true, '${CODIGO}');
    insert into salon_members (id, salon_id, profile_id, display_name, role, commission_percent) values
      ('${M0}', '${SALAO}', '${DONO}', 'Dona', 'owner', 0), ('${P1}', '${SALAO}', '${PRO1}', 'Um Silva', 'professional', 50), ('${P2}', '${SALAO}', '${PRO2}', 'Dois Souza', 'professional', 50);
    insert into services (id, salon_id, name, price, price_type, duration_min) values
      ('${CORTE}', '${SALAO}', 'Corte', 50, 'fixed', 30), ('${BARBA}', '${SALAO}', 'Barba', 30, 'fixed', 20), ('${LUZES}', '${SALAO}', 'Luzes', 200, 'fixed', 120);
    insert into professional_services (salon_id, member_id, service_id) values ('${SALAO}', '${P2}', '${LUZES}');
    set session_replication_role = origin;`);
});

beforeEach(async () => {
  await db.exec(`delete from queue_days; delete from appointments; delete from clients; delete from schedule_blocks; delete from working_hours; delete from t_push; delete from notifications; delete from salon_subscriptions;
    ${REAL ? "" : "delete from t_zap;"}
    update salons set queue_enabled = true, queue_max = 20, queue_notify_ahead = 2, queue_via_link = false, queue_code = '${CODIGO}'`);
  await entrar(DONO);
});

describe("pegar a senha", () => {
  it("numera em ordem e devolve a mesma senha no toque repetido", async () => {
    await abrir();
    expect((await pegar(1)).number).toBe(1);
    expect((await pegar(2)).number).toBe(2);
    expect((await pegar(1)).number).toBe(1);
    expect((await info()).waiting).toBe(2);
  });
  it("só com o QR certo, a não ser que o salão libere pelo link", async () => {
    await abrir();
    await expect(pegar(1, { c: null })).rejects.toThrow("queue_code_invalid");
    await expect(pegar(1, { c: "errado" })).rejects.toThrow("queue_code_invalid");
    const novo = await v<string>("select queue_new_code($1)", [SALAO]);
    await expect(pegar(1)).rejects.toThrow("queue_code_invalid");
    expect((await pegar(1, { c: novo })).number).toBe(1);
    await q("update salons set queue_via_link = true");
    expect((await pegar(2, { c: null })).number).toBe(2);
  });
  it("uma por celular, limite de pessoas e telefone de verdade", async () => {
    await abrir();
    await pegar(1);
    await expect(pegar(2, { tel: fone(1) })).rejects.toThrow("phone_in_queue");
    await expect(pegar(3, { tel: "123" })).rejects.toThrow("telefone_invalido");
    await q("update salons set queue_max = 1");
    await expect(pegar(4)).rejects.toThrow("queue_full");
  });
  it("fila fechada, desligada ou fora do plano não dá senha", async () => {
    await expect(pegar(1)).rejects.toThrow("queue_closed");
    await q("insert into salon_subscriptions (salon_id, plan, status) values ($1, 'basic', 'active')", [SALAO]);
    await expect(abrir()).rejects.toThrow("queue_disabled");
    await q("update salon_subscriptions set plan = 'pro'");
    await abrir();
    expect((await pegar(1)).number).toBe(1);
    await q("update salons set queue_enabled = false");
    await expect(pegar(2)).rejects.toThrow("queue_disabled");
  });
  it("profissional que não faz o serviço ou não está atendendo é recusado", async () => {
    await abrir(P1);
    await expect(pegar(1, { s: [LUZES], m: P1 })).rejects.toThrow("invalid_member");
    await expect(pegar(1, { m: P2 })).rejects.toThrow("invalid_member");
    expect((await pegar(1, { m: P1 })).number).toBe(1);
  });
  it("não dá senha que passaria do fechamento; a equipe pode", async () => {
    await q("insert into working_hours (salon_id, weekday, start_time, end_time) values ($1, extract(dow from _hoje_br())::int, '00:00', '00:00:01')", [SALAO]);
    await abrir();
    expect((await info()).too_late).toBe(true);
    await expect(pegar(1)).rejects.toThrow("queue_too_late");
    expect(await v<number>("select queue_add($1, 'Seu Zé', null, array[$2]::uuid[])", [SALAO, CORTE])).toBe(1);
  });
  it("na virada do dia a fila de ontem deixa de existir e a numeração recomeça", async () => {
    await abrir();
    await pegar(1);
    await q("update queue_days set day = day - 1");
    expect((await info()).open).toBe(false);
    expect(await minha(1)).toBeNull();
    await abrir();
    expect((await pegar(1)).number).toBe(1);
    expect(await v<string>("select state from queue_tickets t join queue_days d on d.id = t.day_id where d.day < _hoje_br()")).toBe("removed");
  });
});

describe("tempo de espera", () => {
  it("o exemplo do plano: 2 profissionais com mais 15 min, 4 na frente, 75 min", async () => {
    await marcar(P1, "-15 minutes", 30, "in_progress");
    await marcar(P2, "-15 minutes", 30, "in_progress");
    await abrir();
    for (const n of [1, 2, 3, 4]) await pegar(n);
    expect(minutos(await info())).toBe(75);
    expect(minutos((await minha(1))!)).toBe(15);
    expect(minutos((await minha(4))!)).toBe(45);
  });
  it("atendimento que passou da hora conta como mais 5 minutos", async () => {
    await marcar(P1, "-50 minutes", 30, "in_progress");
    await abrir(P1);
    expect(minutos(await info())).toBe(5);
  });
  it("a senha pula o horário marcado, o bloqueio e quem chegou antes da hora", async () => {
    await marcar(P1, "10 minutes", 30);
    const cedo = await marcar(P1, "45 minutes", 30);
    await q("update appointments set status = 'in_progress' where id = $1", [cedo]);
    await q("insert into schedule_blocks (salon_id, member_id, starts_at, ends_at) values ($1, $2, now() + interval '80 minutes', now() + interval '100 minutes')", [SALAO, P1]);
    await abrir(P1);
    expect(minutos(await info())).toBe(100);
  });
  it("quem pediu um profissional espera por ele; o outro atende quem aceita qualquer um", async () => {
    await marcar(P1, "-1 minutes", 61, "in_progress");
    await abrir();
    await pegar(1, { m: P1 });
    expect(minutos((await minha(1))!)).toBe(60);
    expect(minutos(await info())).toBe(0);
    await pegar(2);
    expect((await minha(2))!.ahead).toBe(1);
    expect((await chamar(P2)).number).toBe(2);
  });
  it("profissional em pausa sai da conta; sem ninguém, não inventa previsão", async () => {
    await abrir(P1);
    await q("select queue_member_set($1, $2, false)", [SALAO, P1]);
    expect(await info()).toMatchObject({ est_at: null, members: [], too_late: false });
  });
});

describe("chamar", () => {
  it("segue a ordem e não chama duas pessoas para o mesmo profissional", async () => {
    await abrir();
    for (const n of [1, 2, 3]) await pegar(n);
    expect((await chamar(P1)).number).toBe(1);
    await expect(chamar(P1)).rejects.toThrow("queue_already_called");
    expect((await chamar(P2)).number).toBe(2);
    expect(await minha(1)).toMatchObject({ state: "called", member: "Um" });
    await expect(chamar(P2, (await quadro()).tickets.find((t) => t.number === 1)!.id)).rejects.toThrow("queue_already_called");
  });
  it("não oferece serviço que o profissional não faz", async () => {
    await abrir();
    await pegar(1, { s: [LUZES] });
    await expect(chamar(P1)).rejects.toThrow("queue_nobody");
    expect((await chamar(P2)).number).toBe(1);
  });
  it("avisa quando não cabe antes do próximo horário e deixa decidir", async () => {
    await marcar(P1, "20 minutes", 30, "confirmed", await cliente("Marcada Souza", "+5511977770000"));
    await abrir(P1);
    await pegar(1);
    const r = await chamar(P1);
    expect(r).toMatchObject({ called: false, number: 1, next_client: "Marcada" });
    expect((await minha(1))!.state).toBe("waiting");
    expect((await chamar(P1, r.ticket_id, true)).called).toBe(true);
  });
  it("passar a vez: espera a tolerância, volta duas posições, e na segunda sai", async () => {
    await abrir(P1);
    for (const n of [1, 2, 3, 4]) await pegar(n);
    const { ticket_id } = await chamar();
    await expect(pular(ticket_id)).rejects.toThrow("queue_too_early");
    await esperar(6);
    expect(await pular(ticket_id)).toBe("waiting");
    expect(await ordem()).toEqual([2, 3, 1, 4]);
    await chamar(P1, ticket_id);
    await esperar(6);
    expect(await pular(ticket_id)).toBe("no_show");
    expect(await ordem()).toEqual([2, 3, 4]);
    expect((await minha(1))!.state).toBe("no_show");
  });
  it("com pouca gente, vai para o fim, mas na frente de quem ainda vai chegar", async () => {
    await abrir(P1);
    await pegar(1); await pegar(2);
    const { ticket_id } = await chamar();
    await esperar(6);
    await pular(ticket_id);
    await pegar(3);
    expect(await ordem()).toEqual([2, 1, 3]);
  });
  it("desistir ou ser removido libera o lugar e permite outra senha", async () => {
    await abrir();
    await pegar(1); await pegar(2);
    await q("select public_queue_leave($1, $2)", [SALAO, chave(1)]);
    expect((await minha(2))!.ahead).toBe(0);
    expect((await pegar(1)).number).toBe(3);
    await q("select queue_remove($1)", [(await quadro()).tickets[0].id]);
    expect(await ordem()).toEqual([3]);
  });
});

describe("desistência no painel", () => {
  it("mostra quem desistiu, do mais recente ao mais antigo, e quem já tinha sido chamada", async () => {
    await abrir(P1);
    await pegar(1); await pegar(2); await pegar(3);
    expect((await quadro()).left).toEqual([]);
    await chamar();
    await q("select public_queue_leave($1, $2)", [SALAO, chave(1)]);
    await q("select public_queue_leave($1, $2)", [SALAO, chave(3)]);
    const b = await quadro();
    expect(b.left.map((x) => [x.number, x.called_member_id])).toEqual([[3, null], [1, P1]]);
    expect(b.left[1]).toMatchObject({ name: "Pessoa1 Sobrenome", services: "Corte" });
    expect(b.members.find((m) => m.id === P1)!.called).toBeNull();
    expect(await ordem()).toEqual([2]);
  });
  it("quem a equipe tirou não conta como desistência", async () => {
    await abrir();
    await pegar(1);
    await q("select queue_remove($1)", [(await quadro()).tickets[0].id]);
    expect((await quadro()).left).toEqual([]);
  });
});

describe("começar e terminar", () => {
  it("vira atendimento em andamento, com serviços, preço e comissão, sem aviso de novo agendamento", async () => {
    await abrir();
    await pegar(1, { s: [CORTE, BARBA] });
    const { ticket_id } = await chamar();
    const id = await comecar(ticket_id, null, true);
    const [a] = await q<Record<string, unknown>>(`select a.status, a.source, a.member_id, a.total_price::int as total, c.full_name, c.phone, a.started_at is not null as ok,
      round(extract(epoch from a.ends_at - a.starts_at) / 60)::int as min, (select sum(commission_amount)::int from appointment_services where appointment_id = a.id) as com
      from appointments a join clients c on c.id = a.client_id where a.id = $1`, [id]);
    expect(a).toEqual({ status: "in_progress", source: "queue", member_id: P1, total: 80, full_name: "Pessoa1 Sobrenome", phone: `+55${fone(1)}`, ok: true, min: 50, com: 40 });
    expect(await q("select 1 from notifications")).toEqual([]);
    expect(await v("select count(*)::int from " + (REAL ? "whatsapp_outbox" : "t_zap"))).toBe(0);
    expect(await minha(1)).toMatchObject({ state: "serving" });
    expect((await quadro()).members.find((m) => m.id === P1)!.serving!.id).toBe(id);
    await q("update appointments set status = 'completed' where id = $1", [id]);
    expect(await minha(1)).toMatchObject({ state: "done" });
    expect(await v("select finished_at is not null from appointments where id = $1", [id])).toBe(true);
    expect((await quadro()).done).toBe(1);
    await q("update appointments set status = 'in_progress' where id = $1", [id]);
    expect(await minha(1)).toMatchObject({ state: "serving" });
    await q("delete from appointments where id = $1", [id]);
    expect(await minha(1)).toMatchObject({ state: "removed" });
  });
  it("o celular digitado não mexe no cadastro que já existe; a equipe escolhe", async () => {
    const maria = await cliente("Maria", `+55${fone(1)}`);
    const hoje = await marcar(P2, "3 minutes", 30, "confirmed", maria);
    await abrir();
    await pegar(1); await pegar(2, { tel: fone(2) });
    expect(await q("select full_name from clients")).toEqual([{ full_name: "Maria" }]);
    const t = (await quadro()).tickets[0];
    expect(t).toMatchObject({ client: { id: maria, name: "Maria" } });
    expect(t.booked_at).not.toBeNull();
    await q("delete from appointments where id = $1", [hoje]);
    await chamar();
    const id = await comecar(t.id, null, true);
    expect(await q("select c.full_name, c.phone from appointments a join clients c on c.id = a.client_id where a.id = $1", [id])).toEqual([{ full_name: "Pessoa1 Sobrenome", phone: null }]);
    const { ticket_id } = await chamar(P2);
    expect(await v("select client_id from appointments where id = $1", [await comecar(ticket_id, maria)])).toBe(maria);
  });
  it("chegar não é começar: o início é o toque, ou o horário marcado", async () => {
    const id = await marcar(P1, "30 minutes", 30);
    await q("update appointments set status = 'in_progress' where id = $1", [id]);
    expect(await q("select arrived_at is not null as chegou, started_at from appointments where id = $1", [id])).toEqual([{ chegou: true, started_at: null }]);
    await abrir(P1);
    expect((await quadro()).members.find((m) => m.id === P1)).toMatchObject({ serving: null, next: { client: "Cliente" } });
    await q("update appointments set started_at = now() where id = $1", [id]);
    expect((await quadro()).members.find((m) => m.id === P1)!.serving!.id).toBe(id);
  });
});

describe("fechar", () => {
  it("com gente esperando, só para de dar senha; encerrar dispensa todos", async () => {
    await abrir();
    await pegar(1);
    await q("select queue_close($1)", [SALAO]);
    await expect(pegar(2)).rejects.toThrow("queue_closed");
    expect(await quadro()).toMatchObject({ open: true, accepting: false });
    expect((await chamar()).number).toBe(1);
    await q("select queue_close($1, true)", [SALAO]);
    expect((await quadro()).open).toBe(false);
    expect((await minha(1))!.state).toBe("removed");
  });
});

describe("agendamento pelo link", () => {
  const link = (em: string) => q("select book_appointment($1, $2, array[$3]::uuid[], now() + $4::interval, 'Ana', $5)", [SALAO, P1, CORTE, em, fone(50)]);
  it("trava só hoje e só com a fila aberta", async () => {
    await abrir();
    await expect(link("1 second")).rejects.toThrow("fila_aberta");
    await link("2 days");
    await q("select queue_close($1, true)", [SALAO]);
    await link("1 second");
  });
  it("remarcar pelo link para hoje também", async () => {
    await abrir();
    await link("3 days");
    const id = await v<string>("select id from appointments");
    await q("update appointments set device_token_hash = device_token_hash($2) where id = $1", [id, chave(50)]);
    await expect(q("select public_reschedule_appointment($1, now() + interval '1 second', $2)", [id, chave(50)])).rejects.toThrow("fila_aberta");
    await expect(q("select public_reschedule_appointment($1, now() + interval '4 days', $2)", [id, chave(50)])).rejects.toThrow("slot_taken");
  });
});

describe("avisos no celular", () => {
  const ligar = (n: number) => q("select public_queue_push($1, $2, $3)", [SALAO, chave(n), "t".repeat(30)]);
  it("avisa quando chega perto, uma vez, e na hora da vez; quem já está perto só na vez", async () => {
    await abrir(P1);
    for (const n of [1, 2, 3, 4]) await pegar(n);
    await ligar(1); await ligar(4);
    expect(await avisos()).toEqual([]);
    const { ticket_id } = await chamar();
    expect(await avisos()).toEqual([{ ticket: 1, kind: "called" }, { ticket: 4, kind: "near" }]);
    expect(await v("select queue_notice($1, 'called')", [ticket_id])).toMatchObject({ link: "/barbearia/senha", title: "É a sua vez! Senha 1", body: "Procure Um em Barbearia." });
    const quarta = (await quadro()).tickets.find((t) => t.number === 4)!.id;
    expect(await v("select queue_notice($1, 'near')", [quarta])).toMatchObject({ body: "Faltam 2 pessoas em Barbearia." });
    const id = await comecar(ticket_id);
    expect(await v("select count(*)::int from queue_push")).toBe(1);
    await q("update appointments set status = 'completed' where id = $1", [id]);
    expect(await avisos()).toHaveLength(2);
  });
});

describe("quem pode o quê", () => {
  it("profissional chama só para si e não abre a fila", async () => {
    await abrir();
    await pegar(1);
    await entrar(PRO1);
    await expect(chamar(P2)).rejects.toThrow("forbidden");
    await expect(abrir()).rejects.toThrow("forbidden");
    await expect(q("select queue_close($1)", [SALAO])).rejects.toThrow("forbidden");
    const { ticket_id } = await chamar(P1);
    await entrar(PRO2);
    await expect(comecar(ticket_id)).rejects.toThrow("forbidden");
    await expect(q("select queue_remove($1)", [ticket_id])).rejects.toThrow("forbidden");
    await entrar(null);
    await expect(quadro()).rejects.toThrow("forbidden");
    await expect(v("select queue_tv($1)", [SALAO])).rejects.toThrow("forbidden");
  });
  it("cliente não vê nomes, e o telão só o primeiro", async () => {
    await abrir();
    await pegar(1); await pegar(2);
    await chamar();
    const publico = JSON.stringify([await info(), await minha(2)]);
    expect(publico).not.toMatch(/Pessoa|9888800|abcdef/);
    const tv = JSON.stringify(await v("select queue_tv($1)", [SALAO]));
    expect(tv).toContain("Pessoa1");
    expect(tv).not.toMatch(/Sobrenome|9888800/);
  });
  it("visitante só executa o lado da cliente", async () => {
    const linhas = await q<{ f: string; anon: boolean; auth: boolean }>(`select proname as f, has_function_privilege('anon', oid, 'execute') as anon, has_function_privilege('authenticated', oid, 'execute') as auth
      from pg_proc where pronamespace = 'public'::regnamespace and proname ~ '^(_|public_)?queue_' order by 1`);
    expect(linhas.filter((l) => l.anon).map((l) => l.f)).toEqual(["public_queue_info", "public_queue_join", "public_queue_leave", "public_queue_mine", "public_queue_on_my_way", "public_queue_push"]);
    expect(linhas.filter((l) => l.auth && (l.f.startsWith("_") || l.f === "queue_notice"))).toEqual([]);
    expect(await v("select has_table_privilege('anon', 'queue_tickets', 'select') or has_table_privilege('authenticated', 'queue_tickets', 'update') or has_table_privilege('authenticated', 'queue_push', 'select')")).toBe(false);
  });
});

describe("dados pessoais", () => {
  it("excluir a cliente limpa as senhas; 90 dias limpa todas; a demonstração zera", async () => {
    await abrir();
    await pegar(1); await pegar(2);
    const { ticket_id } = await chamar();
    await comecar(ticket_id, null, true);
    await q("delete from clients");
    expect(await q("select name, phone from queue_tickets where number = 1")).toEqual([{ name: "", phone: null }]);
    await q("update queue_tickets set created_at = now() - interval '91 days'");
    await abrir();
    expect(await q("select name, phone from queue_tickets where number = 2")).toEqual([{ name: "", phone: null }]);
    if (!REAL) {
      await q("select reset_demo_salon($1)", [SALAO]);
      expect(await v("select count(*)::int from queue_days")).toBe(0);
    }
  });
});
