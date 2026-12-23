-- Quem pode o quê, uma linha por objeto. Origem e destino têm que ser iguais.
-- Mesma resolução de nomes nos dois lados: o texto das regras muda conforme o search_path.
set search_path to "$user", public, extensions;
\pset format unaligned
\pset tuples_only on
select 'funcao ' || p.oid::regprocedure::text || ' definer=' || p.prosecdef || ' dono=' || p.proowner::regrole::text || ' ' ||
       (select string_agg(papel || '=' || has_function_privilege(papel, p.oid, 'execute'), ' ' order by papel)
          from unnest(array['anon', 'authenticated', 'service_role']) papel) as linha
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname <> 'functions_base_url'
   and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
union all
select 'tabela ' || c.oid::regclass::text || ' rls=' || c.relrowsecurity || ' ' ||
       (select string_agg(papel || '=' || concat(
                 case when has_table_privilege(papel, c.oid, 'select') then 'r' end,
                 case when has_table_privilege(papel, c.oid, 'insert') then 'a' end,
                 case when has_table_privilege(papel, c.oid, 'update') then 'w' end,
                 case when has_table_privilege(papel, c.oid, 'delete') then 'd' end), ' ' order by papel)
          from unnest(array['anon', 'authenticated', 'service_role']) papel)
  from pg_class c
 where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p')
   and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
union all
select 'politica ' || schemaname || '.' || tablename || ' ' || policyname || ' ' || cmd || ' ' || roles::text || ' ' ||
       md5(coalesce(qual, '') || '|' || coalesce(with_check, ''))
  from pg_policies where schemaname in ('public', 'storage')
 order by 1;
