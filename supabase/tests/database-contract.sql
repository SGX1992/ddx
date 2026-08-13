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
  expected_policy record;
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

  for expected_policy in
    select *
    from (values
      ('events', array['SELECT']::text[]),
      ('agenda_sessions', array['SELECT']::text[]),
      ('attendee_profiles', array['SELECT', 'UPDATE']::text[]),
      ('attendee_contacts', array['SELECT']::text[]),
      ('event_attendees', array['SELECT']::text[]),
      ('connections', array['SELECT']::text[]),
      ('connection_notes', array['DELETE', 'INSERT', 'SELECT', 'UPDATE']::text[]),
      ('sponsors', array['SELECT']::text[]),
      ('sponsor_memberships', array['SELECT']::text[]),
      ('sponsor_leads', array['INSERT', 'SELECT']::text[])
    ) as expected(table_name, commands)
  loop
    if (
      select pg_catalog.array_agg(policy.cmd::text order by policy.cmd::text)
      from pg_catalog.pg_policies as policy
      where policy.schemaname = 'public'
        and policy.tablename = expected_policy.table_name
        and policy.roles = array['authenticated']::name[]
    ) is distinct from expected_policy.commands then
      raise exception 'database contract: unexpected policy commands on public.%',
        expected_policy.table_name;
    end if;
  end loop;

  if exists (
    select 1
    from pg_catalog.pg_policies as policy
    where policy.schemaname = 'public'
      and policy.tablename in (
        'events', 'agenda_sessions', 'attendee_profiles', 'attendee_contacts',
        'event_attendees', 'connections', 'connection_notes', 'sponsors',
        'sponsor_memberships', 'sponsor_leads'
      )
      and (
        pg_catalog.lower(pg_catalog.btrim(coalesce(policy.qual, ''), '() ')) = 'true'
        or pg_catalog.lower(pg_catalog.btrim(coalesce(policy.with_check, ''), '() ')) = 'true'
      )
  ) then
    raise exception 'database contract: an authenticated RLS policy is unconditionally permissive';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_policies as policy
    where policy.schemaname = 'public'
      and policy.tablename = 'connection_notes'
      and policy.cmd = 'UPDATE'
      and policy.qual is not null
      and policy.with_check is not null
  ) then
    raise exception 'database contract: note UPDATE lacks USING or WITH CHECK';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_policies as policy
    where policy.schemaname = 'public'
      and policy.tablename = 'attendee_profiles'
      and policy.cmd = 'UPDATE'
      and policy.qual is not null
      and policy.with_check is not null
  ) then
    raise exception 'database contract: profile UPDATE lacks USING or WITH CHECK';
  end if;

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

  if pg_catalog.regexp_replace(
    pg_catalog.lower(pg_catalog.pg_get_functiondef('private.current_attendee_id()'::regprocedure)),
    '\s+',
    ' ',
    'g'
  ) not like '%(select auth.uid()) is not null%'
  then
    raise exception 'database contract: current attendee lookup lacks an explicit non-null auth identity check';
  end if;

  if (
    select pg_catalog.array_agg(column_name::text order by ordinal_position)
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'my_event_context'
  ) <> array[
    'event_id', 'event_slug', 'event_name', 'starts_at', 'ends_at',
    'timezone', 'venue', 'city', 'event_status', 'registration_id',
    'attendee_id', 'badge_number', 'qr_token', 'attendee_type',
    'checked_in_at', 'display_name', 'job_title', 'company', 'avatar_url',
    'conversation_prompt'
  ]::text[] then
    raise exception 'database contract: my_event_context exposes an unexpected column shape';
  end if;

  if (
    select pg_catalog.array_agg(column_name::text order by ordinal_position)
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'my_connections'
  ) <> array[
    'connection_id', 'event_id', 'connected_at', 'attendee_id',
    'display_name', 'job_title', 'company', 'avatar_url',
    'conversation_prompt', 'email', 'phone', 'linkedin_url', 'note_id',
    'note', 'tags', 'note_updated_at'
  ]::text[] then
    raise exception 'database contract: my_connections exposes an unexpected column shape';
  end if;

  if (
    select pg_catalog.array_agg(column_name::text order by ordinal_position)
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'my_sponsor_context'
  ) <> array[
    'sponsor_id', 'event_id', 'event_name', 'sponsor_slug', 'sponsor_name',
    'description', 'logo_url', 'membership_id', 'membership_role',
    'lead_count'
  ]::text[] then
    raise exception 'database contract: my_sponsor_context exposes an unexpected column shape';
  end if;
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

    if pg_catalog.has_any_column_privilege(
      'anon',
      format('public.%I', relation_name),
      'SELECT, INSERT, UPDATE, REFERENCES'
    ) then
      raise exception 'database contract: anon has column privileges on public.%', relation_name;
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
    'sponsor_leads',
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

  if not pg_catalog.has_table_privilege(
    'authenticated',
    'public.sponsor_leads',
    'SELECT'
  ) then
    raise exception 'database contract: authenticated lacks SELECT on owner-bound sponsor leads';
  end if;

  if pg_catalog.has_table_privilege(
    'authenticated',
    'public.sponsor_leads',
    'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'
  ) then
    raise exception 'database contract: authenticated has excessive table-level sponsor_leads privileges';
  end if;

  foreach relation_name in array array[
    'sponsor_id',
    'attendee_id',
    'captured_by_member_attendee_id',
    'consent_status'
  ]
  loop
    if not pg_catalog.has_column_privilege(
      'authenticated',
      'public.sponsor_leads',
      relation_name,
      'INSERT'
    ) then
      raise exception 'database contract: authenticated lacks sponsor_leads INSERT on %', relation_name;
    end if;
  end loop;

  foreach relation_name in array array['id', 'captured_at', 'updated_at']
  loop
    if pg_catalog.has_column_privilege(
      'authenticated',
      'public.sponsor_leads',
      relation_name,
      'INSERT'
    ) then
      raise exception 'database contract: authenticated can insert protected sponsor_leads column %',
        relation_name;
    end if;
  end loop;

  foreach relation_name in array array[
    'display_name',
    'job_title',
    'company',
    'avatar_url',
    'conversation_prompt'
  ]
  loop
    if not pg_catalog.has_column_privilege(
      'authenticated',
      'public.attendee_profiles',
      relation_name,
      'UPDATE'
    ) then
      raise exception 'database contract: authenticated lacks profile UPDATE on %', relation_name;
    end if;
  end loop;

  foreach relation_name in array array['id', 'auth_user_id', 'created_at', 'updated_at']
  loop
    if pg_catalog.has_column_privilege(
      'authenticated',
      'public.attendee_profiles',
      relation_name,
      'UPDATE'
    ) then
      raise exception 'database contract: authenticated can update protected profile column %',
        relation_name;
    end if;
  end loop;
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
    )
) as fixture(id, auth_user_id, note, tags)
join public.attendee_profiles as profile
  on profile.auth_user_id = fixture.auth_user_id;

