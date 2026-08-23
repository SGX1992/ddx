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
    'sponsor_leads',
    'connect_requests'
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
  function_signature text;
  actual_output_columns text[];
  function_definition text;
begin
  foreach function_signature in array array[
    'private.connect_badge(uuid,text,uuid)',
    'public.connect_badge_service(uuid,text,uuid)'
  ]
  loop
    if to_regprocedure(function_signature) is null then
      raise exception 'database contract: missing %', function_signature;
    end if;

    if not exists (
      select 1
      from pg_catalog.pg_proc as function
      where function.oid = function_signature::regprocedure
        and function.prosecdef
        and (
          function.proconfig @> array['search_path=']
          or function.proconfig @> array['search_path=""']
        )
    ) then
      raise exception 'database contract: % must be a fixed-path security definer',
        function_signature;
    end if;

    if exists (
      select 1
      from pg_catalog.pg_proc as function
      cross join lateral pg_catalog.aclexplode(
        coalesce(function.proacl, pg_catalog.acldefault('f', function.proowner))
      ) as privilege
      where function.oid = function_signature::regprocedure
        and privilege.privilege_type = 'EXECUTE'
        and privilege.grantee in (
          0,
          (select oid from pg_catalog.pg_roles where rolname = 'anon'),
          (select oid from pg_catalog.pg_roles where rolname = 'authenticated')
        )
    ) then
      raise exception 'database contract: % is executable by a browser role',
        function_signature;
    end if;

    if not exists (
      select 1
      from pg_catalog.pg_proc as function
      cross join lateral pg_catalog.aclexplode(
        coalesce(function.proacl, pg_catalog.acldefault('f', function.proowner))
      ) as privilege
      where function.oid = function_signature::regprocedure
        and privilege.privilege_type = 'EXECUTE'
        and privilege.grantee = (
          select oid from pg_catalog.pg_roles where rolname = 'service_role'
        )
    ) then
      raise exception 'database contract: % is not executable by service_role',
        function_signature;
    end if;
  end loop;

  select pg_catalog.array_agg(
    function.proargnames[argument.ordinality]
    order by argument.ordinality
  )
  into actual_output_columns
  from pg_catalog.pg_proc as function
  cross join lateral pg_catalog.generate_subscripts(
    function.proargnames,
    1
  ) as argument(ordinality)
  where function.oid = 'private.connect_badge(uuid,text,uuid)'::regprocedure
    and function.proargmodes[argument.ordinality] in ('o', 't');

  if actual_output_columns is distinct from array[
    'status', 'connection_id', 'attendee_id', 'display_name', 'job_title',
    'company', 'avatar_url', 'conversation_prompt', 'email', 'phone',
    'linkedin_url', 'connected_at', 'note', 'tags'
  ]::text[] then
    raise exception 'database contract: connect_badge return fields differ from the exact safe shape (actual %)',
      actual_output_columns;
  end if;

  select pg_catalog.lower(pg_catalog.regexp_replace(
    pg_catalog.pg_get_functiondef(
      'private.connect_badge(uuid,text,uuid)'::regprocedure
    ),
    '\s+',
    ' ',
    'g'
  ))
  into function_definition;

  if function_definition not like
    '%on conflict on constraint connections_event_pair_key do nothing%'
  then
    raise exception 'database contract: connect_badge lacks constraint-backed on-conflict idempotency';
  end if;

  if function_definition not like '%least(scanner_attendee_id, target_attendee_id)%'
    or function_definition not like '%greatest(scanner_attendee_id, target_attendee_id)%'
  then
    raise exception 'database contract: connect_badge lacks canonical pair construction';
  end if;
end
$contract$;

