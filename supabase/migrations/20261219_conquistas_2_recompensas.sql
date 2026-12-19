-- ─────────────────────────────────────────────────────────────────────────
-- Conquistas (v2): recompensas
--
-- O salão escolhe o que vale cada troféu e o nível máximo de cada selo:
-- desconto em %, valor em R$ ou um serviço grátis. Ao conquistar, a cliente
-- ganha um vale (client_rewards) com validade. O caixa mostra o vale ao
-- finalizar e, se usado, o desconto é calculado aqui no banco
-- (finalize_appointment.p_reward). Estornar a cobrança devolve o vale.
--
-- Só vale para o que for conquistado DEPOIS de configurar: ligar uma
-- recompensa não distribui vales para quem já tinha o troféu.
--
-- O agradecimento do WhatsApp ganha uma linha com o selo e o vale novos.
-- ─────────────────────────────────────────────────────────────────────────

alter table public.salons
  add column if not exists achievement_rewards jsonb not null default '{}'::jsonb,
  add column if not exists achievement_reward_days int not null default 90
    check (achievement_reward_days between 7 and 365);

comment on column public.salons.achievement_rewards is
  'Recompensa por conquista: {"<chave>": {"type": "percent"|"amount"|"service", "value": numero, "service_id": uuid}}';

create table if not exists public.client_rewards (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  badge_key text not null,
  tier int not null,
  type text not null check (type in ('percent', 'amount', 'service')),
  value numeric not null default 0,
  service_id uuid references public.services(id) on delete set null,
  service_name text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_appointment_id uuid references public.appointments(id) on delete set null,
  discount_amount numeric,
  unique (client_id, badge_key, tier)
);

create index if not exists client_rewards_client_idx on public.client_rewards (client_id);
create index if not exists client_rewards_appt_idx on public.client_rewards (used_appointment_id);

alter table public.client_rewards enable row level security;

drop policy if exists client_rewards_select on public.client_rewards;
create policy client_rewards_select on public.client_rewards
  for select using (
    is_salon_member(salon_id)
    or exists (
      select 1 from public.clients c
      where c.id = client_rewards.client_id and c.profile_id = (select auth.uid())
    )
  );
revoke all on public.client_rewards from anon;
revoke insert, update, delete on public.client_rewards from authenticated;

-- ── Textos ───────────────────────────────────────────────────────────────
create or replace function public.reward_label(p_type text, p_value numeric, p_service text)
 returns text
 language sql
 immutable
as $function$
  select case p_type
    when 'percent' then trim(to_char(p_value, 'FM990')) || '% de desconto'
    when 'amount'  then brl(p_value) || ' de desconto'
    when 'service' then coalesce(p_service, 'um serviço') || ' grátis'
  end;
$function$;

grant execute on function public.reward_label(text, numeric, text) to anon, authenticated;

-- Nome do nível ("Prata") igual ao da tela.
create or replace function public.achievement_tier_name(p_tiers int, p_tier int)
 returns text
 language sql
 immutable
as $function$
  select case
    when p_tiers <= 1 then null
    when p_tiers = 2 then case p_tier when 1 then 'Bronze' else 'Ouro' end
    else (array['Bronze', 'Prata', 'Ouro', 'Diamante', 'Lenda'])[p_tier]
  end;
$function$;

-- Recompensa configurada e válida para uma chave (null = sem recompensa).
create or replace function public._achievement_reward_cfg(p_salon salons, p_key text)
 returns jsonb
 language sql
 stable
 set search_path to 'public'
as $function$
  select case
    when cfg ->> 'type' = 'percent' and (cfg ->> 'value')::numeric between 1 and 100 then cfg
    when cfg ->> 'type' = 'amount'  and (cfg ->> 'value')::numeric > 0 then cfg
    when cfg ->> 'type' = 'service' and exists (
      select 1 from services s where s.id = (cfg ->> 'service_id')::uuid and s.salon_id = p_salon.id
    ) then cfg
  end
  from (select p_salon.achievement_rewards -> p_key as cfg) x;
$function$;