insert into public.events (
  id, slug, name, starts_at, ends_at, timezone, venue, city, status
)
values (
  'f0000000-0000-4000-8000-000000000001',
  'review-unrelated-event',
  'Review Unrelated Event',
  '2026-10-01 09:00:00-07',
  '2026-10-01 17:00:00-07',
  'America/Los_Angeles',
  'Review Venue',
  'San Diego, CA',
  'completed'
);

insert into public.agenda_sessions (
  id, event_id, title, starts_at, ends_at, location
)
values (
  'f1000000-0000-4000-8000-000000000001',
  'f0000000-0000-4000-8000-000000000001',
  'Unrelated Private Session',
  '2026-10-01 10:00:00-07',
  '2026-10-01 11:00:00-07',
  'Private Room'
);

insert into public.sponsors (
  id, event_id, slug, name
)
values (
  'f2000000-0000-4000-8000-000000000001',
  'f0000000-0000-4000-8000-000000000001',
  'review-unrelated-sponsor',
  'Review Unrelated Sponsor'
);

insert into public.event_attendees (
  id, event_id, attendee_id, badge_number, qr_token, attendee_type
)
select
  fixture.registration_id,
  'f0000000-0000-4000-8000-000000000001',
  profile.id,
  fixture.badge_number,
  fixture.qr_token,
  'attendee'
from (
  values
    (
      'f2100000-0000-4000-8000-000000000001'::uuid,
      '22222222-2222-4222-8222-222222222222'::uuid,
      'REVIEW-USER-B'::text,
      'review-user-b-unrelated-event-token-0000000001'::text
    ),
    (
      'f2100000-0000-4000-8000-000000000002'::uuid,
      null::uuid,
      'REVIEW-MAYA'::text,
      'review-maya-unrelated-event-token-0000000002'::text
    )
) as fixture(registration_id, auth_user_id, badge_number, qr_token)
join public.attendee_profiles as profile
  on profile.auth_user_id = fixture.auth_user_id
  or (
    fixture.auth_user_id is null
    and profile.id = 'a7700000-0000-4000-8000-000000000001'
  );

