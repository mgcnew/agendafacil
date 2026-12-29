-- Fecha funções do painel que respondiam a visitantes sem login.
--
-- Todas conferem "tem permissão OU é a dona": sem login, auth.uid() é nulo, a
-- comparação com a dona dá NULO (não falso) e o "if not (...)" não barra. Com o
-- id do salão, que é público no link de agendamento, dava para ler relatórios e
-- até criar convite de equipe. Nenhuma delas é usada sem login.
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('agenda_revenue_by_hour', 'create_invite', 'marketing_winback', 'receivable_today',
                         'redeem_package', 'report_heatmap', 'report_overview', 'report_reactivation',
                         'revoke_invite', 'sell_package', 'upcoming_birthdays', 'whatsapp_winback_send')
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
