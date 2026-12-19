-- ─────────────────────────────────────────────────────────────────────────
-- Conquistas (v1): selos e troféus para a cliente
--
-- A cliente ganha selos ao cumprir desafios (frequência, ritmo de retorno,
-- serviços diferentes, equipe, pontualidade, aniversário, tempo de casa) e
-- troféus em marcos maiores. Só conta atendimento FINALIZADO no caixa:
-- marcar e cancelar não rende nada.
--
--   achievement_catalog()          os desafios e seus níveis (fonte única;
--                                  a tela só escolhe o ícone).
--   _client_achievement_stats()    os números de uma cliente.
--   achievement_progress()         progresso de cada desafio + o que já ganhou.
--   sync_client_achievements()     grava os níveis alcançados (idempotente).
--   client_achievements            quando cada nível foi ganho e se a
--                                  cliente já viu (para a comemoração).
--
-- Gatilho: ao virar `completed`, o agendamento sincroniza a cliente. As
-- clientes atuais são sincronizadas no fim desta migration — já começam com
-- o que merecem.
--
-- O salão liga/desliga tudo (achievements_enabled) ou desafio a desafio
-- (achievements_off). Desafio desligado some da tela e não rende selo novo;
-- o que já foi ganho fica guardado e volta se religar.
-- ─────────────────────────────────────────────────────────────────────────

-- ── Configuração por salão ───────────────────────────────────────────────
alter table public.salons
  add column if not exists achievements_enabled boolean not null default true,
  add column if not exists achievements_off text[] not null default '{}';

-- ── O que foi ganho ──────────────────────────────────────────────────────
create table if not exists public.client_achievements (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  badge_key text not null,
  tier int not null,
  earned_at timestamptz not null default now(),
  seen_at timestamptz,
  unique (client_id, badge_key, tier)
);

create index if not exists client_achievements_client_idx
  on public.client_achievements (client_id);

alter table public.client_achievements enable row level security;

drop policy if exists client_ach_select on public.client_achievements;
create policy client_ach_select on public.client_achievements
  for select using (
    is_salon_member(salon_id)
    or exists (
      select 1 from public.clients c
      where c.id = client_achievements.client_id and c.profile_id = (select auth.uid())
    )
  );
-- Escrita só pelas funções abaixo (security definer).
revoke all on public.client_achievements from anon;
revoke insert, update, delete on public.client_achievements from authenticated;

-- ── Catálogo ─────────────────────────────────────────────────────────────
-- Títulos neutros de propósito: o mesmo catálogo serve salão e barbearia.
create or replace function public.achievement_catalog()
 returns table(key text, kind text, title text, description text, unit text, tiers int[], sort int)
 language sql
 immutable
as $function$
  values
    ('visitas',         'badge',  'Presença',            'Atendimentos concluídos',                      'atendimentos',  array[1, 5, 10, 25, 50], 1),
    ('ritmo',           'badge',  'No ritmo',            'Voltas seguidas dentro do seu ritmo',          'voltas',        array[3, 6, 12],         2),
    ('servicos',        'badge',  'Curiosidade',         'Serviços diferentes experimentados',           'serviços',      array[3, 5, 8],          3),
    ('equipe',          'badge',  'Conhece a equipe',    'Profissionais diferentes que te atenderam',    'profissionais', array[2, 3],             4),
    ('pontual',         'badge',  'Compromisso',         'Atendimentos seguidos sem faltar',             'atendimentos',  array[5, 10, 20],        5),
    ('aniversario',     'badge',  'Aniversário',         'Um atendimento no mês do seu aniversário',     null,            array[1],                6),
    ('casa',            'badge',  'Tempo de casa',       'Anos desde o primeiro atendimento',            'anos',          array[1, 2, 3],          7),
    ('trofeu_casa',     'trophy', 'Cliente da casa',     '10 atendimentos e 1 ano de casa',              null,            array[1],                8),
    ('trofeu_completa', 'trophy', 'Experimentou de tudo','Pelo menos um serviço de cada categoria',      null,            array[1],                9),
    ('trofeu_equipe',   'trophy', 'Toda a equipe',       'Atendida por todas as profissionais',          null,            array[1],               10)
$function$;

grant execute on function public.achievement_catalog() to anon, authenticated;