do $contract$
declare
  expected_table text;
  expected_view text;
  actual_policies text[];
  expected_policies text[];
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
    'sponsor_leads',
    'connect_requests'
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

  select pg_catalog.array_agg(
    pg_catalog.format(
      '%s|%s|%s|%s|%s',
      policy.tablename,
      policy.policyname,
      policy.cmd,
      policy.roles::text,
      policy.permissive
    )
    order by policy.tablename, policy.policyname, policy.cmd,
      policy.roles::text, policy.permissive
  )
  into actual_policies
  from pg_catalog.pg_policies as policy
  where policy.schemaname = 'public'
    and policy.tablename in (
      'events', 'agenda_sessions', 'attendee_profiles', 'attendee_contacts',
      'event_attendees', 'connections', 'connection_notes', 'sponsors',
      'sponsor_memberships', 'sponsor_leads', 'connect_requests'
    );

  select pg_catalog.array_agg(expected.entry order by expected.entry)
  into expected_policies
  from pg_catalog.unnest(array[
    'agenda_sessions|Registered attendees can read their agenda|SELECT|{authenticated}|PERMISSIVE',
    'attendee_contacts|Attendees can read self and connected contacts|SELECT|{authenticated}|PERMISSIVE',
    'attendee_contacts|Attendees can update their own contact|UPDATE|{authenticated}|PERMISSIVE',
    'attendee_profiles|Attendees can read self and connected profiles|SELECT|{authenticated}|PERMISSIVE',
    'attendee_profiles|Attendees can update their own profile|UPDATE|{authenticated}|PERMISSIVE',
    'connection_notes|Attendees can delete their own connection notes|DELETE|{authenticated}|PERMISSIVE',
    'connection_notes|Attendees can insert their own connection notes|INSERT|{authenticated}|PERMISSIVE',
    'connection_notes|Attendees can read their own connection notes|SELECT|{authenticated}|PERMISSIVE',
    'connection_notes|Attendees can update their own connection notes|UPDATE|{authenticated}|PERMISSIVE',
    'connections|Attendees can read participating connections|SELECT|{authenticated}|PERMISSIVE',
    'connect_requests|Attendees can read participating connect requests|SELECT|{authenticated}|PERMISSIVE',
    'event_attendees|Attendees can read their own registrations|SELECT|{authenticated}|PERMISSIVE',
    'events|Registered attendees can read their events|SELECT|{authenticated}|PERMISSIVE',
    'sponsor_leads|Sponsor members can insert their sponsor leads|INSERT|{authenticated}|PERMISSIVE',
    'sponsor_leads|Sponsor members can read their sponsor leads|SELECT|{authenticated}|PERMISSIVE',
    'sponsor_memberships|Sponsor members can read their own memberships|SELECT|{authenticated}|PERMISSIVE',
    'sponsors|Registered attendees can read event sponsors|SELECT|{authenticated}|PERMISSIVE'
  ]::text[]) as expected(entry);

  if actual_policies is distinct from expected_policies then
    raise exception 'database contract: public application policy set differs from the exact whitelist (actual %, expected %)',
      actual_policies, expected_policies;
  end if;

  if exists (
    select 1
    from pg_catalog.pg_policies as policy
    where policy.schemaname = 'public'
      and policy.tablename in (
        'events', 'agenda_sessions', 'attendee_profiles', 'attendee_contacts',
        'event_attendees', 'connections', 'connection_notes', 'sponsors',
        'sponsor_memberships', 'sponsor_leads', 'connect_requests'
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

  if to_regprocedure('private.can_capture_sponsor_lead(uuid,uuid)') is null then
    raise exception 'database contract: missing private.can_capture_sponsor_lead(uuid,uuid)';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_proc as function
    where function.oid = 'private.can_capture_sponsor_lead(uuid,uuid)'::regprocedure
      and function.prosecdef
      and (
        function.proconfig @> array['search_path=']
        or function.proconfig @> array['search_path=""']
      )
      and pg_catalog.regexp_replace(
        pg_catalog.lower(pg_catalog.pg_get_functiondef(function.oid)),
        '\s+',
        ' ',
        'g'
      ) like '%(select auth.uid()) is not null%'
  ) then
    raise exception 'database contract: sponsor lead authorization helper is not a fixed-path security definer with an explicit identity check';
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
    'checked_in_at', 'display_name', 'first_name', 'last_name', 'job_title',
    'company', 'location', 'avatar_url', 'conversation_prompt', 'profile_tags'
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
    'display_name', 'first_name', 'last_name', 'job_title', 'company',
    'location', 'avatar_url', 'conversation_prompt', 'profile_tags', 'email',
    'phone', 'linkedin_url', 'note_id', 'note', 'tags', 'note_updated_at'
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
  actual_table_acls text[];
  expected_table_acls text[];
  actual_column_acls text[];
  expected_column_acls text[];
  actual_function_acls text[];
  expected_function_acls text[];
begin
  select pg_catalog.array_agg(
    pg_catalog.format(
      '%s|%s|%s|%s',
      relation.relname,
      coalesce(grantee.rolname, 'PUBLIC'),
      privilege.privilege_type,
      privilege.is_grantable::text
    )
    order by relation.relname, coalesce(grantee.rolname, 'PUBLIC'),
      privilege.privilege_type, privilege.is_grantable
  )
  into actual_table_acls
  from pg_catalog.pg_class as relation
  join pg_catalog.pg_namespace as namespace on namespace.oid = relation.relnamespace
  cross join lateral pg_catalog.aclexplode(
    coalesce(relation.relacl, pg_catalog.acldefault('r', relation.relowner))
  ) as privilege
  left join pg_catalog.pg_roles as grantee on grantee.oid = privilege.grantee
  where namespace.nspname = 'public'
    and relation.relname in (
      'events', 'agenda_sessions', 'attendee_profiles', 'attendee_contacts',
      'event_attendees', 'connections', 'connection_notes', 'sponsors',
      'sponsor_memberships', 'sponsor_leads', 'connect_requests', 'my_event_context',
      'my_connections', 'my_sponsor_context'
    )
    and (
      privilege.grantee = 0
      or privilege.grantee in (
        select role.oid
        from pg_catalog.pg_roles as role
        where role.rolname in ('anon', 'authenticated')
      )
    );

  select pg_catalog.array_agg(expected.entry order by expected.entry)
  into expected_table_acls
  from pg_catalog.unnest(array[
    'agenda_sessions|authenticated|SELECT|false',
    'attendee_contacts|authenticated|SELECT|false',
    'attendee_profiles|authenticated|SELECT|false',
    'connection_notes|authenticated|DELETE|false',
    'connection_notes|authenticated|INSERT|false',
    'connection_notes|authenticated|SELECT|false',
    'connection_notes|authenticated|UPDATE|false',
    'connections|authenticated|SELECT|false',
    'event_attendees|authenticated|SELECT|false',
    'events|authenticated|SELECT|false',
    'my_connections|authenticated|SELECT|false',
    'my_event_context|authenticated|SELECT|false',
    'my_sponsor_context|authenticated|SELECT|false',
    'sponsor_leads|authenticated|SELECT|false',
    'sponsor_memberships|authenticated|SELECT|false',
    'sponsors|authenticated|SELECT|false'
  ]::text[]) as expected(entry);

  if actual_table_acls is distinct from expected_table_acls then
    raise exception 'database contract: application table/view ACLs differ from the exact PUBLIC/anon/authenticated whitelist (actual %, expected %)',
      actual_table_acls, expected_table_acls;
  end if;

  select pg_catalog.array_agg(
    pg_catalog.format(
      '%s.%s|%s|%s|%s',
      relation.relname,
      attribute.attname,
      coalesce(grantee.rolname, 'PUBLIC'),
      privilege.privilege_type,
      privilege.is_grantable::text
    )
    order by relation.relname, attribute.attname,
      coalesce(grantee.rolname, 'PUBLIC'), privilege.privilege_type,
      privilege.is_grantable::text
  )
  into actual_column_acls
  from pg_catalog.pg_attribute as attribute
  join pg_catalog.pg_class as relation on relation.oid = attribute.attrelid
  join pg_catalog.pg_namespace as namespace on namespace.oid = relation.relnamespace
  cross join lateral pg_catalog.aclexplode(attribute.attacl) as privilege
  left join pg_catalog.pg_roles as grantee on grantee.oid = privilege.grantee
  where namespace.nspname = 'public'
    and relation.relname in (
      'events', 'agenda_sessions', 'attendee_profiles', 'attendee_contacts',
      'event_attendees', 'connections', 'connection_notes', 'sponsors',
      'sponsor_memberships', 'sponsor_leads', 'connect_requests', 'my_event_context',
      'my_connections', 'my_sponsor_context'
    )
    and (
      privilege.grantee = 0
      or privilege.grantee in (
        select role.oid
        from pg_catalog.pg_roles as role
        where role.rolname in ('anon', 'authenticated')
      )
    );

  select pg_catalog.array_agg(expected.entry order by expected.entry)
  into expected_column_acls
  from pg_catalog.unnest(array[
    'attendee_contacts.linkedin_url|authenticated|UPDATE|false',
    'attendee_contacts.phone|authenticated|UPDATE|false',
    'attendee_profiles.avatar_url|authenticated|UPDATE|false',
    'attendee_profiles.company|authenticated|UPDATE|false',
    'attendee_profiles.conversation_prompt|authenticated|UPDATE|false',
    'attendee_profiles.display_name|authenticated|UPDATE|false',
    'attendee_profiles.first_name|authenticated|UPDATE|false',
    'attendee_profiles.job_title|authenticated|UPDATE|false',
    'attendee_profiles.last_name|authenticated|UPDATE|false',
    'attendee_profiles.location|authenticated|UPDATE|false',
    'attendee_profiles.tags|authenticated|UPDATE|false',
    'sponsor_leads.attendee_id|authenticated|INSERT|false',
    'sponsor_leads.captured_by_member_attendee_id|authenticated|INSERT|false',
    'sponsor_leads.consent_status|authenticated|INSERT|false',
    'sponsor_leads.sponsor_id|authenticated|INSERT|false'
  ]::text[]) as expected(entry);

  if actual_column_acls is distinct from expected_column_acls then
    raise exception 'database contract: application column ACLs differ from the exact PUBLIC/anon/authenticated whitelist (actual %, expected %)',
      actual_column_acls, expected_column_acls;
  end if;

  select pg_catalog.array_agg(
    pg_catalog.format(
      '%s.%s(%s)|%s|%s|%s',
      namespace.nspname,
      function.proname,
      pg_catalog.pg_get_function_identity_arguments(function.oid),
      coalesce(grantee.rolname, 'PUBLIC'),
      privilege.privilege_type,
      privilege.is_grantable::text
    )
    order by namespace.nspname, function.proname,
      pg_catalog.pg_get_function_identity_arguments(function.oid),
      coalesce(grantee.rolname, 'PUBLIC'), privilege.privilege_type,
      privilege.is_grantable
  )
  into actual_function_acls
  from pg_catalog.pg_proc as function
  join pg_catalog.pg_namespace as namespace on namespace.oid = function.pronamespace
  cross join lateral pg_catalog.aclexplode(
    coalesce(function.proacl, pg_catalog.acldefault('f', function.proowner))
  ) as privilege
  left join pg_catalog.pg_roles as grantee on grantee.oid = privilege.grantee
  where namespace.nspname = 'private'
    and function.proname in (
      'handle_new_auth_user', 'current_attendee_id', 'can_capture_sponsor_lead'
    )
    and (
      privilege.grantee = 0
      or privilege.grantee in (
        select role.oid
        from pg_catalog.pg_roles as role
        where role.rolname in ('anon', 'authenticated')
      )
    );

  select pg_catalog.array_agg(expected.entry order by expected.entry)
  into expected_function_acls
  from pg_catalog.unnest(array[
    'private.can_capture_sponsor_lead(target_sponsor_id uuid, target_attendee_id uuid)|authenticated|EXECUTE|false',
    'private.current_attendee_id()|authenticated|EXECUTE|false'
  ]::text[]) as expected(entry);

  if actual_function_acls is distinct from expected_function_acls then
    raise exception 'database contract: private function ACLs differ from the exact PUBLIC/anon/authenticated whitelist (actual %, expected %)',
      actual_function_acls, expected_function_acls;
  end if;
end
$contract$;

do $contract$
declare
  function_name text;
  actual_function_acls text[];
  expected_function_acls text[];
begin
  foreach function_name in array array[
    'search_event_directory',
    'send_connect_request',
    'respond_connect_request'
  ]
  loop
    if not exists (
      select 1
      from pg_catalog.pg_proc as function
      join pg_catalog.pg_namespace as namespace on namespace.oid = function.pronamespace
      where namespace.nspname = 'public'
        and function.proname = function_name
        and function.prosecdef
        and (
          function.proconfig @> array['search_path=']
          or function.proconfig @> array['search_path=""']
        )
    ) then
      raise exception 'database contract: public.% is not a fixed-path security definer', function_name;
    end if;
  end loop;

  select pg_catalog.array_agg(
    pg_catalog.format(
      '%s(%s)|%s|%s',
      function.proname,
      pg_catalog.pg_get_function_identity_arguments(function.oid),
      coalesce(grantee.rolname, 'PUBLIC'),
      privilege.privilege_type
    )
    order by function.proname, pg_catalog.pg_get_function_identity_arguments(function.oid),
      coalesce(grantee.rolname, 'PUBLIC'), privilege.privilege_type
  )
  into actual_function_acls
  from pg_catalog.pg_proc as function
  join pg_catalog.pg_namespace as namespace on namespace.oid = function.pronamespace
  cross join lateral pg_catalog.aclexplode(
    coalesce(function.proacl, pg_catalog.acldefault('f', function.proowner))
  ) as privilege
  left join pg_catalog.pg_roles as grantee on grantee.oid = privilege.grantee
  where namespace.nspname = 'public'
    and function.proname in (
      'search_event_directory', 'send_connect_request', 'respond_connect_request'
    )
    and (
      privilege.grantee = 0
      or privilege.grantee in (
        select role.oid
        from pg_catalog.pg_roles as role
        where role.rolname in ('anon', 'authenticated')
      )
    );

  select pg_catalog.array_agg(expected.entry order by expected.entry)
  into expected_function_acls
  from pg_catalog.unnest(array[
    'respond_connect_request(target_request_id uuid, decision text)|authenticated|EXECUTE',
    'search_event_directory(target_event_id uuid, search_query text)|authenticated|EXECUTE',
    'send_connect_request(target_event_id uuid, target_attendee_id uuid)|authenticated|EXECUTE'
  ]::text[]) as expected(entry);

  if actual_function_acls is distinct from expected_function_acls then
    raise exception 'database contract: attendee discovery function grants differ from the exact whitelist (actual %, expected %)',
      actual_function_acls, expected_function_acls;
  end if;
end
$contract$;

do $contract$
declare
  directory_result text;
begin
  if not exists (
    select 1
    from storage.buckets
    where id = 'profile-photos'
      and name = 'profile-photos'
      and public
      and file_size_limit = 5242880
      and allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']::text[]
  ) then
    raise exception 'database contract: profile-photos bucket is missing or unsafe';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'users upload their own profile photos'
      and cmd = 'INSERT'
      and roles = array['authenticated']::name[]
      and with_check like '%profile-photos%'
      and with_check like '%storage.foldername%'
      and with_check like '%auth.uid%'
  ) then
    raise exception 'database contract: profile photo upload policy is missing or unscoped';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'users delete their own profile photos'
      and cmd = 'DELETE'
      and roles = array['authenticated']::name[]
      and qual like '%profile-photos%'
      and qual like '%owner_id%'
      and qual like '%auth.uid%'
  ) then
    raise exception 'database contract: profile photo delete policy is missing or unscoped';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and cmd = 'SELECT'
      and (coalesce(qual, '') like '%profile-photos%' or coalesce(with_check, '') like '%profile-photos%')
  ) then
    raise exception 'database contract: public photo bucket must not grant bucket listing';
  end if;

  select pg_catalog.pg_get_function_result('public.search_event_directory(uuid,text)'::regprocedure)
  into directory_result;
  if directory_result <> 'TABLE(attendee_id uuid, display_name text, company text, location text, linkedin_url text, avatar_url text, job_title text, profile_tags text[], attendee_type text, connection_id uuid, request_id uuid, request_status text, request_direction text)' then
    raise exception 'database contract: unexpected public directory result shape %', directory_result;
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
  ),
  (
    '33333333-3333-4333-8333-333333333333',
    'authenticated',
    'authenticated',
    'rls-user-c@example.com',
    '',
    pg_catalog.now(),
    '{}'::jsonb,
    '{"display_name":"RLS User C"}'::jsonb,
    pg_catalog.now(),
    pg_catalog.now()
  );

