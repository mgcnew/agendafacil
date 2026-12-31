-- Clube de assinatura e uso de pacote na cobrança do atendimento.
--
-- Cobertura: `_coverage` decide, serviço por serviço, o que o Clube ou um
-- pacote paga. A tela mostra o resultado e a cobrança aplica o MESMO cálculo;
-- se mudou no meio do caminho (alguém usou o último corte), recusa.
--
-- Pacote: antes o uso era baixado à mão, fora do atendimento. Quem também
-- finalizava pela agenda gerava comissão em dobro e podia cobrar de novo.
-- Agora a baixa sai junto; a comissão fica só na linha do serviço.
--
-- `appointments.total_price` continua sendo o preço cheio. O que foi coberto
-- fica em `covered_amount`, e os relatórios somam a diferença: a mensalidade e
-- o pacote já entraram como receita no dia em que foram pagos.

alter table public.salons add column if not exists club_enabled boolean not null default false;
alter table public.appointments add column if not exists covered_amount numeric(10,2) not null default 0;
alter table public.appointment_services add column if not exists covered_by text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'appointment_services_covered_by_check') then
    alter table public.appointment_services add constraint appointment_services_covered_by_check
      check (covered_by in ('club', 'package'));
  end if;
end $$;

-- ── Tabelas ─────────────────────────────────────────────────────────────────

