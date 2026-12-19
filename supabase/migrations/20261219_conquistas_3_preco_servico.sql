-- Caixa: o vale de "serviço grátis" precisa do preço desse serviço no
-- atendimento para mostrar o desconto antes de cobrar (o valor que vale é o
-- calculado em finalize_appointment).
create or replace function public.appointment_rewards(p_appointment uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_salon uuid; v_client uuid;
begin
  select salon_id, client_id into v_salon, v_client from appointments where id = p_appointment;
  if v_salon is null then raise exception 'appointment_not_found'; end if;
  if not coalesce(is_salon_member(v_salon), false) then raise exception 'forbidden'; end if;
  if v_client is null then return '[]'::jsonb; end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id,
      'title', cat.title,
      'label', reward_label(r.type, r.value, r.service_name),
      'type', r.type,
      'value', r.value,
      'service_id', r.service_id,
      'service_name', r.service_name,
      'service_price', (select max(asv.price) from appointment_services asv
                        where asv.appointment_id = p_appointment and asv.service_id = r.service_id),
      'expires_at', r.expires_at
    ) order by r.expires_at)
    from client_rewards r
    join achievement_catalog() cat on cat.key = r.badge_key
    where r.client_id = v_client and r.used_at is null and r.expires_at > now()
  ), '[]'::jsonb);
end;
$function$;
