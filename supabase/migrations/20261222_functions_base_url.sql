-- Endereço das Edge Functions fora do código.
--
-- As funções que chamam send-push e send-whatsapp tinham a URL do Supabase
-- Cloud escrita no corpo. Na VPS isso faria o banco novo disparar aviso pela
-- nuvem antiga. Agora o endereço vem do Vault, segredo `functions_base_url`:
--   nuvem: https://<ref>.supabase.co/functions/v1
--   VPS:   http://functions:9000   (rede interna do Docker)
--
-- Pode rodar mais de uma vez, e em qualquer um dos dois lugares. Na VPS quem
-- aplica é deploy/03-restaurar.sh, depois de criar o segredo.

create or replace function public.functions_base_url()
 returns text
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  -- Sem o segredo, aponta para um endereço que não existe: o pg_net falha
  -- calado, em vez de derrubar o agendamento ou avisar pelo lugar errado.
  select coalesce(
    (select rtrim(decrypted_secret, '/')
       from vault.decrypted_secrets
      where name = 'functions_base_url'),
    'http://functions-base-url-nao-configurada.invalid'
  );
$function$;

revoke execute on function public.functions_base_url() from public, anon, authenticated;

do $do$
declare
  c_nuvem constant text := 'https://lllibsgqpvgmpurzmram.supabase.co/functions/v1';
  f record;
begin
  if not exists (select 1 from vault.secrets where name = 'functions_base_url') then
    perform vault.create_secret(c_nuvem, 'functions_base_url');
  end if;

  -- Reescreve a definição que está no banco, e não uma cópia daqui: assim
  -- nenhuma mudança feita depois destas migrations se perde. `create or
  -- replace` mantém dono e permissões.
  for f in
    select p.oid
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.prokind = 'f'
       and p.proname <> 'functions_base_url'
       and position('''' || c_nuvem || '/' in p.prosrc) > 0
  loop
    execute replace(
      pg_get_functiondef(f.oid),
      '''' || c_nuvem || '/',
      'public.functions_base_url() || ''/'
    );
  end loop;
end
$do$;
