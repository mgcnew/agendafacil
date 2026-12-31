-- Fila de senhas: a equipe vê quem desistiu, em vez de a senha só sumir da lista.
-- Muda apenas `queue_board`, que ganha a lista `left`. Pode rodar duas vezes.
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
      where t.day_id = d.id and t.state in ('waiting', 'called')),
    -- Quem desistiu pelo celular hoje. Chamada e não atendida: `called_member_id` diz quem ficou esperando.
    'left', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'number', t.number, 'name', t.name, 'left_at', t.ended_at, 'called_member_id', t.called_member_id,
        'services', (select coalesce(string_agg(x.name, ' + ' order by x.position), '') from queue_ticket_services x where x.ticket_id = t.id))
      order by t.ended_at desc, t.number desc), '[]')
      from queue_tickets t where t.day_id = d.id and t.state = 'left'));
end $$;
