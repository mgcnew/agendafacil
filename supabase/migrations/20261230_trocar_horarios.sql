-- Trocar dois agendamentos de lugar, sem cancelar nenhum.
--
-- Cada cliente leva o próprio serviço, preço, sinal e fotos; o que troca é dia,
-- horário e profissional. As duas mudanças saem juntas ou nenhuma sai.
--
-- p_apply = false só calcula: a tela mostra o resultado e os conflitos com a
-- MESMA conta que depois grava.

create or replace function public.swap_appointments(
  p_a uuid, p_b uuid,
  -- horários que a tela mostrava: se alguém mexeu no meio, não troca às cegas
  p_a_start timestamptz, p_b_start timestamptz,
  p_apply boolean default false,
  p_force boolean default false,
  p_notify_a boolean default false,
  p_notify_b boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare
  a appointments; b appointments; r appointments; o appointments; n appointments;
  v_a_new timestamptz; v_b_new timestamptz; v_new timestamptz;
  v_member uuid; v_tz text; v_simult boolean; v_dur interval;
  v_manage boolean; v_proprio boolean; v_whats boolean;
  v_conf jsonb := '[]'; v_aviso jsonb := '[]';
  c record; i int;
begin
  if p_a = p_b then raise exception 'same_slot'; end if;
  -- Sempre na mesma ordem: duas trocas ao mesmo tempo não se travam.
  perform 1 from appointments where id in (p_a, p_b) order by id for update;
  select * into a from appointments where id = p_a;
  select * into b from appointments where id = p_b;
  if a.id is null or b.id is null or a.salon_id <> b.salon_id then raise exception 'not_found'; end if;

  v_manage := coalesce(has_permission(a.salon_id, 'appointments.manage'), false);
  v_proprio := coalesce(a.member_id = my_member_id(a.salon_id) and b.member_id = a.member_id, false);
  if not (v_manage or v_proprio) then raise exception 'forbidden'; end if;

  if a.status not in ('pending', 'confirmed') or b.status not in ('pending', 'confirmed') then
    raise exception 'not_reschedulable';
  end if;
  -- Domicílio tem deslocamento reservado antes e depois: remarcar um por vez.
  if a.service_mode = 'home' or b.service_mode = 'home' then raise exception 'home_not_swappable'; end if;
  if a.starts_at is distinct from p_a_start or b.starts_at is distinct from p_b_start then raise exception 'changed'; end if;
  if a.starts_at = b.starts_at and a.member_id = b.member_id then raise exception 'same_slot'; end if;

  select coalesce(timezone, 'America/Sao_Paulo'), coalesce(allow_simultaneous, false)
    into v_tz, v_simult from salons where id = a.salon_id;

  v_a_new := b.starts_at;
  v_b_new := a.starts_at;
  -- Mesma profissional e durações diferentes: quem vai para depois começa
  -- quando a outra termina. Colados, continuam colados.
  if a.member_id = b.member_id then
    if a.ends_at <= b.starts_at then
      v_a_new := a.starts_at + (b.ends_at - b.starts_at);
      if a.ends_at < b.starts_at then v_a_new := greatest(v_a_new, b.starts_at); end if;
    elsif b.ends_at <= a.starts_at then
      v_b_new := b.starts_at + (a.ends_at - a.starts_at);
      if b.ends_at < a.starts_at then v_b_new := greatest(v_b_new, a.starts_at); end if;
    end if;
  end if;

  for i in 1..2 loop
    if i = 1 then r := a; o := b; v_new := v_a_new; else r := b; o := a; v_new := v_b_new; end if;
    v_member := o.member_id;
    v_dur := r.ends_at - r.starts_at;

    for c in
      select distinct x.starts_at, x.ends_at, coalesce(cl.full_name, 'Cliente') as nome
        from appointment_segments mine
        join appointment_segments s on s.member_id = v_member
         and s.starts_at < mine.ends_at + (v_new - r.starts_at)
         and s.ends_at > mine.starts_at + (v_new - r.starts_at)
        join appointments x on x.id = s.appointment_id
        left join clients cl on cl.id = x.client_id
       where mine.appointment_id = r.id and x.id not in (a.id, b.id)
         and x.status not in ('cancelled', 'no_show')
       order by 1
    loop
      v_conf := v_conf || jsonb_build_object('who', case i when 1 then 'a' else 'b' end, 'kind', 'busy',
        'name', c.nome, 'starts_at', c.starts_at, 'ends_at', c.ends_at);
    end loop;

    for c in
      select k.starts_at, k.ends_at from schedule_blocks k
       where k.salon_id = r.salon_id and (k.member_id = v_member or k.member_id is null)
         and (k.appointment_id is null or k.appointment_id not in (a.id, b.id))
         and k.starts_at < v_new + v_dur and k.ends_at > v_new
       order by 1
    loop
      v_conf := v_conf || jsonb_build_object('who', case i when 1 then 'a' else 'b' end, 'kind', 'blocked',
        'starts_at', c.starts_at, 'ends_at', c.ends_at);
    end loop;

    if r.client_id is not null and not v_simult then
      for c in
        select x.starts_at, x.ends_at from appointments x
         where x.client_id = r.client_id and x.salon_id = r.salon_id and x.id not in (a.id, b.id)
           and x.status not in ('cancelled', 'no_show')
           and x.starts_at < v_new + v_dur and x.ends_at > v_new
         order by 1
      loop
        v_conf := v_conf || jsonb_build_object('who', case i when 1 then 'a' else 'b' end, 'kind', 'client_busy',
          'starts_at', c.starts_at, 'ends_at', c.ends_at);
      end loop;
    end if;

    -- Avisos: não impedem, mas quem troca precisa ver.
    if not exists (
      select 1 from working_hours w
       where w.salon_id = r.salon_id and w.weekday = extract(dow from v_new at time zone v_tz)
         and case when exists (select 1 from working_hours z where z.salon_id = r.salon_id and z.member_id = v_member
                                and z.weekday = extract(dow from v_new at time zone v_tz))
                  then w.member_id = v_member else w.member_id is null end
         and ((v_new at time zone v_tz)::date + w.start_time) <= v_new at time zone v_tz
         and ((v_new at time zone v_tz)::date + w.end_time) >= (v_new + v_dur) at time zone v_tz
    ) then
      v_aviso := v_aviso || jsonb_build_object('who', case i when 1 then 'a' else 'b' end, 'kind', 'off_hours');
    end if;
    if v_member <> r.member_id and exists (
      select 1 from appointment_services s
       where s.appointment_id = r.id and s.service_id is not null
         and exists (select 1 from professional_services p where p.service_id = s.service_id)
         and not exists (select 1 from professional_services p where p.service_id = s.service_id and p.member_id = v_member)
    ) then
      v_aviso := v_aviso || jsonb_build_object('who', case i when 1 then 'a' else 'b' end, 'kind', 'not_offered');
    end if;
  end loop;

  if p_apply then
    -- Encaixe é só de quem gerencia a agenda.
    if jsonb_array_length(v_conf) > 0 and not (p_force and v_manage) then raise exception 'slot_taken'; end if;

    select exists (select 1 from whatsapp_instances w
                    where w.salon_id = a.salon_id and w.status = 'connected' and w.send_booking_receipt) into v_whats;
    for i in 1..2 loop
      if i = 1 then r := a; o := b; v_new := v_a_new; else r := b; o := a; v_new := v_b_new; end if;
      -- p_force: os conflitos já foram vistos acima, sem contar um contra o outro.
      n := _appt_move(r.id, v_new, o.member_id, true, false);
      -- Parecido com _appt_reschedule_notify, menos a lista de espera: na troca
      -- nenhuma vaga abriu. Falha de aviso não desfaz a troca.
      begin
        insert into notifications (salon_id, recipient_id, type, title, body, data)
        select n.salon_id, m.profile_id, 'appointment_rescheduled', q.aviso->>'title', q.aviso->>'body',
               jsonb_build_object('appointment_id', n.id, 'event', 'rescheduled',
                                  'starts_at', n.starts_at, 'from_starts_at', r.starts_at)
          from salon_members m
          cross join lateral (select appointment_notice(n.id, 'rescheduled', m.profile_id, true) as aviso) q
         where m.salon_id = n.salon_id and m.is_active and m.profile_id is not null and q.aviso is not null
           and m.profile_id is distinct from auth.uid() and m.id in (n.member_id, r.member_id);
        if v_whats and (case i when 1 then p_notify_a else p_notify_b end) then
          perform whatsapp_enqueue(n.id, 'reschedule_notice', interval '30 seconds');
        end if;
      exception when others then
        raise warning 'swap_appointments (avisos) falhou (agendamento %): %', n.id, sqlerrm;
      end;
    end loop;
  end if;

  return jsonb_build_object(
    'a', jsonb_build_object('starts_at', v_a_new, 'ends_at', v_a_new + (a.ends_at - a.starts_at), 'member_id', b.member_id),
    'b', jsonb_build_object('starts_at', v_b_new, 'ends_at', v_b_new + (b.ends_at - b.starts_at), 'member_id', a.member_id),
    'conflicts', v_conf, 'warnings', v_aviso, 'can_force', v_manage);
end $$;

revoke all on function public.swap_appointments(uuid, uuid, timestamptz, timestamptz, boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.swap_appointments(uuid, uuid, timestamptz, timestamptz, boolean, boolean, boolean, boolean) to authenticated, service_role;
