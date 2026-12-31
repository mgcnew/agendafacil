-- Fila de senhas (docs/produto/senhas-v1.md).
--
-- A senha é um pedido de quem chegou sem horário. Em "Começar" ela vira um
-- agendamento comum, já em andamento: cobrança, comissão, pacote e Clube não
-- sabem que a fila existe.
--
-- Toda gravação passa pelas funções daqui, que travam o dia da fila: dois
-- toques ao mesmo tempo não chamam a mesma pessoa. A cliente não lê tabela
-- nenhuma: com a chave do aparelho, vê a própria senha e a quantidade de
-- pessoas, nunca nomes.
--
-- Nada depende de tarefa agendada: a fila vale pelo dia (na virada, a de ontem
-- deixa de existir) e os avisos saem quando ela anda.

alter table public.salons
  -- Liberado pela plataforma, salão por salão, enquanto está em teste.
  add column if not exists queue_available boolean not null default false,
  add column if not exists queue_enabled boolean not null default false,
  add column if not exists queue_max int not null default 20,
  add column if not exists queue_notify_ahead int not null default 2,
  add column if not exists queue_tolerance_min int not null default 5,
  add column if not exists queue_via_link boolean not null default false,
  add column if not exists queue_code text not null default substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
alter table public.appointments
  add column if not exists arrived_at timestamptz,
  add column if not exists started_at timestamptz,
  add column if not exists finished_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'salons_queue_check') then
    alter table public.salons add constraint salons_queue_check
      check (queue_max between 1 and 200 and queue_notify_ahead between 1 and 10 and queue_tolerance_min between 1 and 30);
  end if;
end $$;

-- ── Tabelas ─────────────────────────────────────────────────────────────────

create table if not exists public.queue_days (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  day date not null,
  last_number int not null default 0,
  -- falso = não dá mais senha, mas ainda atende quem já está esperando
  accepting boolean not null default true,
  opened_at timestamptz not null default now(),
  opened_by uuid references public.profiles(id) on delete set null,
  closed_at timestamptz,
  unique (salon_id, day)
);
create table if not exists public.queue_members (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  day_id uuid not null references public.queue_days(id) on delete cascade,
  member_id uuid not null references public.salon_members(id) on delete cascade,
  paused boolean not null default false,
  unique (day_id, member_id)
);
create table if not exists public.queue_tickets (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  day_id uuid not null references public.queue_days(id) on delete cascade,
  number int not null,
  -- Posição na fila. Começa igual ao número; "passar a vez" põe no meio de dois.
  sort numeric not null,
  name text not null,
  phone text,
  member_id uuid references public.salon_members(id) on delete set null,        -- pedido; nulo = qualquer um
  called_member_id uuid references public.salon_members(id) on delete set null, -- quem chamou
  minutes int not null check (minutes > 0),
  state text not null default 'waiting' check (state in ('waiting', 'called', 'serving', 'done', 'left', 'no_show', 'removed')),
  source text not null check (source in ('qr', 'link', 'staff')),
  skips int not null default 0,
  calls int not null default 0,
  created_at timestamptz not null default now(),
  on_my_way_at timestamptz,
  notified_at timestamptz,
  called_at timestamptz,       -- primeira chamada da vez: conta a tolerância
  last_called_at timestamptz,  -- última chamada: o telão toca de novo
  started_at timestamptz,
  ended_at timestamptz,
  device_token_hash text,
  appointment_id uuid references public.appointments(id) on delete set null,
  unique (day_id, number)
);
create index if not exists queue_tickets_day_idx on public.queue_tickets (day_id, state, sort);
create index if not exists queue_tickets_salon_idx on public.queue_tickets (salon_id, created_at);
create unique index if not exists queue_tickets_appt_idx on public.queue_tickets (appointment_id) where appointment_id is not null;
create unique index if not exists queue_one_per_device on public.queue_tickets (day_id, device_token_hash)
  where state in ('waiting', 'called') and device_token_hash is not null;
create unique index if not exists queue_one_per_phone on public.queue_tickets (day_id, phone)
  where state in ('waiting', 'called') and phone is not null;
