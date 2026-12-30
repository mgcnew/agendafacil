-- Salão sem acesso ao painel também deixa de receber agendamento pelo link: a
-- cliente marcaria um horário que ninguém do salão consegue ver.
--
-- A regra é uma só, usada pelo painel e pelo link: plano que vale agora, ou nulo
-- quando o acesso acabou (teste vencido, 3 dias de atraso, cancelada). Os horários já
-- marcados continuam valendo, e a cliente ainda pode ver e cancelar.

create or replace function public._plano_vigente(sub public.salon_subscriptions)
returns text
language sql
stable
set search_path to 'public'
as $$
  select case
    when sub.status = 'active' then sub.plan
    when sub.status = 'trialing' and sub.trial_ends_at > now() then 'pro'
    when sub.status = 'canceled' and sub.current_period_end > now() then sub.plan
    -- 3 dias de tolerância: ver 20261224_tolerancia_atraso.sql e GRACE_DAYS.
    when sub.status in ('past_due', 'trialing')
      and sub.asaas_subscription_id is not null
      and coalesce(sub.current_period_end, sub.trial_ends_at) + interval '3 days' > now()
      then sub.plan
  end;
$$;
revoke all on function public._plano_vigente(public.salon_subscriptions) from public, anon, authenticated;

create or replace function public.salon_access_status(p_slug text)
 returns table(status text, trial_ends_at timestamp with time zone, current_period_end timestamp with time zone, has_access boolean, plan text, effective_plan text, pending_plan text)
 language sql
 security definer
 set search_path to 'public'
as $function$
  select
    sub.status,
    sub.trial_ends_at,
    sub.current_period_end,
    acesso.effective_plan is not null as has_access,
    sub.plan,
    acesso.effective_plan,
    sub.pending_plan
  from public.salons s
  join public.salon_subscriptions sub on sub.salon_id = s.id
  cross join lateral (select public._plano_vigente(sub) as effective_plan) acesso
  where s.slug = p_slug
    and exists (
      select 1 from public.salon_members m
      where m.salon_id = s.id and m.profile_id = (select auth.uid())
    );
$function$;

-- Sem linha de assinatura, aberto: mesma escolha do painel, que não trava por engano.
create or replace function public.public_booking_open(p_salon uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    (select _plano_vigente(sub) is not null from salon_subscriptions sub where sub.salon_id = p_salon),
    true
  );
$$;
revoke all on function public.public_booking_open(uuid) from public;
grant execute on function public.public_booking_open(uuid) to anon, authenticated, service_role;

create or replace function public._exige_agenda_online(p_salon uuid)
returns void
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if not public_booking_open(p_salon) then raise exception 'agenda_pausada'; end if;
end;
$$;
revoke all on function public._exige_agenda_online(uuid) from public, anon, authenticated;

-- Daqui para baixo, as funções são as mesmas de antes com a trava no começo.

create or replace function public.book_appointment(p_salon uuid, p_member uuid, p_service_ids uuid[], p_starts_at timestamp with time zone, p_client_name text, p_client_phone text, p_notes text DEFAULT NULL::text, p_service_mode text DEFAULT 'salon'::text, p_address jsonb DEFAULT NULL::jsonb)
 RETURNS appointments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid(); v_total_price numeric(10,2) := 0;
  v_client uuid; v_appt appointments; v_comm numeric(5,2); v_end timestamptz;
  v_span int; v_allow boolean;
  v_on date := (p_starts_at at time zone 'America/Sao_Paulo')::date;
  v_home boolean := (p_service_mode = 'home');
  v_km numeric; v_fee numeric := 0; v_addr text;
  v_fone text := normalize_br_phone(p_client_phone);