insert into public.events (
  id, slug, name, starts_at, ends_at, timezone, venue, city, status
)
values (
  'e4000000-0000-4000-8000-000000000001',
  'task-4-wrong-event-contract',
  'Task 4 Wrong Event Contract',
  '2026-11-01 09:00:00-08',
  '2026-11-01 17:00:00-08',
  'America/Los_Angeles',
  'Contract Venue',
  'San Diego, CA',
  'completed'
);

insert into public.event_attendees (
  id, event_id, attendee_id, badge_number, qr_token, attendee_type
)
select
  'e4100000-0000-4000-8000-000000000001',
  'e4000000-0000-4000-8000-000000000001',
  profile.id,
  'TASK4-WRONG-EVENT-SCANNER',
  'task4-wrong-event-scanner-token-0000000001',
  'attendee'
from public.attendee_profiles as profile
where profile.auth_user_id = '11111111-1111-4111-8111-111111111111';

set local role service_role;

do $contract$
declare
  connected_result jsonb;
  duplicate_result jsonb;
  self_result jsonb;
  invalid_token_result jsonb;
  wrong_event_result jsonb;
  unregistered_scanner_result jsonb;
  empty_self_result jsonb;
  empty_invalid_result jsonb;
  scanner_attendee_id uuid;
  scanner_badge_token text;