create table if not exists public.queue_ticket_services (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  ticket_id uuid not null references public.queue_tickets(id) on delete cascade,
  service_id uuid references public.services(id) on delete set null,
  position int not null,
  name text not null,
  minutes int not null
);
create index if not exists queue_ticket_services_ticket_idx on public.queue_ticket_services (ticket_id);
create table if not exists public.queue_push (
  ticket_id uuid primary key references public.queue_tickets(id) on delete cascade,
  token text not null check (length(token) between 20 and 4096),
  created_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['queue_days', 'queue_members', 'queue_tickets', 'queue_ticket_services', 'queue_push'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    -- O endereço de notificação da cliente ninguém lê.
    if t <> 'queue_push' then
      execute format('grant select on public.%I to authenticated', t);
      execute format('drop policy if exists %I on public.%I', t || '_select', t);
      execute format('create policy %I on public.%I for select to authenticated using (has_permission(salon_id, ''queue.view''))', t || '_select', t);
    end if;
  end loop;
end $$;

insert into public.permissions (key, label, category) values
  ('queue.view',   'Ver a fila de senhas e chamar para si',          'Fila'),
  ('queue.manage', 'Abrir a fila e chamar para qualquer profissional', 'Fila')
on conflict (key) do nothing;
insert into public.role_permissions (role, permission_key, allowed) values
  ('manager', 'queue.view', true),   ('receptionist', 'queue.view', true),   ('professional', 'queue.view', true),
  ('manager', 'queue.manage', true), ('receptionist', 'queue.manage', true), ('professional', 'queue.manage', false)
on conflict (role, permission_key) do nothing;

-- ── Peças internas ──────────────────────────────────────────────────────────

-- Liberada, ligada pelo salão e dentro do plano. Sem linha de assinatura, aberto: mesma
-- escolha de public_booking_open.
create or replace function public._queue_ready(p_salon uuid) returns boolean
language sql stable security definer set search_path to 'public'
as $$
  select coalesce((select queue_available and queue_enabled and is_active from salons where id = p_salon), false)
     and not exists (select 1 from salon_subscriptions sub where sub.salon_id = p_salon
                      and coalesce(_plano_vigente(sub), '') not in ('pro', 'max'))
$$;

-- O dia aberto agora, ou linha vazia. Fila esquecida aberta ontem não conta.
create or replace function public._queue_today(p_salon uuid) returns public.queue_days
language sql stable security definer set search_path to 'public'
as $$ select d.* from queue_days d where d.salon_id = p_salon and d.day = _hoje_br() and d.closed_at is null and _queue_ready(p_salon) $$;

-- Igual, travando: quem chega depois espera a vez para mexer na fila.
create or replace function public._queue_lock(p_salon uuid) returns public.queue_days
language plpgsql security definer set search_path to 'public'
as $$
declare d queue_days;
begin
  if not _queue_ready(p_salon) then raise exception 'queue_disabled'; end if;
  select * into d from queue_days where salon_id = p_salon and day = _hoje_br() and closed_at is null for update;
  if d.id is null then raise exception 'queue_closed'; end if;
  return d;
end $$;

-- Com a fila aberta, o link não marca para hoje: passaria na frente de quem
-- já está esperando no salão. A equipe continua marcando pela agenda.
create or replace function public._queue_blocks(p_salon uuid, p_at timestamptz) returns void
language plpgsql stable security definer set search_path to 'public'
as $$ begin
  if (p_at at time zone 'America/Sao_Paulo')::date = _hoje_br() and (_queue_today(p_salon)).id is not null then
    raise exception 'fila_aberta';
  end if;
end $$;

-- Quem gerencia mexe em tudo; profissional, só no que é dele.
create or replace function public._queue_guard(p_salon uuid, p_member uuid) returns void
language plpgsql stable security definer set search_path to 'public'
as $$ begin
  if not coalesce(has_permission(p_salon, 'queue.manage')
     or (p_member is not null and p_member = my_member_id(p_salon) and has_permission(p_salon, 'queue.view')), false) then
    raise exception 'forbidden';
  end if;
end $$;

-- Mesma regra do link: serviço sem profissional marcado, qualquer um faz.
create or replace function public._queue_does(p_member uuid, p_services uuid[]) returns boolean
language sql stable security definer set search_path to 'public'
as $$
  select not exists (
    select 1 from unnest(p_services) s(id)
     where exists (select 1 from professional_services ps join salon_members m on m.id = ps.member_id and m.is_active where ps.service_id = s.id)
       and not exists (select 1 from professional_services ps where ps.service_id = s.id and ps.member_id = p_member))
$$;

create or replace function public._queue_services(p_ticket uuid) returns uuid[]
language sql stable security definer set search_path to 'public'
as $$ select coalesce(array_agg(service_id order by position) filter (where service_id is not null), '{}') from queue_ticket_services where ticket_id = p_ticket $$;

-- Horário marcado que a fila respeita. Quem chegou antes da hora ("Chegou") e
-- ainda não começou continua contando no horário dele.
create or replace function public._queue_booked(p_member uuid) returns table (starts_at timestamptz, ends_at timestamptz, client text)
language sql stable security definer set search_path to 'public'
as $$
  select a.starts_at, a.ends_at, coalesce(split_part(btrim(c.full_name), ' ', 1), 'Cliente')
    from appointments a left join clients c on c.id = a.client_id
   where a.member_id = p_member and a.ends_at > now() and a.starts_at < now() + interval '24 hours'
     and (a.status in ('pending', 'confirmed') or (a.status = 'in_progress' and a.started_at is null and a.starts_at > now()))
$$;

-- O atendimento de agora: o começado por último. Um anterior sem baixa não
-- segura a previsão.
create or replace function public._queue_current(p_member uuid)
returns table (id uuid, client text, since timestamptz, until timestamptz, price numeric)
language sql stable security definer set search_path to 'public'
as $$
  select a.id, coalesce(c.full_name, 'Cliente'), x.since, x.since + (a.ends_at - a.starts_at), a.total_price
    from appointments a left join clients c on c.id = a.client_id
    cross join lateral (select coalesce(a.started_at, greatest(a.starts_at, a.arrived_at)) as since) x
   where a.member_id = p_member and a.status = 'in_progress' and x.since <= now()
     and (x.since at time zone 'America/Sao_Paulo')::date = _hoje_br()
   order by x.since desc, a.id limit 1
$$;

-- Primeiro horário a partir de `p_from` em que cabem `p_minutes` sem encostar
-- em horário marcado nem em bloqueio.
create or replace function public._queue_gap(p_salon uuid, p_member uuid, p_from timestamptz, p_minutes int) returns timestamptz
language plpgsql stable security definer set search_path to 'public'
as $$
declare t timestamptz := p_from; n timestamptz;
begin
  for i in 1..60 loop
    select max(x.e) into n from (
      select b.ends_at as e from _queue_booked(p_member) b
       where b.starts_at < t + make_interval(mins => p_minutes) and b.ends_at > t
      union all
      select b.ends_at from schedule_blocks b
       where b.salon_id = p_salon and (b.member_id = p_member or b.member_id is null)
         and b.starts_at < t + make_interval(mins => p_minutes) and b.ends_at > t) x;
    exit when n is null;
    t := n;
  end loop;
  return t;
end $$;

-- A simulação. Vê quando cada profissional libera e encaixa as senhas em ordem.
-- `ticket_id` nulo é a próxima senha, ainda não tirada (`p_minutes`).
-- Quem chama pode ver `starts_at` nulo: ninguém atendendo faz aquele serviço.
create or replace function public._queue_forecast(p_salon uuid, p_minutes int default null, p_services uuid[] default '{}', p_member uuid default null)
returns table (ticket_id uuid, member_id uuid, starts_at timestamptz)
language plpgsql stable security definer set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_day queue_days := _queue_today(p_salon);
  v_free jsonb := '{}';
  m record; t record; c record;
  v_at timestamptz; v_best timestamptz; v_who uuid;
begin
  if v_day.id is null then return; end if;
  for m in
    select qm.member_id as id from queue_members qm join salon_members sm on sm.id = qm.member_id and sm.is_active
     where qm.day_id = v_day.id and not qm.paused order by qm.member_id
  loop
    v_at := now();
    -- Passou da hora: conta como "mais 5 minutos".
    select greatest(k.until, now() + interval '5 minutes') into v_best from _queue_current(m.id) k;
    if v_best is not null then v_at := v_best; end if;
    for c in select q.minutes from queue_tickets q where q.day_id = v_day.id and q.state = 'called' and q.called_member_id = m.id loop
      v_at := v_at + make_interval(mins => c.minutes);
    end loop;
    v_free := v_free || jsonb_build_object(m.id::text, v_at);
  end loop;

  for t in
    select q.id, q.member_id as wants, q.minutes, _queue_services(q.id) as services, q.sort
      from queue_tickets q where q.day_id = v_day.id and q.state = 'waiting'
    union all
    select null, p_member, p_minutes, p_services, null where p_minutes is not null
    order by 5 nulls last
  loop
    v_best := null; v_who := null;
    for m in select k as id from jsonb_object_keys(v_free) k order by k loop
      continue when t.wants is not null and t.wants <> m.id::uuid;
      continue when not _queue_does(m.id::uuid, t.services);
      v_at := _queue_gap(p_salon, m.id::uuid, (v_free ->> m.id)::timestamptz, t.minutes);
      if v_best is null or v_at < v_best then v_best := v_at; v_who := m.id::uuid; end if;
    end loop;
    if v_who is not null then
      v_free := v_free || jsonb_build_object(v_who::text, v_best + make_interval(mins => t.minutes));
    end if;
    ticket_id := t.id; member_id := v_who; starts_at := v_best;
    return next;
  end loop;
end $$;

-- Pessoas na frente que disputam o mesmo profissional.
create or replace function public._queue_ahead(p_ticket uuid) returns int
language sql stable security definer set search_path to 'public'
as $$
  select count(*)::int from queue_tickets t join queue_tickets o on o.day_id = t.day_id and o.state = 'waiting' and o.sort < t.sort
   where t.id = p_ticket and (t.member_id is null or o.member_id is null or o.member_id = t.member_id)
$$;

-- Fim do expediente de hoje daquele profissional (ou do salão). Nulo = sem horário cadastrado.
create or replace function public._queue_closing(p_salon uuid, p_member uuid) returns timestamptz
language sql stable security definer set search_path to 'public'
as $$
  select max((_hoje_br() + w.end_time) at time zone 'America/Sao_Paulo') from working_hours w
   where w.salon_id = p_salon and w.weekday = extract(dow from _hoje_br())::int
     and w.member_id is not distinct from (
       select x.member_id from working_hours x where x.salon_id = p_salon and x.member_id = p_member
          and x.weekday = extract(dow from _hoje_br())::int limit 1)
$$;

-- ── Avisos no celular ───────────────────────────────────────────────────────

-- Texto e destino; quem envia é a função send-push. Só service_role chama.
create or replace function public.queue_notice(p_ticket uuid, p_kind text) returns jsonb
language sql stable security definer set search_path to 'public'
as $$
  select jsonb_build_object(
    'token', p.token,
    'link', '/' || s.slug || '/senha',
    'title', case p_kind when 'called' then 'É a sua vez! Senha ' || t.number else 'Está chegando a sua vez' end,
    'body', case p_kind
      when 'called' then 'Procure ' || coalesce(nullif(split_part(btrim(m.display_name), ' ', 1), ''), 'a equipe') || ' em ' || s.name || '.'
      else case a.n when 0 then 'Você é o próximo' when 1 then 'Falta 1 pessoa' else 'Faltam ' || a.n || ' pessoas' end || ' em ' || s.name || '.' end)
  from queue_tickets t
  join queue_push p on p.ticket_id = t.id
  join salons s on s.id = t.salon_id
  left join salon_members m on m.id = t.called_member_id
  cross join lateral (select _queue_ahead(t.id) as n) a
  where t.id = p_ticket and t.state = case p_kind when 'called' then 'called' else 'waiting' end
$$;

-- Aviso que falha não pode travar a fila.
create or replace function public._queue_send(p_ticket uuid, p_kind text) returns void
language plpgsql security definer set search_path to 'public'
as $$
declare v_secret text;
begin
  if not exists (select 1 from queue_push where ticket_id = p_ticket) then return; end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_webhook_secret';
  if v_secret is null then return; end if;
  perform net.http_post(
    url := functions_base_url() || '/send-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
    body := jsonb_build_object('event', 'queue', 'ticket_id', p_ticket, 'kind', p_kind));
exception when others then
  raise warning '_queue_send falhou (senha %): %', p_ticket, sqlerrm;
end $$;

-- A fila andou: avisa quem ficou perto, uma vez só.
create or replace function public._queue_moved(p_day uuid) returns void
language plpgsql security definer set search_path to 'public'
as $$
declare r record;
begin
  for r in
    update queue_tickets t set notified_at = now()
      from salons s
     where t.day_id = p_day and s.id = t.salon_id and t.state = 'waiting' and t.notified_at is null
       and exists (select 1 from queue_push p where p.ticket_id = t.id)
       and _queue_ahead(t.id) <= s.queue_notify_ahead
    returning t.id
  loop
    perform _queue_send(r.id, 'near');
  end loop;
end $$;

create or replace function public._queue_end(p_ticket uuid, p_state text) returns void
language plpgsql security definer set search_path to 'public'
as $$ begin
  update queue_tickets set state = p_state, ended_at = now() where id = p_ticket;
  delete from queue_push where ticket_id = p_ticket;
end $$;

-- ── Lado da equipe ──────────────────────────────────────────────────────────

create or replace function public.queue_open(p_salon uuid, p_members uuid[]) returns void
language plpgsql security definer set search_path to 'public'
as $$
declare v_day uuid;
begin
  perform _queue_guard(p_salon, null);
  if not _queue_ready(p_salon) then raise exception 'queue_disabled'; end if;
  if not exists (select 1 from salon_members where salon_id = p_salon and is_active and id = any(p_members)) then raise exception 'queue_no_members'; end if;

  -- Sem tarefa agendada, a faxina é aqui: senha esquecida de outro dia e dado pessoal com mais de 90 dias.
  update queue_tickets t set state = 'removed', ended_at = now()
    from queue_days d where d.id = t.day_id and d.salon_id = p_salon and d.day < _hoje_br() and t.state in ('waiting', 'called');
  delete from queue_push p using queue_tickets t where t.id = p.ticket_id and t.created_at < now() - interval '1 day';
  update queue_tickets set name = '', phone = null, device_token_hash = null
   where created_at < now() - interval '90 days' and (name <> '' or phone is not null or device_token_hash is not null);

  insert into queue_days (salon_id, day, opened_by) values (p_salon, _hoje_br(), auth.uid())
  on conflict (salon_id, day) do update set closed_at = null, accepting = true
  returning id into v_day;
  update queue_members set paused = true where day_id = v_day and not member_id = any(p_members);
  insert into queue_members (salon_id, day_id, member_id)
  select p_salon, v_day, m.id from salon_members m where m.salon_id = p_salon and m.is_active and m.id = any(p_members)
  on conflict (day_id, member_id) do update set paused = false;
end $$;

-- `p_dismiss` falso: só para de dar senha, e quem espera ainda é atendido.
create or replace function public.queue_close(p_salon uuid, p_dismiss boolean default false) returns void
language plpgsql security definer set search_path to 'public'
as $$
declare d queue_days; r record;
begin
  perform _queue_guard(p_salon, null);
  d := _queue_lock(p_salon);
  if not p_dismiss and exists (select 1 from queue_tickets where day_id = d.id and state in ('waiting', 'called')) then
    update queue_days set accepting = false where id = d.id;
    return;
  end if;
  for r in select id from queue_tickets where day_id = d.id and state in ('waiting', 'called') loop
    perform _queue_end(r.id, 'removed');
  end loop;
  update queue_days set closed_at = now(), accepting = false where id = d.id;
end $$;

create or replace function public.queue_member_set(p_salon uuid, p_member uuid, p_on boolean) returns void
language plpgsql security definer set search_path to 'public'
as $$
declare d queue_days;
begin
  perform _queue_guard(p_salon, p_member);
  d := _queue_lock(p_salon);
  if not exists (select 1 from salon_members where id = p_member and salon_id = p_salon and is_active) then raise exception 'invalid_member'; end if;
  insert into queue_members (salon_id, day_id, member_id, paused) values (p_salon, d.id, p_member, not p_on)
  on conflict (day_id, member_id) do update set paused = excluded.paused;
  perform _queue_moved(d.id);
end $$;

-- Cria a senha com os serviços copiados. Quem chama já travou o dia.
create or replace function public._queue_insert(p_day public.queue_days, p_name text, p_phone text, p_services uuid[], p_member uuid, p_source text, p_device text)
returns uuid language plpgsql security definer set search_path to 'public'
as $$
declare v_id uuid; v_n int;
begin
  if coalesce(btrim(p_name), '') = '' then raise exception 'queue_name_required'; end if;
  if cardinality(p_services) is distinct from (select count(*)::int from services where salon_id = p_day.salon_id and is_active and id = any(p_services))
     or cardinality(p_services) not between 1 and 10 then
    raise exception 'invalid_services';
  end if;
  if p_member is not null and not (_queue_does(p_member, p_services) and exists (
       select 1 from queue_members q join salon_members m on m.id = q.member_id and m.is_active where q.day_id = p_day.id and q.member_id = p_member)) then
    raise exception 'invalid_member';
  end if;
  if exists (select 1 from queue_tickets where day_id = p_day.id and phone = p_phone and state in ('waiting', 'called')) then
    raise exception 'phone_in_queue';
  end if;
  update queue_days set last_number = last_number + 1 where id = p_day.id returning last_number into v_n;
  insert into queue_tickets (salon_id, day_id, number, sort, name, phone, member_id, minutes, source, device_token_hash)
  values (p_day.salon_id, p_day.id, v_n, v_n, left(btrim(p_name), 80), p_phone, p_member,
          greatest(5, _appt_total_span(p_day.salon_id, p_services)), p_source, p_device)
  returning id into v_id;
  insert into queue_ticket_services (salon_id, ticket_id, service_id, position, name, minutes)
  select p_day.salon_id, v_id, s.id, array_position(p_services, s.id), s.name, s.duration_min + s.processing_time_min + s.finish_time_min
    from services s where s.id = any(p_services);
  return v_id;
end $$;

-- Senha criada no balcão. Não passa pelo limite nem pelo fim do dia: a equipe decide.
create or replace function public.queue_add(p_salon uuid, p_name text, p_phone text, p_services uuid[], p_member uuid default null) returns int
language plpgsql security definer set search_path to 'public'
as $$
declare d queue_days; v_fone text; v_id uuid;
begin
  perform _queue_guard(p_salon, null);
  d := _queue_lock(p_salon);
  if nullif(btrim(p_phone), '') is not null then
    v_fone := '+' || normalize_br_phone(p_phone);
    if v_fone is null then raise exception 'telefone_invalido'; end if;
  end if;
  v_id := _queue_insert(d, p_name, v_fone, p_services, p_member, 'staff', null);
  return (select number from queue_tickets where id = v_id);
end $$;

-- Chama o próximo de `p_member`, ou a senha `p_ticket`. Se não couber antes do
-- próximo horário marcado, devolve o aviso e não chama (`p_force` chama assim mesmo).
create or replace function public.queue_call_next(p_salon uuid, p_member uuid, p_ticket uuid default null, p_force boolean default false) returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare d queue_days; t queue_tickets; v_next timestamptz; v_who text;
begin
  perform _queue_guard(p_salon, p_member);
  d := _queue_lock(p_salon);
  if not exists (select 1 from queue_members q join salon_members m on m.id = q.member_id and m.is_active
                  where q.day_id = d.id and q.member_id = p_member) then raise exception 'queue_member_off'; end if;
  if exists (select 1 from queue_tickets where day_id = d.id and state = 'called' and called_member_id = p_member) then raise exception 'queue_already_called'; end if;

  select q.* into t from queue_tickets q
   where q.day_id = d.id and q.state = 'waiting'
     and case when p_ticket is not null then q.id = p_ticket
              else (q.member_id is null or q.member_id = p_member) and _queue_does(p_member, _queue_services(q.id)) end
   order by q.sort limit 1;
  if t.id is null then
    if p_ticket is not null then raise exception 'queue_changed'; end if;
    raise exception 'queue_nobody';
  end if;

  if not p_force then
    select x.at, x.who into v_next, v_who from (
      select b.starts_at as at, b.client as who from _queue_booked(p_member) b where b.starts_at < now() + make_interval(mins => t.minutes)
      union all
      select b.starts_at, null from schedule_blocks b
       where b.salon_id = p_salon and (b.member_id = p_member or b.member_id is null)
         and b.starts_at < now() + make_interval(mins => t.minutes) and b.ends_at > now()) x
     order by x.at limit 1;
    if v_next is not null then
      return jsonb_build_object('called', false, 'ticket_id', t.id, 'number', t.number, 'name', t.name, 'minutes', t.minutes, 'next_at', v_next, 'next_client', v_who);
    end if;
  end if;

  update queue_tickets set state = 'called', called_member_id = p_member, called_at = now(), last_called_at = now(), calls = calls + 1 where id = t.id;
  update queue_members set paused = false where day_id = d.id and member_id = p_member and paused;
  perform _queue_send(t.id, 'called');
  perform _queue_moved(d.id);
  return jsonb_build_object('called', true, 'ticket_id', t.id, 'number', t.number, 'name', t.name);
end $$;

-- A senha chamada, travada e com a permissão conferida.
create or replace function public._queue_called(p_ticket uuid) returns public.queue_tickets
language plpgsql security definer set search_path to 'public'
as $$
declare t queue_tickets; d queue_days;
begin
  select * into t from queue_tickets where id = p_ticket;
  if t.id is null then raise exception 'queue_changed'; end if;
  perform _queue_guard(t.salon_id, t.called_member_id);
  d := _queue_lock(t.salon_id);
  select * into t from queue_tickets where id = p_ticket and day_id = d.id;
  if t.state is distinct from 'called' then raise exception 'queue_changed'; end if;
  return t;
end $$;

create or replace function public.queue_recall(p_ticket uuid) returns void
language plpgsql security definer set search_path to 'public'
as $$
declare t queue_tickets := _queue_called(p_ticket);
begin
  update queue_tickets set last_called_at = now(), calls = calls + 1 where id = t.id;
  perform _queue_send(t.id, 'called');
end $$;

-- Não apareceu: volta duas posições atrás, uma vez só; na segunda, sai.
create or replace function public.queue_skip(p_ticket uuid) returns text
language plpgsql security definer set search_path to 'public'
as $$
declare t queue_tickets := _queue_called(p_ticket); v_a numeric; v_b numeric;
begin
  if t.called_at > now() - make_interval(mins => (select queue_tolerance_min from salons where id = t.salon_id)) then raise exception 'queue_too_early'; end if;
  if t.skips > 0 then
    perform _queue_end(t.id, 'no_show');
    perform _queue_moved(t.day_id);
    return 'no_show';
  end if;
  -- Entra entre a 2ª e a 3ª da fila. Sem 3ª, depois da última e antes do
  -- próximo número inteiro, que é de quem ainda vai chegar.
  select max(x.sort) into v_a from (select sort from queue_tickets where day_id = t.day_id and state = 'waiting' order by sort limit 2) x;
  if v_a is null then v_a := t.sort;
  else
    select min(sort) into v_b from queue_tickets where day_id = t.day_id and state = 'waiting' and sort > v_a;
    v_a := (v_a + coalesce(v_b, floor(v_a) + 1)) / 2;
  end if;
  update queue_tickets set state = 'waiting', sort = v_a, skips = 1, called_member_id = null, called_at = null, notified_at = now() where id = t.id;
  perform _queue_moved(t.day_id);
  return 'waiting';
end $$;

create or replace function public.queue_remove(p_ticket uuid) returns void
language plpgsql security definer set search_path to 'public'
as $$
declare t queue_tickets; d queue_days;
begin
  select * into t from queue_tickets where id = p_ticket;
  if t.id is null then raise exception 'queue_changed'; end if;
  perform _queue_guard(t.salon_id, t.called_member_id);
  d := _queue_lock(t.salon_id);
  if not exists (select 1 from queue_tickets where id = p_ticket and day_id = d.id and state in ('waiting', 'called')) then raise exception 'queue_changed'; end if;
  perform _queue_end(p_ticket, 'removed');
  perform _queue_moved(d.id);
end $$;

-- "Começar": a senha vira um agendamento já em andamento. O cadastro é escolha
-- da equipe: `p_client` liga a um existente; `p_new_client` cria um.
create or replace function public.queue_start(p_ticket uuid, p_client uuid default null, p_new_client boolean default false) returns uuid
language plpgsql security definer set search_path to 'public'
as $$
declare
  t queue_tickets := _queue_called(p_ticket);
  v_services uuid[]; v_client uuid := p_client; v_comm numeric; v_total numeric; v_at timestamptz := date_trunc('minute', now()); v_appt uuid; v_end timestamptz;
begin
  select coalesce(array_agg(x.id order by x.position), '{}') into v_services from (
    select s.id, q.position from queue_ticket_services q join services s on s.id = q.service_id and s.salon_id = t.salon_id where q.ticket_id = t.id) x;
  if cardinality(v_services) = 0 then raise exception 'invalid_services'; end if;
  select coalesce(commission_percent, 0) into v_comm from salon_members where id = t.called_member_id and salon_id = t.salon_id and is_active;
  if not found then raise exception 'invalid_member'; end if;

  if v_client is not null then
    if not exists (select 1 from clients where id = v_client and salon_id = t.salon_id) then raise exception 'invalid_client'; end if;
  elsif p_new_client then
    -- O celular já é de outro cadastro: o novo nasce sem ele, para não confundir os dois.
    insert into clients (salon_id, full_name, phone) values (t.salon_id, t.name,
      case when not exists (select 1 from clients c where c.salon_id = t.salon_id and normalize_br_phone(c.phone) = normalize_br_phone(t.phone)) then t.phone end)
    returning id into v_client;
  end if;

  select coalesce(sum(effective_price(t.salon_id, id, price, price_type, _hoje_br())), 0) into v_total from services where id = any(v_services);
  insert into appointments (salon_id, client_id, member_id, status, starts_at, ends_at, total_price, source, created_by, arrived_at, started_at)
  values (t.salon_id, v_client, t.called_member_id, 'in_progress', v_at, v_at + make_interval(mins => t.minutes), v_total, 'queue', auth.uid(), t.created_at, now())
  returning id into v_appt;
  v_end := _appt_fill(t.salon_id, v_appt, t.called_member_id, v_services, v_at, v_comm);
  update appointments set ends_at = v_end where id = v_appt;

  update queue_tickets set state = 'serving', started_at = now(), appointment_id = v_appt where id = t.id;
  delete from queue_push where ticket_id = t.id;
  return v_appt;
end $$;

-- O QR anterior para de funcionar. Quem já tem senha continua com ela.
create or replace function public.queue_new_code(p_salon uuid) returns text
language plpgsql security definer set search_path to 'public'
as $$
declare v text;
begin
  if not coalesce(has_permission(p_salon, 'salon.manage'), false) then raise exception 'forbidden'; end if;
  update salons set queue_code = substr(replace(gen_random_uuid()::text, '-', ''), 1, 16) where id = p_salon returning queue_code into v;
  return v;
end $$;

-- Tudo o que a página da equipe mostra.
create or replace function public.queue_board(p_salon uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public'
as $$
declare d queue_days; s salons;
begin
  if not coalesce(has_permission(p_salon, 'queue.view'), false) then raise exception 'forbidden'; end if;
  select * into s from salons where id = p_salon;
  d := _queue_today(p_salon);
  return jsonb_build_object(
    'now', now(), 'open', d.id is not null, 'accepting', coalesce(d.accepting, false),
    'tolerance', s.queue_tolerance_min, 'max', s.queue_max,
    'done', (select count(*) from queue_tickets where day_id = d.id and state = 'done'),
    'gone', (select count(*) from queue_tickets where day_id = d.id and state in ('left', 'no_show', 'removed')),
    'members', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', coalesce(m.display_name, p.full_name, 'Profissional'), 'photo_url', m.photo_url,
        'on', q.id is not null and not q.paused, 'joined', q.id is not null,
        'serves', exists (select 1 from professional_services ps where ps.member_id = m.id),
        'serving', (select jsonb_build_object('id', k.id, 'client', k.client, 'since', k.since, 'until', k.until,
                      'price', case when has_permission(p_salon, 'appointments.view_all') or m.id = my_member_id(p_salon) then k.price end,
                      'services', (select coalesce(string_agg(a.name, ' + ' order by a.name), '') from appointment_services a where a.appointment_id = k.id),
                      'number', (select number from queue_tickets where appointment_id = k.id))
                    from _queue_current(m.id) k),
        'called', (select jsonb_build_object('id', t.id, 'called_at', t.called_at, 'calls', t.calls, 'skips', t.skips,
                     'can_skip', t.called_at <= now() - make_interval(mins => s.queue_tolerance_min))
                   from queue_tickets t where t.day_id = d.id and t.state = 'called' and t.called_member_id = m.id limit 1),
        'next', (select jsonb_build_object('at', b.starts_at, 'client', b.client) from _queue_booked(m.id) b order by b.starts_at limit 1))
      order by coalesce(m.display_name, p.full_name)), '[]')
      from salon_members m left join profiles p on p.id = m.profile_id left join queue_members q on q.day_id = d.id and q.member_id = m.id
      where m.salon_id = p_salon and m.is_active and m.role in ('professional', 'manager', 'owner')),
    'tickets', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'number', t.number, 'name', t.name, 'phone', t.phone, 'state', t.state, 'minutes', t.minutes,
        'member_id', t.member_id, 'called_member_id', t.called_member_id, 'created_at', t.created_at,
        'on_my_way', t.on_my_way_at is not null, 'skips', t.skips, 'est_at', f.starts_at,
        'services', (select coalesce(string_agg(x.name, ' + ' order by x.position), '') from queue_ticket_services x where x.ticket_id = t.id),
        -- Só a equipe vê: mostrar à cliente revelaria a agenda de outra pessoa.
        'booked_at', (select min(a.starts_at) from appointments a join clients c on c.id = a.client_id
                       where a.salon_id = p_salon and a.status in ('pending', 'confirmed') and normalize_br_phone(c.phone) = normalize_br_phone(t.phone)
                         and (a.starts_at at time zone 'America/Sao_Paulo')::date = _hoje_br()),
        'client', (select jsonb_build_object('id', c.id, 'name', c.full_name) from clients c
                    where c.salon_id = p_salon and normalize_br_phone(c.phone) = normalize_br_phone(t.phone) order by c.created_at limit 1))
      order by t.sort), '[]')
      from queue_tickets t left join _queue_forecast(p_salon) f on f.ticket_id = t.id
      where t.day_id = d.id and t.state in ('waiting', 'called')));
