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

do $contract$
declare
  expected_table text;
  expected_view text;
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
    if not exists (
      select 1
      from pg_catalog.pg_class as c
      join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = expected_table
        and c.relkind in ('r', 'p')
        and c.relrowsecurity
    ) then
      raise exception 'database contract: RLS is not enabled on public.%', expected_table;
    end if;

    if not exists (
      select 1
      from pg_catalog.pg_policies as policy
      where policy.schemaname = 'public'
        and policy.tablename = expected_table
        and policy.roles = array['authenticated']::name[]
    ) then
      raise exception 'database contract: public.% lacks an authenticated RLS policy',
        expected_table;
    end if;
  end loop;

  foreach expected_view in array array[
    'my_event_context',
    'my_connections',
    'my_sponsor_context'
  ]
  loop
    if not exists (
      select 1
      from pg_catalog.pg_class as c
      join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = expected_view
        and c.relkind = 'v'
        and c.reloptions @> array['security_invoker=true']
    ) then
      raise exception 'database contract: public.% is missing security_invoker=true', expected_view;
    end if;
  end loop;
end
$contract$;

do $contract$
declare
  relation_name text;
  read_relation text;
  mutation_privilege text;
begin
  foreach relation_name in array array[
    'events',
    'agenda_sessions',
    'attendee_profiles',
    'attendee_contacts',
    'event_attendees',
    'connections',
    'connection_notes',
    'sponsors',
    'sponsor_memberships',
    'sponsor_leads',
    'my_event_context',
    'my_connections',
    'my_sponsor_context'
  ]
  loop
    if pg_catalog.has_table_privilege('anon', format('public.%I', relation_name),
      'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') then
      raise exception 'database contract: anon has privileges on public.%', relation_name;
    end if;
  end loop;

  foreach read_relation in array array[
    'events',
    'agenda_sessions',
    'attendee_profiles',
    'attendee_contacts',
    'event_attendees',
    'connections',
    'connection_notes',
    'sponsors',
    'sponsor_memberships',
    'my_event_context',
    'my_connections',
    'my_sponsor_context'
  ]
  loop
    if not pg_catalog.has_table_privilege(
      'authenticated',
      format('public.%I', read_relation),
      'SELECT'
    ) then
      raise exception 'database contract: authenticated lacks SELECT on public.%', read_relation;
    end if;
  end loop;

  foreach relation_name in array array[
    'events',
    'agenda_sessions',
    'attendee_profiles',
    'attendee_contacts',
    'event_attendees',
    'connections',
    'sponsors',
    'sponsor_memberships',
    'my_event_context',
    'my_connections',
    'my_sponsor_context'
  ]
  loop
    foreach mutation_privilege in array array[
      'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'
    ]
    loop
      if pg_catalog.has_table_privilege(
        'authenticated',
        format('public.%I', relation_name),
        mutation_privilege
      ) then
        raise exception 'database contract: authenticated has unexpected % on public.%',
          mutation_privilege, relation_name;
      end if;
    end loop;
  end loop;

  foreach mutation_privilege in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE']
  loop
    if not pg_catalog.has_table_privilege(
      'authenticated',
      'public.connection_notes',
      mutation_privilege
    ) then
      raise exception 'database contract: authenticated lacks % on public.connection_notes',
        mutation_privilege;
    end if;
  end loop;

  if pg_catalog.has_table_privilege(
    'authenticated',
    'public.connection_notes',
    'TRUNCATE, REFERENCES, TRIGGER'
  ) then
    raise exception 'database contract: authenticated has excessive connection_notes privileges';
  end if;

  if pg_catalog.has_table_privilege(
    'authenticated',
    'public.sponsor_leads',
    'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'
  ) then
    raise exception 'database contract: authenticated has direct sponsor_leads privileges';
  end if;
end
$contract$;