insert into public.sponsor_memberships (
  id, sponsor_id, member_attendee_id, membership_role
)
select
  'f3000000-0000-4000-8000-000000000001',
  'f2000000-0000-4000-8000-000000000001',
  profile.id,
  'collector'
from public.attendee_profiles as profile
where profile.auth_user_id = '22222222-2222-4222-8222-222222222222';

insert into public.connections (
  id, event_id, attendee_a_id, attendee_b_id, created_by_attendee_id
)
values (
  'f4000000-0000-4000-8000-000000000001',
  'f0000000-0000-4000-8000-000000000001',
  'a7700000-0000-4000-8000-000000000001',
  'a7700000-0000-4000-8000-000000000004',
  'a7700000-0000-4000-8000-000000000001'
);

insert into public.connection_notes (
  id, connection_id, owner_attendee_id, note
)
values (
  'f5000000-0000-4000-8000-000000000001',
  'f4000000-0000-4000-8000-000000000001',
  'a7700000-0000-4000-8000-000000000001',
  'Unrelated attendee private note'
);

insert into public.sponsor_leads (
  id, sponsor_id, attendee_id, captured_by_member_attendee_id, consent_status
)
select
  'f6000000-0000-4000-8000-000000000001',
  'f2000000-0000-4000-8000-000000000001',
  profile.id,
  profile.id,
  'granted'
from public.attendee_profiles as profile
where profile.auth_user_id = '22222222-2222-4222-8222-222222222222';

select pg_catalog.set_config('request.jwt.claim.sub', '', true);
set local role authenticated;

do $authorization$
begin
  if exists (select 1 from public.events)
    or exists (select 1 from public.agenda_sessions)
    or exists (select 1 from public.attendee_profiles)
    or exists (select 1 from public.connections)
    or exists (select 1 from public.sponsor_leads)
    or exists (select 1 from public.my_event_context)
    or exists (select 1 from public.my_connections)
    or exists (select 1 from public.my_sponsor_context)
  then
    raise exception 'database contract: authenticated role without an auth identity can read data';
  end if;
end
$authorization$;