end $$;

-- O telão: número e primeiro nome, nunca o nome completo nem o celular.
create or replace function public.queue_tv(p_salon uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public'
as $$
declare d queue_days;
begin
  if not coalesce(is_salon_member(p_salon), false) then raise exception 'forbidden'; end if;
  d := _queue_today(p_salon);
  if d.id is null then return jsonb_build_object('open', false); end if;
  return jsonb_build_object('open', true, 'accepting', d.accepting,
    'code', (select queue_code from salons where id = p_salon),
    'waiting', (select count(*) from queue_tickets where day_id = d.id and state = 'waiting'),
    'calls', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'number', x.number, 'name', split_part(x.name, ' ', 1),
                'member', coalesce(split_part(btrim(m.display_name), ' ', 1), ''), 'state', x.state, 'calls', x.calls) order by x.last_called_at desc), '[]')
      from (select * from queue_tickets where day_id = d.id and state in ('called', 'serving', 'done') order by last_called_at desc limit 4) x
      left join salon_members m on m.id = x.called_member_id));
end $$;

-- ── Lado da cliente ─────────────────────────────────────────────────────────

-- Antes de pegar. Com `p_services`, a previsão é a daquele pedido; sem, a de um
-- atendimento de 30 minutos.
create or replace function public.public_queue_info(p_salon uuid, p_code text default null, p_services uuid[] default '{}', p_member uuid default null) returns jsonb
language plpgsql stable security definer set search_path to 'public'
as $$
declare d queue_days; s salons; v_min int; v_at timestamptz; v_who uuid; v_wait int; v_fim timestamptz;
begin
  select * into s from salons where id = p_salon;
  if not _queue_ready(p_salon) then return jsonb_build_object('enabled', false, 'open', false); end if;
  d := _queue_today(p_salon);
  if d.id is null then return jsonb_build_object('enabled', true, 'open', false, 'via_link', s.queue_via_link); end if;
  v_min := greatest(5, coalesce(nullif(_appt_total_span(p_salon, coalesce(p_services, '{}')), 0), 30));
  select f.starts_at, f.member_id into v_at, v_who from _queue_forecast(p_salon, v_min, coalesce(p_services, '{}'), p_member) f where f.ticket_id is null;
  select count(*) into v_wait from queue_tickets where day_id = d.id and state = 'waiting';
  v_fim := _queue_closing(p_salon, v_who);
  return jsonb_build_object('enabled', true, 'open', true, 'now', now(), 'accepting', d.accepting, 'via_link', s.queue_via_link,
    'allowed', s.queue_via_link or coalesce(p_code = s.queue_code, false),
    'waiting', v_wait, 'full', v_wait >= s.queue_max, 'est_at', v_at,
    'too_late', coalesce(v_at + make_interval(mins => v_min) > v_fim, false),
    'tolerance', s.queue_tolerance_min,
    'members', (select coalesce(jsonb_agg(q.member_id), '[]') from queue_members q join salon_members m on m.id = q.member_id and m.is_active
                 where q.day_id = d.id and not q.paused));