-- ── Números de uma cliente ───────────────────────────────────────────────
create or replace function public._client_achievement_stats(p_client uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_c clients;
  v_tz text;
  v_visitas int; v_servicos int; v_pros int; v_cats int;
  v_pros_total int; v_cats_total int;
  v_pontual int; v_aniv int; v_anos int; v_ritmo int;
  v_primeira timestamptz; v_ultima_falta timestamptz;
begin
  select * into v_c from clients where id = p_client;
  if not found then return null; end if;
  select coalesce(timezone, 'America/Sao_Paulo') into v_tz from salons where id = v_c.salon_id;

  select count(*), count(distinct a.member_id), min(a.starts_at)
    into v_visitas, v_pros, v_primeira
  from appointments a
  where a.client_id = p_client and a.status = 'completed';

  select count(distinct aps.service_id), count(distinct s.category_id)
    into v_servicos, v_cats
  from appointments a
  join appointment_services aps on aps.appointment_id = a.id
  left join services s on s.id = aps.service_id
  where a.client_id = p_client and a.status = 'completed';

  -- "Toda a equipe" e "Conhece a equipe" só fazem sentido com 2+ pessoas
  -- que atendem; "Experimentou de tudo", com 2+ categorias.
  select count(distinct m.id) into v_pros_total
  from salon_members m
  join professional_services ps on ps.member_id = m.id
  where m.salon_id = v_c.salon_id and m.is_active;

  select count(distinct category_id) into v_cats_total
  from services
  where salon_id = v_c.salon_id and is_active and category_id is not null;

  -- Compromisso: finalizados desde a última falta.
  select max(starts_at) into v_ultima_falta
  from appointments where client_id = p_client and status = 'no_show';
  select count(*) into v_pontual
  from appointments
  where client_id = p_client and status = 'completed'
    and starts_at > coalesce(v_ultima_falta, '-infinity'::timestamptz);

  select case when v_c.birth_date is not null and exists (
    select 1 from appointments a
    where a.client_id = p_client and a.status = 'completed'
      and extract(month from a.starts_at at time zone v_tz) = extract(month from v_c.birth_date)
  ) then 1 else 0 end into v_aniv;

  v_anos := case when v_primeira is null then 0
                 else extract(year from age(now(), v_primeira))::int end;

  -- No ritmo: o ritmo é o DELA (mediana dos intervalos entre visitas, com
  -- folga de 50%, entre 14 e 120 dias). Conta as voltas seguidas, da mais
  -- recente para trás, que ficaram dentro desse ritmo.
  with dias as (
    select distinct (a.starts_at at time zone v_tz)::date as d
    from appointments a
    where a.client_id = p_client and a.status = 'completed'
  ), gaps as (
    select d - lag(d) over (order by d) as gap,
           row_number() over (order by d desc) as rn
    from dias
  ), validos as (
    select gap, rn from gaps where gap is not null
  ), limite as (
    select least(120, greatest(14, 1.5 * percentile_cont(0.5) within group (order by gap))) as lim,
           count(*) as n
    from validos
  )
  select case when l.n < 2 then 0
              else coalesce((select min(v.rn) from validos v where v.gap > l.lim), l.n + 1) - 1
         end
    into v_ritmo
  from limite l;

  return jsonb_build_object(
    'visitas', v_visitas,
    'ritmo', coalesce(v_ritmo, 0),
    'servicos', v_servicos,
    'equipe', v_pros,
    'pontual', v_pontual,
    'aniversario', v_aniv,
    'casa', v_anos,
    'trofeu_casa', case when v_visitas >= 10 and v_anos >= 1 then 1 else 0 end,
    'trofeu_completa', case when v_cats_total >= 2 and v_cats >= v_cats_total then 1 else 0 end,
    'trofeu_equipe', case when v_pros_total >= 2 and v_pros >= v_pros_total then 1 else 0 end,
    '_pros_total', v_pros_total,
    '_cats_total', v_cats_total
  );
end;
$function$;

revoke execute on function public._client_achievement_stats(uuid) from public, anon, authenticated;

-- ── Progresso + ganhos ───────────────────────────────────────────────────
-- Um item por desafio ativo e aplicável neste salão.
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
    ), '[]'::jsonb)
  );
end;
$function$;

revoke execute on function public.achievement_progress(uuid) from public, anon, authenticated;