-- ── Sincronizar: grava os níveis e cria os vales ─────────────────────────
create or replace function public.sync_client_achievements(p_client uuid)
 returns int
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_salon salons;
  v_stats jsonb;
  v_novos int;
begin
  select s.* into v_salon from salons s join clients c on c.salon_id = s.id where c.id = p_client;
  if not found or not v_salon.achievements_enabled then return 0; end if;
  v_stats := _client_achievement_stats(p_client);

  with novos as (
    insert into client_achievements (salon_id, client_id, badge_key, tier)
    select v_salon.id, p_client, cat.key, g.tier
    from achievement_catalog() cat
    cross join lateral generate_subscripts(cat.tiers, 1) as g(tier)
    where cat.tiers[g.tier] <= (v_stats->>cat.key)::int
      and not (cat.key = any(v_salon.achievements_off))
      and not (cat.key in ('equipe', 'trofeu_equipe') and (v_stats->>'_pros_total')::int < 2)
      and not (cat.key = 'trofeu_completa' and (v_stats->>'_cats_total')::int < 2)
    on conflict (client_id, badge_key, tier) do nothing
    returning badge_key, tier
  ), vales as (
    -- Vale só no nível máximo (troféu = nível 1 de 1).
    insert into client_rewards (salon_id, client_id, badge_key, tier, type, value, service_id, service_name, expires_at)
    select v_salon.id, p_client, n.badge_key, n.tier,
           cfg ->> 'type',
           coalesce((cfg ->> 'value')::numeric, 0),
           s.id, s.name,
           now() + make_interval(days => v_salon.achievement_reward_days)
    from novos n
    join achievement_catalog() cat on cat.key = n.badge_key and n.tier = cardinality(cat.tiers)
    cross join lateral (select _achievement_reward_cfg(v_salon, n.badge_key) as cfg) c
    left join services s on s.id = (c.cfg ->> 'service_id')::uuid
    where c.cfg is not null
    on conflict (client_id, badge_key, tier) do nothing
    returning 1
  )
  select count(*) into v_novos from novos;

  return v_novos;
end;
$function$;

revoke execute on function public.sync_client_achievements(uuid) from public, anon, authenticated;

-- ── Progresso: cada desafio diz o que vale; lista os vales disponíveis ───
create or replace function public.achievement_progress(p_client uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_salon salons;
  v_stats jsonb;
begin
  select s.* into v_salon from salons s join clients c on c.salon_id = s.id where c.id = p_client;
  if not found then return null; end if;
  v_stats := _client_achievement_stats(p_client);

  return jsonb_build_object(
    'enabled', v_salon.achievements_enabled,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', cat.key, 'kind', cat.kind, 'title', cat.title, 'description', cat.description,
        'unit', cat.unit, 'tiers', to_jsonb(cat.tiers),
        'value', (v_stats->>cat.key)::int,
        'tier', (select count(*) from unnest(cat.tiers) t where t <= (v_stats->>cat.key)::int),
        'reward', (select reward_label(cfg ->> 'type', (cfg ->> 'value')::numeric, s.name)
                   from (select _achievement_reward_cfg(v_salon, cat.key) as cfg) c
                   left join services s on s.id = (c.cfg ->> 'service_id')::uuid
                   where c.cfg is not null),
        'earned', coalesce((
          select jsonb_agg(jsonb_build_object('tier', ca.tier, 'earned_at', ca.earned_at, 'seen', ca.seen_at is not null)
                           order by ca.tier)
          from client_achievements ca
          where ca.client_id = p_client and ca.badge_key = cat.key
        ), '[]'::jsonb)
      ) order by cat.sort)
      from achievement_catalog() cat
      where not (cat.key = any(v_salon.achievements_off))
        and not (cat.key in ('equipe', 'trofeu_equipe') and (v_stats->>'_pros_total')::int < 2)
        and not (cat.key = 'trofeu_completa' and (v_stats->>'_cats_total')::int < 2)
    ), '[]'::jsonb),
    'rewards', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'badge_key', r.badge_key,
        'title', cat.title,
        'label', reward_label(r.type, r.value, r.service_name),
        'expires_at', r.expires_at
      ) order by r.expires_at)
      from client_rewards r
      join achievement_catalog() cat on cat.key = r.badge_key
      where r.client_id = p_client and r.used_at is null and r.expires_at > now()
    ), '[]'::jsonb)
  );