end $$;

-- A última senha de hoje deste aparelho.
create or replace function public.public_queue_mine(p_salon uuid, p_device text) returns jsonb
language sql stable security definer set search_path to 'public'
as $$
  select jsonb_build_object('now', now(), 'number', t.number, 'state', t.state, 'skips', t.skips, 'calls', t.calls, 'ahead', _queue_ahead(t.id),
    'est_at', (select f.starts_at from _queue_forecast(p_salon) f where f.ticket_id = t.id),
    'member', coalesce((select split_part(btrim(m.display_name), ' ', 1) from salon_members m where m.id = coalesce(t.called_member_id, t.member_id)), ''),
    'services', (select coalesce(string_agg(x.name, ' + ' order by x.position), '') from queue_ticket_services x where x.ticket_id = t.id),
    'on_my_way', t.on_my_way_at is not null, 'push', exists (select 1 from queue_push p where p.ticket_id = t.id),
    'notify_ahead', s.queue_notify_ahead, 'tolerance', s.queue_tolerance_min)
  from queue_tickets t join queue_days d on d.id = t.day_id join salons s on s.id = t.salon_id
  where t.salon_id = p_salon and d.day = _hoje_br() and t.device_token_hash = device_token_hash(p_device)
  order by t.number desc limit 1
$$;