-- ── Gravar o que foi alcançado ───────────────────────────────────────────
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

  insert into client_achievements (salon_id, client_id, badge_key, tier)
  select v_salon.id, p_client, cat.key, g.tier
  from achievement_catalog() cat
  cross join lateral generate_subscripts(cat.tiers, 1) as g(tier)
  where cat.tiers[g.tier] <= (v_stats->>cat.key)::int
    and not (cat.key = any(v_salon.achievements_off))
    and not (cat.key in ('equipe', 'trofeu_equipe') and (v_stats->>'_pros_total')::int < 2)
    and not (cat.key = 'trofeu_completa' and (v_stats->>'_cats_total')::int < 2)
  on conflict (client_id, badge_key, tier) do nothing;

  get diagnostics v_novos = row_count;
  return v_novos;
end;
$function$;

revoke execute on function public.sync_client_achievements(uuid) from public, anon, authenticated;

-- ── Gatilho: atendimento finalizado ──────────────────────────────────────
create or replace function public.appointments_sync_achievements()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if NEW.client_id is not null
     and NEW.status = 'completed'
     and OLD.status is distinct from NEW.status then
    perform sync_client_achievements(NEW.client_id);
  end if;
  return NEW;
exception when others then
  -- Selo nunca trava o caixa.
  raise warning 'appointments_sync_achievements falhou (agendamento %): %', NEW.id, sqlerrm;
  return NEW;
end;
$function$;

drop trigger if exists appointments_achievements on public.appointments;
create trigger appointments_achievements
  after update of status on public.appointments
  for each row execute function public.appointments_sync_achievements();

-- ── Cliente (link público) ───────────────────────────────────────────────
-- Mesma identificação de "Meus agendamentos": conta logada ou a chave do
-- aparelho. Com mais de um cadastro (raro), vale o que tem mais atendimentos.
create or replace function public._public_client_for(p_salon uuid, p_phone text)
 returns uuid
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select c.id
  from clients c
  where c.salon_id = p_salon
    and (
      (auth.uid() is not null and c.profile_id = auth.uid())
      or (device_token_hash(p_phone) is not null and exists (
            select 1 from appointments a
            where a.client_id = c.id and a.device_token_hash = device_token_hash(p_phone)))
    )
  order by (select count(*) from appointments a where a.client_id = c.id and a.status = 'completed') desc
  limit 1;
$function$;

revoke execute on function public._public_client_for(uuid, text) from public, anon, authenticated;

create or replace function public.public_my_achievements(p_salon uuid, p_phone text default null)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_client uuid;
begin
  if not exists (select 1 from salons where id = p_salon and achievements_enabled) then
    return jsonb_build_object('enabled', false, 'items', '[]'::jsonb);
  end if;
  v_client := _public_client_for(p_salon, p_phone);
  if v_client is null then
    return jsonb_build_object('enabled', true, 'items', '[]'::jsonb, 'client', false);
  end if;
  return achievement_progress(v_client) || jsonb_build_object('client', true);
end;
$function$;

grant execute on function public.public_my_achievements(uuid, text) to anon, authenticated;

create or replace function public.public_achievements_seen(p_salon uuid, p_phone text default null)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_client uuid;
begin
  v_client := _public_client_for(p_salon, p_phone);
  if v_client is null then return; end if;
  update client_achievements set seen_at = now()
  where client_id = v_client and seen_at is null;
end;
$function$;

grant execute on function public.public_achievements_seen(uuid, text) to anon, authenticated;

-- ── Painel: conquistas de uma cliente ────────────────────────────────────
create or replace function public.client_achievements_panel(p_client uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_salon uuid;
begin
  select salon_id into v_salon from clients where id = p_client;
  if v_salon is null then raise exception 'not_found'; end if;
  if not coalesce(is_salon_member(v_salon), false) then raise exception 'forbidden'; end if;
  return achievement_progress(p_client);
end;
$function$;

revoke execute on function public.client_achievements_panel(uuid) from public, anon;
grant execute on function public.client_achievements_panel(uuid) to authenticated;

-- ── Quem já é cliente começa com o que merece ────────────────────────────
do $$
declare r record;
begin
  for r in
    select distinct a.client_id
    from appointments a
    where a.status = 'completed' and a.client_id is not null
  loop
    perform sync_client_achievements(r.client_id);
  end loop;
end $$;