create table if not exists public.club_plans (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  price numeric(10,2) not null check (price > 0),
  -- 0 = domingo … 6 = sábado, como o extract(dow)
  weekdays int[] not null check (cardinality(weekdays) > 0 and weekdays <@ array[0,1,2,3,4,5,6]),
  cancel_hours int not null default 2 check (cancel_hours between 0 and 168),
  min_interval_days int not null default 0 check (min_interval_days between 0 and 31),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.club_plan_items (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  plan_id uuid not null references public.club_plans(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete cascade,
  total int check (total > 0),                    -- nulo = ilimitado
  commission numeric(10,2) not null check (commission >= 0),
  unique (plan_id, service_id)
);
create table if not exists public.club_subscriptions (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  plan_id uuid not null references public.club_plans(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'cancelled')),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz
);
create unique index if not exists club_one_active on public.club_subscriptions (client_id) where status = 'active';
create index if not exists club_subscriptions_salon_idx on public.club_subscriptions (salon_id);
-- Um mês pago. Guarda cópia das regras: mudar o plano só vale na renovação.
create table if not exists public.club_cycles (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  subscription_id uuid not null references public.club_subscriptions(id) on delete cascade,
  plan_name text not null,
  price numeric(10,2) not null,
  weekdays int[] not null,
  cancel_hours int not null,
  min_interval_days int not null,
  starts_on date not null,
  renews_on date not null,                        -- primeiro dia SEM benefício
  anchor_day int not null,
  payment_method text not null,
  cash_tx_id uuid references public.cash_transactions(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  paid_at timestamptz not null default now(),
  check (renews_on > starts_on),
  unique (subscription_id, starts_on)
);
create index if not exists club_cycles_salon_idx on public.club_cycles (salon_id, paid_at);
create table if not exists public.club_cycle_items (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  cycle_id uuid not null references public.club_cycles(id) on delete cascade,
  service_id uuid references public.services(id) on delete set null,
  name text not null,
  total int,
  commission numeric(10,2) not null
);
create index if not exists club_cycle_items_cycle_idx on public.club_cycle_items (cycle_id);
create table if not exists public.club_usages (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  cycle_item_id uuid not null references public.club_cycle_items(id) on delete cascade,
  appointment_id uuid references public.appointments(id) on delete set null,
  appointment_service_id uuid references public.appointment_services(id) on delete set null,
  reason text not null check (reason in ('service', 'no_show', 'late_cancel')),
  used_on date not null,
  created_at timestamptz not null default now(),
  reverted_at timestamptz,
  reverted_by uuid references public.profiles(id) on delete set null
);
create unique index if not exists club_usages_once on public.club_usages (appointment_service_id)
  where reverted_at is null and appointment_service_id is not null;
create index if not exists club_usages_item_idx on public.club_usages (cycle_item_id);
create index if not exists club_usages_appt_idx on public.club_usages (appointment_id);
-- Link de ativação (vale 7 dias, um aparelho). Só os códigos embaralhados.
create table if not exists public.club_devices (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  subscription_id uuid not null references public.club_subscriptions(id) on delete cascade,
  invite_hash text not null unique,
  expires_at timestamptz not null,
  device_token_hash text,
  activated_at timestamptz
);
create index if not exists club_devices_token_idx on public.club_devices (salon_id, device_token_hash);

do $$
declare t text;
begin
  foreach t in array array['club_plans','club_plan_items','club_subscriptions','club_cycles','club_cycle_items','club_usages','club_devices'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    -- Leitura pela API só do que a tela lista; aparelhos, ninguém lê.
    if t <> 'club_devices' then
      execute format('grant select on public.%I to authenticated', t);
      execute format('drop policy if exists %I on public.%I', t || '_select', t);
      execute format('create policy %I on public.%I for select to authenticated using (has_permission(salon_id, ''club.view''))', t || '_select', t);
    end if;
  end loop;
end $$;

insert into public.permissions (key, label, category) values
  ('club.view',   'Ver planos e assinantes do Clube',           'Clube'),
  ('club.manage', 'Vender, renovar e mudar planos do Clube',    'Clube')
on conflict (key) do nothing;
insert into public.role_permissions (role, permission_key, allowed) values
  ('manager', 'club.view', true),  ('receptionist', 'club.view', true),  ('professional', 'club.view', false),
  ('manager', 'club.manage', true), ('receptionist', 'club.manage', true), ('professional', 'club.manage', false)
on conflict (role, permission_key) do nothing;

-- ── Peças internas ──────────────────────────────────────────────────────────

create or replace function public._hoje_br() returns date
language sql stable set search_path to 'public'
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- Mesmo dia no mês seguinte; dia 31 vira o último dia e volta a ser 31 depois.
create or replace function public._club_next(p_start date, p_anchor int) returns date
language sql immutable set search_path to 'public'
as $$
  select m + least(p_anchor, extract(day from (m + interval '1 month - 1 day'))::int) - 1
  from (select (date_trunc('month', p_start) + interval '1 month')::date as m) x
$$;

create or replace function public._club_guard(p_salon uuid, p_perm text) returns void
language plpgsql stable security definer set search_path to 'public'
as $$ begin
  if not coalesce(has_permission(p_salon, p_perm), false) then raise exception 'forbidden'; end if;
  if not exists (select 1 from salons where id = p_salon and club_enabled) then raise exception 'club_disabled'; end if;
end $$;

create or replace function public._club_used(p_item uuid) returns int
language sql stable security definer set search_path to 'public'
as $$ select count(*)::int from club_usages where cycle_item_id = p_item and reverted_at is null $$;

-- Duas pessoas finalizando a mesma cliente ao mesmo tempo entram em fila.
create or replace function public._coverage_lock(p_client uuid) returns void
language plpgsql security definer set search_path to 'public'
as $$ begin perform 1 from clients where id = p_client for no key update; end $$;

-- Uma linha por serviço do atendimento (e por serviço extra ainda não gravado),
-- com quem paga ("club"/"package") ou o motivo de o Clube não pagar.
create or replace function public._coverage(p_appointment uuid, p_extra uuid[] default '{}')
returns table (line_id uuid, service_id uuid, name text, price numeric, source text, item_id uuid, commission numeric, reason text)
language plpgsql stable security definer set search_path to 'public'
as $$
#variable_conflict use_column
declare
  a appointments;
  l record;
  v_day date;
  v_chair boolean := false;
  v_sub uuid;
  v_plan uuid;
  v_cyc club_cycles;
  v_item club_cycle_items;
  v_taken jsonb := '{}';
  v_pct numeric;
  v_pkg record;
begin
  select * into a from appointments where id = p_appointment;
  if a.client_id is not null then
    v_day := (a.starts_at at time zone 'America/Sao_Paulo')::date;
    select coalesce(d.employment_type = 'chair_rent', false) into v_chair
      from salon_members m left join salon_member_details d on d.member_id = m.id where m.id = a.member_id;
    v_chair := coalesce(v_chair, false);
    select c.* into v_cyc from club_cycles c join club_subscriptions s on s.id = c.subscription_id
     where s.client_id = a.client_id and v_day >= c.starts_on and v_day < c.renews_on
     order by c.starts_on desc limit 1;
    if v_cyc.id is not null then v_sub := v_cyc.subscription_id;
    else select s.id, s.plan_id into v_sub, v_plan from club_subscriptions s where s.client_id = a.client_id and s.status = 'active';
    end if;
  end if;

  for l in
    select x.id, x.service_id, x.name, coalesce(x.price, 0) as price
      from appointment_services x where x.appointment_id = p_appointment
    union all
    select null, s.id, s.name, coalesce(s.price, 0)
      from unnest(p_extra) e(id) join services s on s.id = e.id and s.salon_id = a.salon_id
    order by 4 desc, 2, 1 nulls last
  loop
    line_id := l.id; service_id := l.service_id; name := l.name; price := l.price;
    source := null; item_id := null; commission := null; reason := null;

    if v_cyc.id is not null then
      select * into v_item from club_cycle_items i where i.cycle_id = v_cyc.id and i.service_id = l.service_id limit 1;
      if not found then reason := 'not_in_plan';
      elsif v_chair then reason := 'chair_rent';
      elsif not extract(dow from v_day)::int = any(v_cyc.weekdays) then reason := 'weekday';
      elsif v_item.total is not null
        -- o uso deste mesmo horário (falta marcada antes de a cliente chegar) não conta contra ele
        and (select count(*) from club_usages u where u.cycle_item_id = v_item.id and u.reverted_at is null and u.appointment_id is distinct from p_appointment)
            + coalesce((v_taken ->> v_item.id::text)::int, 0) >= v_item.total then reason := 'limit';
      elsif v_item.total is null and v_taken ? v_item.id::text then reason := 'limit';
      elsif v_cyc.min_interval_days > 0 and exists (
        select 1 from club_usages u join club_cycle_items i on i.id = u.cycle_item_id join club_cycles c on c.id = i.cycle_id
         where c.subscription_id = v_sub and i.service_id = l.service_id and u.reverted_at is null
           and u.appointment_id is distinct from p_appointment and abs(u.used_on - v_day) < v_cyc.min_interval_days) then reason := 'interval';
      -- Ilimitado: um horário aberto por vez. Conta o que já estava marcado
      -- quando este foi criado, senão a ordem de finalizar mudaria o resultado.
      elsif v_item.total is null and exists (
        select 1 from appointments o join appointment_services os on os.appointment_id = o.id and os.service_id = l.service_id
         where o.client_id = a.client_id and o.id <> a.id and o.status not in ('cancelled', 'no_show')
           and o.created_at < a.created_at and o.starts_at > a.created_at
           and extract(dow from (o.starts_at at time zone 'America/Sao_Paulo'))::int = any(v_cyc.weekdays)) then reason := 'open';
      else
        source := 'club'; item_id := v_item.id; commission := v_item.commission;
      end if;
    elsif v_sub is not null and exists (select 1 from club_plan_items i where i.plan_id = v_plan and i.service_id = l.service_id) then
      reason := 'late';
    end if;

    if source is null and a.client_id is not null then
      select i.id, i.unit_price into v_pkg
        from client_package_items i join client_packages p on p.id = i.client_package_id
       where p.client_id = a.client_id and p.salon_id = a.salon_id and p.status = 'active' and i.service_id = l.service_id
         and (p.expires_at at time zone 'America/Sao_Paulo')::date >= least(v_day, _hoje_br())
         and i.used + coalesce((v_taken ->> i.id::text)::int, 0) < i.total
       order by p.expires_at, p.purchased_at, i.id limit 1;
      if found then
        select case when v_chair then 0 else coalesce(ps.commission_percent, s.commission_percent, m.commission_percent, 0) end into v_pct
          from salon_members m
          left join professional_services ps on ps.member_id = m.id and ps.service_id = l.service_id
          left join services s on s.id = l.service_id
         where m.id = a.member_id;
        source := 'package'; item_id := v_pkg.id;
        commission := round(coalesce(v_pkg.unit_price, 0) * coalesce(v_pct, 0) / 100.0, 2);
      end if;
    end if;

    if item_id is not null then
      v_taken := v_taken || jsonb_build_object(item_id::text, coalesce((v_taken ->> item_id::text)::int, 0) + 1);
    end if;
    return next;
  end loop;
end $$;

create or replace function public._coverage_json(p_appointment uuid, p_extra uuid[] default '{}')
returns jsonb language sql stable security definer set search_path to 'public'
as $$
  with l as (select * from _coverage(p_appointment, p_extra)),
  det as (
    select l.*,
      case l.source when 'club' then (select c.plan_name from club_cycle_items i join club_cycles c on c.id = i.cycle_id where i.id = l.item_id)
                    when 'package' then (select p.name from client_package_items i join client_packages p on p.id = i.client_package_id where i.id = l.item_id) end as plan,
      case l.source when 'club' then _club_used(l.item_id)
                    when 'package' then (select used from client_package_items where id = l.item_id) end as used,
      case l.source when 'club' then (select total from club_cycle_items where id = l.item_id)
                    when 'package' then (select total from client_package_items where id = l.item_id) end as total
    from l)
  select jsonb_build_object(
    'id', p_appointment,
    'covered', coalesce(sum(price) filter (where source is not null), 0),
    'lines', coalesce(jsonb_agg(jsonb_build_object('line_id', line_id, 'service_id', service_id, 'name', name, 'price', price,
      'source', source, 'reason', reason, 'plan', plan, 'used', used, 'total', total)), '[]'::jsonb))
  from det
$$;

create or replace function public._coverage_apply(p_appointment uuid, p_covered numeric)
returns numeric language plpgsql security definer set search_path to 'public'
as $$
declare
  a appointments;
  r record;
  v_sum numeric := 0;
begin
  select * into a from appointments where id = p_appointment;
  if exists (select 1 from appointment_services where appointment_id = p_appointment and covered_by is not null) then
    raise exception 'already_finalized';
  end if;
  perform _coverage_lock(a.client_id);
  -- Estava como falta e a cliente apareceu: o uso da falta sai antes de contar.
  update club_usages set reverted_at = now(), reverted_by = auth.uid()
   where appointment_id = p_appointment and reason <> 'service' and reverted_at is null;

  for r in select * from _coverage(p_appointment) where source is not null loop
    v_sum := v_sum + r.price;
    update appointment_services
       set covered_by = r.source, commission_amount = r.commission,
           commission_percent = case when r.price > 0 then least(100, round(r.commission / r.price * 100, 2)) else 0 end
     where id = r.line_id;
    if r.source = 'club' then
      insert into club_usages (salon_id, cycle_item_id, appointment_id, appointment_service_id, reason, used_on)
      values (a.salon_id, r.item_id, p_appointment, r.line_id, 'service', (a.starts_at at time zone 'America/Sao_Paulo')::date);
    else
      -- Se alguém baixou à mão neste instante, a última unidade não sai duas vezes.
      update client_package_items set used = used + 1 where id = r.item_id and used < total;
      if not found then raise exception 'coverage_changed'; end if;
      -- A comissão está na linha do serviço; aqui seria contada em dobro.
      insert into package_redemptions (salon_id, client_package_id, item_id, appointment_id, member_id, commission_amount, created_by)
      select a.salon_id, i.client_package_id, i.id, p_appointment, a.member_id, 0, auth.uid()
        from client_package_items i where i.id = r.item_id;
      update client_packages p set status = 'completed'
       where p.id = (select client_package_id from client_package_items where id = r.item_id)
         and not exists (select 1 from client_package_items i where i.client_package_id = p.id and i.used < i.total);
    end if;
  end loop;
  if v_sum <> p_covered then raise exception 'coverage_changed'; end if;
  update appointments set covered_amount = v_sum where id = p_appointment;
  return v_sum;
end $$;

create or replace function public._coverage_undo(p_appointment uuid)
returns void language plpgsql security definer set search_path to 'public'
as $$
declare r record;
begin
  perform _coverage_lock((select client_id from appointments where id = p_appointment));
  update club_usages set reverted_at = now(), reverted_by = auth.uid()
   where appointment_id = p_appointment and reason = 'service' and reverted_at is null;
  for r in delete from package_redemptions where appointment_id = p_appointment returning item_id, client_package_id loop
    update client_package_items set used = greatest(0, used - 1) where id = r.item_id;
    update client_packages set status = 'active' where id = r.client_package_id and status = 'completed';
  end loop;
  update appointment_services set covered_by = null where appointment_id = p_appointment and covered_by is not null;
  update appointments set covered_amount = 0 where id = p_appointment and covered_amount <> 0;
end $$;

-- Estornar a mensalidade no caixa desfaz o mês, se ninguém usou.
create or replace function public._club_cycle_reverse(p_tx uuid)
returns void language plpgsql security definer set search_path to 'public'
as $$
declare c club_cycles;
begin
  select * into c from club_cycles where cash_tx_id = p_tx for update;
  if not found then return; end if;
  if exists (select 1 from club_usages u join club_cycle_items i on i.id = u.cycle_item_id where i.cycle_id = c.id and u.reverted_at is null) then
    raise exception 'club_used';
  end if;
  if exists (select 1 from club_cycles where subscription_id = c.subscription_id and starts_on > c.starts_on) then
    raise exception 'club_newer_cycle';
  end if;
  delete from club_cycles where id = c.id;
  if not exists (select 1 from club_cycles where subscription_id = c.subscription_id) then
    update club_subscriptions set status = 'cancelled', cancelled_at = now() where id = c.subscription_id and status = 'active';
  end if;
end $$;

-- Falta e cancelamento em cima da hora gastam um uso; reabrir devolve.
create or replace function public.appointments_club_usage()
returns trigger language plpgsql security definer set search_path to 'public'
as $$
declare r record; v_reason text;
begin
  if new.status in ('cancelled', 'no_show') and old.status in ('pending', 'confirmed', 'in_progress') then
    -- Cancelado pela equipe nunca conta, nem recusar o preço de um domicílio.
    if new.status = 'no_show' then v_reason := 'no_show';
    elsif not coalesce(is_salon_member(new.salon_id), false)
      and not (new.service_mode is not distinct from 'home' and old.status = 'pending') then v_reason := 'late_cancel';
    else return null; end if;
    perform _coverage_lock(new.client_id);
    for r in
      select cv.*, cy.cancel_hours from _coverage(new.id) cv
        join club_cycle_items i on i.id = cv.item_id join club_cycles cy on cy.id = i.cycle_id
       where cv.source = 'club'
    loop
      if v_reason = 'late_cancel' and now() <= old.starts_at - make_interval(hours => r.cancel_hours) then continue; end if;
      insert into club_usages (salon_id, cycle_item_id, appointment_id, appointment_service_id, reason, used_on)
      values (new.salon_id, r.item_id, new.id, r.line_id, v_reason, (new.starts_at at time zone 'America/Sao_Paulo')::date);
    end loop;
  elsif old.status in ('cancelled', 'no_show') then
    update club_usages set reverted_at = now(), reverted_by = auth.uid()
     where appointment_id = new.id and reason <> 'service' and reverted_at is null
       and (new.status not in ('cancelled', 'no_show') or (new.status = 'cancelled' and coalesce(is_salon_member(new.salon_id), false)));
  end if;
  return null;
end $$;
drop trigger if exists appointments_club_usage on public.appointments;
create trigger appointments_club_usage after update of status on public.appointments
  for each row when (old.status is distinct from new.status) execute function public.appointments_club_usage();

create or replace function public.clients_keep_club()
returns trigger language plpgsql security definer set search_path to 'public'
as $$ begin
  if exists (select 1 from salons where id = old.salon_id and not coalesce(is_demo, false))
     and exists (select 1 from club_cycles c join club_subscriptions s on s.id = c.subscription_id
                  where s.client_id = old.id and c.renews_on > _hoje_br()) then
    raise exception 'client_has_club';
  end if;
  return old;
end $$;
drop trigger if exists clients_keep_club on public.clients;
create trigger clients_keep_club before delete on public.clients for each row execute function public.clients_keep_club();

-- Registra um mês pago: caixa, período e cópia das regras do plano.
create or replace function public._club_pay(p_sub uuid, p_method text, p_start date, p_anchor int)
returns uuid language plpgsql security definer set search_path to 'public'
as $$
declare s record; v_cash uuid; v_tx uuid; v_cycle uuid;
begin
  select b.*, p.name as plan_name, p.price, p.weekdays, p.cancel_hours, p.min_interval_days, c.full_name
    into s from club_subscriptions b join club_plans p on p.id = b.plan_id join clients c on c.id = b.client_id where b.id = p_sub;
  perform _check_money(s.price, p_method);
  v_cash := _open_cash(s.salon_id);
  insert into cash_transactions (salon_id, session_id, type, category, amount, payment_method, description, created_by)
  values (s.salon_id, v_cash, 'income', 'clube', s.price, p_method, 'Clube: ' || s.plan_name || ' · ' || coalesce(s.full_name, ''), auth.uid())
  returning id into v_tx;
  insert into club_cycles (salon_id, subscription_id, plan_name, price, weekdays, cancel_hours, min_interval_days,
                           starts_on, renews_on, anchor_day, payment_method, cash_tx_id, created_by)
  values (s.salon_id, p_sub, s.plan_name, s.price, s.weekdays, s.cancel_hours, s.min_interval_days,
          p_start, _club_next(p_start, p_anchor), p_anchor, p_method, v_tx, auth.uid())
  returning id into v_cycle;
  insert into club_cycle_items (salon_id, cycle_id, service_id, name, total, commission)
  select s.salon_id, v_cycle, i.service_id, sv.name, i.total, i.commission
    from club_plan_items i join services sv on sv.id = i.service_id where i.plan_id = s.plan_id;
  return v_cycle;
end $$;

-- ── Painel ──────────────────────────────────────────────────────────────────

create or replace function public.save_club_plan(p_salon uuid, p_plan uuid, p_data jsonb)
returns uuid language plpgsql security definer set search_path to 'public'
as $$
declare v_id uuid := p_plan; v_days int[]; v_items int;
begin
  perform _club_guard(p_salon, 'club.manage');
  select array_agg(distinct x::int order by x::int) into v_days from jsonb_array_elements_text(p_data -> 'weekdays') x;
  if v_id is null then
    insert into club_plans (salon_id, name, price, weekdays, cancel_hours, min_interval_days, is_active)
    values (p_salon, btrim(p_data ->> 'name'), (p_data ->> 'price')::numeric, v_days, (p_data ->> 'cancel_hours')::int,
            (p_data ->> 'min_interval_days')::int, coalesce((p_data ->> 'is_active')::boolean, true))
    returning id into v_id;
  else
    update club_plans set name = btrim(p_data ->> 'name'), price = (p_data ->> 'price')::numeric, weekdays = v_days,
           cancel_hours = (p_data ->> 'cancel_hours')::int, min_interval_days = (p_data ->> 'min_interval_days')::int,
           is_active = coalesce((p_data ->> 'is_active')::boolean, true)
     where id = v_id and salon_id = p_salon;
    if not found then raise exception 'not_found'; end if;
    delete from club_plan_items where plan_id = v_id;
  end if;
  insert into club_plan_items (salon_id, plan_id, service_id, total, commission)
  select p_salon, v_id, s.id, (x ->> 'total')::int, (x ->> 'commission')::numeric
    from jsonb_array_elements(p_data -> 'items') x join services s on s.id = (x ->> 'service_id')::uuid and s.salon_id = p_salon;
  get diagnostics v_items = row_count;
  if v_items = 0 then raise exception 'plan_without_items'; end if;
  return v_id;
end $$;

create or replace function public.club_subscribe(p_salon uuid, p_client uuid, p_plan uuid, p_payment_method text)
returns uuid language plpgsql security definer set search_path to 'public'
as $$
declare v_sub uuid; v_start date;
begin
  perform _club_guard(p_salon, 'club.manage');
  perform _coverage_lock(p_client);
  if not exists (select 1 from clients where id = p_client and salon_id = p_salon)
     or not exists (select 1 from club_plans where id = p_plan and salon_id = p_salon and is_active) then raise exception 'not_found'; end if;
  if exists (select 1 from club_subscriptions where client_id = p_client and status = 'active') then raise exception 'club_exists'; end if;
  -- Cancelou mas ainda tem dias pagos: o mês novo começa quando eles acabarem.
  select greatest(_hoje_br(), max(c.renews_on)) into v_start
    from club_cycles c join club_subscriptions s on s.id = c.subscription_id where s.client_id = p_client;
  v_start := coalesce(v_start, _hoje_br());
  insert into club_subscriptions (salon_id, client_id, plan_id) values (p_salon, p_client, p_plan) returning id into v_sub;
  perform _club_pay(v_sub, p_payment_method, v_start, extract(day from v_start)::int);
  return v_sub;
end $$;

create or replace function public.club_renew(p_subscription uuid, p_payment_method text, p_plan uuid default null)
returns date language plpgsql security definer set search_path to 'public'
as $$
declare s club_subscriptions; v_last club_cycles; v_start date; v_cycle uuid;
begin
  select * into s from club_subscriptions where id = p_subscription for update;
  if not found then raise exception 'not_found'; end if;
  perform _club_guard(s.salon_id, 'club.manage');
  if s.status <> 'active' then raise exception 'club_cancelled'; end if;
  if p_plan is not null and p_plan <> s.plan_id then
    if not exists (select 1 from club_plans where id = p_plan and salon_id = s.salon_id and is_active) then raise exception 'not_found'; end if;
    update club_subscriptions set plan_id = p_plan where id = s.id;
  end if;
  select * into v_last from club_cycles where subscription_id = s.id order by starts_on desc limit 1;
  -- Também segura o clique duplo: depois de pagar faltam uns 30 dias.
  if v_last.renews_on - _hoje_br() > 15 then raise exception 'club_too_early'; end if;
  if v_last.renews_on >= _hoje_br() then
    v_cycle := _club_pay(s.id, p_payment_method, v_last.renews_on, v_last.anchor_day);
  else
    v_start := _hoje_br();
    v_cycle := _club_pay(s.id, p_payment_method, v_start, extract(day from v_start)::int);
  end if;
  return (select renews_on from club_cycles where id = v_cycle);
end $$;

create or replace function public.club_cancel(p_subscription uuid)
returns void language plpgsql security definer set search_path to 'public'
as $$
declare v_salon uuid;
begin
  select salon_id into v_salon from club_subscriptions where id = p_subscription;
  if not found then raise exception 'not_found'; end if;
  perform _club_guard(v_salon, 'club.manage');
  update club_subscriptions set status = 'cancelled', cancelled_at = now() where id = p_subscription and status = 'active';
end $$;

-- Só falta e cancelamento: uso de atendimento volta desfazendo a cobrança.
create or replace function public.club_return_usage(p_usage uuid)
returns void language plpgsql security definer set search_path to 'public'
as $$
declare v_salon uuid;
begin
  select salon_id into v_salon from club_usages where id = p_usage;
  if not found then raise exception 'not_found'; end if;
  perform _club_guard(v_salon, 'club.manage');
  update club_usages set reverted_at = now(), reverted_by = auth.uid()
   where id = p_usage and reason <> 'service' and reverted_at is null;
  if not found then raise exception 'club_usage_service'; end if;
end $$;

create or replace function public.club_invite(p_subscription uuid)
returns text language plpgsql security definer set search_path to 'public'
as $$
declare v_salon uuid; v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  select salon_id into v_salon from club_subscriptions where id = p_subscription;
  if not found then raise exception 'not_found'; end if;
  perform _club_guard(v_salon, 'club.manage');
  delete from club_devices where subscription_id = p_subscription and device_token_hash is null;
  insert into club_devices (salon_id, subscription_id, invite_hash, expires_at)
  values (v_salon, p_subscription, device_token_hash(v_token), now() + interval '7 days');
  return v_token;
end $$;

create or replace function public.club_overview(p_salon uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
declare v_mes timestamptz := date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
  perform _club_guard(p_salon, 'club.view');
  return jsonb_build_object(
    'received', (select coalesce(sum(price), 0) from club_cycles where salon_id = p_salon and paid_at >= v_mes),
    'commission', (select coalesce(sum(x.commission_amount), 0) from appointment_services x join appointments a on a.id = x.appointment_id
                    where a.salon_id = p_salon and a.status = 'completed' and x.covered_by = 'club' and a.starts_at >= v_mes and a.starts_at <= now()),
    'subscribers', coalesce((
      select jsonb_agg(to_jsonb(q) order by q.renews_on, q.client_name) from (
        select s.id, s.status, s.plan_id, s.client_id, c.full_name as client_name, c.phone,
               cy.plan_name, cy.price, cy.starts_on, cy.renews_on,
               exists (select 1 from club_devices d where d.subscription_id = s.id and d.device_token_hash is not null) as activated,
               coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'total', i.total, 'used', _club_used(i.id)) order by i.name)
                           from club_cycle_items i where i.cycle_id = cy.id), '[]'::jsonb) as items,
               coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'service', i.name, 'reason', u.reason, 'used_on', u.used_on,
                                                             'reverted', u.reverted_at is not null) order by u.used_on desc, u.created_at desc)
                           from club_usages u join club_cycle_items i on i.id = u.cycle_item_id where i.cycle_id = cy.id), '[]'::jsonb) as usages
          from club_subscriptions s
          join clients c on c.id = s.client_id
          -- mês atual; sem mês valendo, o último pago
          join lateral (select * from club_cycles k where k.subscription_id = s.id
                         order by (k.starts_on <= _hoje_br() and k.renews_on > _hoje_br()) desc, k.starts_on desc limit 1) cy on true
         where s.salon_id = p_salon and (s.status = 'active' or cy.renews_on > _hoje_br() - 30)) q), '[]'::jsonb));
