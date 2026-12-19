-- ─────────────────────────────────────────────────────────────────────────
-- Remarcação (2/2): trocar o horário de um agendamento sem cancelar
--
-- Antes, quem queria mudar de horário cancelava e marcava de novo: o horário
-- antigo podia ser pego no meio do caminho e se perdia o que estava ligado ao
-- agendamento (fotos de inspiração, ficha técnica, taxa de deslocamento).
--
-- Remarcar MOVE o mesmo agendamento: serviços, preço e comissão ficam (a
-- comissão só é recalculada se o salão trocar de profissional). Os segmentos
-- (inclusive pausas de processamento) e os bloqueios de deslocamento andam
-- juntos pelo mesmo intervalo.
--
--   public_reschedule_appointment   a cliente, pelo link (mesma checagem do
--                                   cancelar): até 2h antes, no máximo 2
--                                   vezes, mesmo profissional, só horário
--                                   que aparece na disponibilidade; não vale
--                                   para domicílio (deslocamento é com o salão).
--   reschedule_appointment          o salão, pelo painel: pode trocar de
--                                   profissional e forçar encaixe.
--   appointment_reschedules         histórico de cada troca (só leitura).
--
-- get_availability ganha p_ignore_appointment: sem isso o próprio horário
-- bloqueava a troca para perto dele (14:00 → 14:30 aparecia "ocupado").
-- ─────────────────────────────────────────────────────────────────────────

-- ── Modelo ───────────────────────────────────────────────────────────────
alter table public.appointments
  add column if not exists reschedule_count int not null default 0;

comment on column public.appointments.reschedule_count is
  'Quantas vezes a CLIENTE remarcou (o salão remarcar não conta).';

create table if not exists public.appointment_reschedules (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  from_starts_at timestamptz not null,
  to_starts_at timestamptz not null,
  from_member_id uuid references public.salon_members(id) on delete set null,
  to_member_id uuid references public.salon_members(id) on delete set null,
  by_client boolean not null default false,
  changed_by uuid,
  created_at timestamptz not null default now()
);

create index if not exists appointment_reschedules_appt_idx
  on public.appointment_reschedules (appointment_id, created_at desc);

alter table public.appointment_reschedules enable row level security;

drop policy if exists appt_resched_select on public.appointment_reschedules;
create policy appt_resched_select on public.appointment_reschedules
  for select using (
    has_permission(salon_id, 'appointments.view_all')
    or exists (
      select 1 from public.appointments a
      where a.id = appointment_reschedules.appointment_id
        and a.member_id = my_member_id(a.salon_id)
    )
  );
-- Sem policy de escrita: só as funções abaixo (security definer) gravam.
revoke all on public.appointment_reschedules from anon;
revoke insert, update, delete on public.appointment_reschedules from authenticated;

-- ── Conflito ignorando um agendamento ────────────────────────────────────
create or replace function public.segments_conflict_except(
  p_member uuid, p_start timestamptz, p_end timestamptz, p_ignore uuid
)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select exists (
    select 1 from appointment_segments seg
    join appointments a on a.id = seg.appointment_id
    where seg.member_id = p_member
      and a.status not in ('cancelled', 'no_show')
      and (p_ignore is null or a.id <> p_ignore)
      and seg.starts_at < p_end and seg.ends_at > p_start
  );
$function$;

revoke execute on function public.segments_conflict_except(uuid, timestamptz, timestamptz, uuid)
  from public, anon, authenticated;

-- ── Disponibilidade ──────────────────────────────────────────────────────
-- Mesmo corpo de antes; só aprendeu a ignorar o agendamento sendo remarcado
-- (os segmentos e os bloqueios de deslocamento dele).
drop function if exists public.get_availability(uuid, uuid, date, integer);

create function public.get_availability(
  p_salon uuid, p_member uuid, p_date date, p_duration integer,
  p_ignore_appointment uuid default null
)
 returns setof timestamptz
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_tz text; v_weekday int; v_has_member boolean;
  wh record; slot timestamptz; slot_end timestamptz;
  step interval := interval '15 minutes'; day_start timestamptz; day_end timestamptz;
