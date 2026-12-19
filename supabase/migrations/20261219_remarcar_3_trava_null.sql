-- ─────────────────────────────────────────────────────────────────────────
-- Remarcação (3/3): trava de dono à prova de NULL
--
-- `if not (a or b) then raise` NÃO barra quando a expressão dá NULL — e dá
-- NULL sempre que auth.uid() é nulo (visitante sem conta) e uma das
-- comparações envolve ele. Na prática:
--   * reschedule_appointment: alguém logado de OUTRO salão (my_member_id
--     nulo) passava pela checagem.
--   * public_reschedule_appointment e public_cancel_appointment: visitante
--     sem conta passava quando a cliente TINHA conta (profile_id preenchido)
--     — bastava saber o id do agendamento. O cancelar tinha esse furo desde
--     20260625.
-- coalesce(..., false) fecha os três.
-- ─────────────────────────────────────────────────────────────────────────

create or replace function public.public_cancel_appointment(p_appointment uuid, p_phone text default null)
 returns appointments
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_appt appointments;
  v_phone text;
  v_profile uuid;
begin
  select a.* into v_appt from appointments a where a.id = p_appointment;
  if not found then raise exception 'not_found'; end if;

  select c.phone, c.profile_id into v_phone, v_profile
  from clients c where c.id = v_appt.client_id;

  if not coalesce(
       (v_profile is not null and v_profile = auth.uid())
    or (device_token_hash(p_phone) is not null and v_appt.device_token_hash = device_token_hash(p_phone)),
    false
  ) then
    raise exception 'forbidden';
  end if;

  if v_appt.status not in ('pending', 'confirmed') then
    raise exception 'not_cancellable';
  end if;
  if v_appt.starts_at <= now() then
    raise exception 'too_late';
  end if;

  update appointments
     set status = 'cancelled', updated_at = now()
   where id = p_appointment
   returning * into v_appt;

  return v_appt;
end;
$function$;

create or replace function public.public_reschedule_appointment(
  p_appointment uuid,
  p_new_starts_at timestamptz,
  p_phone text default null
)
 returns appointments
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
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

  -- Mesma prova de dono do cancelar: conta logada ou a chave deste aparelho.
  if not coalesce(
       (v_profile is not null and v_profile = auth.uid())
    or (device_token_hash(p_phone) is not null and v_appt.device_token_hash = device_token_hash(p_phone)),
    false
  ) then
    raise exception 'forbidden';
  end if;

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
$function$;

create or replace function public.reschedule_appointment(
  p_appointment uuid,
  p_new_starts_at timestamptz,
  p_member uuid default null,
  p_force boolean default false,
  p_notify_client boolean default true
)
 returns appointments
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_appt appointments;
  v_new appointments;
begin
  select a.* into v_appt from appointments a where a.id = p_appointment;
  if not found then raise exception 'not_found'; end if;

  -- Quem gerencia a agenda remarca qualquer um; a profissional remarca os
  -- dela, sem passar para outra pessoa (mesma regra do appt_update).
  if not coalesce(
       has_permission(v_appt.salon_id, 'appointments.manage')
    or (v_appt.member_id = my_member_id(v_appt.salon_id)
        and coalesce(p_member, v_appt.member_id) = v_appt.member_id),
    false
  ) then
    raise exception 'forbidden';
  end if;

  v_new := _appt_move(p_appointment, p_new_starts_at, p_member, p_force, false);
  perform _appt_reschedule_notify(v_appt, v_new, false, p_notify_client);
  return v_new;
end;
$function$;