end $$;

create or replace function public.appointment_coverage(p_appointment uuid, p_extra uuid[] default '{}')
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$ begin
  if not coalesce(is_salon_member((select salon_id from appointments where id = p_appointment)), false) then raise exception 'forbidden'; end if;
  return _coverage_json(p_appointment, coalesce(p_extra, '{}'));
end $$;

-- Selos da agenda: só os abertos de quem tem Clube ou pacote ativo.
create or replace function public.coverage_badges(p_salon uuid, p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$ begin
  if not coalesce(is_salon_member(p_salon), false) then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(_coverage_json(a.id)) from appointments a
    where a.salon_id = p_salon and a.starts_at >= p_from and a.starts_at <= p_to
      and a.status in ('pending', 'confirmed', 'in_progress')
      and (coalesce(has_permission(p_salon, 'appointments.view_all'), false) or a.member_id = my_member_id(p_salon))
      and (exists (select 1 from club_subscriptions s where s.client_id = a.client_id)
           or exists (select 1 from client_packages p where p.client_id = a.client_id and p.status = 'active'))), '[]'::jsonb);
end $$;

-- Desfaz a conclusão que não passou pelo caixa (tudo coberto).
create or replace function public.undo_coverage(p_appointment uuid)
returns void language plpgsql security definer set search_path to 'public'
as $$
declare a appointments;
begin
  select * into a from appointments where id = p_appointment for update;
  if not found then raise exception 'not_found'; end if;
  if not _can_cash(a.salon_id) then raise exception 'forbidden'; end if;
  if exists (select 1 from cash_transactions where appointment_id = p_appointment and type = 'income') then raise exception 'coverage_has_cash'; end if;
  if not exists (select 1 from appointment_services where appointment_id = p_appointment and covered_by is not null) then raise exception 'not_found'; end if;
  perform _coverage_undo(p_appointment);
  update appointments set payment_method = null, updated_at = now() where id = p_appointment;
  update client_rewards set used_at = null, used_appointment_id = null, discount_amount = null where used_appointment_id = p_appointment;
