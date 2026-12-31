import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { describe, expect, it, vi } from "vitest";

// Cada teste sobe um banco em memória: com a máquina ocupada, 5 s não bastam.
vi.setConfig({ testTimeout: 30_000 });

/**
 * Roda as funções REAIS das migrações num Postgres em memória. O resto do
 * banco (preço, conflito de horário, conquistas) é um substituto mínimo.
 */
const DIR = "supabase/migrations/";
const CORRECAO = "20261231_vinculo_da_cliente.sql";

/** Última definição da função nas migrações. */
function funcao(nome: string): string {
  const re = new RegExp(`create or replace function public\\.${nome}\\([\\s\\S]*?as (\\$\\w*\\$)[\\s\\S]*?\\1\\s*;`, "gi");
  let ultima = "";
  for (const f of readdirSync(DIR).filter((x) => x.endsWith(".sql")).sort())
    for (const m of readFileSync(DIR + f, "utf8").matchAll(re)) ultima = m[0];
  if (!ultima) throw new Error(`${nome} não encontrada`);
  return ultima;
}

const SALAO = "00000000-0000-0000-0000-000000000001";
const PRO = "00000000-0000-0000-0000-000000000002";
const SERVICO = "00000000-0000-0000-0000-000000000003";
const VITIMA = "00000000-0000-0000-0000-000000000004";
const CONTA = "00000000-0000-0000-0000-00000000000a";
const FONE = "+5511988887777";
const CHAVE = "c".repeat(64);