insert into auth.users (
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
values
  (
    '11111111-1111-4111-8111-111111111111',
    'authenticated',
    'authenticated',
    'rls-user-a@example.com',
    '',
    pg_catalog.now(),
    '{}'::jsonb,
    '{"display_name":"RLS User A"}'::jsonb,
    pg_catalog.now(),
    pg_catalog.now()
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'authenticated',
    'authenticated',
    'rls-user-b@example.com',
    '',
    pg_catalog.now(),
    '{}'::jsonb,
    '{"display_name":"RLS User B"}'::jsonb,
    pg_catalog.now(),
    pg_catalog.now()
  );

insert into public.connections (
  id,
  event_id,
  attendee_a_id,
  attendee_b_id,
  created_by_attendee_id
)
select
  'c0000000-0000-4000-8000-000000000001',
  ea_a.event_id,
  least(profile_a.id, profile_b.id),
  greatest(profile_a.id, profile_b.id),
  profile_a.id
from public.attendee_profiles as profile_a
join public.attendee_profiles as profile_b
  on profile_b.auth_user_id = '22222222-2222-4222-8222-222222222222'
join public.event_attendees as ea_a on ea_a.attendee_id = profile_a.id
join public.event_attendees as ea_b
  on ea_b.attendee_id = profile_b.id
 and ea_b.event_id = ea_a.event_id
where profile_a.auth_user_id = '11111111-1111-4111-8111-111111111111';

insert into public.connection_notes (
  id,
  connection_id,
  owner_attendee_id,
  note,
  tags
)
select
  fixture.id,
  'c0000000-0000-4000-8000-000000000001',
  profile.id,
  fixture.note,
  fixture.tags
from (
  values
    (
      '11111111-aaaa-4111-8111-111111111111'::uuid,
      '11111111-1111-4111-8111-111111111111'::uuid,
      'User A private note'::text,
      array['follow-up']::text[]
    ),
    (
      '22222222-bbbb-4222-8222-222222222222'::uuid,
      '22222222-2222-4222-8222-222222222222'::uuid,
      'User B private note'::text,
      array['private']::text[]
    )
) as fixture(id, auth_user_id, note, tags)
join public.attendee_profiles as profile
  on profile.auth_user_id = fixture.auth_user_id;

select pg_catalog.set_config(
  'request.jwt.claim.sub',
  '11111111-1111-4111-8111-111111111111',
  true
);
set local role authenticated;

do $authorization$
declare
  user_a_attendee_id uuid;
  user_b_attendee_id uuid;
begin
  select id into user_a_attendee_id
  from public.attendee_profiles
  where auth_user_id = '11111111-1111-4111-8111-111111111111';

  select id into user_b_attendee_id
  from public.attendee_profiles
  where auth_user_id = '22222222-2222-4222-8222-222222222222';

  if user_a_attendee_id is null or user_b_attendee_id is null then
    raise exception 'database contract: connected profiles are not visible to User A';
  end if;

  if (select count(*) from public.event_attendees) <> 1 then
    raise exception 'database contract: User A must see exactly their own registration';
  end if;

  if (select count(*) from public.connection_notes) <> 1
    or not exists (
      select 1
      from public.connection_notes
      where id = '11111111-aaaa-4111-8111-111111111111'
    ) then
    raise exception 'database contract: User A note visibility is not owner-bound';
  end if;

  if exists (
    select 1
    from public.attendee_contacts
    where email = 'maya.chen@example.com'
  ) then
    raise exception 'database contract: User A can see an unconnected contact';
  end if;

  if not exists (
    select 1
    from public.attendee_contacts
    where email = 'rls-user-b@example.com'
  ) then
    raise exception 'database contract: User A cannot see a connected contact';
  end if;

  if (select count(*) from public.my_event_context) <> 1 then
    raise exception 'database contract: User A event context is missing or duplicated';
  end if;

  if (select count(*) from public.my_connections) <> 1 then
    raise exception 'database contract: User A connection context is missing or duplicated';
  end if;

  if (select count(*) from public.my_sponsor_context) <> 1 then
    raise exception 'database contract: User A sponsor context is missing or duplicated';
  end if;

  update public.connection_notes
  set note = 'User A updated note'
  where id = '11111111-aaaa-4111-8111-111111111111';

  if not exists (
    select 1
    from public.connection_notes
    where id = '11111111-aaaa-4111-8111-111111111111'
      and note = 'User A updated note'
  ) then
    raise exception 'database contract: User A cannot update their own note';
  end if;

  begin
    insert into public.connections (
      event_id,
      attendee_a_id,
      attendee_b_id,
      created_by_attendee_id
    )
    values (
      'd0d00000-0000-4000-8000-000000000001',
      least(user_a_attendee_id, 'a7700000-0000-4000-8000-000000000004'::uuid),
      greatest(user_a_attendee_id, 'a7700000-0000-4000-8000-000000000004'::uuid),
      user_a_attendee_id
    );
    raise exception 'database contract: authenticated direct connection insert unexpectedly succeeded';
  exception
    when insufficient_privilege then
      null;
  end;
end
$authorization$;

reset role;

select pg_catalog.set_config(
  'request.jwt.claim.sub',
  '22222222-2222-4222-8222-222222222222',
  true
);
set local role authenticated;

do $authorization$
begin
  if exists (
    select 1
    from public.connection_notes
    where id = '11111111-aaaa-4111-8111-111111111111'
  ) then
    raise exception 'database contract: User B can see User A private note';
  end if;

  if not exists (
    select 1
    from public.connection_notes
    where id = '22222222-bbbb-4222-8222-222222222222'
  ) then
    raise exception 'database contract: User B cannot see their own note';
  end if;
end
$authorization$;

reset role;

rollback;