end;
$function$;

revoke execute on function public.achievement_progress(uuid) from public, anon, authenticated;

-- ── Caixa: vales que a cliente deste atendimento pode usar ───────────────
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
      'expires_at', r.expires_at
    ) order by r.expires_at)
    from client_rewards r
    join achievement_catalog() cat on cat.key = r.badge_key
    where r.client_id = v_client and r.used_at is null and r.expires_at > now()
  ), '[]'::jsonb);
end;
$function$;

revoke execute on function public.appointment_rewards(uuid) from public, anon;
grant execute on function public.appointment_rewards(uuid) to authenticated;

-- ── Finalizar com vale ───────────────────────────────────────────────────
-- Igual à anterior, mais p_reward. O desconto do vale é calculado aqui (não
-- confia no valor da tela) e soma com o desconto manual, sem passar do total.
drop function if exists public.finalize_appointment(uuid, text, numeric, jsonb);

create function public.finalize_appointment(
  p_appointment uuid,
  p_payment_method text default null,
  p_discount numeric default 0,
  p_splits jsonb default null,
  p_reward uuid default null
)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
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
begin
  select a.salon_id, a.member_id, a.total_price, a.status, c.full_name, a.client_id
    into v_salon, v_member, v_total, v_status, v_client, v_client_id
  from appointments a
  left join clients c on c.id = a.client_id
  where a.id = p_appointment;

  if v_salon is null then raise exception 'appointment_not_found'; end if;
  if not is_salon_member(v_salon) then raise exception 'forbidden'; end if;

  -- Reprocessar um atendimento já cobrado sobrescreveria payment_method/status
  -- silenciosamente sem tocar o caixa. Bloqueia sempre que já existe uma
  -- cobrança registrada (o Estornar apaga a cash_transaction antes).
  if exists (select 1 from cash_transactions where appointment_id = p_appointment and type = 'income') then
    raise exception 'already_finalized';
  end if;

  -- Vale de conquista: da cliente deste atendimento, sem uso e na validade.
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

  -- desconto (manual + vale) não pode passar do total
  v_reward_disc := least(v_reward_disc, coalesce(v_total, 0));
  v_disc := least(v_disc + v_reward_disc, coalesce(v_total, 0));
  v_net  := coalesce(v_total, 0) - v_disc;

  if p_reward is not null then
    update client_rewards
       set used_at = now(), used_appointment_id = p_appointment, discount_amount = v_reward_disc
     where id = p_reward;
  end if;

  -- 1) comissão por serviço (SOBRE O PREÇO CHEIO — desconto não afeta comissão)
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

  -- 2) baixa de insumos (apenas na primeira finalização)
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

  -- 3) determina payment_method para registrar no appointment
  if p_splits is not null and jsonb_array_length(p_splits) > 1 then
    v_pay_method := 'split';
  elsif p_splits is not null and jsonb_array_length(p_splits) = 1 then
    v_pay_method := p_splits->0->>'method';
  else
    v_pay_method := p_payment_method;
  end if;

  -- 4) conclui + forma de pagamento
  update appointments
     set status = 'completed',
         payment_method = coalesce(v_pay_method, payment_method),
         updated_at = now()
   where id = p_appointment;

  -- 5) receita no caixa
  select id into v_session from cash_sessions
   where salon_id = v_salon and closed_at is null
   order by opened_at desc limit 1;

  v_desc := 'Atendimento' || coalesce(' · ' || v_client, '')
            || case when v_disc > 0 then ' (desc. ' || trim(to_char(v_disc, 'FM999990.00'))
                      || case when v_reward_disc > 0 then ', recompensa' else '' end || ')'
                    else '' end;

  if v_session is not null and v_net > 0 then

    if p_splits is not null and jsonb_array_length(p_splits) > 0 then
      -- Uma transação por split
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
      -- Transação única (comportamento anterior)
      insert into cash_transactions
        (salon_id, session_id, type, category, amount, payment_method, appointment_id, member_id, description, created_by)
      values
        (v_salon, v_session, 'income', 'atendimento', v_net, p_payment_method, p_appointment, v_member, v_desc, auth.uid());
    end if;

    v_cash_recorded := true;
  end if;

  return jsonb_build_object(
    'cash_recorded', v_cash_recorded,
    'commission_total', v_comm_total,
    'amount', v_net,
    'discount', v_disc,
    'reward_discount', v_reward_disc,
    'stock_warnings', to_jsonb(v_warnings)
  );
