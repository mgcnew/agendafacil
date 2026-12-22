-- O que o pg_dump do schema public não leva: jobs, gatilhos em auth/storage,
-- políticas do Storage e buckets. A saída já é SQL pronto para rodar.
\pset format unaligned
\pset tuples_only on

-- Entram desligados: quem liga é o 05-ligar-jobs.sh.
select format('select cron.schedule_in_database(%L, %L, %L, %L, %L, false);',
              jobname, schedule, command, 'postgres', 'postgres')
  from cron.job order by jobname;

select pg_get_triggerdef(t.oid) || ';'
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  join pg_proc p on p.oid = t.tgfoid
  join pg_namespace pn on pn.oid = p.pronamespace
 where not t.tgisinternal and n.nspname in ('auth', 'storage') and pn.nspname = 'public';

select format('create policy %I on %I.%I as %s for %s to %s%s%s;',
              policyname, schemaname, tablename, permissive, cmd,
              (select string_agg(case when r = 'public' then 'public' else quote_ident(r) end, ', ')
                 from unnest(roles::text[]) r),
              ' using (' || qual || ')', ' with check (' || with_check || ')')
  from pg_policies where schemaname = 'storage' order by policyname;

select format('insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values (%L, %L, %L, %L, %L) on conflict (id) do nothing;',
              id, name, public, file_size_limit, allowed_mime_types)
  from storage.buckets order by id;