async function banco(corrigido: boolean) {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon; create role authenticated;
    create schema extensions; create extension pgcrypto schema extensions;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
    create type appointment_status as enum ('pending','confirmed','in_progress','completed','cancelled','no_show');
    create table salons (id uuid primary key, name text, allow_simultaneous boolean, achievements_enabled boolean,
      home_service_enabled boolean, home_first_km_fee numeric, home_extra_km_fee numeric);
    create table profiles (id uuid primary key, full_name text);
    create table salon_members (id uuid primary key, salon_id uuid, profile_id uuid, display_name text, is_active boolean, commission_percent numeric);
    create table services (id uuid primary key, salon_id uuid, name text, price numeric, price_type text, is_active boolean, allows_home_service boolean);
    create table clients (id uuid primary key default gen_random_uuid(), salon_id uuid, profile_id uuid, full_name text, phone text,
      cep text, street text, street_number text, complement text, neighborhood text, city text, state text, distance_km numeric);
    create table appointments (id uuid primary key default gen_random_uuid(), salon_id uuid, client_id uuid, member_id uuid,
      status appointment_status, starts_at timestamptz, ends_at timestamptz, total_price numeric, notes text, source text, created_by uuid,
      created_at timestamptz default now(), service_mode text, travel_km numeric, travel_fee numeric, home_address text,
      device_token_hash text, reschedule_count int default 0);
    create table appointment_services (appointment_id uuid, name text);
    create table appointment_waitlist (id uuid primary key default gen_random_uuid(), salon_id uuid, client_id uuid, member_id uuid,
      service_ids uuid[], preferred_date date, notes text, status text default 'waiting', created_at timestamptz default now(), device_token_hash text);
    create function _exige_agenda_online(uuid) returns void language sql as $$ select $$;
    create function effective_price(uuid, uuid, numeric, text, date) returns numeric language sql as $$ select $3 $$;
    create function _appt_total_span(uuid, uuid[]) returns int language sql as $$ select 30 $$;
    create function _appt_check_conflicts(uuid, uuid[], timestamptz) returns void language sql as $$ select $$;
    create function client_has_overlap(uuid, timestamptz, timestamptz) returns boolean language sql as $$ select false $$;
    create function _appt_fill(uuid, uuid, uuid, uuid[], timestamptz, numeric) returns timestamptz language sql as $$ select $5 + interval '30 minutes' $$;
    create function achievement_progress(p uuid) returns jsonb language sql as $$ select jsonb_build_object('cliente', p) $$;
  `);
  for (const f of ["device_token_hash", "normalize_br_phone", "format_home_address", "home_service_fee", "book_appointment",
    "public_join_waitlist", "public_claim_appointment", "public_claim_waitlist", "public_my_appointments", "public_my_waitlist",
    "public_home_address", "_public_client_for", "public_my_achievements"]) await db.exec(funcao(f));
  if (corrigido) await db.exec(readFileSync(DIR + CORRECAO, "utf8"));
  await db.exec(`
    insert into salons values ('${SALAO}', 'Salão', false, true, true, 5, 2);
    insert into profiles values ('${CONTA}', 'Outra pessoa');
    insert into salon_members values ('${PRO}', '${SALAO}', '${CONTA}', 'Pro', true, 50);
    insert into services values ('${SERVICO}', '${SALAO}', 'Corte', 45, 'fixed', true, true);
    insert into clients (id, salon_id, full_name, phone, street, street_number)
      values ('${VITIMA}', '${SALAO}', 'Cliente antiga', '${FONE}', 'Rua Secreta', '10');
    insert into appointments (salon_id, client_id, member_id, status, starts_at, ends_at, total_price)
      values ('${SALAO}', '${VITIMA}', '${PRO}', 'completed', now() - interval '30 days', now() - interval '30 days', 45);
  `);
  const entrar = (uid: string | null) => db.exec(`select set_config('t.uid', '${uid ?? ""}', false)`);
  const um = async <T>(sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows;
  const agendar = async (fone = FONE) => {
    const [a] = await um<{ id: string; client_id: string }>(
      "select id, client_id from book_appointment($1, $2, array[$3]::uuid[], now() + interval '2 days', 'Quem digitou', $4)",
      [SALAO, PRO, SERVICO, fone]);
    await um("select public_claim_appointment($1, $2)", [a.id, CHAVE]);
    return a;
  };
  const meus = (chave: string | null) => um<{ id: string }>("select id from public_my_appointments($1, $2)", [SALAO, chave]);
  const endereco = (chave: string | null) => um<{ street: string }>("select street from public_home_address($1, $2)", [SALAO, chave]);
  const conquistas = async (chave: string | null) =>
    (await um<{ r: { client: boolean } }>("select public_my_achievements($1, $2) r", [SALAO, chave]))[0].r.client;
  const dono = async (id: string) => (await um<{ profile_id: string | null }>("select profile_id from clients where id = $1", [id]))[0].profile_id;
  return { db, um, entrar, agendar, meus, endereco, conquistas, dono };
}

describe("antes da correção (prova de que o teste enxerga a falha)", () => {
  it("conta logada herdava o cadastro pelo telefone", async () => {
    const b = await banco(false);
    await b.entrar(CONTA);
    await b.agendar();
    expect(await b.dono(VITIMA)).toBe(CONTA);
    expect(await b.meus(null)).toHaveLength(2);
  });
  it("aparelho sem login recebia o endereço e as conquistas", async () => {
    const b = await banco(false);
    await b.agendar();
    expect(await b.endereco(CHAVE)).toEqual([{ street: "Rua Secreta" }]);
    expect(await b.conquistas(CHAVE)).toBe(true);
  });
});

describe("telefone digitado não abre dado de outra pessoa", () => {
  it("conta logada vê só o que agendou neste aparelho", async () => {
    const b = await banco(true);
    await b.entrar(CONTA);
    const novo = await b.agendar();
    expect(await b.dono(VITIMA)).toBeNull();
    expect(await b.meus(CHAVE)).toEqual([{ id: novo.id }]);
    expect(await b.meus(null)).toEqual([]);
    expect(await b.endereco(CHAVE)).toEqual([]);
    expect(await b.conquistas(CHAVE)).toBe(false);
  });
  it("aparelho sem login também não", async () => {
    const b = await banco(true);
    await b.agendar();
    expect(await b.endereco(CHAVE)).toEqual([]);
    expect(await b.conquistas(CHAVE)).toBe(false);
  });
  it("telefone ainda não cadastrado não reserva o cadastro para a conta", async () => {
    const b = await banco(true);
    await b.entrar(CONTA);
    const novo = await b.agendar("+5511977776666");
    expect(await b.dono(novo.client_id)).toBeNull();
    const [w] = await b.um<{ client_id: string }>(
      "select client_id from public_join_waitlist($1, 'Quem digitou', '+5511966665555', array[$2]::uuid[], current_date)", [SALAO, SERVICO]);
    expect(await b.dono(w.client_id)).toBeNull();
  });
});

describe("o uso normal continua", () => {
  it("cliente já ligada à conta segue vendo tudo", async () => {
    const b = await banco(true);
    await b.um("update clients set profile_id = $1 where id = $2", [CONTA, VITIMA]);
    await b.entrar(CONTA);
    await b.agendar();
    expect(await b.meus(null)).toHaveLength(2);
    expect(await b.endereco(null)).toEqual([{ street: "Rua Secreta" }]);
    expect(await b.conquistas(null)).toBe(true);
  });
  it("depois do atendimento concluído, o aparelho recebe endereço e conquistas", async () => {
    const b = await banco(true);
    const novo = await b.agendar();
    await b.um("update appointments set status = 'completed' where id = $1", [novo.id]);
    expect(await b.endereco(CHAVE)).toEqual([{ street: "Rua Secreta" }]);
    expect(await b.conquistas(CHAVE)).toBe(true);
  });
});