begin
  select coalesce(timezone, 'America/Sao_Paulo') into v_tz from salons where id = p_salon;
  v_weekday := extract(dow from p_date);
  select exists(select 1 from working_hours where salon_id = p_salon and member_id = p_member and weekday = v_weekday) into v_has_member;

  for wh in
    select start_time, end_time from working_hours
    where salon_id = p_salon and weekday = v_weekday
      and ((v_has_member and member_id = p_member) or (not v_has_member and member_id is null))
    order by start_time
  loop
    day_start := (p_date + wh.start_time) at time zone v_tz;
    day_end   := (p_date + wh.end_time)   at time zone v_tz;
    slot := day_start;
    while slot + make_interval(mins => p_duration) <= day_end loop
      slot_end := slot + make_interval(mins => p_duration);
      if slot > now()
        and not segments_conflict_except(p_member, slot, slot_end, p_ignore_appointment)
        and not exists (
          select 1 from schedule_blocks b
          where b.salon_id = p_salon and (b.member_id = p_member or b.member_id is null)
            and (p_ignore_appointment is null or b.appointment_id is distinct from p_ignore_appointment)
            and b.starts_at < slot_end and b.ends_at > slot
        )
      then
        return next slot;
      end if;
      slot := slot + step;
    end loop;
  end loop;
end; $function$;

grant execute on function public.get_availability(uuid, uuid, date, integer, uuid)
  to anon, authenticated, service_role;

-- ── Lista de espera: aviso de vaga reaproveitável ────────────────────────
-- O laço que existia só no trigger de cancelamento vira função, para a
-- remarcação também avisar quem espera pelo dia que ficou livre.
create or replace function public._avisar_lista_espera(
  p_salon uuid, p_member uuid, p_client uuid, p_starts_at timestamptz
)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  r record;
  v_tz text;
  v_dia date;
  v_prof text;
  v_body text;
begin
  if p_starts_at <= now() + interval '2 hours' then return; end if;

  if not exists (
    select 1 from whatsapp_instances i
    where i.salon_id = p_salon and i.status = 'connected' and i.send_waitlist_open
  ) then
    return;
  end if;

  select s.timezone into v_tz from salons s where s.id = p_salon;
  v_dia := (p_starts_at at time zone v_tz)::date;

  select coalesce(m.display_name, p.full_name) into v_prof
  from salon_members m left join profiles p on p.id = m.profile_id
  where m.id = p_member;

  for r in
    select w.client_id, w.member_id
    from appointment_waitlist w
    where w.salon_id = p_salon
      and w.status = 'waiting'
      and w.preferred_date = v_dia
      and (w.member_id is null or w.member_id = p_member)
      and w.client_id is distinct from p_client
      -- Duas desistências na mesma manhã não viram duas mensagens.
      and not exists (
        select 1 from whatsapp_outbox o
        where o.client_id = w.client_id and o.kind = 'waitlist_open'
          and o.status in ('queued', 'sending', 'sent')
          and o.created_at > now() - interval '6 hours'
      )
    order by w.created_at
    limit 3
  loop
    v_body := whatsapp_preencher(
      whatsapp_template('waitlist_open', p_salon), 'waitlist_open', p_salon, r.client_id,
      jsonb_build_object(
        'data', to_char(p_starts_at at time zone v_tz, 'DD/MM'),
        'hora', to_char(p_starts_at at time zone v_tz, 'HH24:MI'),
        -- "com a Bianca" só quando ela pediu essa profissional; quem aceitava
        -- qualquer uma não precisa do nome.
        'com_quem', case when r.member_id is not null and coalesce(v_prof, '') <> ''
                         then ' com ' || split_part(v_prof, ' ', 1) else '' end
      )
    );
    -- p_teto = false: foi ela quem pediu para ser avisada.
    perform whatsapp_enfileirar_cliente(p_salon, r.client_id, 'waitlist_open', v_body, false);
  end loop;
end;
$function$;

revoke execute on function public._avisar_lista_espera(uuid, uuid, uuid, timestamptz)
  from public, anon, authenticated;

create or replace function public.whatsapp_avisar_lista_espera()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if NEW.status = 'cancelled' and OLD.status in ('pending', 'confirmed') then
    perform _avisar_lista_espera(NEW.salon_id, NEW.member_id, NEW.client_id, NEW.starts_at);
  end if;
  return NEW;
exception when others then
  raise warning 'whatsapp_avisar_lista_espera falhou (agendamento %): %', NEW.id, sqlerrm;
  return NEW;
end;
$function$;