begin
  select profile.id
  into scanner_attendee_id
  from public.attendee_profiles as profile
  where profile.auth_user_id = '11111111-1111-4111-8111-111111111111';

  select registration.qr_token
  into scanner_badge_token
  from public.event_attendees as registration
  where registration.event_id = 'd0d00000-0000-4000-8000-000000000001'
    and registration.attendee_id = scanner_attendee_id;

  empty_self_result := pg_catalog.jsonb_build_object(
    'status', 'self',
    'connection_id', null,
    'attendee_id', null,
    'display_name', null,
    'job_title', null,
    'company', null,
    'avatar_url', null,
    'conversation_prompt', null,
    'email', null,
    'phone', null,
    'linkedin_url', null,
    'connected_at', null,
    'note', null,
    'tags', null
  );
  empty_invalid_result := pg_catalog.jsonb_set(
    empty_self_result,
    '{status}',
    '"invalid"'::jsonb
  );

  select pg_catalog.to_jsonb(result)
  into connected_result
  from public.connect_badge_service(
    '11111111-1111-4111-8111-111111111111',
    'Y4n8Kp2vQ7mR5xT9cL3dW6sF1hJ8zB4uN0aE7gC2',
    'd0d00000-0000-4000-8000-000000000001'
  ) as result;

  select pg_catalog.to_jsonb(result)
  into duplicate_result
  from public.connect_badge_service(
    '11111111-1111-4111-8111-111111111111',
    'Y4n8Kp2vQ7mR5xT9cL3dW6sF1hJ8zB4uN0aE7gC2',
    'd0d00000-0000-4000-8000-000000000001'
  ) as result;

  select pg_catalog.to_jsonb(result)
  into self_result
  from public.connect_badge_service(
    '11111111-1111-4111-8111-111111111111',
    scanner_badge_token,
    'd0d00000-0000-4000-8000-000000000001'
  ) as result;

  select pg_catalog.to_jsonb(result)
  into invalid_token_result
  from public.connect_badge_service(
    '11111111-1111-4111-8111-111111111111',
    'ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ',
    'd0d00000-0000-4000-8000-000000000001'
  ) as result;

  select pg_catalog.to_jsonb(result)
  into wrong_event_result
  from public.connect_badge_service(
    '11111111-1111-4111-8111-111111111111',
    'Y4n8Kp2vQ7mR5xT9cL3dW6sF1hJ8zB4uN0aE7gC2',
    'e4000000-0000-4000-8000-000000000001'
  ) as result;

  select pg_catalog.to_jsonb(result)
  into unregistered_scanner_result
  from public.connect_badge_service(
    '44444444-4444-4444-8444-444444444444',
    'Y4n8Kp2vQ7mR5xT9cL3dW6sF1hJ8zB4uN0aE7gC2',
    'd0d00000-0000-4000-8000-000000000001'
  ) as result;

  if connected_result ->> 'status' <> 'connected'
    or connected_result ->> 'connection_id' is null
    or connected_result ->> 'connected_at' is null
    or connected_result - 'status' - 'connection_id' - 'connected_at'
      is distinct from pg_catalog.jsonb_build_object(
        'attendee_id', 'a7700000-0000-4000-8000-000000000001',
        'display_name', 'Maya Chen',
        'job_title', 'Head of Design',
        'company', 'Dscout',
        'avatar_url', null,
        'conversation_prompt', 'Ask me about building durable research systems.',
        'email', 'maya.chen@example.com',
        'phone', '+1 619-555-0101',
        'linkedin_url', 'https://www.linkedin.com/in/ddx-demo-maya',
        'note', null,
        'tags', '[]'::jsonb
      )
  then
    raise exception 'database contract: connected QR result differs from the exact safe person shape (%)',
      connected_result;
  end if;

  if duplicate_result ->> 'status' <> 'duplicate'
    or duplicate_result - 'status' is distinct from connected_result - 'status'
  then
    raise exception 'database contract: duplicate QR result does not preserve the exact connected person (%)',
      duplicate_result;
  end if;

  if self_result is distinct from empty_self_result then
    raise exception 'database contract: self QR result exposes person fields (%)',
      self_result;
  end if;

  if invalid_token_result is distinct from empty_invalid_result then
    raise exception 'database contract: invalid-token result exposes person fields (%)',
      invalid_token_result;
  end if;

  if wrong_event_result is distinct from empty_invalid_result then
    raise exception 'database contract: wrong-event token resolved or exposed person fields (%)',
      wrong_event_result;
  end if;

  if unregistered_scanner_result is distinct from empty_invalid_result then
    raise exception 'database contract: unregistered scanner resolved or exposed person fields (%)',
      unregistered_scanner_result;
  end if;

  if (
    select pg_catalog.count(*)
    from public.connections as connection
    where connection.event_id = 'd0d00000-0000-4000-8000-000000000001'
      and connection.attendee_a_id = least(
        scanner_attendee_id,
        'a7700000-0000-4000-8000-000000000001'
      )
      and connection.attendee_b_id = greatest(
        scanner_attendee_id,
        'a7700000-0000-4000-8000-000000000001'
      )
  ) <> 1 then
    raise exception 'database contract: duplicate QR invocation did not leave one canonical row';
  end if;

  delete from public.connections as connection
  where connection.event_id = 'd0d00000-0000-4000-8000-000000000001'
    and connection.attendee_a_id = least(
      scanner_attendee_id,
      'a7700000-0000-4000-8000-000000000001'
    )
    and connection.attendee_b_id = greatest(
      scanner_attendee_id,
      'a7700000-0000-4000-8000-000000000001'
    );