reset role;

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
  user_a_sponsor_id uuid;
  affected_rows bigint;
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

  if (select count(*) from public.events) <> 1
    or exists (
      select 1 from public.events
      where id = 'f0000000-0000-4000-8000-000000000001'
    ) then
    raise exception 'database contract: User A can read an unrelated event';
  end if;

  if (select count(*) from public.agenda_sessions) <> 8
    or exists (
      select 1 from public.agenda_sessions
      where id = 'f1000000-0000-4000-8000-000000000001'
    ) then
    raise exception 'database contract: User A can read an unrelated agenda session';
  end if;

  if (select count(*) from public.connections) <> 1
    or exists (
      select 1 from public.connections
      where id = 'f4000000-0000-4000-8000-000000000001'
    ) then
    raise exception 'database contract: User A can read an unrelated connection';
  end if;

  if (select count(*) from public.sponsors) <> 1
    or exists (
      select 1 from public.sponsors
      where id = 'f2000000-0000-4000-8000-000000000001'
    ) then
    raise exception 'database contract: User A can read an unrelated sponsor';
  end if;

  if (select count(*) from public.sponsor_memberships) <> 1
    or exists (
      select 1 from public.sponsor_memberships
      where id = 'f3000000-0000-4000-8000-000000000001'
    ) then
    raise exception 'database contract: User A can read an unrelated sponsor membership';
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

  update public.attendee_profiles
  set display_name = 'RLS User A Updated',
      job_title = 'Design Reviewer',
      company = 'DDX Review',
      avatar_url = 'https://example.com/rls-user-a.png',
      conversation_prompt = 'Ask me about row ownership.'
  where id = user_a_attendee_id;
  get diagnostics affected_rows = row_count;

  if affected_rows <> 1 or not exists (
    select 1
    from public.attendee_profiles
    where id = user_a_attendee_id
      and display_name = 'RLS User A Updated'
      and job_title = 'Design Reviewer'
      and company = 'DDX Review'
      and avatar_url = 'https://example.com/rls-user-a.png'
      and conversation_prompt = 'Ask me about row ownership.'
  ) then
    raise exception 'database contract: User A cannot update allowed columns on their profile';
  end if;

  begin
    update public.attendee_profiles
    set auth_user_id = '22222222-2222-4222-8222-222222222222'
    where id = user_a_attendee_id;
    raise exception 'database contract: User A changed protected profile identity';
  exception
    when insufficient_privilege then
      null;
  end;

  update public.attendee_profiles
  set display_name = 'Illicit User B Update'
  where id = user_b_attendee_id;
  get diagnostics affected_rows = row_count;

  if affected_rows <> 0 or exists (
    select 1
    from public.attendee_profiles
    where id = user_b_attendee_id
      and display_name = 'Illicit User B Update'
  ) then
    raise exception 'database contract: User A updated User B profile';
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
    update public.connection_notes
    set owner_attendee_id = user_b_attendee_id
    where id = '11111111-aaaa-4111-8111-111111111111';
    raise exception 'database contract: User A reassigned note ownership';
  exception
    when insufficient_privilege then
      null;
  end;

  begin
    update public.connection_notes
    set connection_id = 'f4000000-0000-4000-8000-000000000001'
    where id = '11111111-aaaa-4111-8111-111111111111';
    raise exception 'database contract: User A reassigned a note to an unrelated connection';
  exception
    when insufficient_privilege then
      null;
  end;

  begin
    insert into public.connection_notes (
      connection_id, owner_attendee_id, note
    ) values (
      'c0000000-0000-4000-8000-000000000001',
      user_b_attendee_id,
      'Illicit note owned by User B'
    );
    raise exception 'database contract: User A inserted a note owned by User B';
  exception
    when insufficient_privilege then
      null;
  end;

  begin
    insert into public.connection_notes (
      connection_id, owner_attendee_id, note
    ) values (
      'f4000000-0000-4000-8000-000000000001',
      user_a_attendee_id,
      'Illicit note on unrelated connection'
    );
    raise exception 'database contract: User A inserted a note on an unrelated connection';
  exception
    when insufficient_privilege then
      null;
  end;

  delete from public.connection_notes
  where id = '11111111-aaaa-4111-8111-111111111111';
  get diagnostics affected_rows = row_count;

  if affected_rows <> 1 then
    raise exception 'database contract: User A cannot delete their own note';
  end if;

  insert into public.connection_notes (
    connection_id, owner_attendee_id, note, tags
  ) values (
    'c0000000-0000-4000-8000-000000000001',
    user_a_attendee_id,
    'User A replacement private note',
    array['replacement']
  );

  if not exists (
    select 1 from public.connection_notes
    where owner_attendee_id = user_a_attendee_id
      and note = 'User A replacement private note'
  ) then
    raise exception 'database contract: User A cannot insert their own note';
  end if;

  select sponsor_id into user_a_sponsor_id
  from public.my_sponsor_context;

  if exists (select 1 from public.sponsor_leads) then
    raise exception 'database contract: User A can read unrelated sponsor leads';
  end if;

  insert into public.sponsor_leads (
    sponsor_id,
    attendee_id,
    captured_by_member_attendee_id,
    consent_status
  ) values (
    user_a_sponsor_id,
    user_b_attendee_id,
    user_a_attendee_id,
    'granted'
  );

  if (select count(*) from public.sponsor_leads) <> 1
    or not exists (
      select 1 from public.sponsor_leads
      where sponsor_id = user_a_sponsor_id
        and attendee_id = user_b_attendee_id
        and captured_by_member_attendee_id = user_a_attendee_id
    ) then
    raise exception 'database contract: User A cannot insert/read an allowed sponsor lead';
  end if;

  if not exists (
    select 1 from public.my_sponsor_context
    where sponsor_id = user_a_sponsor_id
      and lead_count = 1
  ) then
    raise exception 'database contract: sponsor context does not report the authorized lead count';
  end if;

  begin
    insert into public.sponsor_leads (
      sponsor_id,
      attendee_id,
      captured_by_member_attendee_id,
      consent_status
    ) values (
      user_a_sponsor_id,
      'a7700000-0000-4000-8000-000000000001',
      user_b_attendee_id,
      'pending'
    );
    raise exception 'database contract: User A spoofed sponsor lead capture ownership';
  exception
    when insufficient_privilege then
      null;
  end;

  begin
    insert into public.sponsor_leads (
      sponsor_id,
      attendee_id,
      captured_by_member_attendee_id,
      consent_status
    ) values (
      'f2000000-0000-4000-8000-000000000001',
      'a7700000-0000-4000-8000-000000000001',
      user_a_attendee_id,
      'pending'
    );
    raise exception 'database contract: User A inserted a lead for an unrelated sponsor';
  exception
    when insufficient_privilege then
      null;
  end;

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

insert into public.connection_notes (
  id, connection_id, owner_attendee_id, note, tags
)
select
  '22222222-bbbb-4222-8222-222222222222',
  'c0000000-0000-4000-8000-000000000001',
  profile.id,
  'User B private note',
  array['private']
from public.attendee_profiles as profile
where profile.auth_user_id = '22222222-2222-4222-8222-222222222222';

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
    where note = 'User A replacement private note'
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