create or replace function public.public_queue_join(p_salon uuid, p_code text, p_name text, p_phone text, p_services uuid[], p_member uuid, p_device text) returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare d queue_days; s salons; v_hash text := device_token_hash(p_device); v_fone text := normalize_br_phone(p_phone); v_info jsonb;
begin
  d := _queue_lock(p_salon);
  select * into s from salons where id = p_salon;
  if v_hash is null then raise exception 'queue_device'; end if;
  -- Toque repetido devolve a mesma senha.
  if exists (select 1 from queue_tickets where day_id = d.id and device_token_hash = v_hash and state in ('waiting', 'called', 'serving')) then
    return public_queue_mine(p_salon, p_device);
  end if;
  if not (s.queue_via_link or coalesce(p_code = s.queue_code, false)) then raise exception 'queue_code_invalid'; end if;
  if not d.accepting then raise exception 'queue_closed'; end if;
  if v_fone is null then raise exception 'telefone_invalido'; end if;
  v_info := public_queue_info(p_salon, p_code, p_services, p_member);
  if (v_info ->> 'full')::boolean then raise exception 'queue_full'; end if;
  if (v_info ->> 'too_late')::boolean then raise exception 'queue_too_late'; end if;
  perform _queue_insert(d, p_name, '+' || v_fone, p_services, p_member, case when coalesce(p_code = s.queue_code, false) then 'qr' else 'link' end, v_hash);
  return public_queue_mine(p_salon, p_device);
