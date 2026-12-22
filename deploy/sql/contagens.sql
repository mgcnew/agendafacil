-- Uma linha por tabela: serve para comparar origem e destino.
\pset format unaligned
\pset tuples_only on
\pset fieldsep ' '
select c.oid::regclass::text,
       (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %s', c.oid::regclass), false, true, '')))[1]::text
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where c.relkind = 'r' and (n.nspname = 'public' or c.oid in ('auth.users'::regclass, 'auth.identities'::regclass))
 order by c.oid::regclass::text collate "C";
