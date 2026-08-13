begin;

do $contract$
declare
  expected_table text;
begin
  foreach expected_table in array array[
    'events',
    'agenda_sessions',
    'attendee_profiles',
    'attendee_contacts',
    'event_attendees',
    'connections',
    'connection_notes',
    'sponsors',
    'sponsor_memberships',
    'sponsor_leads'
  ]
  loop
    if to_regclass(format('public.%I', expected_table)) is null then
      raise exception 'database contract: missing public.%', expected_table;
    end if;
  end loop;
end
$contract$;

do $contract$
begin
  if (select count(*) from public.events where slug = 'ddx-san-diego-2026') <> 1 then
    raise exception 'database contract: expected one DDX San Diego 2026 event';
  end if;

  if (
    select count(*)
    from public.event_attendees as ea
    join public.events as e on e.id = ea.event_id
    where e.slug = 'ddx-san-diego-2026'
  ) <> 4 then
    raise exception 'database contract: expected four synthetic event attendees';
  end if;

  if (
    select count(*)
    from public.attendee_contacts
    where email in (
      'maya.chen@example.com',
      'jordan.reyes@example.com',
      'amara.okafor@example.com',
      'dev.patel@example.com'
    )
  ) <> 4 then
    raise exception 'database contract: expected four reserved synthetic contacts';
  end if;

  if (
    select count(*)
    from public.attendee_contacts
    where linkedin_url = 'https://www.linkedin.com/in/ddx-demo-maya'
  ) <> 1 then
    raise exception 'database contract: expected Maya synthetic LinkedIn URL';
  end if;

  if exists (
    select 1
    from public.event_attendees
    where length(qr_token) < 32
  ) then
    raise exception 'database contract: development badge tokens must be at least 32 characters';
  end if;
end
$contract$;

do $contract$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint as c
    join pg_catalog.pg_class as r on r.oid = c.conrelid
    join pg_catalog.pg_namespace as n on n.oid = r.relnamespace
    where n.nspname = 'public'
      and r.relname = 'connections'
      and c.conname = 'connections_distinct_people'
      and c.contype = 'c'
      and pg_catalog.pg_get_constraintdef(c.oid) like '%attendee_a_id < attendee_b_id%'
  ) then
    raise exception 'database contract: missing canonical attendee-order check';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_constraint as c
    join pg_catalog.pg_class as r on r.oid = c.conrelid
    join pg_catalog.pg_namespace as n on n.oid = r.relnamespace
    where n.nspname = 'public'
      and r.relname = 'connections'
      and c.conname = 'connections_event_pair_key'
      and c.contype = 'u'
      and pg_catalog.pg_get_constraintdef(c.oid) = 'UNIQUE (event_id, attendee_a_id, attendee_b_id)'
  ) then
    raise exception 'database contract: missing unique event/connection pair constraint';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_indexes
    where schemaname = 'public'
      and tablename = 'connections'
      and indexdef like '%event_id%'
  ) then
    raise exception 'database contract: connections.event_id is not indexed';
  end if;
end
$contract$;

do $contract$
begin
  if to_regprocedure('private.handle_new_auth_user()') is null then
    raise exception 'database contract: missing private.handle_new_auth_user()';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_proc as p
    where p.oid = 'private.handle_new_auth_user()'::regprocedure
      and p.prosecdef
      and (
        p.proconfig @> array['search_path=']
        or p.proconfig @> array['search_path=""']
      )
  ) then
    raise exception 'database contract: auth trigger function must be security definer with an empty search path';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_trigger as t
    where t.tgrelid = 'auth.users'::regclass
      and t.tgname = 'on_auth_user_created'
      and not t.tgisinternal
  ) then
    raise exception 'database contract: missing auth.users insert trigger';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_proc as p
    cross join lateral pg_catalog.aclexplode(
      coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))
    ) as privilege
    where p.oid = 'private.handle_new_auth_user()'::regprocedure
      and privilege.privilege_type = 'EXECUTE'
      and privilege.grantee in (
        0,
        (select oid from pg_catalog.pg_roles where rolname = 'anon'),
        (select oid from pg_catalog.pg_roles where rolname = 'authenticated')
      )
  ) then
    raise exception 'database contract: auth trigger function has a default execute grant';
  end if;
end
$contract$;

rollback;