begin
  perform _exige_agenda_online(p_salon);
  if array_length(p_service_ids, 1) is null then raise exception 'no_services'; end if;
  if v_fone is null then raise exception 'telefone_invalido'; end if;

  select coalesce(commission_percent, 0) into v_comm
  from salon_members where id = p_member and salon_id = p_salon and is_active;
  if not found then raise exception 'invalid_member'; end if;

  if not exists (select 1 from services where salon_id = p_salon and is_active and id = any(p_service_ids)) then
    raise exception 'invalid_services';
  end if;

  if v_home then
    if not exists (select 1 from salons where id = p_salon and home_service_enabled) then
      raise exception 'home_service_off';
    end if;
    if exists (
      select 1 from services
      where salon_id = p_salon and id = any(p_service_ids) and not allows_home_service
    ) then
      raise exception 'service_not_home';
    end if;
    v_addr := format_home_address(p_address);
    if v_addr is null or coalesce(btrim(p_address->>'street_number'), '') = '' then
      raise exception 'home_address_required';
    end if;
  end if;

  select coalesce(sum(effective_price(p_salon, id, price, price_type, v_on)), 0) into v_total_price
  from services where salon_id = p_salon and is_active and id = any(p_service_ids);

  v_span := _appt_total_span(p_salon, p_service_ids);
  v_end := p_starts_at + make_interval(mins => v_span);
  select allow_simultaneous into v_allow from salons where id = p_salon;

  perform _appt_check_conflicts(p_member, p_service_ids, p_starts_at);

  select id into v_client from clients
  where salon_id = p_salon and normalize_br_phone(phone) = v_fone
  limit 1;

  if v_client is null then
    insert into clients (salon_id, profile_id, full_name, phone)
    values (p_salon, v_uid, p_client_name, '+' || v_fone) returning id into v_client;
  else
    update clients set profile_id = coalesce(profile_id, v_uid), full_name = coalesce(full_name, p_client_name)
    where id = v_client;
  end if;

  if v_home then
    update clients set
      cep = coalesce(nullif(btrim(p_address->>'cep'), ''), cep),
      street = coalesce(nullif(btrim(p_address->>'street'), ''), street),
      street_number = coalesce(nullif(btrim(p_address->>'street_number'), ''), street_number),
      complement = nullif(btrim(coalesce(p_address->>'complement', '')), ''),
      neighborhood = coalesce(nullif(btrim(p_address->>'neighborhood'), ''), neighborhood),
      city = coalesce(nullif(btrim(p_address->>'city'), ''), city),
      state = coalesce(nullif(btrim(p_address->>'state'), ''), state)
    where id = v_client
    returning distance_km into v_km;

    if v_km is not null then
      v_fee := home_service_fee(p_salon, v_km);
      v_total_price := v_total_price + v_fee;
    end if;
  end if;

  if not coalesce(v_allow, false) and client_has_overlap(v_client, p_starts_at, v_end) then
    raise exception 'client_busy';
  end if;

  insert into appointments (
    salon_id, client_id, member_id, status, starts_at, ends_at, total_price,
    notes, source, created_by, service_mode, travel_km, travel_fee, home_address)
  values (
    p_salon, v_client, p_member, 'pending', p_starts_at, v_end, v_total_price,
    p_notes, 'booking_link', v_uid,
    case when v_home then 'home' else 'salon' end, v_km, v_fee, v_addr)
  returning * into v_appt;

  v_end := _appt_fill(p_salon, v_appt.id, p_member, p_service_ids, p_starts_at, v_comm);
  update appointments set ends_at = v_end where id = v_appt.id;
  v_appt.ends_at := v_end;
  return v_appt;
end;
$function$
;

create or replace function public.public_join_waitlist(p_salon uuid, p_client_name text, p_client_phone text, p_service_ids uuid[], p_date date, p_member uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text)
 RETURNS appointment_waitlist
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_client_id uuid;
  v_row appointment_waitlist;
begin
  perform _exige_agenda_online(p_salon);
  if auth.uid() is not null then
    select id into v_client_id from clients where salon_id = p_salon and profile_id = auth.uid();
  end if;

  if v_client_id is null and p_client_phone is not null then
    select id into v_client_id from clients where salon_id = p_salon and phone = p_client_phone;
  end if;

  if v_client_id is null then
    insert into clients (salon_id, full_name, phone, profile_id)
    values (p_salon, coalesce(nullif(p_client_name, ''), 'Cliente'), p_client_phone, auth.uid())
    returning id into v_client_id;
  end if;

  insert into appointment_waitlist (salon_id, client_id, member_id, service_ids, preferred_date, notes)
  values (p_salon, v_client_id, p_member, p_service_ids, p_date, p_notes)
  returning * into v_row;

  return v_row;
end;
$function$
;

create or replace function public.public_reschedule_appointment(p_appointment uuid, p_new_starts_at timestamp with time zone, p_phone text DEFAULT NULL::text)
 RETURNS appointments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_appt appointments;
  v_new appointments;
  v_profile uuid;
  v_tz text;
  v_span int;
begin
  select a.* into v_appt from appointments a where a.id = p_appointment;
  if not found then raise exception 'not_found'; end if;

  select c.profile_id into v_profile from clients c where c.id = v_appt.client_id;

  if not coalesce(
       (v_profile is not null and v_profile = auth.uid())
    or (device_token_hash(p_phone) is not null and v_appt.device_token_hash = device_token_hash(p_phone)),
    false
  ) then
    raise exception 'forbidden';
  end if;

  perform _exige_agenda_online(v_appt.salon_id);
  if v_appt.status not in ('pending', 'confirmed') then raise exception 'not_reschedulable'; end if;
  if v_appt.service_mode = 'home' then raise exception 'home_ask_salon'; end if;
  if v_appt.starts_at <= now() + interval '2 hours' then raise exception 'too_late'; end if;
  if v_appt.reschedule_count >= 2 then raise exception 'limit_reached'; end if;

  select coalesce(timezone, 'America/Sao_Paulo') into v_tz from salons where id = v_appt.salon_id;
  v_span := ceil(extract(epoch from (v_appt.ends_at - v_appt.starts_at)) / 60)::int;
  if not exists (
    select 1
    from get_availability(v_appt.salon_id, v_appt.member_id,
                          (p_new_starts_at at time zone v_tz)::date, v_span, v_appt.id) g
    where g = p_new_starts_at
  ) then
    raise exception 'slot_taken';
  end if;

  v_new := _appt_move(p_appointment, p_new_starts_at, null, false, true);
  perform _appt_reschedule_notify(v_appt, v_new, true, true);
  return v_new;
end;
$function$
;
