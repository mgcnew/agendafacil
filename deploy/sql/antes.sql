-- O banco novo dá acesso automático a anon/authenticated em tudo que nasce no
-- public. O pg_dump não sabe disso e não desfaz: funções fechadas na nuvem
-- renasceriam abertas. Zera os padrões aqui; a própria cópia repõe os da nuvem
-- no final, quando os objetos já existem.
do $$
declare r record; quem text;
begin
  for r in
    select distinct d.defaclrole::regrole as dono,
           case d.defaclobjtype when 'r' then 'tables' when 'S' then 'sequences' when 'f' then 'functions' end as tipo
      from pg_default_acl d
     where d.defaclnamespace = 'public'::regnamespace and d.defaclobjtype in ('r', 'S', 'f')
  loop
    foreach quem in array array['postgres', 'anon', 'authenticated', 'service_role'] loop
      execute format('alter default privileges for role %s in schema public revoke all on %s from %I', r.dono, r.tipo, quem);
    end loop;
  end loop;
end $$;