-- ── Texto do aviso (sino e push) ─────────────────────────────────────────
create or replace function public.appointment_notice(
  p_appointment uuid, p_event text, p_recipient uuid default null, p_health boolean default false
)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  r record;
  v_quem text;
  v_saud text := '';
  v_title text;
  v_body text;
  v_extra text := '';
  v_espera int;
  v_de timestamptz;
  v_pela_cliente boolean;
begin
  select
    btrim(coalesce(c.full_name, 'Cliente')) as cliente,
    c.alert_summary as ficha,
    btrim(coalesce(pm.full_name, '')) as prof,
    m.profile_id as prof_id,
    a.starts_at, a.member_id, a.salon_id, a.service_mode, a.home_address,
    s.timezone,
    coalesce(
      (select string_agg(x.name, ' + ' order by x.name)
         from appointment_services x where x.appointment_id = a.id),
      'Atendimento'
    ) as servicos
  into r
  from appointments a
  join salons s on s.id = a.salon_id
  left join clients c on c.id = a.client_id
  left join salon_members m on m.id = a.member_id
  left join profiles pm on pm.id = m.profile_id
  where a.id = p_appointment;

  if r is null then return null; end if;

  v_quem := case
    when p_recipient is not null and p_recipient = r.prof_id then 'você'
    when nullif(r.prof, '') is not null then split_part(r.prof, ' ', 1)
    else null
  end;

  if p_recipient is not null then
    select 'Olá, ' || split_part(btrim(p.full_name), ' ', 1) || '! '
      into v_saud
    from profiles p where p.id = p_recipient and nullif(btrim(p.full_name), '') is not null;
    v_saud := coalesce(v_saud, '');
  end if;

  if p_event = 'created' then
    v_title := 'Novo agendamento';
    if p_recipient is not null then
      v_body := v_saud || r.cliente || ' marcou ' || r.servicos ||
                ' para ' || data_amigavel(r.starts_at, r.timezone) ||
                coalesce(', com ' || v_quem, '') || '.';
    else
      v_body := r.cliente || ' · ' || r.servicos || ' · ' ||
                data_amigavel(r.starts_at, r.timezone) ||
                coalesce(' · com ' || v_quem, '');
    end if;

  elsif p_event = 'cancelled' then
    v_title := 'Agendamento cancelado';

    select count(*) into v_espera
    from appointment_waitlist w
    where w.salon_id = r.salon_id
      and w.status = 'waiting'
      and w.preferred_date = (r.starts_at at time zone r.timezone)::date
      and (w.member_id is null or w.member_id = r.member_id);

    if p_recipient is not null then
      v_body := v_saud || r.cliente || ' desmarcou ' || r.servicos ||
                ' de ' || data_amigavel(r.starts_at, r.timezone) || '.';
      if v_espera > 0 then
        v_body := v_body || E'\n🔁 ' ||
          case when v_espera = 1 then '1 pessoa está' else v_espera || ' pessoas estão' end ||
          ' na lista de espera desse dia.';
      end if;
    else
      v_body := r.cliente || ' · ' || r.servicos || ' · ' ||
                data_amigavel(r.starts_at, r.timezone) ||
                case when v_espera > 0 then ' · ' || v_espera || ' na lista de espera' else '' end;
    end if;

  elsif p_event = 'rescheduled' then
    select x.from_starts_at, x.by_client into v_de, v_pela_cliente
    from appointment_reschedules x
    where x.appointment_id = p_appointment
    order by x.created_at desc
    limit 1;
    if v_de is null then return null; end if;

    v_title := 'Horário remarcado';
    if p_recipient is not null then
      v_body := v_saud ||
                case when v_pela_cliente
                  then r.cliente || ' remarcou ' || r.servicos
                  else 'O horário de ' || r.cliente || ' (' || r.servicos || ') foi remarcado'
                end ||
                ' de ' || data_amigavel(v_de, r.timezone) ||
                ' para ' || data_amigavel(r.starts_at, r.timezone) ||
                coalesce(', com ' || v_quem, '') || '.';
    else
      v_body := r.cliente || ' · ' || r.servicos || ' · ' ||
                data_amigavel(v_de, r.timezone) || ' → ' ||
                data_amigavel(r.starts_at, r.timezone) ||
                coalesce(' · com ' || v_quem, '');
    end if;

  elsif p_event = 'reminder' then
    v_title := 'Amanhã você tem horário';
    if p_recipient is not null then
      v_body := v_saud || r.cliente || ' tem ' || r.servicos || ' ' ||
                data_amigavel(r.starts_at, r.timezone) ||
                coalesce(', com ' || v_quem, '') || '.';
    else
      v_body := r.cliente || ' · ' || r.servicos || ' · ' ||
                data_amigavel(r.starts_at, r.timezone);
    end if;

  elsif p_event = 'confirmed' then
    v_title := 'Cliente confirmou';
    if p_recipient is not null then
      v_body := v_saud || r.cliente || ' confirmou o horário de ' ||
                data_amigavel(r.starts_at, r.timezone) || '.';
    else
      v_body := r.cliente || ' confirmou · ' || data_amigavel(r.starts_at, r.timezone);
    end if;

  else
    return null;
  end if;

  if r.service_mode = 'home' then
    v_extra := v_extra || case when p_recipient is not null
      then E'\n🏠 Em domicílio: ' || coalesce(r.home_address, 'endereço na ficha')
      else ' · em domicílio' end;
  end if;

  if nullif(btrim(coalesce(r.ficha, '')), '') is not null then
    v_extra := v_extra || case
      when p_health then E'\n⚠️ Ficha: ' || r.ficha || ' — confira os cuidados antes.'
      when p_recipient is not null then E'\n⚠️ Tem observações na ficha — confira antes.'
      else ' ⚠️ tem observações na ficha'
    end;
  end if;

  return jsonb_build_object('title', v_title, 'body', v_body || v_extra);
