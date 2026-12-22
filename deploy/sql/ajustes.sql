-- Roda depois da restauração: troca o que era da nuvem pelo que é da VPS.
\set ON_ERROR_STOP on
\getenv push PUSH_WEBHOOK_SECRET
\getenv whats WHATSAPP_WEBHOOK_SECRET
\getenv de URL_ANTIGA
\getenv para URL_NOVA
\getenv ambiente AMBIENTE
\getenv origem ORIGEM

-- Segredos que as funções do banco leem
delete from vault.secrets where name in ('push_webhook_secret', 'whatsapp_webhook_secret', 'functions_base_url');
select vault.create_secret(:'push', 'push_webhook_secret') is not null as push,
       vault.create_secret(:'whats', 'whatsapp_webhook_secret') is not null as whatsapp,
       vault.create_secret('http://functions:9000', 'functions_base_url') is not null as funcoes;

-- Fotos e logos são gravados com o endereço completo
select set_config('zulan.de', :'de', false) as de, set_config('zulan.para', :'para', false) as para;
do $$
declare r record; n bigint; de text := current_setting('zulan.de'); para text := current_setting('zulan.para');
begin
  if de = para then return; end if;
  for r in
    select c.table_name t, c.column_name k
      from information_schema.columns c
      join information_schema.tables b using (table_schema, table_name)
     where c.table_schema = 'public' and b.table_type = 'BASE TABLE'
       and c.data_type in ('text', 'character varying') and c.is_generated = 'NEVER'
  loop
    execute format('update public.%I set %I = replace(%I, $1, $2) where position($1 in %I) > 0', r.t, r.k, r.k, r.k)
      using de || '/storage/', para || '/storage/';
    get diagnostics n = row_count;
    if n > 0 then raise notice 'endereço trocado em %.%: % linha(s)', r.t, r.k, n; end if;
  end loop;
end $$;

-- A Evolution nova não conhece as sessões da antiga: o painel precisa pedir o
-- QR de novo e reapontar o webhook.
\if `test "$ORIGEM" = nuvem && echo 1 || echo 0`
update public.whatsapp_instances set status = 'disconnected', connected_at = null, webhook_set_at = null;
\endif

-- Ensaio: a cópia tem o celular da equipe e mensagens esperando na fila. Sem
-- isto, um agendamento de teste tocaria no aparelho de gente de verdade.
\if `test "$AMBIENTE" = producao && echo 0 || echo 1`
delete from public.push_subscriptions;
update public.whatsapp_outbox set status = 'skipped' where status in ('queued', 'sending');
\endif
