-- 3 dias de tolerância para quem atrasa a mensalidade. Antes o painel fechava
-- assim que o Asaas avisava o vencimento, e um boleto pago no dia ainda demora
-- a compensar.
--
-- Conta a partir do fim do período pago; na primeira cobrança, do fim do teste
-- grátis. Entre o fim do teste e o aviso de vencimento o status ainda é
-- 'trialing': com assinatura criada no Asaas já vale a tolerância, senão o painel
-- fecharia e abriria de novo. Quem não assinou não ganha dias extras.
--
-- O prazo também está em GRACE_DAYS (src/lib/asaasBilling.ts), usado só nos textos.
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
  cross join lateral (
    select case
      when sub.status = 'active' then sub.plan
      when sub.status = 'trialing' and sub.trial_ends_at > now() then 'pro'
      when sub.status = 'canceled' and sub.current_period_end > now() then sub.plan
      when sub.status in ('past_due', 'trialing')
        and sub.asaas_subscription_id is not null
        and coalesce(sub.current_period_end, sub.trial_ends_at) + interval '3 days' > now()
        then sub.plan
    end as effective_plan
  ) acesso
  where s.slug = p_slug
    and exists (
      select 1 from public.salon_members m
      where m.salon_id = s.id and m.profile_id = (select auth.uid())
    );
$function$;
