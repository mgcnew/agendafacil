-- Telefone digitado não liga cadastro a conta nem abre dado antigo.
--
-- 1) `book_appointment` e `public_join_waitlist` gravavam a conta logada em
--    `clients.profile_id` só porque o telefone digitado batia (ou era novo).
--    `profile_id` abre o cadastro inteiro: histórico, saldo e endereço.
--    Agora nenhuma das duas liga nada. Quem agenda acompanha pela chave do
--    aparelho, com ou sem conta. Vínculos que já existem continuam valendo.
--
-- 2) Endereço salvo e conquistas saíam para o aparelho de qualquer
--    agendamento, inclusive um recém-feito com o telefone de outra pessoa.
--    Agora só depois de um atendimento CONCLUÍDO que foi marcado no aparelho.
--
-- As funções são alteradas na definição viva; se o trecho esperado não estiver
-- lá exatamente uma vez, a migração para e nada muda.
do $$
declare
  r record;
  d text;
begin
  for r in
    select * from (values
      ('public.book_appointment',
       'set profile_id = coalesce(profile_id, v_uid), full_name',
       'set full_name'),
      ('public.book_appointment',
       'values (p_salon, v_uid, p_client_name,',
       'values (p_salon, null, p_client_name,'),
      ('public.public_join_waitlist',
       'p_client_phone, auth.uid())',
       'p_client_phone, null)'),
      ('public._public_client_for',
       'where a.client_id = c.id and a.device_token_hash',
       'where a.client_id = c.id and a.status = ''completed'' and a.device_token_hash'),
      ('public.public_home_address',
       'and a.device_token_hash = device_token_hash(p_phone)',
       'and a.status = ''completed'' and a.device_token_hash = device_token_hash(p_phone)')
    ) as x(funcao, antigo, novo)
  loop
    d := pg_get_functiondef(r.funcao::regproc);
    if (length(d) - length(replace(d, r.antigo, ''))) / length(r.antigo) <> 1 then
      raise exception '%: trecho esperado não encontrado; nada foi alterado', r.funcao;
    end if;
    execute replace(d, r.antigo, r.novo);
  end loop;
end $$;

notify pgrst, 'reload schema';
