-- Saldo da cliente e sinal para garantir a vaga.
--
-- Saldo: extrato que só recebe lançamentos; o valor é sempre a soma. Nada é
-- editado nem apagado, um estorno é outro lançamento.
-- Sinal: valor recebido por um agendamento. Fica retido ("held") até o
-- atendimento ser cobrado, ou virar saldo, ou ficar com o salão.
--
-- No caixa, o dinheiro entra quando é recebido (categorias 'saldo' e 'sinal').
-- No uso, a cobrança é lançada com payment_method 'saldo'/'sinal', que NÃO é
-- dinheiro novo: as telas do caixa deixam esses fora do total de entradas.

alter table public.salons
  add column if not exists deposit_enabled boolean not null default false,
  add column if not exists deposit_percent numeric not null default 30,
  add column if not exists deposit_cancel_hours integer not null default 24;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'salons_deposit_check') then
    alter table public.salons add constraint salons_deposit_check
      check (deposit_percent > 0 and deposit_percent <= 100 and deposit_cancel_hours between 0 and 720);
  end if;
end $$;

create table if not exists public.client_credit_entries (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  amount numeric(10,2) not null check (amount <> 0),
  kind text not null check (kind in (
    'deposit', 'change', 'use', 'refund', 'reversal',
    'charge_reversal', 'signal_payment', 'signal_credit', 'signal_undo', 'signal_excess')),
  payment_method text,
  appointment_id uuid references public.appointments(id) on delete set null,
  cash_tx_id uuid references public.cash_transactions(id) on delete set null,
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  -- clock_timestamp: dois lançamentos da mesma cobrança mantêm a ordem no extrato
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists client_credit_entries_client_idx on public.client_credit_entries (client_id, created_at desc);
create index if not exists client_credit_entries_appt_idx on public.client_credit_entries (appointment_id) where appointment_id is not null;
create index if not exists client_credit_entries_tx_idx on public.client_credit_entries (cash_tx_id) where cash_tx_id is not null;
create index if not exists client_credit_entries_salon_idx on public.client_credit_entries (salon_id);

create table if not exists public.appointment_deposits (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  -- remover a cliente não apaga o sinal: o líquido dos meses passados mudaria
  client_id uuid references public.clients(id) on delete set null,
  appointment_id uuid references public.appointments(id) on delete set null,
  amount numeric(10,2) not null check (amount > 0),
  payment_method text not null,
  status text not null default 'held' check (status in ('held', 'used', 'credited', 'forfeited', 'reversed')),
  -- prazo combinado no dia do pagamento: mudar a regra do salão não muda o passado
  cancel_hours integer not null,
  -- destino decidido pelo cancelamento/falta (volta atrás se o horário for reaberto)
  auto_settled boolean not null default false,
  cash_tx_id uuid references public.cash_transactions(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create unique index if not exists appointment_deposits_one_held on public.appointment_deposits (appointment_id) where status = 'held';
create index if not exists appointment_deposits_appt_idx on public.appointment_deposits (appointment_id);
create index if not exists appointment_deposits_client_idx on public.appointment_deposits (client_id);
create index if not exists appointment_deposits_salon_idx on public.appointment_deposits (salon_id, settled_at);
create index if not exists appointment_deposits_tx_idx on public.appointment_deposits (cash_tx_id) where cash_tx_id is not null;

alter table public.client_credit_entries enable row level security;
alter table public.appointment_deposits enable row level security;
-- Só leitura pela API; escrever, só pelas funções abaixo.
revoke all on public.client_credit_entries, public.appointment_deposits from anon, authenticated;
grant select on public.client_credit_entries, public.appointment_deposits to authenticated;
grant all on public.client_credit_entries, public.appointment_deposits to service_role;
drop policy if exists client_credit_select on public.client_credit_entries;
create policy client_credit_select on public.client_credit_entries for select to authenticated using (is_salon_member(salon_id));
drop policy if exists appointment_deposits_select on public.appointment_deposits;
create policy appointment_deposits_select on public.appointment_deposits for select to authenticated using (is_salon_member(salon_id));

-- ── Peças internas (sem acesso pela API) ────────────────────────────────────

create or replace function public._credit_balance(p_client uuid)
returns numeric language sql stable security definer set search_path to 'public'
as $$ select coalesce(sum(amount), 0)::numeric from client_credit_entries where client_id = p_client $$;

-- Trava a ficha: duas pessoas usando o mesmo saldo ao mesmo tempo entram em fila.
create or replace function public._credit_lock(p_client uuid)
returns void language plpgsql security definer set search_path to 'public'
as $$ begin perform 1 from clients where id = p_client for no key update; end $$;

create or replace function public._can_cash(p_salon uuid)
returns boolean language sql stable security definer set search_path to 'public'
as $$ select coalesce(has_permission(p_salon, 'cash.manage'), false)
          or coalesce((select owner_id = auth.uid() from salons where id = p_salon), false) $$;

create or replace function public._open_cash(p_salon uuid)
returns uuid language plpgsql stable security definer set search_path to 'public'
as $$
declare v uuid;
begin
  select id into v from cash_sessions where salon_id = p_salon and closed_at is null order by opened_at desc limit 1;
  if v is null then raise exception 'cash_closed'; end if;
  return v;
end $$;

create or replace function public._check_money(p_amount numeric, p_method text)
returns void language plpgsql immutable set search_path to 'public'
as $$
begin
  if p_amount is null or p_amount <= 0 or p_amount > 99999 or p_amount <> round(p_amount, 2) then
    raise exception 'invalid_amount';
  end if;
  if p_method is null or p_method not in ('dinheiro', 'pix', 'debito', 'credito') then
    raise exception 'invalid_method';
  end if;
end $$;

-- Leva o sinal para um destino: 'credit' (saldo), 'salon' (fica com o salão) ou
-- 'held' (volta a valer). Com p_strict = false, sem saldo suficiente não mexe.
create or replace function public._settle_deposit(p_deposit uuid, p_to text, p_auto boolean, p_strict boolean default true)
returns void language plpgsql security definer set search_path to 'public'
as $$
declare
  d appointment_deposits;
  v_new text := case p_to when 'credit' then 'credited' when 'salon' then 'forfeited' when 'held' then 'held' end;
begin
  if v_new is null then raise exception 'invalid_target'; end if;
  select * into d from appointment_deposits where id = p_deposit for update;
  if not found then raise exception 'not_found'; end if;
  -- Cliente já removida: não há saldo onde guardar.
  if d.client_id is null and v_new = 'credited' then v_new := 'forfeited'; end if;
  if d.status = v_new then return; end if;
  if d.status not in ('held', 'credited', 'forfeited') then raise exception 'deposit_settled'; end if;

  perform _credit_lock(d.client_id);
  if d.status = 'credited' then
    if _credit_balance(d.client_id) < d.amount then
      if p_strict then raise exception 'credit_spent'; end if;
      return;
    end if;
    insert into client_credit_entries (salon_id, client_id, amount, kind, appointment_id, created_by)
    values (d.salon_id, d.client_id, -d.amount, 'signal_undo', d.appointment_id, auth.uid());
  end if;
  if v_new = 'credited' then
    insert into client_credit_entries (salon_id, client_id, amount, kind, appointment_id, created_by)
    values (d.salon_id, d.client_id, d.amount, 'signal_credit', d.appointment_id, auth.uid());
  end if;
  update appointment_deposits
     set status = v_new, auto_settled = p_auto, settled_at = case when v_new = 'held' then null else now() end
   where id = d.id;
end $$;

-- ── Painel ──────────────────────────────────────────────────────────────────

create or replace function public.client_credit(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
declare v_salon uuid;
begin
  select salon_id into v_salon from clients where id = p_client;
  if v_salon is null or not coalesce(is_salon_member(v_salon), false) then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'balance', _credit_balance(p_client),
    'held', (select coalesce(sum(amount), 0) from appointment_deposits where client_id = p_client and status = 'held'),
    'entries', coalesce((
      select jsonb_agg(to_jsonb(q) order by q.created_at desc) from (
        select e.id, e.amount, e.kind, e.payment_method, e.note, e.created_at, p.full_name as by_name
        from client_credit_entries e left join profiles p on p.id = e.created_by
        where e.client_id = p_client order by e.created_at desc limit 100) q), '[]'::jsonb));
end $$;

create or replace function public.appointment_credit(p_appointment uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
declare a record;
begin
  select ap.salon_id, ap.client_id, ap.total_price, s.deposit_enabled, s.deposit_percent, s.deposit_cancel_hours
    into a from appointments ap join salons s on s.id = ap.salon_id where ap.id = p_appointment;
  if not found or not coalesce(is_salon_member(a.salon_id), false) then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'client_id', a.client_id,
    'balance', case when a.client_id is null then 0 else _credit_balance(a.client_id) end,
    'enabled', a.deposit_enabled,
    'cancel_hours', a.deposit_cancel_hours,
    'suggested', round(coalesce(a.total_price, 0) * a.deposit_percent / 100.0, 2),
    'deposit', (select jsonb_build_object('id', d.id, 'amount', d.amount, 'status', d.status, 'method', d.payment_method,
                                          'cancel_hours', d.cancel_hours, 'created_at', d.created_at)
                  from appointment_deposits d
                 where d.appointment_id = p_appointment and d.status <> 'reversed'
                 order by (d.status = 'held') desc, d.created_at desc limit 1));
end $$;

create or replace function public.add_client_credit(p_client uuid, p_amount numeric, p_payment_method text, p_note text default null)
returns numeric language plpgsql security definer set search_path to 'public'
as $$
declare v_salon uuid; v_name text; v_session uuid; v_tx uuid;
begin
  select salon_id, full_name into v_salon, v_name from clients where id = p_client;
  if v_salon is null or not _can_cash(v_salon) then raise exception 'forbidden'; end if;
  perform _check_money(p_amount, p_payment_method);
  v_session := _open_cash(v_salon);
  perform _credit_lock(p_client);
  insert into cash_transactions (salon_id, session_id, type, category, amount, payment_method, description, created_by)
  values (v_salon, v_session, 'income', 'saldo', p_amount, p_payment_method, 'Saldo adicionado · ' || v_name, auth.uid())
  returning id into v_tx;
  insert into client_credit_entries (salon_id, client_id, amount, kind, payment_method, cash_tx_id, note, created_by)
  values (v_salon, p_client, p_amount, 'deposit', p_payment_method, v_tx, left(nullif(trim(p_note), ''), 200), auth.uid());
  return _credit_balance(p_client);
end $$;

create or replace function public.refund_client_credit(p_client uuid, p_amount numeric, p_payment_method text, p_note text default null)
returns numeric language plpgsql security definer set search_path to 'public'
as $$
declare v_salon uuid; v_name text; v_session uuid; v_tx uuid;
begin
  select salon_id, full_name into v_salon, v_name from clients where id = p_client;
  if v_salon is null or not _can_cash(v_salon) then raise exception 'forbidden'; end if;
  perform _check_money(p_amount, p_payment_method);
  v_session := _open_cash(v_salon);
  perform _credit_lock(p_client);
  if _credit_balance(p_client) < p_amount then raise exception 'credit_insufficient'; end if;
  insert into cash_transactions (salon_id, session_id, type, category, amount, payment_method, description, created_by)
  values (v_salon, v_session, 'expense', 'devolucao_saldo', p_amount, p_payment_method, 'Saldo devolvido · ' || v_name, auth.uid())
  returning id into v_tx;
  insert into client_credit_entries (salon_id, client_id, amount, kind, payment_method, cash_tx_id, note, created_by)
  values (v_salon, p_client, -p_amount, 'refund', p_payment_method, v_tx, left(nullif(trim(p_note), ''), 200), auth.uid());
  return _credit_balance(p_client);
end $$;

-- p_payment_method = 'saldo' paga o sinal com o saldo que a cliente já tem.
create or replace function public.register_deposit(p_appointment uuid, p_amount numeric, p_payment_method text)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare a record; v_session uuid; v_tx uuid;
begin
  select ap.salon_id, ap.client_id, ap.status, ap.total_price, ap.starts_at, c.full_name, s.deposit_cancel_hours, s.timezone
    into a from appointments ap join salons s on s.id = ap.salon_id left join clients c on c.id = ap.client_id
   where ap.id = p_appointment for update of ap;
  if not found or not _can_cash(a.salon_id) then raise exception 'forbidden'; end if;
  if a.client_id is null then raise exception 'deposit_no_client'; end if;
  if a.status not in ('pending', 'confirmed') then raise exception 'deposit_not_open'; end if;
  perform _check_money(p_amount, case when p_payment_method = 'saldo' then 'dinheiro' else p_payment_method end);
  if p_amount > coalesce(a.total_price, 0) then raise exception 'deposit_too_high'; end if;
  if exists (select 1 from appointment_deposits where appointment_id = p_appointment and status = 'held') then
    raise exception 'deposit_exists';
  end if;

  if p_payment_method = 'saldo' then
    perform _credit_lock(a.client_id);
    if _credit_balance(a.client_id) < p_amount then raise exception 'credit_insufficient'; end if;
    insert into client_credit_entries (salon_id, client_id, amount, kind, appointment_id, created_by)
    values (a.salon_id, a.client_id, -p_amount, 'signal_payment', p_appointment, auth.uid());
  else
    v_session := _open_cash(a.salon_id);
    -- Sem appointment_id de propósito: receita ligada ao agendamento significa
    -- "já cobrado" para o caixa. O elo fica em appointment_deposits.
    insert into cash_transactions (salon_id, session_id, type, category, amount, payment_method, description, created_by)
    values (a.salon_id, v_session, 'income', 'sinal', p_amount, p_payment_method,
            'Sinal · ' || a.full_name || ' · ' || to_char(a.starts_at at time zone coalesce(a.timezone, 'America/Sao_Paulo'), 'DD/MM HH24:MI'), auth.uid())
    returning id into v_tx;
  end if;
  insert into appointment_deposits (salon_id, client_id, appointment_id, amount, payment_method, cancel_hours, cash_tx_id, created_by)
  values (a.salon_id, a.client_id, p_appointment, p_amount, p_payment_method, a.deposit_cancel_hours, v_tx, auth.uid());
  return appointment_credit(p_appointment);
end $$;

create or replace function public.settle_deposit(p_deposit uuid, p_to text)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare d appointment_deposits;
begin
  select * into d from appointment_deposits where id = p_deposit;
  if not found or not (_can_cash(d.salon_id) or coalesce(has_permission(d.salon_id, 'appointments.manage'), false)) then
    raise exception 'forbidden';
  end if;
  if p_to not in ('credit', 'salon') then raise exception 'invalid_target'; end if;
  if p_to = 'credit' and d.client_id is null then raise exception 'credit_no_client'; end if;
  perform _settle_deposit(p_deposit, p_to, false);
  return case when d.appointment_id is null then null else appointment_credit(d.appointment_id) end;
end $$;

-- ── Cancelou, faltou, reabriu ou apagou o horário ───────────────────────────

create or replace function public.appointments_settle_deposit()
returns trigger language plpgsql security definer set search_path to 'public'
as $$
declare d record;
begin
  if new.status in ('cancelled', 'no_show') and old.status not in ('cancelled', 'no_show') then
    for d in select id, cancel_hours from appointment_deposits where appointment_id = new.id and status = 'held' loop
      perform _settle_deposit(d.id,
        case
          when new.status = 'no_show' then 'salon'
          -- Cancelado pela equipe: a cliente não perde. Se foi ela quem desistiu
          -- em cima da hora por telefone, a recepção troca o destino na agenda.
          when coalesce(is_salon_member(new.salon_id), false) then 'credit'
          when now() <= old.starts_at - make_interval(hours => d.cancel_hours) then 'credit'
          else 'salon'
        end, true);
    end loop;
  elsif old.status in ('cancelled', 'no_show') and new.status in ('pending', 'confirmed', 'in_progress') then
    select id into d from appointment_deposits
     where appointment_id = new.id and status in ('credited', 'forfeited') and auto_settled
     order by settled_at desc limit 1;
    if found and not exists (select 1 from appointment_deposits where appointment_id = new.id and status = 'held') then
      perform _settle_deposit(d.id, 'held', false, false);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists appointments_settle_deposit on public.appointments;
create trigger appointments_settle_deposit after update of status on public.appointments
  for each row when (old.status is distinct from new.status) execute function public.appointments_settle_deposit();

-- Apagar o horário não pode sumir com o dinheiro da cliente.
create or replace function public.appointments_deposit_to_credit()
returns trigger language plpgsql security definer set search_path to 'public'
as $$
declare d record;
begin
  if exists (select 1 from salons where id = old.salon_id and not coalesce(is_demo, false)) then
    for d in select id from appointment_deposits where appointment_id = old.id and status = 'held' loop
      perform _settle_deposit(d.id, 'credit', false);
    end loop;
  end if;
  return old;
end $$;
drop trigger if exists appointments_deposit_to_credit on public.appointments;
create trigger appointments_deposit_to_credit before delete on public.appointments
  for each row execute function public.appointments_deposit_to_credit();

create or replace function public.clients_keep_credit()
returns trigger language plpgsql security definer set search_path to 'public'
as $$
begin
  if exists (select 1 from salons where id = old.salon_id and not coalesce(is_demo, false))
     and (_credit_balance(old.id) > 0
          or exists (select 1 from appointment_deposits where client_id = old.id and status = 'held')) then
    raise exception 'client_has_credit';
  end if;
  return old;
end $$;
drop trigger if exists clients_keep_credit on public.clients;
create trigger clients_keep_credit before delete on public.clients
  for each row execute function public.clients_keep_credit();

-- ── Link público ────────────────────────────────────────────────────────────

create or replace function public.public_deposit_rule(p_salon uuid)
returns jsonb language sql stable security definer set search_path to 'public'
as $$ select jsonb_build_object('percent', deposit_percent, 'cancel_hours', deposit_cancel_hours)
        from salons where id = p_salon and is_active and deposit_enabled $$;

-- Sinais dos horários que a pessoa já enxerga (mesma regra de
-- public_my_appointments). O saldo, só para quem entrou na conta: a chave do
-- aparelho prova quem marcou, não que o telefone digitado é dela.
create or replace function public.public_my_credit(p_salon uuid, p_phone text default null)
returns jsonb language sql stable security definer set search_path to 'public'
as $$
  select jsonb_build_object(
    'balance', coalesce((select sum(e.amount) from client_credit_entries e join clients c on c.id = e.client_id
                          where c.salon_id = p_salon and auth.uid() is not null and c.profile_id = auth.uid()), 0),
    'deposits', coalesce((
      select jsonb_agg(jsonb_build_object('appointment_id', a.id, 'amount', d.amount, 'cancel_hours', d.cancel_hours))
        from appointment_deposits d join appointments a on a.id = d.appointment_id join clients c on c.id = a.client_id
       where a.salon_id = p_salon and d.status = 'held'
         and ((auth.uid() is not null and c.profile_id = auth.uid())
              or (device_token_hash(p_phone) is not null and a.device_token_hash = device_token_hash(p_phone)))), '[]'::jsonb))
$$;

-- ── Cobrança, estorno e relatório ───────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.charge_appointment(p_appointment uuid, p_payment_method text DEFAULT NULL::text, p_discount numeric DEFAULT 0, p_splits jsonb DEFAULT NULL::jsonb, p_reward uuid DEFAULT NULL::uuid, p_credit numeric DEFAULT 0, p_change numeric DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_salon uuid;
  v_member uuid;
  v_client_id uuid;
  v_total numeric;
  v_status appointment_status;
  v_session uuid;
  v_comm_total numeric := 0;
  v_client text;
  v_cash_recorded boolean := false;
  v_warnings text[] := '{}';
  r record;
  v_newqty numeric;
  v_pname text;
  v_disc numeric := greatest(0, coalesce(p_discount, 0));
  v_net numeric;
  v_desc text;
  v_split jsonb;
  v_pay_method text;
  v_reward client_rewards;
  v_reward_disc numeric := 0;
  v_credit numeric := coalesce(p_credit, 0);
  v_change numeric := coalesce(p_change, 0);
  v_dep appointment_deposits;
  v_dep_used numeric := 0;
  v_due numeric;
  v_split_sum numeric;
  v_tx uuid;
begin
  select a.salon_id, a.member_id, a.total_price, a.status, c.full_name, a.client_id
    into v_salon, v_member, v_total, v_status, v_client, v_client_id
  from appointments a
  left join clients c on c.id = a.client_id
  where a.id = p_appointment
  for update of a;

  if v_salon is null then raise exception 'appointment_not_found'; end if;
  if not is_salon_member(v_salon) then raise exception 'forbidden'; end if;

  if exists (select 1 from cash_transactions where appointment_id = p_appointment and type = 'income') then
    raise exception 'already_finalized';
  end if;

  if p_reward is not null then
    select * into v_reward from client_rewards where id = p_reward for update;
    if not found or v_reward.salon_id <> v_salon or v_reward.client_id is distinct from v_client_id then
      raise exception 'reward_invalid';
    end if;
    if v_reward.used_at is not null then raise exception 'reward_used'; end if;
    if v_reward.expires_at <= now() then raise exception 'reward_expired'; end if;

    v_reward_disc := case v_reward.type
      when 'percent' then round(coalesce(v_total, 0) * v_reward.value / 100.0, 2)
      when 'amount'  then v_reward.value
      when 'service' then (
        select asv.price from appointment_services asv
        where asv.appointment_id = p_appointment and asv.service_id = v_reward.service_id
        order by asv.price desc limit 1)
    end;
    if v_reward_disc is null then raise exception 'reward_service_missing'; end if;
  end if;

  v_reward_disc := least(v_reward_disc, coalesce(v_total, 0));
  v_disc := round(least(v_disc + v_reward_disc, coalesce(v_total, 0)), 2);
  v_net  := coalesce(v_total, 0) - v_disc;

  -- Quanto já está pago (sinal), quanto sai do saldo e quanto falta receber.
  if v_credit < 0 or v_change < 0 or v_credit <> round(v_credit, 2) or v_change <> round(v_change, 2) or v_change > 99999 then
    raise exception 'invalid_amount';
  end if;
  select * into v_dep from appointment_deposits
   where appointment_id = p_appointment and status = 'held' for update;
  v_dep_used := least(coalesce(v_dep.amount, 0), v_net);
  v_due := v_net - v_dep_used;
  if v_credit > v_due then raise exception 'credit_exceeds'; end if;
  v_due := v_due - v_credit;

  if v_credit > 0 or v_change > 0 or v_dep.id is not null then
    if v_client_id is null then raise exception 'credit_no_client'; end if;
    if v_net > 0 or v_change > 0 then v_session := _open_cash(v_salon); end if;
    if p_splits is not null and jsonb_array_length(p_splits) > 0 then
      select coalesce(sum((x->>'amount')::numeric), 0) into v_split_sum from jsonb_array_elements(p_splits) x;
      if abs(v_split_sum - v_due) >= 0.01 then raise exception 'split_mismatch'; end if;
    elsif v_due > 0 and p_payment_method is null then
      raise exception 'invalid_method';
    end if;
    if v_change > 0 and (v_due <= 0 or p_payment_method is distinct from 'dinheiro' or jsonb_array_length(coalesce(p_splits, '[]'::jsonb)) > 0) then
      raise exception 'change_only_cash';
    end if;
    perform _credit_lock(coalesce(v_dep.client_id, v_client_id));
    perform _credit_lock(v_client_id);
    if v_credit > 0 then
      if _credit_balance(v_client_id) < v_credit then raise exception 'credit_insufficient'; end if;
      insert into client_credit_entries (salon_id, client_id, amount, kind, appointment_id, created_by)
      values (v_salon, v_client_id, -v_credit, 'use', p_appointment, auth.uid());
    end if;
  end if;

  if p_reward is not null then
    update client_rewards
       set used_at = now(), used_appointment_id = p_appointment, discount_amount = v_reward_disc
     where id = p_reward;
  end if;

  update appointment_services asv set
    commission_percent = eff.pct,
    commission_amount  = round(asv.price * eff.pct / 100.0, 2)
  from (
    select x.id,
      case when d.employment_type = 'chair_rent' then 0
           else coalesce(ps.commission_percent, s.commission_percent, m.commission_percent, 0) end as pct
    from appointment_services x
    left join professional_services ps on ps.member_id = v_member and ps.service_id = x.service_id
    left join services s on s.id = x.service_id
    left join salon_members m on m.id = v_member
    left join salon_member_details d on d.member_id = v_member
    where x.appointment_id = p_appointment
  ) eff
  where asv.id = eff.id;

  select coalesce(sum(commission_amount), 0) into v_comm_total
  from appointment_services where appointment_id = p_appointment;

  if v_status is distinct from 'completed' then
    for r in
      select sp.product_id, sum(sp.quantity) as qty
      from appointment_services asv
      join service_products sp on sp.service_id = asv.service_id and sp.salon_id = v_salon
      where asv.appointment_id = p_appointment
      group by sp.product_id
    loop
      update products set quantity = quantity - r.qty
       where id = r.product_id
       returning quantity, name into v_newqty, v_pname;
      insert into stock_movements (salon_id, product_id, type, quantity, reason, appointment_id, created_by)
      values (v_salon, r.product_id, 'out', r.qty, 'Atendimento', p_appointment, auth.uid());
      if v_newqty < 0 then
        v_warnings := array_append(v_warnings, v_pname);
      end if;
    end loop;
  end if;

  if p_splits is not null and jsonb_array_length(p_splits) > 1 then
    v_pay_method := 'split';
  elsif v_due <= 0 and v_net > 0 then
    v_pay_method := case when v_credit > 0 and v_dep_used > 0 then 'split' when v_credit > 0 then 'saldo' else 'sinal' end;
  elsif v_credit > 0 or v_dep_used > 0 then
    v_pay_method := 'split';
  elsif p_splits is not null and jsonb_array_length(p_splits) = 1 then
    v_pay_method := p_splits->0->>'method';
  else
    v_pay_method := p_payment_method;
  end if;

  update appointments
     set status = 'completed',
         payment_method = coalesce(v_pay_method, payment_method),
         updated_at = now()
   where id = p_appointment;

  select id into v_session from cash_sessions
   where salon_id = v_salon and closed_at is null
   order by opened_at desc limit 1;

  v_desc := 'Atendimento' || coalesce(' · ' || v_client, '')
            || case when v_disc > 0 then ' (desc. ' || trim(to_char(v_disc, 'FM999990.00'))
                      || case when v_reward_disc > 0 then ', recompensa' else '' end || ')'
                    else '' end;

  if v_session is not null and v_net > 0 then

    if v_dep_used > 0 then
      insert into cash_transactions
        (salon_id, session_id, type, category, amount, payment_method, appointment_id, member_id, description, created_by)
      values
        (v_salon, v_session, 'income', 'atendimento', v_dep_used, 'sinal', p_appointment, v_member, v_desc, auth.uid());
    end if;
    if v_credit > 0 then
      insert into cash_transactions
        (salon_id, session_id, type, category, amount, payment_method, appointment_id, member_id, description, created_by)
      values
        (v_salon, v_session, 'income', 'atendimento', v_credit, 'saldo', p_appointment, v_member, v_desc, auth.uid());
    end if;

    if v_due <= 0 then
      null;
    elsif p_splits is not null and jsonb_array_length(p_splits) > 0 then
      for v_split in select * from jsonb_array_elements(p_splits)
      loop
        insert into cash_transactions
          (salon_id, session_id, type, category, amount, payment_method, appointment_id, member_id, description, created_by)
        values
          (v_salon, v_session, 'income', 'atendimento',
           (v_split->>'amount')::numeric,
           v_split->>'method',
           p_appointment, v_member, v_desc, auth.uid());
      end loop;
    else
      insert into cash_transactions
        (salon_id, session_id, type, category, amount, payment_method, appointment_id, member_id, description, created_by)
      values
        (v_salon, v_session, 'income', 'atendimento', v_due, p_payment_method, p_appointment, v_member, v_desc, auth.uid());
    end if;

    v_cash_recorded := true;
  end if;

  if v_change > 0 then
    -- O troco fica na gaveta: é dinheiro que entrou, mas ainda não é venda.
    insert into cash_transactions (salon_id, session_id, type, category, amount, payment_method, description, created_by)
    values (v_salon, v_session, 'income', 'saldo', v_change, 'dinheiro', 'Troco guardado como saldo · ' || coalesce(v_client, ''), auth.uid())
    returning id into v_tx;
    insert into client_credit_entries (salon_id, client_id, amount, kind, payment_method, appointment_id, cash_tx_id, created_by)
    values (v_salon, v_client_id, v_change, 'change', 'dinheiro', p_appointment, v_tx, auth.uid());
  end if;

  if v_dep.id is not null then
    update appointment_deposits set status = 'used', auto_settled = false, settled_at = now() where id = v_dep.id;
    -- Sinal maior que a conta: a sobra é da cliente.
    if v_dep.amount > v_dep_used then
      insert into client_credit_entries (salon_id, client_id, amount, kind, appointment_id, created_by)
      values (v_salon, v_dep.client_id, v_dep.amount - v_dep_used, 'signal_excess', p_appointment, auth.uid());
    end if;
  end if;

  return jsonb_build_object(
    'deposit_used', v_dep_used,
    'credit_used', v_credit,
    'change_saved', v_change,
    'cash_recorded', v_cash_recorded,
    'commission_total', v_comm_total,
    'amount', v_net,
    'discount', v_disc,
    'reward_discount', v_reward_disc,
    'stock_warnings', to_jsonb(v_warnings)
  );
end; $function$;

-- Nome antigo, para abas abertas antes da atualização (mesma cobrança, sem saldo).
create or replace function public.finalize_appointment(
  p_appointment uuid, p_payment_method text default null, p_discount numeric default 0, p_splits jsonb default null, p_reward uuid default null)
returns jsonb language sql security definer set search_path to 'public'
as $$ select charge_appointment(p_appointment, p_payment_method, p_discount, p_splits, p_reward) $$;

CREATE OR REPLACE FUNCTION public.reverse_cash_transaction(p_tx uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_salon uuid;
  v_session uuid;
  v_appt uuid;
  v_type cash_tx_type;
  v_closed timestamptz;
  v_dep appointment_deposits;
  v_ent record;
  v_txs uuid[];
begin
  select t.salon_id, t.session_id, t.appointment_id, t.type
    into v_salon, v_session, v_appt, v_type
  from cash_transactions t
  where t.id = p_tx;

  if v_salon is null then raise exception 'tx_not_found'; end if;
  if not is_salon_member(v_salon) then raise exception 'forbidden'; end if;

  select closed_at into v_closed from cash_sessions where id = v_session;
  if v_closed is not null then raise exception 'session_closed'; end if;

  if v_appt is not null and v_type = 'income' then
    -- Desfaz o que a cobrança fez no saldo (usou, guardou troco, sobrou do sinal).
    for v_ent in
      select client_id, sum(amount) as total from client_credit_entries
       where appointment_id = v_appt and kind in ('use', 'change', 'signal_excess', 'charge_reversal')
       group by client_id having sum(amount) <> 0
    loop
      perform _credit_lock(v_ent.client_id);
      if v_ent.total > 0 and _credit_balance(v_ent.client_id) < v_ent.total then raise exception 'credit_spent'; end if;
      insert into client_credit_entries (salon_id, client_id, amount, kind, appointment_id, created_by)
      values (v_salon, v_ent.client_id, -v_ent.total, 'charge_reversal', v_appt, auth.uid());
    end loop;
    select array_agg(cash_tx_id) into v_txs from client_credit_entries
     where appointment_id = v_appt and kind = 'change' and cash_tx_id is not null;
    if exists (select 1 from cash_transactions t join cash_sessions s on s.id = t.session_id
                where t.id = any(v_txs) and s.closed_at is not null) then
      raise exception 'session_closed';
    end if;
    delete from cash_transactions where id = any(v_txs);
    update appointment_deposits set status = 'held', settled_at = null
     where id = (select id from appointment_deposits where appointment_id = v_appt and status = 'used' order by settled_at desc limit 1);

    delete from cash_transactions where appointment_id = v_appt and type = 'income';
    update appointments set payment_method = null, updated_at = now() where id = v_appt;
    update client_rewards
       set used_at = null, used_appointment_id = null, discount_amount = null
     where used_appointment_id = v_appt;
  else
    select * into v_dep from appointment_deposits where cash_tx_id = p_tx for update;
    if found then
      if v_dep.status <> 'held' then raise exception 'deposit_settled'; end if;
      update appointment_deposits set status = 'reversed', settled_at = now() where id = v_dep.id;
    end if;
    select * into v_ent from client_credit_entries where cash_tx_id = p_tx limit 1;
    if found then
      perform _credit_lock(v_ent.client_id);
      if v_ent.amount > 0 and _credit_balance(v_ent.client_id) < v_ent.amount then raise exception 'credit_spent'; end if;
      insert into client_credit_entries (salon_id, client_id, amount, kind, payment_method, appointment_id, created_by)
      values (v_salon, v_ent.client_id, -v_ent.amount,
              case when v_ent.kind = 'change' then 'charge_reversal' else 'reversal' end,
              v_ent.payment_method, v_ent.appointment_id, auth.uid());
    end if;
    delete from cash_transactions where id = p_tx;
  end if;

  return jsonb_build_object('reversed', true, 'appointment', v_appt);
end; $function$;

CREATE OR REPLACE FUNCTION public.report_overview(p_salon uuid, p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_faturamento numeric := 0;
  v_atendimentos int := 0;
  v_despesas numeric := 0;
  v_sinais numeric := 0;
  v_by_payment jsonb;
  v_daily jsonb;
  v_services jsonb;
  v_pros jsonb;
begin
  if not (has_permission(p_salon, 'reports.view')
          or coalesce((select owner_id from salons where id = p_salon) = auth.uid(), false)) then
    raise exception 'forbidden';
  end if;

  select coalesce(sum(total_price), 0), count(*)
    into v_faturamento, v_atendimentos
  from appointments
  where salon_id = p_salon and status = 'completed'
    and starts_at >= p_from and starts_at <= p_to;

  select coalesce(sum(amount), 0) into v_despesas
  from cash_transactions
  where salon_id = p_salon and type = 'expense'
    -- Devolver saldo é devolver dinheiro da cliente, não uma despesa.
    and category is distinct from 'devolucao_saldo'
    and created_at >= p_from and created_at <= p_to;

  select coalesce(sum(amount), 0) into v_sinais
  from appointment_deposits
  where salon_id = p_salon and status = 'forfeited'
    and settled_at >= p_from and settled_at <= p_to;

  select coalesce(jsonb_agg(jsonb_build_object('method', method, 'total', total) order by total desc), '[]'::jsonb)
    into v_by_payment
  from (
    select coalesce(nullif(payment_method, ''), 'Não informado') as method, sum(total_price) as total
    from appointments
    where salon_id = p_salon and status = 'completed'
      and starts_at >= p_from and starts_at <= p_to
    group by 1
  ) q;

  select coalesce(jsonb_agg(jsonb_build_object('day', day, 'total', total) order by day), '[]'::jsonb)
    into v_daily
  from (
    select (starts_at at time zone 'America/Sao_Paulo')::date as day, sum(total_price) as total
    from appointments
    where salon_id = p_salon and status = 'completed'
      and starts_at >= p_from and starts_at <= p_to
    group by 1
  ) q;

  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'qty', qty, 'total', total) order by total desc), '[]'::jsonb)
    into v_services
  from (
    select asv.name, count(*) as qty, sum(asv.price) as total
    from appointment_services asv
    join appointments a on a.id = asv.appointment_id
    where asv.salon_id = p_salon and a.status = 'completed'
      and a.starts_at >= p_from and a.starts_at <= p_to
    group by asv.name
  ) q;

  select coalesce(jsonb_agg(jsonb_build_object(
           'name', name, 'qty', qty, 'revenue', revenue, 'commission', commission
         ) order by revenue desc), '[]'::jsonb)
    into v_pros
  from (
    select
      coalesce(m.display_name, pr.full_name, 'Profissional') as name,
      (select count(*) from appointments a
        where a.salon_id = p_salon and a.status = 'completed' and a.member_id = m.id
          and a.starts_at >= p_from and a.starts_at <= p_to) as qty,
      (select coalesce(sum(a.total_price), 0) from appointments a
        where a.salon_id = p_salon and a.status = 'completed' and a.member_id = m.id
          and a.starts_at >= p_from and a.starts_at <= p_to) as revenue,
      (select coalesce(sum(asv.commission_amount), 0)
        from appointment_services asv
        join appointments a on a.id = asv.appointment_id
        where asv.salon_id = p_salon and a.status = 'completed' and a.member_id = m.id
          and a.starts_at >= p_from and a.starts_at <= p_to) as commission
    from salon_members m
    left join profiles pr on pr.id = m.profile_id
    where m.salon_id = p_salon and m.is_active
  ) q
  where q.qty > 0;

  return jsonb_build_object(
    'faturamento', v_faturamento,
    'atendimentos', v_atendimentos,
    'despesas', v_despesas,
    -- Sinal de quem faltou: receita, mas não de atendimento. Vai à parte.
    'sinais_retidos', v_sinais,
    'liquido', v_faturamento + v_sinais - v_despesas,
    'ticket_medio', case when v_atendimentos > 0 then round(v_faturamento / v_atendimentos, 2) else 0 end,
    'by_payment', v_by_payment,
    'daily', v_daily,
    'services', coalesce(v_services, '[]'::jsonb),
    'professionals', coalesce(v_pros, '[]'::jsonb)
  );
end;
$function$;

-- ── Quem pode chamar ────────────────────────────────────────────────────────
do $$
declare f text;
begin
  foreach f in array array[
    '_credit_balance(uuid)', '_credit_lock(uuid)', '_can_cash(uuid)', '_open_cash(uuid)', '_check_money(numeric, text)',
    '_settle_deposit(uuid, text, boolean, boolean)', 'appointments_settle_deposit()', 'appointments_deposit_to_credit()', 'clients_keep_credit()'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'client_credit(uuid)', 'appointment_credit(uuid)', 'add_client_credit(uuid, numeric, text, text)',
    'refund_client_credit(uuid, numeric, text, text)', 'register_deposit(uuid, numeric, text)', 'settle_deposit(uuid, text)',
    'charge_appointment(uuid, text, numeric, jsonb, uuid, numeric, numeric)',
    'finalize_appointment(uuid, text, numeric, jsonb, uuid)', 'report_overview(uuid, timestamptz, timestamptz)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;
revoke all on function public.public_deposit_rule(uuid), public.public_my_credit(uuid, text) from public;
grant execute on function public.public_deposit_rule(uuid), public.public_my_credit(uuid, text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