end $$;

-- A senha ativa deste aparelho, com o dia travado.
create or replace function public._queue_of_device(p_salon uuid, p_device text) returns public.queue_tickets
language plpgsql security definer set search_path to 'public'
as $$
declare d queue_days := _queue_lock(p_salon); t queue_tickets;
begin
  select * into t from queue_tickets where day_id = d.id and device_token_hash = device_token_hash(p_device) and state in ('waiting', 'called');
  if t.id is null then raise exception 'queue_changed'; end if;
  return t;
end $$;

create or replace function public.public_queue_on_my_way(p_salon uuid, p_device text) returns void
language plpgsql security definer set search_path to 'public'
as $$
declare t queue_tickets := _queue_of_device(p_salon, p_device);
begin update queue_tickets set on_my_way_at = coalesce(on_my_way_at, now()) where id = t.id; end $$;

create or replace function public.public_queue_leave(p_salon uuid, p_device text) returns void
language plpgsql security definer set search_path to 'public'
as $$
declare t queue_tickets := _queue_of_device(p_salon, p_device);
begin
  perform _queue_end(t.id, 'left');
  perform _queue_moved(t.day_id);
end $$;

create or replace function public.public_queue_push(p_salon uuid, p_device text, p_token text) returns void
language plpgsql security definer set search_path to 'public'
as $$
declare t queue_tickets := _queue_of_device(p_salon, p_device);
begin
  insert into queue_push (ticket_id, token) values (t.id, p_token) on conflict (ticket_id) do update set token = excluded.token;
  -- Já está perto e olhando para a tela: o próximo aviso é o da vez.
  update queue_tickets set notified_at = now() where id = t.id and notified_at is null
     and _queue_ahead(t.id) <= (select queue_notify_ahead from salons where id = p_salon);