end;
$function$;

-- ── Mensagens de WhatsApp do novo horário ────────────────────────────────
insert into public.whatsapp_templates (salon_id, kind, body)
select null, 'reschedule_notice', t.body
from (values
  (E'Oi, {cliente}! Seu horário foi remarcado 💚\n\n📅 {data} às {hora}\n💇 {servico}\n\nSe precisar mudar de novo, é só me chamar por aqui.{assinatura}{rodape}'),
  (E'{cliente}, anotei a mudança! ✨\n\n📅 Novo horário: {data} · {hora}\n💇 {servico}\n\nTe espero!{assinatura}{rodape}'),
  (E'Prontinho, {cliente}! Seu horário no *{salao}* agora é:\n\n📅 {data} às {hora}\n💇 {servico}{assinatura}{rodape}')
) as t(body)
where not exists (
  select 1 from public.whatsapp_templates w
  where w.kind = 'reschedule_notice' and w.salon_id is null
);

-- ── Núcleo: mover o agendamento ──────────────────────────────────────────
create or replace function public._appt_move(
  p_appt uuid, p_new_start timestamptz, p_new_member uuid,
  p_force boolean, p_by_client boolean
)
 returns appointments
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_old appointments;
  v_new appointments;
  v_delta interval;
  v_member uuid;
  v_comm numeric;
  v_chair boolean;
  v_allow boolean;
  seg record;