end $$;

create or replace function public._client_prepaid(p_client uuid) returns numeric
language sql stable security definer set search_path to 'public'
as $$
  select coalesce((select sum(price) from client_packages where client_id = p_client and status <> 'cancelled'), 0)
       + coalesce((select sum(c.price) from club_cycles c join club_subscriptions s on s.id = c.subscription_id where s.client_id = p_client), 0)
$$;

-- ── Link público ────────────────────────────────────────────────────────────

create or replace function public.public_club_activate(p_token text, p_device text)
returns boolean language plpgsql security definer set search_path to 'public'
as $$
declare v_dev text := device_token_hash(p_device);
begin
  if v_dev is null or device_token_hash(p_token) is null then return false; end if;
  update club_devices set device_token_hash = v_dev, activated_at = now()
   where invite_hash = device_token_hash(p_token) and device_token_hash is null and expires_at > now();
  return found or exists (select 1 from club_devices where invite_hash = device_token_hash(p_token) and device_token_hash = v_dev);
end $$;

create or replace function public.public_my_club(p_salon uuid, p_device text)
returns jsonb language sql stable security definer set search_path to 'public'
as $$
  select jsonb_build_object(
    'plan', cy.plan_name, 'starts_on', cy.starts_on, 'renews_on', cy.renews_on, 'cancelled', s.status = 'cancelled',
    'weekdays', to_jsonb(cy.weekdays), 'cancel_hours', cy.cancel_hours, 'min_interval_days', cy.min_interval_days,
    'members_off', coalesce((select jsonb_agg(d.member_id) from salon_member_details d where d.salon_id = p_salon and d.employment_type = 'chair_rent'), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'service_id', i.service_id, 'name', i.name, 'total', i.total, 'used', _club_used(i.id),
        'last_used', (select max(u.used_on) from club_usages u join club_cycle_items i2 on i2.id = u.cycle_item_id join club_cycles c2 on c2.id = i2.cycle_id
                       where c2.subscription_id = s.id and i2.service_id = i.service_id and u.reverted_at is null),
        'booked', (select count(*) from appointments a join appointment_services x on x.appointment_id = a.id and x.service_id = i.service_id
                    where a.client_id = s.client_id and a.status in ('pending', 'confirmed', 'in_progress')
                      and (a.starts_at at time zone 'America/Sao_Paulo')::date >= cy.starts_on
                      and (a.starts_at at time zone 'America/Sao_Paulo')::date < cy.renews_on
                      and extract(dow from (a.starts_at at time zone 'America/Sao_Paulo'))::int = any(cy.weekdays))) order by i.name)
      from club_cycle_items i where i.cycle_id = cy.id), '[]'::jsonb))
  from club_devices d
  join club_subscriptions s on s.id = d.subscription_id
  join lateral (select * from club_cycles k where k.subscription_id = s.id
                 order by (k.starts_on <= _hoje_br() and k.renews_on > _hoje_br()) desc, k.starts_on desc limit 1) cy on true
  where d.salon_id = p_salon and device_token_hash(p_device) is not null and d.device_token_hash = device_token_hash(p_device)
    and (s.status = 'active' or cy.renews_on > _hoje_br())
    and exists (select 1 from salons where id = p_salon and club_enabled)
  order by cy.renews_on desc limit 1