end $$;

-- ── Ligação com a agenda ────────────────────────────────────────────────────

-- Horários reais. "Chegou" guarda a chegada; o início é o toque em "Começar".
create or replace function public.appointments_real_times() returns trigger
language plpgsql set search_path to 'public'
as $$ begin
  if new.status = 'in_progress' then new.arrived_at := coalesce(new.arrived_at, now());
  elsif new.status = 'completed' then new.finished_at := coalesce(new.finished_at, now()); end if;
  if new.status <> 'completed' then new.finished_at := null; end if;
  if new.status in ('pending', 'confirmed') then new.arrived_at := null; new.started_at := null; end if;
  return new;
end $$;
drop trigger if exists appointments_real_times on public.appointments;
create trigger appointments_real_times before update of status on public.appointments
  for each row when (old.status is distinct from new.status) execute function public.appointments_real_times();

-- A senha acompanha o agendamento que nasceu dela, e a fila anda quando
-- alguém libera. Falha aqui não pode impedir a baixa do atendimento.
create or replace function public.appointments_queue_sync() returns trigger
language plpgsql security definer set search_path to 'public'
as $$
declare v_day uuid;
begin
  if tg_op = 'DELETE' then
    update queue_tickets set state = 'removed', ended_at = now() where appointment_id = old.id and state = 'serving';
    return old;
  end if;
  update queue_tickets set
      state = case new.status when 'completed' then 'done' when 'no_show' then 'no_show' when 'cancelled' then 'removed' else 'serving' end,
      ended_at = case when new.status in ('completed', 'no_show', 'cancelled') then now() end
   where appointment_id = new.id;
  if new.status in ('completed', 'no_show', 'cancelled') then
    v_day := (_queue_today(new.salon_id)).id;
    if v_day is not null then perform _queue_moved(v_day); end if;
  end if;
  return new;