begin
  select * into v_old from appointments where id = p_appt for update;
  if not found then raise exception 'not_found'; end if;
  if v_old.status not in ('pending', 'confirmed') then raise exception 'not_reschedulable'; end if;

  v_member := coalesce(p_new_member, v_old.member_id);
  v_delta := p_new_start - v_old.starts_at;
  if v_delta = interval '0' and v_member = v_old.member_id then raise exception 'same_slot'; end if;

  if v_member <> v_old.member_id then
    select coalesce(commission_percent, 0) into v_comm
    from salon_members where id = v_member and salon_id = v_old.salon_id and is_active;
    if not found then raise exception 'invalid_member'; end if;
  end if;

  if not p_force then
    for seg in select starts_at, ends_at from appointment_segments where appointment_id = p_appt loop
      if segments_conflict_except(v_member, seg.starts_at + v_delta, seg.ends_at + v_delta, p_appt) then
        raise exception 'slot_taken';
      end if;
    end loop;

    if exists (
      select 1 from schedule_blocks b
      where b.salon_id = v_old.salon_id
        and (b.member_id = v_member or b.member_id is null)
        and b.appointment_id is distinct from p_appt
        and b.starts_at < v_old.ends_at + v_delta and b.ends_at > p_new_start
    ) then
      raise exception 'slot_blocked';
    end if;

    select allow_simultaneous into v_allow from salons where id = v_old.salon_id;
    if v_old.client_id is not null and not coalesce(v_allow, false) and exists (
      select 1 from appointments a
      where a.client_id = v_old.client_id and a.id <> p_appt
        and a.status not in ('cancelled', 'no_show')
        and a.starts_at < v_old.ends_at + v_delta and a.ends_at > p_new_start
    ) then
      raise exception 'client_busy';
    end if;
  end if;

  update appointment_segments
     set starts_at = starts_at + v_delta, ends_at = ends_at + v_delta, member_id = v_member
   where appointment_id = p_appt;

  update schedule_blocks
     set starts_at = starts_at + v_delta, ends_at = ends_at + v_delta,
         member_id = case when member_id is null then null else v_member end
   where appointment_id = p_appt;

  -- Outra profissional: a comissão passa a ser a dela (mesma regra de _appt_fill).
  if v_member <> v_old.member_id then
    v_chair := coalesce(
      (select employment_type = 'chair_rent' from salon_member_details where member_id = v_member), false);
    update appointment_services aps
       set commission_percent = x.comm,
           commission_amount = round(aps.price * x.comm / 100, 2)
      from (
        select a2.id,
               case when v_chair then 0 else coalesce(s.commission_percent, v_comm, 0) end as comm
        from appointment_services a2
        left join services s on s.id = a2.service_id
        where a2.appointment_id = p_appt
      ) x
     where aps.id = x.id;
  end if;

  update appointments
     set starts_at = starts_at + v_delta,
         ends_at = ends_at + v_delta,
         member_id = v_member,
         reminder_sent_at = null,
         reschedule_count = reschedule_count + case when p_by_client then 1 else 0 end,
         status = case when p_by_client and status = 'confirmed' then 'pending'::appointment_status else status end,
         updated_at = now()
   where id = p_appt
   returning * into v_new;

  insert into appointment_reschedules (
    salon_id, appointment_id, from_starts_at, to_starts_at,
    from_member_id, to_member_id, by_client, changed_by)
  values (
    v_old.salon_id, p_appt, v_old.starts_at, v_new.starts_at,
    v_old.member_id, v_member, p_by_client, auth.uid());

  -- O lembrete e o aviso de remarcação anteriores eram do horário velho.
  -- Desliga da fila (o índice único appointment_id+kind impediria o novo).
  update whatsapp_outbox
     set status = case when status = 'queued' then 'skipped'::whatsapp_outbox_status else status end,
         skip_reason = case when status = 'queued' then 'agendamento_remarcado' else skip_reason end,
         appointment_id = null,
         updated_at = now()
   where appointment_id = p_appt
     and kind in ('reminder_confirm', 'reschedule_notice');

  return v_new;
end;
$function$;

revoke execute on function public._appt_move(uuid, timestamptz, uuid, boolean, boolean)
  from public, anon, authenticated;

-- ── Avisos depois de mover ───────────────────────────────────────────────
-- Falha em aviso nunca desfaz a remarcação.
create or replace function public._appt_reschedule_notify(
  p_old appointments, p_new appointments, p_by_client boolean, p_notify_client boolean
)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_secret text;
  v_tz text;
begin
  begin
    -- Sino: a cliente remarcou → o salão inteiro (como agendamento novo);
    -- o salão remarcou → só as profissionais envolvidas, menos quem mexeu.
    insert into notifications (salon_id, recipient_id, type, title, body, data)
    select p_new.salon_id, m.profile_id, 'appointment_rescheduled',
           n.aviso->>'title', n.aviso->>'body',
           jsonb_build_object('appointment_id', p_new.id, 'event', 'rescheduled',
                              'starts_at', p_new.starts_at, 'from_starts_at', p_old.starts_at)
    from salon_members m
    cross join lateral (select appointment_notice(p_new.id, 'rescheduled', m.profile_id, true) as aviso) n
    where m.salon_id = p_new.salon_id and m.is_active and m.profile_id is not null
      and n.aviso is not null
      and m.profile_id is distinct from auth.uid()
      and (p_by_client or m.id in (p_new.member_id, p_old.member_id));

    if p_by_client then
      select decrypted_secret into v_secret
      from vault.decrypted_secrets where name = 'push_webhook_secret';
      if v_secret is not null then
        perform net.http_post(
          url := 'https://lllibsgqpvgmpurzmram.supabase.co/functions/v1/send-push',
          headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
          body := jsonb_build_object('event', 'rescheduled', 'appointment_id', p_new.id, 'salon_id', p_new.salon_id)
        );
      end if;
    end if;
  exception when others then
    raise warning '_appt_reschedule_notify (sino/push) falhou (agendamento %): %', p_new.id, sqlerrm;
  end;

  begin
    -- Vaga que abriu: só se mudou de dia ou de profissional (dentro do mesmo
    -- dia, com a mesma pessoa, ninguém da lista de espera ganhou nada).
    select coalesce(timezone, 'America/Sao_Paulo') into v_tz from salons where id = p_new.salon_id;
    if (p_old.starts_at at time zone v_tz)::date <> (p_new.starts_at at time zone v_tz)::date
       or p_old.member_id <> p_new.member_id then
      perform _avisar_lista_espera(p_old.salon_id, p_old.member_id, p_old.client_id, p_old.starts_at);
    end if;
  exception when others then
    raise warning '_appt_reschedule_notify (lista de espera) falhou (agendamento %): %', p_new.id, sqlerrm;
  end;

  begin
    -- Confirmação do novo horário para a cliente, se o salão manda
    -- confirmação de agendamento.
    if p_notify_client and exists (
      select 1 from whatsapp_instances i
      where i.salon_id = p_new.salon_id and i.status = 'connected' and i.send_booking_receipt
    ) then
      perform whatsapp_enqueue(p_new.id, 'reschedule_notice', interval '30 seconds');
    end if;
  exception when others then
    raise warning '_appt_reschedule_notify (whatsapp) falhou (agendamento %): %', p_new.id, sqlerrm;
  end;
