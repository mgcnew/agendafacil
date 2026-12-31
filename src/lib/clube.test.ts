import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

/** Clube e pacote na cobrança: as funções REAIS das migrações num Postgres em memória. */
const DIR = "supabase/migrations/";
const ESTA = "20270101_clube_e_cobertura.sql";

/** Última definição da função nas migrações. */
function funcao(nome: string): string {
  const re = new RegExp(`create or replace function public\\.${nome}\\s*\\([\\s\\S]*?as (\\$\\w*\\$)[\\s\\S]*?\\1\\s*;`, "gi");
  let ultima = "";
  for (const f of readdirSync(DIR).filter((x) => x.endsWith(".sql") && x !== ESTA).sort())
    for (const m of readFileSync(DIR + f, "utf8").matchAll(re)) ultima = m[0];
  if (!ultima) throw new Error(`${nome} não encontrada`);
  return ultima;
}

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const SALAO = u(1), DONO = u(2), PRO = u(3), CADEIRA = u(4), CORTE = u(5), BARBA = u(6), ANA = u(7), BIA = u(8);
const TODOS = [0, 1, 2, 3, 4, 5, 6];

let db: PGlite;
const q = async <T>(sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows;
const v = async <T>(sql: string, p: unknown[] = []) => Object.values((await db.query<Record<string, T>>(sql, p)).rows[0])[0];
const entrar = (uid: string | null) => db.exec(`select set_config('t.uid', '${uid ?? ""}', false)`);

type Linha = { service_id: string; source: string | null; reason: string | null };
const cobertura = (id: string, extra: string[] = []) =>
  v<{ covered: number; lines: Linha[] }>("select appointment_coverage($1, $2::uuid[])", [id, extra]);
/** O que a tela faz: consulta a cobertura e cobra com ela. */
const cobrar = async (id: string, metodo: string | null = "pix") =>
  v<{ covered: number; amount: number; commission_total: number }>(
    "select charge_appointment(p_appointment => $1, p_payment_method => $2, p_covered => $3)", [id, metodo, (await cobertura(id)).covered]);

async function plano(o: { itens?: [string, number | null, number][]; dias?: number[]; intervalo?: number } = {}) {
  return v<string>("select save_club_plan($1, null, $2)", [SALAO, {
    name: "Clube do Corte", price: 100, weekdays: o.dias ?? TODOS, cancel_hours: 2, min_interval_days: o.intervalo ?? 0,
    items: (o.itens ?? [[CORTE, 2, 15]]).map(([service_id, total, commission]) => ({ service_id, total, commission })),
  }]);
}
const assinar = async (p?: string, cliente = ANA) =>
  v<string>("select club_subscribe($1, $2, $3, 'pix')", [SALAO, cliente, p ?? (await plano())]);
/** Atendimento marcado; `em` é um intervalo a partir de agora. */
async function marcar(servicos = [CORTE], o: { em?: string; cliente?: string; membro?: string; criado?: string } = {}) {
  const id = await v<string>(
    `insert into appointments (salon_id, client_id, member_id, status, starts_at, ends_at, created_at, total_price)
     values ($1, $2, $3, 'confirmed', now() + $4::interval, now() + $4::interval, now() + $5::interval,
             (select sum(price) from services where id = any($6::uuid[]))) returning id`,
    [SALAO, o.cliente ?? ANA, o.membro ?? PRO, o.em ?? "0", o.criado ?? "0", servicos]);
  for (const s of servicos)
    await q("insert into appointment_services (salon_id, appointment_id, service_id, name, price, duration_min) select salon_id, $1, id, name, price, 30 from services where id = $2", [id, s]);
  return id;
}
const situacao = (id: string, status: string) => q("update appointments set status = $2::appointment_status where id = $1", [id, status]);
const usos = () => v<number>("select count(*)::int from club_usages where reverted_at is null");
const usadosPacote = () => v<number>("select sum(used)::int from client_package_items");
const comissao = () => v<string>("select coalesce(sum(earned), 0)::text from commission_totals($1, now() - interval '1 day', now() + interval '1 day')", [SALAO]);
async function pacote(total = 5) {
  const id = await v<string>(`insert into client_packages (salon_id, client_id, name, price, status, purchased_at, expires_at)
    values ($1, $2, '5 cortes', 200, 'active', now(), now() + interval '90 days') returning id`, [SALAO, ANA]);
  return v<string>("insert into client_package_items (salon_id, client_package_id, service_id, name, unit_price, total, used) values ($1, $2, $3, 'Corte', 40, $4, 0) returning id", [SALAO, id, CORTE, total]);
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema extensions; create extension pgcrypto schema extensions;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
    create type appointment_status as enum ('pending','confirmed','in_progress','completed','cancelled','no_show');
    create type cash_tx_type as enum ('income','expense');
    create type member_role as enum ('owner','manager','receptionist','professional');
    create table salons (id uuid primary key, name text, owner_id uuid, timezone text, is_demo boolean,
      deposit_enabled boolean default false, deposit_percent numeric default 30, deposit_cancel_hours int default 24);
    create table profiles (id uuid primary key, full_name text);
    create table salon_members (id uuid primary key, salon_id uuid, profile_id uuid, display_name text, role member_role, is_active boolean, commission_percent numeric);
    create table salon_member_details (member_id uuid, salon_id uuid, employment_type text);
    create table permissions (key text primary key, label text, category text);
    create table role_permissions (role member_role, permission_key text, allowed boolean, primary key (role, permission_key));
    create table services (id uuid primary key, salon_id uuid, name text, price numeric, commission_percent numeric);
    create table professional_services (member_id uuid, service_id uuid, commission_percent numeric);
    create table service_products (salon_id uuid, service_id uuid, product_id uuid, quantity numeric);
    create table products (id uuid primary key, name text, quantity numeric);
    create table stock_movements (salon_id uuid, product_id uuid, type text, quantity numeric, reason text, appointment_id uuid, created_by uuid);
    create table clients (id uuid primary key default gen_random_uuid(), salon_id uuid, full_name text, phone text, last_contacted_at timestamptz);
    create table appointments (id uuid primary key default gen_random_uuid(), salon_id uuid, client_id uuid, member_id uuid, status appointment_status,
      starts_at timestamptz, ends_at timestamptz, total_price numeric(10,2), payment_method text, service_mode text,
      created_at timestamptz default now(), updated_at timestamptz);
    create table appointment_services (id uuid primary key default gen_random_uuid(), salon_id uuid, appointment_id uuid references appointments(id) on delete cascade,
      service_id uuid, name text, price numeric(10,2), duration_min int, commission_percent numeric(5,2) default 0, commission_amount numeric(10,2) default 0);
    create table cash_sessions (id uuid primary key default gen_random_uuid(), salon_id uuid, opened_at timestamptz default now(), closed_at timestamptz);
    create table cash_transactions (id uuid primary key default gen_random_uuid(), salon_id uuid, session_id uuid, type cash_tx_type, category text, amount numeric,
      payment_method text, appointment_id uuid, member_id uuid, description text, created_by uuid, created_at timestamptz default now());
    create table client_rewards (id uuid primary key default gen_random_uuid(), salon_id uuid, client_id uuid, type text, value numeric, service_id uuid,
      used_at timestamptz, expires_at timestamptz, used_appointment_id uuid, discount_amount numeric);
    create table client_credit_entries (id uuid primary key default gen_random_uuid(), salon_id uuid, client_id uuid, amount numeric, kind text, payment_method text,
      note text, appointment_id uuid, cash_tx_id uuid, created_by uuid, created_at timestamptz default now());
    create table appointment_deposits (id uuid primary key default gen_random_uuid(), salon_id uuid, client_id uuid, appointment_id uuid, amount numeric, payment_method text,
      status text, cancel_hours int, auto_settled boolean, cash_tx_id uuid, settled_at timestamptz, created_at timestamptz default now());
    create table client_packages (id uuid primary key default gen_random_uuid(), salon_id uuid, client_id uuid, name text, price numeric, status text, purchased_at timestamptz, expires_at timestamptz);
    create table client_package_items (id uuid primary key default gen_random_uuid(), salon_id uuid, client_package_id uuid, service_id uuid, name text, unit_price numeric, total int, used int);
    create table package_redemptions (id uuid primary key default gen_random_uuid(), salon_id uuid, client_package_id uuid, item_id uuid, appointment_id uuid, member_id uuid,
      commission_amount numeric, used_at timestamptz default now(), created_by uuid);
    create table working_hours (salon_id uuid, member_id uuid, weekday int, start_time time, end_time time);
    create function my_member_id(p uuid) returns uuid language sql stable as $$ select id from salon_members where salon_id = p and profile_id = auth.uid() $$;
    create function is_salon_member(p uuid) returns boolean language sql stable as $$ select exists (select 1 from salon_members where salon_id = p and profile_id = auth.uid()) $$;
    create function has_permission(p uuid, k text) returns boolean language sql stable as $$
      select coalesce((select m.role = 'owner' or exists (select 1 from role_permissions r where r.role = m.role and r.permission_key = k and r.allowed)
        from salon_members m where m.salon_id = p and m.profile_id = auth.uid()), false) $$;
    -- Só existe no banco (não há arquivo): basta o trecho que a migração troca.
    create function report_heatmap(p_salon uuid, p_from timestamptz, p_to timestamptz) returns jsonb language plpgsql as $$
      begin return (select to_jsonb(sum(total_price)) from appointments where salon_id = p_salon and status = 'completed'); end $$;
  `);
  for (const f of ["device_token_hash", "_credit_balance", "_credit_lock", "_can_cash", "_open_cash", "_check_money", "charge_appointment", "finalize_appointment",
    "reverse_cash_transaction", "redeem_package", "report_overview", "report_reactivation", "clients_overview", "agenda_revenue_by_hour", "service_insights",
    "receivable_today", "commission_totals", "appointment_credit"]) await db.exec(funcao(f));
  const sql = readFileSync(DIR + ESTA, "utf8");
  await db.exec(sql);
  await db.exec(sql); // rodar duas vezes não pode quebrar nem trocar em dobro
  await db.exec(`
    insert into salons (id, name, owner_id, timezone, is_demo, club_enabled) values ('${SALAO}', 'Salão', '${DONO}', 'America/Sao_Paulo', false, true);
    insert into profiles values ('${DONO}', 'Dono'), ('${u(30)}', 'Pro'), ('${u(40)}', 'Cadeira');
    insert into salon_members values ('${u(20)}', '${SALAO}', '${DONO}', 'Dono', 'owner', true, 0),
      ('${PRO}', '${SALAO}', '${u(30)}', 'Pro', 'professional', true, 50), ('${CADEIRA}', '${SALAO}', '${u(40)}', 'Cadeira', 'professional', true, 50);
    insert into salon_member_details values ('${CADEIRA}', '${SALAO}', 'chair_rent');
    insert into services values ('${CORTE}', '${SALAO}', 'Corte', 50, null), ('${BARBA}', '${SALAO}', 'Barba', 30, null);
    insert into clients (id, salon_id, full_name, phone) values ('${ANA}', '${SALAO}', 'Ana', '1'), ('${BIA}', '${SALAO}', 'Bia', '2');
  `);
}, 60_000);
afterAll(() => db.close());

beforeEach(async () => {
  await entrar(DONO);
  await db.exec(`truncate appointments, appointment_services, cash_sessions, cash_transactions, client_credit_entries, appointment_deposits, client_rewards,
    client_packages, client_package_items, package_redemptions, club_plans cascade;
    insert into cash_sessions (salon_id) values ('${SALAO}');`);
});

describe("pacote na finalização", () => {
  it("baixa o uso, não cobra de novo e paga uma comissão só", async () => {
    await pacote();
    const a = await marcar();
    expect(await cobrar(a, null)).toMatchObject({ covered: 50, amount: 0, commission_total: 20 }); // 50% dos R$ 40 do pacote
    expect(await usadosPacote()).toBe(1);
    expect(await v("select count(*)::int from cash_transactions")).toBe(0);
    expect(await v("select payment_method from appointments where id = $1", [a])).toBe("pacote");
    expect(Number(await comissao())).toBe(20);
    expect(await v("select receivable_today($1)", [SALAO])).toEqual([]);
    await expect(cobrar(a)).rejects.toThrow("already_finalized");
    await expect(q("select charge_appointment($1, 'pix')", [a])).rejects.toThrow("already_finalized");
    expect(await usadosPacote()).toBe(1);
  });
  it("extra é cobrado; estornar devolve o uso e o pacote volta a ficar ativo", async () => {
    await pacote(1);
    const a = await marcar([CORTE, BARBA]);
    expect(await cobrar(a)).toMatchObject({ covered: 50, amount: 30, commission_total: 35 });
    expect(await v("select status from client_packages")).toBe("completed");
    await q("select reverse_cash_transaction((select id from cash_transactions))");
    expect(await usadosPacote()).toBe(0);
    expect(await v("select status from client_packages")).toBe("active");
    expect(await v("select count(*)::int from package_redemptions")).toBe(0);
    expect(await cobrar(a)).toMatchObject({ covered: 50, amount: 30 });
  });
  it("desfazer a visita de R$ 0 devolve o uso e ela volta para Receber", async () => {
    await pacote();
    const a = await marcar();
    await cobrar(a, null);
    await q("select undo_coverage($1)", [a]);
    expect(await usadosPacote()).toBe(0);
    expect(await v("select receivable_today($1)", [SALAO])).toMatchObject([{ id: a, covered: 50 }]);
  });
  it("vencido ou acabado cobra normal, e a baixa manual continua valendo", async () => {
    const item = await pacote(1);
    await q("select redeem_package($1, $2)", [item, PRO]);
    expect(Number(await comissao())).toBe(20);
    expect(await cobrar(await marcar())).toMatchObject({ covered: 0, amount: 50 });
    await pacote();
    await q("update client_packages set expires_at = now() - interval '2 days'");
    expect((await cobertura(await marcar())).covered).toBe(0);
  });
  it("recusa se a cobertura mudou depois que a tela abriu", async () => {
    const item = await pacote(1);
    const a = await marcar();
    await q("select redeem_package($1)", [item]);
    await expect(q("select charge_appointment(p_appointment => $1, p_payment_method => 'pix', p_covered => 50)", [a])).rejects.toThrow("coverage_changed");
    expect(await v("select status from appointments where id = $1", [a])).toBe("confirmed");
  });
});

describe("datas do Clube", () => {
  it("renova no mesmo dia; 31 vira o último dia e volta a ser 31", async () => {
    const prox = (d: string, a: number) => v<string>("select _club_next($1::date, $2)::text", [d, a]);
    expect(await prox("2027-01-15", 15)).toBe("2027-02-15");
    expect(await prox("2027-01-31", 31)).toBe("2027-02-28");
    expect(await prox("2027-02-28", 31)).toBe("2027-03-31");
    expect(await prox("2028-01-30", 30)).toBe("2028-02-29");
    expect(await prox("2027-12-31", 31)).toBe("2028-01-31");
  });
  it("renovar antes começa quando o atual acaba; clique duplo é recusado", async () => {
    const s = await assinar();
    await expect(q("select club_renew($1, 'pix')", [s])).rejects.toThrow("club_too_early");
    await q("update club_cycles set starts_on = _hoje_br() - 25, renews_on = _hoje_br() + 5, anchor_day = extract(day from _hoje_br() + 5)");
    await q("select club_renew($1, 'pix')", [s]);
    expect(await v("select (max(starts_on) - _hoje_br()) from club_cycles")).toBe(5);
    await expect(q("select club_renew($1, 'pix')", [s])).rejects.toThrow("club_too_early");
  });
  it("em atraso cobra normal; ao pagar, o mês começa hoje", async () => {
    const s = await assinar();
    await q("update club_cycles set starts_on = _hoje_br() - 35, renews_on = _hoje_br() - 4");
    const a = await marcar();
    expect((await cobertura(a)).lines[0]).toMatchObject({ source: null, reason: "late" });
    await q("select club_renew($1, 'dinheiro')", [s]);
    expect(await v("select max(starts_on) = _hoje_br() from club_cycles")).toBe(true);
    expect((await cobertura(a)).covered).toBe(50);
  });
});

describe("uso do Clube", () => {
  it("comissão fixa, limite do mês e serviço extra", async () => {
    await assinar();
    expect(await cobrar(await marcar(), null)).toMatchObject({ covered: 50, amount: 0, commission_total: 15 });
    expect(await cobrar(await marcar([CORTE, BARBA]))).toMatchObject({ covered: 50, amount: 30, commission_total: 30 });
    const a = await marcar();
    expect((await cobertura(a)).lines[0].reason).toBe("limit");
    expect(await cobrar(a)).toMatchObject({ covered: 0, amount: 50 });
  });
  it("dois cortes no mesmo atendimento não passam do saldo; extra do caixa entra na conta", async () => {
    await assinar(await plano({ itens: [[CORTE, 1, 15]] }));
    expect((await cobertura(await marcar([CORTE, CORTE]))).covered).toBe(50);
    expect((await cobertura(await marcar([BARBA]), [CORTE])).covered).toBe(50);
  });
  it("dia da semana fora do plano e cadeira alugada cobram normal", async () => {
    const hoje = await v<number>("select extract(dow from _hoje_br())::int");
    await assinar(await plano({ dias: TODOS.filter((d) => d !== hoje) }));
    expect((await cobertura(await marcar())).lines[0].reason).toBe("weekday");
    await assinar(await plano(), BIA);
    expect((await cobertura(await marcar([CORTE], { cliente: BIA, membro: CADEIRA }))).lines[0].reason).toBe("chair_rent");
  });
  it("ilimitado: um horário aberto por vez e intervalo mínimo", async () => {
    await assinar(await plano({ itens: [[CORTE, null, 15]], intervalo: 7 }));
    const a = await marcar([CORTE], { criado: "-2 hours", em: "1 hour" });
    const b = await marcar([CORTE], { em: "10 days" });
    expect((await cobertura(a)).covered).toBe(50);
    expect((await cobertura(b)).lines[0].reason).toBe("open");
    await cobrar(a, null);
    await situacao(b, "cancelled");
    const c = await marcar([CORTE], { em: "3 days", criado: "2 hours" });
    expect((await cobertura(c)).lines[0].reason).toBe("interval");
    await situacao(c, "cancelled");
    expect((await cobertura(await marcar([CORTE], { em: "9 days", criado: "2 hours" }))).covered).toBe(50);
  });
  it("com Clube e pacote, gasta o Clube primeiro", async () => {
    await assinar(await plano({ itens: [[CORTE, 1, 15]] }));
    await pacote();
    expect((await cobertura(await marcar([CORTE, CORTE]))).lines.map((l) => l.source).sort()).toEqual(["club", "package"]);
  });
  it("caixa fechado não vende; duas assinaturas não; desligado não abre", async () => {
    const p = await plano();
    await assinar(p);
    await expect(assinar(p)).rejects.toThrow("club_exists");
    await q("update cash_sessions set closed_at = now()");
    await expect(assinar(p, BIA)).rejects.toThrow("cash_closed");
    await q("update salons set club_enabled = false");
    await expect(q("select club_overview($1)", [SALAO])).rejects.toThrow("club_disabled");
    await q("update salons set club_enabled = true");
  });
});

describe("falta, cancelamento e estorno", () => {
  it("falta conta; reabrir devolve; cliente que chegou depois ainda usa o último corte", async () => {
    await assinar(await plano({ itens: [[CORTE, 1, 15]] }));
    const a = await marcar();
    await situacao(a, "no_show");
    expect(await usos()).toBe(1);
    await situacao(a, "confirmed");
    expect(await usos()).toBe(0);
    await situacao(a, "no_show");
    expect((await cobertura(a)).covered).toBe(50);
    await cobrar(a, null);
    expect(await usos()).toBe(1);
  });
  it("cliente cancela em cima da hora: conta; com antecedência ou pela equipe: não", async () => {
    await assinar();
    const [cedo, tarde, equipe] = [await marcar([CORTE], { em: "5 hours" }), await marcar([CORTE], { em: "1 hour" }), await marcar([CORTE], { em: "1 hour" })];
    await situacao(equipe, "cancelled");
    await entrar(null);
    await situacao(cedo, "cancelled");
    expect(await usos()).toBe(0);
    await situacao(tarde, "cancelled");
    expect(await usos()).toBe(1);
    await entrar(DONO);
    await q("select club_return_usage((select id from club_usages))");
    expect(await usos()).toBe(0);
  });
  it("mensalidade só é estornada sem uso, e sem mês pago a assinatura acaba", async () => {
    await assinar();
    const a = await marcar();
    await cobrar(a, null);
    const tx = await v<string>("select id from cash_transactions where category = 'clube'");
    await expect(q("select reverse_cash_transaction($1)", [tx])).rejects.toThrow("club_used");
    await q("select undo_coverage($1)", [a]);
    await q("select reverse_cash_transaction($1)", [tx]);
    expect(await v("select status from club_subscriptions")).toBe("cancelled");
    expect((await cobertura(a)).covered).toBe(0);
  });
  it("cancelar mantém o benefício até o fim do mês pago; não deixa apagar a cliente", async () => {
    const s = await assinar();
    await q("select club_cancel($1)", [s]);
    expect((await cobertura(await marcar())).covered).toBe(50);
    await expect(q("delete from clients where id = $1", [ANA])).rejects.toThrow("client_has_club");
  });
});

describe("relatório, link da cliente e acesso", () => {
  it("mensalidade e pacote entram uma vez, no dia da venda", async () => {
    await assinar();
    await pacote();
    await cobrar(await marcar([CORTE, BARBA]));
    const r = await v("select report_overview($1, now() - interval '1 day', now() + interval '1 day')", [SALAO]);
    expect(r).toMatchObject({ faturamento: 30, clube: 100, pacotes: 200, liquido: 330, atendimentos: 1 });
    expect(Number(await v("select total_spent from clients_overview($1)", [SALAO]))).toBe(330);
  });
  it("o link vale para um aparelho só e mostra o saldo", async () => {
    const s = await assinar();
    const convite = await v<string>("select club_invite($1)", [s]);
    await cobrar(await marcar(), null);
    await entrar(null);
    const [a, b] = ["a".repeat(64), "b".repeat(64)];
    expect(await q("select public_my_club($1, $2) r", [SALAO, a])).toEqual([{ r: null }]);
    expect(await v("select public_club_activate($1, $2)", [convite, a])).toBe(true);
    expect(await v("select public_club_activate($1, $2)", [convite, a])).toBe(true);
    expect(await v("select public_club_activate($1, $2)", [convite, b])).toBe(false);
    expect(await v("select public_my_club($1, $2)", [SALAO, a])).toMatchObject({ plan: "Clube do Corte", items: [{ total: 2, used: 1, booked: 0 }] });
    expect(await q("select public_my_club($1, $2) r", [SALAO, b])).toEqual([{ r: null }]);
  });
  it("link vencido não ativa", async () => {
    const convite = await v<string>("select club_invite($1)", [await assinar()]);
    await q("update club_devices set expires_at = now() - interval '1 minute'");
    expect(await v("select public_club_activate($1, $2)", [convite, "a".repeat(64)])).toBe(false);
  });
  it("profissional não vende nem vê a lista; visitante não chama as internas", async () => {
    const s = await assinar();
    await entrar(u(30));
    await expect(q("select club_overview($1)", [SALAO])).rejects.toThrow("forbidden");
    await expect(q("select club_invite($1)", [s])).rejects.toThrow("forbidden");
    const abertas = await q<{ f: string }>(`select p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and (p.proname ~ '^_?(club|coverage)' or p.proname in ('save_club_plan', 'undo_coverage', 'appointment_coverage', 'charge_appointment'))
        and has_function_privilege('anon', p.oid, 'execute')`);
    expect(abertas).toEqual([]);
  });
  it("lista do painel traz saldo do mês", async () => {
    await assinar();
    await cobrar(await marcar(), null);
    expect(await v("select club_overview($1)", [SALAO])).toMatchObject({ received: 100, commission: 15, subscribers: [{ client_name: "Ana", items: [{ total: 2, used: 1 }] }] });
    const a = await marcar();
    expect(await v("select coverage_badges($1, now() - interval '1 day', now() + interval '1 day')", [SALAO])).toMatchObject([{ id: a, covered: 50 }]);
  });
});

describe("sinal", () => {
  it("é sugerido só sobre o que o plano não paga", async () => {
    const sugerido = async (id: string) => Number(await v("select appointment_credit($1) ->> 'suggested'", [id]));
    const [soCorte, comBarba] = [await marcar(), await marcar([CORTE, BARBA])];
    expect(await sugerido(comBarba)).toBe(24);
    await assinar();
    expect(await sugerido(soCorte)).toBe(0);
    expect(await sugerido(comBarba)).toBe(9);
  });
});