exception when others then
  raise warning 'appointments_queue_sync falhou (agendamento %): %', old.id, sqlerrm;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists appointments_queue_sync on public.appointments;
create trigger appointments_queue_sync after update of status on public.appointments
  for each row when (old.status is distinct from new.status) execute function public.appointments_queue_sync();
drop trigger if exists appointments_queue_gone on public.appointments;
create trigger appointments_queue_gone before delete on public.appointments for each row execute function public.appointments_queue_sync();

-- Excluir a cliente apaga o nome e o celular dela das senhas também.
create or replace function public.clients_forget_queue() returns trigger
language plpgsql security definer set search_path to 'public'
as $$ begin
  update queue_tickets set name = '', phone = null, device_token_hash = null
   where salon_id = old.salon_id and state not in ('waiting', 'called')
     and (phone = '+' || normalize_br_phone(old.phone) or appointment_id in (select id from appointments where client_id = old.id));
  return old;
end $$;
drop trigger if exists clients_forget_queue on public.clients;
create trigger clients_forget_queue before delete on public.clients for each row execute function public.clients_forget_queue();

-- Funções que já existem: altera só o trecho, na definição viva. Se ele não
-- estiver lá exatamente uma vez, a migração para e nada muda.
do $$
declare r record; d text;
begin
  for r in
    select * from (values
      ('public.book_appointment',
       'perform _exige_agenda_online(p_salon);',
       'perform _exige_agenda_online(p_salon);' || chr(10) || '  perform _queue_blocks(p_salon, p_starts_at);'),
      ('public.public_reschedule_appointment',
       'perform _exige_agenda_online(v_appt.salon_id);',
       'perform _exige_agenda_online(v_appt.salon_id);' || chr(10) || '  perform _queue_blocks(v_appt.salon_id, p_new_starts_at);'),
      -- Quem veio da fila já está na cadeira: sem "novo agendamento" nem confirmação.
      ('public.notify_appointment_event',
       'if NEW.status in (''cancelled'', ''no_show'', ''completed'') then return NEW; end if;',
       'if NEW.status in (''cancelled'', ''no_show'', ''completed'') or NEW.source = ''queue'' then return NEW; end if;'),
      ('public.whatsapp_on_appointment',
       'if NEW.status not in (''cancelled'', ''no_show'', ''completed'') then',
       'if NEW.status not in (''cancelled'', ''no_show'', ''completed'') and NEW.source <> ''queue'' then'),
      ('public.reset_demo_salon',
       'delete from appointment_services where salon_id = p_salon;',
       'delete from queue_days where salon_id = p_salon;' || chr(10) || '  delete from appointment_services where salon_id = p_salon;')
    ) as x(funcao, antigo, novo)
  loop
    d := pg_get_functiondef(r.funcao::regproc);
    continue when position(r.novo in d) > 0;
    if (length(d) - length(replace(d, r.antigo, ''))) / length(r.antigo) <> 1 then
      raise exception '%: trecho esperado não encontrado; nada foi alterado', r.funcao;
    end if;
    execute replace(d, r.antigo, r.novo);
  end loop;
end $$;

-- ── Quem pode chamar o quê ──────────────────────────────────────────────────
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as assinatura, p.proname as nome from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and (p.proname like '\_queue\_%' or p.proname like 'queue\_%' or p.proname like 'public\_queue\_%'
            or p.proname in ('appointments_real_times', 'appointments_queue_sync', 'clients_forget_queue'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.assinatura);
    execute format('grant execute on function %s to service_role', f.assinatura);
    if f.nome like 'public\_queue\_%' then
      execute format('grant execute on function %s to anon, authenticated', f.assinatura);
    elsif f.nome like 'queue\_%' and f.nome <> 'queue_notice' then
      execute format('grant execute on function %s to authenticated', f.assinatura);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