end;
$function$;

revoke execute on function public._appt_reschedule_notify(appointments, appointments, boolean, boolean)
  from public, anon, authenticated;

-- ── Cliente (link público) ───────────────────────────────────────────────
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
  if not (
       (v_profile is not null and v_profile = auth.uid())
    or (device_token_hash(p_phone) is not null and v_appt.device_token_hash = device_token_hash(p_phone))
  ) then
    raise exception 'forbidden';
  end if;

  if v_appt.status not in ('pending', 'confirmed') then raise exception 'not_reschedulable'; end if;
  if v_appt.service_mode = 'home' then raise exception 'home_ask_salon'; end if;
  if v_appt.starts_at <= now() + interval '2 hours' then raise exception 'too_late'; end if;
  if v_appt.reschedule_count >= 2 then raise exception 'limit_reached'; end if;

  -- Só vale horário que a própria cliente veria como livre.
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

grant execute on function public.public_reschedule_appointment(uuid, timestamptz, text)
  to anon, authenticated;

-- ── Salão (painel) ───────────────────────────────────────────────────────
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
  if not (
       has_permission(v_appt.salon_id, 'appointments.manage')
    or (v_appt.member_id = my_member_id(v_appt.salon_id)
        and coalesce(p_member, v_appt.member_id) = v_appt.member_id)
  ) then
    raise exception 'forbidden';
  end if;

  v_new := _appt_move(p_appointment, p_new_starts_at, p_member, p_force, false);
  perform _appt_reschedule_notify(v_appt, v_new, false, p_notify_client);
  return v_new;
end;
$function$;

revoke execute on function public.reschedule_appointment(uuid, timestamptz, uuid, boolean, boolean)
  from public, anon;
grant execute on function public.reschedule_appointment(uuid, timestamptz, uuid, boolean, boolean)
  to authenticated;

-- ── "Meus agendamentos" passa a saber se dá para remarcar ────────────────
drop function if exists public.public_my_appointments(uuid, text);

create function public.public_my_appointments(p_salon uuid, p_phone text default null)
 returns table(
   id uuid, salon_id uuid, salon_name text, member_id uuid, member_name text,
   status appointment_status, starts_at timestamptz, ends_at timestamptz,
   total_price numeric, services text[],
   service_mode text, reschedule_count int
 )
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select a.id, a.salon_id, sl.name as salon_name,
    a.member_id,
    coalesce(sm.display_name, pr.full_name) as member_name,
    a.status, a.starts_at, a.ends_at, a.total_price,
    array(select name from appointment_services where appointment_id = a.id) as services,
    a.service_mode, a.reschedule_count
  from appointments a
  join salons sl on sl.id = a.salon_id
  join salon_members sm on sm.id = a.member_id
  join profiles pr on pr.id = sm.profile_id
  join clients c on c.id = a.client_id
  where a.salon_id = p_salon
    and (
      (auth.uid() is not null and c.profile_id = auth.uid())
      or (device_token_hash(p_phone) is not null and a.device_token_hash = device_token_hash(p_phone))
    )
  order by a.starts_at desc;
$function$;

grant execute on function public.public_my_appointments(uuid, text) to anon, authenticated;