$$;

-- ── Funções que já existem, alteradas na definição viva ─────────────────────
-- Cada trecho precisa existir; senão a migração para e nada muda.
do $$
declare
  g record;
  p text[];
  d text;
begin
  for g in
    select * from (values
      ('public.charge_appointment(uuid,text,numeric,jsonb,uuid,numeric,numeric)', array[
        ['p_change numeric DEFAULT 0)', 'p_change numeric DEFAULT 0, p_covered numeric DEFAULT NULL::numeric)'],
        ['  v_tx uuid;', E'  v_tx uuid;\n  v_cov numeric := 0;'],
        ['if not is_salon_member(v_salon) then raise exception ''forbidden''; end if;',
         E'if not is_salon_member(v_salon) then raise exception ''forbidden''; end if;\n\n  -- Clube e pacote pagam primeiro; o resto da conta vale sobre o que sobrou.\n  if p_covered is not null then\n    v_cov := _coverage_apply(p_appointment, p_covered);\n    v_total := coalesce(v_total, 0) - v_cov;\n  elsif exists (select 1 from appointment_services where appointment_id = p_appointment and covered_by is not null) then\n    raise exception ''already_finalized'';\n  end if;'],
        ['asv.service_id = v_reward.service_id', 'asv.service_id = v_reward.service_id and asv.covered_by is null'],
        ['where asv.id = eff.id;', 'where asv.id = eff.id and asv.covered_by is null;'],
        ['    v_pay_method := p_payment_method;',
         E'    v_pay_method := coalesce(\n      case when p_covered is not null and v_net = 0 then\n        (select case when bool_or(covered_by = ''club'') then ''clube'' when bool_or(covered_by = ''package'') then ''pacote'' end\n           from appointment_services where appointment_id = p_appointment) end, p_payment_method);'],
        ['    ''discount'', v_disc,', E'    ''discount'', v_disc,\n    ''covered'', v_cov,']]),
      ('public.reverse_cash_transaction(uuid)', array[
        ['update appointments set payment_method = null', 'perform _coverage_undo(v_appt); update appointments set payment_method = null'],
        ['select * into v_dep from appointment_deposits where cash_tx_id = p_tx for update;',
         'perform _club_cycle_reverse(p_tx); select * into v_dep from appointment_deposits where cash_tx_id = p_tx for update;']]),
      ('public.redeem_package(uuid,uuid)', array[
        ['from client_package_items where id = p_item;', 'from client_package_items where id = p_item for update;']]),
      ('public.report_overview(uuid,timestamptz,timestamptz)', array[
        ['  v_sinais numeric := 0;', E'  v_sinais numeric := 0;\n  v_clube numeric := 0;\n  v_pacotes numeric := 0;'],
        ['  select coalesce(sum(amount), 0) into v_sinais',
         E'  -- Pagos antes: receita do dia da venda, não de cada atendimento coberto.\n  select coalesce(sum(price), 0) into v_clube from club_cycles\n   where salon_id = p_salon and paid_at >= p_from and paid_at <= p_to;\n  select coalesce(sum(price), 0) into v_pacotes from client_packages\n   where salon_id = p_salon and status <> ''cancelled'' and purchased_at >= p_from and purchased_at <= p_to;\n\n  select coalesce(sum(amount), 0) into v_sinais'],
        ['sum(total_price)', 'sum(total_price - covered_amount)'],
        ['sum(a.total_price)', 'sum(a.total_price - a.covered_amount)'],
        ['sum(asv.price) as total', 'coalesce(sum(asv.price) filter (where asv.covered_by is null), 0) as total'],
        ['''liquido'', v_faturamento + v_sinais - v_despesas,',
         E'''clube'', v_clube,\n    ''pacotes'', v_pacotes,\n    ''liquido'', v_faturamento + v_sinais + v_clube + v_pacotes - v_despesas,']]),
      ('public.report_heatmap(uuid,timestamptz,timestamptz)', array[
        ['sum(total_price)', 'sum(total_price - covered_amount)']]),
      ('public.report_reactivation(uuid,integer)', array[
        ['coalesce(sum(a.total_price), 0)', 'coalesce(sum(a.total_price - a.covered_amount), 0) + _client_prepaid(c.id)']]),
      ('public.clients_overview(uuid)', array[
        ['coalesce(sum(a.total_price),0)', 'coalesce(sum(a.total_price - a.covered_amount),0) + _client_prepaid(a.client_id)']]),
      ('public.agenda_revenue_by_hour(uuid,integer,integer)', array[
        ['avg(a.total_price)', 'avg(a.total_price - a.covered_amount)']]),
      ('public.service_insights(uuid,integer)', array[
        ['sum(aps.price)', 'sum(aps.price) filter (where aps.covered_by is null)'],
        ['avg(aps.commission_amount)', 'avg(aps.commission_amount) filter (where aps.covered_by is null)']]),
      -- Sinal sugerido: só sobre o que ainda falta pagar.
      ('public.appointment_credit(uuid)', array[
        ['coalesce(a.total_price, 0) * a.deposit_percent',
         'greatest(0, coalesce(a.total_price, 0) - (_coverage_json(p_appointment) ->> ''covered'')::numeric) * a.deposit_percent']]),
      ('public.receivable_today(uuid)', array[
        ['''total'', a.total_price,', '''total'', a.total_price, ''covered'', (select coalesce(sum(cv.price), 0) from _coverage(a.id) cv where cv.source is not null),']])
    ) as x(sig, trocas)
  loop
    -- Segunda vez: a cobrança já está com o parâmetro novo.
    if to_regprocedure(g.sig) is null
       and to_regprocedure('public.charge_appointment(uuid,text,numeric,jsonb,uuid,numeric,numeric,numeric)') is not null then continue; end if;
    d := pg_get_functiondef(g.sig::regprocedure);
    -- Já aplicada (rodar de novo não pode trocar duas vezes).
    if d ~ 'cover|_client_prepaid|p_item for update' then continue; end if;
    foreach p slice 1 in array g.trocas loop
      if position(p[1] in d) = 0 then raise exception '%: trecho não encontrado: %', g.sig, p[1]; end if;
      d := replace(d, p[1], p[2]);
    end loop;
    -- Parâmetro novo muda a assinatura: a antiga sai para não haver duas.
    if g.sig like 'public.charge_appointment%' then execute 'drop function ' || g.sig; end if;
    execute d;
  end loop;
end $$;

-- ── Quem pode chamar ────────────────────────────────────────────────────────
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in
    ('_hoje_br', '_club_next', '_club_guard', '_club_used', '_coverage_lock', '_coverage', '_coverage_json', '_coverage_apply', '_coverage_undo',
     '_club_cycle_reverse', '_club_pay', '_client_prepaid', 'appointments_club_usage', 'clients_keep_club')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in
    ('save_club_plan', 'club_subscribe', 'club_renew', 'club_cancel', 'club_return_usage', 'club_invite', 'club_overview',
     'appointment_coverage', 'coverage_badges', 'undo_coverage', 'charge_appointment')
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
revoke all on function public.public_club_activate(text, text), public.public_my_club(uuid, text) from public;
grant execute on function public.public_club_activate(text, text), public.public_my_club(uuid, text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