end; $function$;

revoke execute on function public.finalize_appointment(uuid, text, numeric, jsonb, uuid) from public, anon;
grant execute on function public.finalize_appointment(uuid, text, numeric, jsonb, uuid) to authenticated, service_role;

-- ── Estorno devolve o vale ───────────────────────────────────────────────
create or replace function public.reverse_cash_transaction(p_tx uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_salon uuid;
  v_session uuid;
  v_appt uuid;
  v_type cash_tx_type;
  v_closed timestamptz;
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
    delete from cash_transactions where appointment_id = v_appt and type = 'income';
    update appointments set payment_method = null, updated_at = now() where id = v_appt;
    -- A cobrança voltou para "Receber": o vale usado nela volta para a cliente.
    update client_rewards
       set used_at = null, used_appointment_id = null, discount_amount = null
     where used_appointment_id = v_appt;
  else
    delete from cash_transactions where id = p_tx;
  end if;

  return jsonb_build_object('reversed', true, 'appointment', v_appt);
end; $function$;

-- ── WhatsApp: a linha da conquista no agradecimento ──────────────────────
-- O selo é gravado pelo gatilho appointments_achievements, que roda antes de
-- appointments_whatsapp (ordem alfabética) na mesma transação: o que foi
-- ganho agora tem earned_at = now().
create or replace function public.whatsapp_conquista_linha(p_client uuid)
 returns text
 language plpgsql
 stable
 set search_path to 'public'
as $function$
declare
  v_tz text;
  v_selos text;
  v_vale text;
begin
  select s.timezone into v_tz
  from clients c join salons s on s.id = c.salon_id
  where c.id = p_client and s.achievements_enabled;
  if not found then return ''; end if;

  select string_agg(cat.title || coalesce(' (' || achievement_tier_name(cardinality(cat.tiers), ca.tier) || ')', ''),
                    ', ' order by cat.sort)
    into v_selos
  from client_achievements ca
  join achievement_catalog() cat on cat.key = ca.badge_key
  where ca.client_id = p_client and ca.earned_at >= now() - interval '2 minutes'
    -- de um mesmo selo, só o nível mais alto ganho agora
    and ca.tier = (select max(x.tier) from client_achievements x
                   where x.client_id = p_client and x.badge_key = ca.badge_key
                     and x.earned_at >= now() - interval '2 minutes');

  if v_selos is null then return ''; end if;

  select string_agg(reward_label(r.type, r.value, r.service_name)
                    || ' (válido até ' || to_char(r.expires_at at time zone coalesce(v_tz, 'America/Sao_Paulo'), 'DD/MM') || ')',
                    ' e ')
    into v_vale
  from client_rewards r
  where r.client_id = p_client and r.created_at >= now() - interval '2 minutes' and r.used_at is null;

  return E'\n\n🏅 E você ganhou uma conquista: ' || v_selos || '!'
      || coalesce(E'\n🎁 De presente: ' || v_vale || '. É só avisar no próximo atendimento.', '');
end;
$function$;

revoke execute on function public.whatsapp_conquista_linha(uuid) from public, anon, authenticated;

create or replace function public.whatsapp_render(p_kind whatsapp_message_kind, p_appointment_id uuid)
 returns text
 language plpgsql
 stable
 set search_path to 'public'
as $function$
declare
  v_body text;
  r record;
  v_servico text;
  v_insta text;
  v_assina text;
  v_conq text := '';
begin
  select a.salon_id into r from appointments a where a.id = p_appointment_id;

  select t.body into v_body
  from whatsapp_templates t
  where t.kind = p_kind and t.is_active
    and (t.salon_id = r.salon_id or t.salon_id is null)
  order by (t.salon_id is null), random()
  limit 1;

  if v_body is null then return null; end if;

  select
    coalesce(c.full_name, 'tudo bem') as cliente,
    a.client_id,
    s.name as salao,
    to_char(a.starts_at at time zone s.timezone, 'DD/MM') as data,
    to_char(a.starts_at at time zone s.timezone, 'HH24:MI') as hora,
    instagram_handle(s.instagram) as insta,
    nullif(btrim(coalesce(s.google_business, '')), '') as google,
    coalesce(a.home_address, '') as endereco,
    brl(a.travel_fee) as taxa,
    brl(a.total_price) as total,
    brl(greatest(coalesce(a.total_price, 0) - coalesce(a.travel_fee, 0), 0)) as valor,
    brl(s.home_first_km_fee) || ' o primeiro km + ' ||
      brl(s.home_extra_km_fee) || ' por km adicional' as regra,
    split_part(btrim(coalesce(m.display_name, pm.full_name, '')), ' ', 1) as profissional
  into r
  from appointments a
  join salons s on s.id = a.salon_id
  left join clients c on c.id = a.client_id
  left join salon_members m on m.id = a.member_id
  left join profiles pm on pm.id = m.profile_id
  where a.id = p_appointment_id;

  if r is null then return null; end if;

  if p_kind = 'review_request' and r.google is null then return null; end if;

  select string_agg(aps.name, ' + ' order by aps.name) into v_servico
  from appointment_services aps
  where aps.appointment_id = p_appointment_id;

  v_insta := case
    when r.insta is null then ''
    else E'\n\n📸 Dá uma olhada nos trabalhos: instagram.com/' || r.insta
  end;

  v_assina := case
    when nullif(r.profissional, '') is null then ''
    else E'\n\n— ' || r.profissional
  end;

  -- Conquista nova vai no agradecimento: em {conquista} se o modelo tiver,
  -- senão logo antes do Instagram/assinatura.
  if p_kind = 'thank_you' and r.client_id is not null then
    v_conq := coalesce(whatsapp_conquista_linha(r.client_id), '');
    if position('{conquista}' in v_body) = 0 and v_conq <> '' then
      if position('{instagram}' in v_body) > 0 then
        v_body := replace(v_body, '{instagram}', '{conquista}{instagram}');
      elsif position('{assinatura}' in v_body) > 0 then
        v_body := replace(v_body, '{assinatura}', '{conquista}{assinatura}');
      else
        v_body := v_body || '{conquista}';
      end if;
    end if;
  end if;
  v_body := replace(v_body, '{conquista}', v_conq);

  v_body := replace(v_body, '{cliente}',     split_part(r.cliente, ' ', 1));
  v_body := replace(v_body, '{salao}',       r.salao);
  v_body := replace(v_body, '{data}',        r.data);
  v_body := replace(v_body, '{hora}',        r.hora);
  v_body := replace(v_body, '{servico}',     coalesce(v_servico, 'Atendimento'));
  v_body := replace(v_body, '{instagram}',   v_insta);
  v_body := replace(v_body, '{google}',      coalesce(r.google, ''));
  v_body := replace(v_body, '{endereco}',    r.endereco);
  v_body := replace(v_body, '{valor}',       r.valor);
  v_body := replace(v_body, '{taxa}',        r.taxa);
  v_body := replace(v_body, '{total}',       r.total);
  v_body := replace(v_body, '{regra}',       r.regra);
  v_body := replace(v_body, '{profissional}', coalesce(nullif(r.profissional, ''), 'a gente'));
  v_body := replace(v_body, '{assinatura}',  v_assina);
  v_body := replace(v_body, '{rodape}',      whatsapp_rodape(r.client_id, p_kind));

  return v_body;
end;
$function$;
