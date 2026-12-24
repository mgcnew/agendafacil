-- 1) Comissão somada no banco.
-- O app somava no servidor a partir da lista de serviços, e a API devolve no
-- máximo 1.000 linhas por pedido, sem avisar: salão com mais que isso no mês
-- via (e pagava) comissão a menos.
--
-- Quem vê o quê é a mesma regra das tabelas: serviços pela permissão
-- appointments.view_all ou os próprios; uso de pacote, por qualquer membro.
create or replace function public.commission_totals(
  p_salon uuid, p_from timestamptz, p_to timestamptz, p_member uuid default null
)
returns table (member_id uuid, name text, earned numeric)
language plpgsql stable security definer
set search_path to 'public'
as $function$
declare
  v_todos boolean := coalesce(has_permission(p_salon, 'appointments.view_all'), false);
  v_eu uuid := my_member_id(p_salon);
begin
  if not coalesce(is_salon_member(p_salon), false) then
    raise exception 'forbidden';
  end if;
  return query
  with linhas as (
    select a.member_id as mid, s.commission_amount as valor
    from appointments a
    join appointment_services s on s.appointment_id = a.id
    where a.salon_id = p_salon and a.status = 'completed'
      and a.starts_at >= p_from and a.starts_at <= p_to
      and (v_todos or a.member_id = v_eu)
      and (p_member is null or a.member_id = p_member)
    union all
    select r.member_id, r.commission_amount
    from package_redemptions r
    where r.salon_id = p_salon and r.member_id is not null
      and r.used_at >= p_from and r.used_at <= p_to
      and (p_member is null or r.member_id = p_member)
  )
  select l.mid,
         coalesce(m.display_name, p.full_name, 'Profissional')::text,
         coalesce(sum(l.valor), 0)::numeric
  from linhas l
  left join salon_members m on m.id = l.mid
  left join profiles p on p.id = m.profile_id
  group by l.mid, m.display_name, p.full_name;
end;
$function$;

revoke all on function public.commission_totals(uuid, timestamptz, timestamptz, uuid) from public, anon;
grant execute on function public.commission_totals(uuid, timestamptz, timestamptz, uuid) to authenticated, service_role;

-- 2) Agenda e sino ao vivo.
-- As telas já escutavam estas tabelas, mas a publicação estava vazia. O
-- Realtime aplica o RLS de cada pessoa antes de entregar a mudança.
do $$
declare t text;
begin
  foreach t in array array['appointments', 'schedule_blocks'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