end
$contract$;

reset role;

delete from public.events
where id = 'e4000000-0000-4000-8000-000000000001';

delete from public.sponsor_memberships as membership
using public.attendee_profiles as profile
where membership.member_attendee_id = profile.id
  and profile.auth_user_id = '33333333-3333-4333-8333-333333333333';

delete from public.event_attendees as registration
using public.attendee_profiles as profile
where registration.attendee_id = profile.id
  and profile.auth_user_id = '33333333-3333-4333-8333-333333333333';

select pg_catalog.set_config(
  'app.contract_user_c_attendee_id',
  (
    select profile.id::text
    from public.attendee_profiles as profile
    where profile.auth_user_id = '33333333-3333-4333-8333-333333333333'
  ),
  true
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
    ),
    (
      'f2100000-0000-4000-8000-000000000003'::uuid,
      '33333333-3333-4333-8333-333333333333'::uuid,
      'REVIEW-USER-C'::text,
      'review-user-c-unrelated-event-token-0000000003'::text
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

do $fixture$
begin
  if (
    select pg_catalog.count(*)
    from public.event_attendees as registration
    join public.attendee_profiles as profile on profile.id = registration.attendee_id
    where profile.auth_user_id = '33333333-3333-4333-8333-333333333333'
      and registration.event_id = 'f0000000-0000-4000-8000-000000000001'
  ) <> 1
  or exists (
    select 1
    from public.event_attendees as registration
    join public.attendee_profiles as profile on profile.id = registration.attendee_id
    where profile.auth_user_id = '33333333-3333-4333-8333-333333333333'
      and registration.event_id <> 'f0000000-0000-4000-8000-000000000001'
  ) then
    raise exception 'database contract fixture: User C must be registered only for the unrelated event';
  end if;
end
$fixture$;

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
  user_c_attendee_id uuid := pg_catalog.current_setting(
    'app.contract_user_c_attendee_id'
  )::uuid;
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

  if exists (
    select 1
    from public.attendee_profiles
    where id = user_c_attendee_id
      or auth_user_id = '33333333-3333-4333-8333-333333333333'
  ) then
    raise exception 'database contract: User A can see an unconnected profile or its auth_user_id';
  end if;

  if exists (
    select 1
    from public.attendee_contacts
    where email = 'rls-user-c@example.com'
  ) then
    raise exception 'database contract: User A can see User C unconnected contact';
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
      first_name = 'RLS User',
      last_name = 'A Updated',
      job_title = 'Design Reviewer',
      company = 'DDX Review',
      location = 'San Diego',
      avatar_url = 'https://example.com/rls-user-a.png',
      conversation_prompt = 'Ask me about row ownership.',
      tags = array['product design', 'design systems']
  where id = user_a_attendee_id;
  get diagnostics affected_rows = row_count;

  if affected_rows <> 1 or not exists (
    select 1
    from public.attendee_profiles
    where id = user_a_attendee_id
      and display_name = 'RLS User A Updated'
      and first_name = 'RLS User'
      and last_name = 'A Updated'
      and job_title = 'Design Reviewer'
      and company = 'DDX Review'
      and location = 'San Diego'
      and avatar_url = 'https://example.com/rls-user-a.png'
      and conversation_prompt = 'Ask me about row ownership.'
      and tags = array['product design', 'design systems']
  ) then
    raise exception 'database contract: User A cannot update allowed columns on their profile';
  end if;

  update public.attendee_contacts
  set linkedin_url = 'https://www.linkedin.com/in/rls-user-a'
  where attendee_id = user_a_attendee_id;
  get diagnostics affected_rows = row_count;

  if affected_rows <> 1 or not exists (
    select 1
    from public.attendee_contacts
    where attendee_id = user_a_attendee_id
      and linkedin_url = 'https://www.linkedin.com/in/rls-user-a'
  ) then
    raise exception 'database contract: User A cannot update their own LinkedIn URL';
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

  update public.attendee_contacts
  set linkedin_url = 'https://www.linkedin.com/in/illicit-user-b'
  where attendee_id = user_b_attendee_id;
  get diagnostics affected_rows = row_count;

  if affected_rows <> 0 or exists (
    select 1
    from public.attendee_contacts
    where attendee_id = user_b_attendee_id
      and linkedin_url = 'https://www.linkedin.com/in/illicit-user-b'
  ) then
    raise exception 'database contract: User A updated User B contact';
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
      user_c_attendee_id,
      user_a_attendee_id,
      'pending'
    );
    raise exception 'database contract: sponsor member captured an attendee registered only for an unrelated event';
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
