create schema if not exists private;

revoke all on schema private from public, anon, authenticated;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  timezone text not null,
  venue text not null,
  city text not null,
  status text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_valid_window check (ends_at > starts_at),
  constraint events_status_check check (status in ('draft', 'active', 'completed', 'cancelled'))
);

create table public.agenda_sessions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  title text not null,
  description text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  location text not null,
  track text,
  speaker_names text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint agenda_sessions_valid_window check (ends_at > starts_at)
);

create index agenda_sessions_event_id_idx
  on public.agenda_sessions(event_id);

create table public.attendee_profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete cascade,
  display_name text not null,
  job_title text,
  company text,
  avatar_url text,
  conversation_prompt text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.attendee_contacts (
  attendee_id uuid primary key references public.attendee_profiles(id) on delete cascade,
  email text,
  phone text,
  linkedin_url text,
  updated_at timestamptz not null default now()
);

create table public.event_attendees (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  attendee_id uuid not null references public.attendee_profiles(id) on delete cascade,
  badge_number text not null,
  qr_token text not null,
  attendee_type text not null default 'attendee',
  checked_in_at timestamptz,
  created_at timestamptz not null default now(),
  constraint event_attendees_event_attendee_key unique (event_id, attendee_id),
  constraint event_attendees_badge_number_key unique (badge_number),
  constraint event_attendees_qr_token_key unique (qr_token),
  constraint event_attendees_qr_token_length check (length(qr_token) between 32 and 128),
  constraint event_attendees_attendee_type_check check (attendee_type in ('attendee', 'speaker', 'sponsor', 'staff'))
);

create index event_attendees_attendee_id_idx
  on public.event_attendees(attendee_id);

create table public.connections (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  attendee_a_id uuid not null references public.attendee_profiles(id) on delete cascade,
  attendee_b_id uuid not null references public.attendee_profiles(id) on delete cascade,
  created_by_attendee_id uuid not null references public.attendee_profiles(id) on delete cascade,
  connected_at timestamptz not null default now(),
  constraint connections_distinct_people check (attendee_a_id < attendee_b_id),
  constraint connections_event_pair_key unique (event_id, attendee_a_id, attendee_b_id)
);

create index connections_attendee_a_id_idx
  on public.connections(attendee_a_id);

create index connections_attendee_b_id_idx
  on public.connections(attendee_b_id);

create index connections_created_by_attendee_id_idx
  on public.connections(created_by_attendee_id);

create table public.connection_notes (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.connections(id) on delete cascade,
  owner_attendee_id uuid not null references public.attendee_profiles(id) on delete cascade,
  note text not null default '',
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint connection_notes_owner_key unique (connection_id, owner_attendee_id)
);

create index connection_notes_owner_attendee_id_idx
  on public.connection_notes(owner_attendee_id);

create table public.sponsors (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  slug text not null,
  name text not null,
  description text,
  logo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sponsors_event_slug_key unique (event_id, slug)
);

create table public.sponsor_memberships (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references public.sponsors(id) on delete cascade,
  member_attendee_id uuid not null references public.attendee_profiles(id) on delete cascade,
  membership_role text not null default 'collector',
  created_at timestamptz not null default now(),
  constraint sponsor_memberships_sponsor_member_key unique (sponsor_id, member_attendee_id),
  constraint sponsor_memberships_role_check check (membership_role in ('collector', 'manager'))
);

create index sponsor_memberships_member_attendee_id_idx
  on public.sponsor_memberships(member_attendee_id);

create table public.sponsor_leads (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references public.sponsors(id) on delete cascade,
  attendee_id uuid not null references public.attendee_profiles(id) on delete cascade,
  captured_by_member_attendee_id uuid not null references public.attendee_profiles(id) on delete cascade,
  consent_status text not null default 'pending',
  captured_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sponsor_leads_unique_person unique (sponsor_id, attendee_id),
  constraint sponsor_leads_consent_status_check check (consent_status in ('pending', 'granted', 'declined'))
);

create index sponsor_leads_attendee_id_idx
  on public.sponsor_leads(attendee_id);

create index sponsor_leads_captured_by_member_attendee_id_idx
  on public.sponsor_leads(captured_by_member_attendee_id);

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  new_attendee_id uuid;
  active_event_id uuid;
  synthetic_sponsor_id uuid;
  initial_display_name text;
begin
  initial_display_name := coalesce(
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(pg_catalog.split_part(coalesce(new.email, ''), '@', 1), ''),
    'DDX Attendee'
  );

  insert into public.attendee_profiles (
    auth_user_id,
    display_name
  )
  values (
    new.id,
    initial_display_name
  )
  on conflict (auth_user_id) do update
    set auth_user_id = excluded.auth_user_id
  returning id into new_attendee_id;

  insert into public.attendee_contacts (
    attendee_id,
    email,
    updated_at
  )
  values (
    new_attendee_id,
    new.email,
    pg_catalog.now()
  )
  on conflict (attendee_id) do update
    set email = excluded.email,
        updated_at = excluded.updated_at;

  select e.id
  into active_event_id
  from public.events as e
  where e.status = 'active'
  order by e.starts_at, e.id
  limit 1;

  if active_event_id is not null then
    insert into public.event_attendees (
      event_id,
      attendee_id,
      badge_number,
      qr_token,
      attendee_type
    )
    values (
      active_event_id,
      new_attendee_id,
      'AUTH-' || pg_catalog.upper(pg_catalog.replace(new.id::text, '-', '')),
      pg_catalog.encode(extensions.gen_random_bytes(32), 'hex'),
      'attendee'
    )
    on conflict (event_id, attendee_id) do nothing;

    select s.id
    into synthetic_sponsor_id
    from public.sponsors as s
    where s.event_id = active_event_id
      and s.slug = 'ddx-demo-partner'
    order by s.id
    limit 1;

    if synthetic_sponsor_id is not null then
      insert into public.sponsor_memberships (
        sponsor_id,
        member_attendee_id,
        membership_role
      )
      values (
        synthetic_sponsor_id,
        new_attendee_id,
        'collector'
      )
      on conflict (sponsor_id, member_attendee_id) do nothing;
    end if;
  end if;

  return new;
end
$function$;

revoke execute on function private.handle_new_auth_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function private.handle_new_auth_user();

-- Task 3: browser-facing authorization and narrow read models.

alter table public.events enable row level security;
alter table public.agenda_sessions enable row level security;
alter table public.attendee_profiles enable row level security;
alter table public.attendee_contacts enable row level security;
alter table public.event_attendees enable row level security;
alter table public.connections enable row level security;
alter table public.connection_notes enable row level security;
alter table public.sponsors enable row level security;
alter table public.sponsor_memberships enable row level security;
alter table public.sponsor_leads enable row level security;

revoke all on table public.events from public, anon, authenticated;
revoke all on table public.agenda_sessions from public, anon, authenticated;
revoke all on table public.attendee_profiles from public, anon, authenticated;
revoke all on table public.attendee_contacts from public, anon, authenticated;
revoke all on table public.event_attendees from public, anon, authenticated;
revoke all on table public.connections from public, anon, authenticated;
revoke all on table public.connection_notes from public, anon, authenticated;
revoke all on table public.sponsors from public, anon, authenticated;
revoke all on table public.sponsor_memberships from public, anon, authenticated;
revoke all on table public.sponsor_leads from public, anon, authenticated;

grant select on table
  public.events,
  public.agenda_sessions,
  public.attendee_profiles,
  public.attendee_contacts,
  public.event_attendees,
  public.connections,
  public.sponsors,
  public.sponsor_memberships
to authenticated;

grant select, insert, update, delete
  on table public.connection_notes
  to authenticated;

create or replace function private.current_attendee_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $function$
  select attendee.id
  from public.attendee_profiles as attendee
  where attendee.auth_user_id = (select auth.uid())
  limit 1
$function$;

revoke all on function private.current_attendee_id() from public, anon, authenticated;
grant execute on function private.current_attendee_id() to authenticated;

create policy "Registered attendees can read their events"
on public.events
for select
to authenticated
using (
  exists (
    select 1
    from public.event_attendees as registration
    where registration.event_id = events.id
      and registration.attendee_id = (select private.current_attendee_id())
  )
);

create policy "Registered attendees can read their agenda"
on public.agenda_sessions
for select
to authenticated
using (
  exists (
    select 1
    from public.event_attendees as registration
    where registration.event_id = agenda_sessions.event_id
      and registration.attendee_id = (select private.current_attendee_id())
  )
);

create policy "Attendees can read self and connected profiles"
on public.attendee_profiles
for select
to authenticated
using (
  id = (select private.current_attendee_id())
  or exists (
    select 1
    from public.connections as connection
    where (select private.current_attendee_id()) in (
      connection.attendee_a_id,
      connection.attendee_b_id
    )
      and attendee_profiles.id in (
        connection.attendee_a_id,
        connection.attendee_b_id
      )
  )
);

create policy "Attendees can read self and connected contacts"
on public.attendee_contacts
for select
to authenticated
using (
  attendee_id = (select private.current_attendee_id())
  or exists (
    select 1
    from public.connections as connection
    where (select private.current_attendee_id()) in (
      connection.attendee_a_id,
      connection.attendee_b_id
    )
      and attendee_contacts.attendee_id in (
        connection.attendee_a_id,
        connection.attendee_b_id
      )
  )
);

create policy "Attendees can read their own registrations"
on public.event_attendees
for select
to authenticated
using (attendee_id = (select private.current_attendee_id()));

create policy "Attendees can read participating connections"
on public.connections
for select
to authenticated
using (
  (select private.current_attendee_id()) in (attendee_a_id, attendee_b_id)
);

create policy "Attendees can read their own connection notes"
on public.connection_notes
for select
to authenticated
using (owner_attendee_id = (select private.current_attendee_id()));

create policy "Attendees can insert their own connection notes"
on public.connection_notes
for insert
to authenticated
with check (
  owner_attendee_id = (select private.current_attendee_id())
  and exists (
    select 1
    from public.connections as connection
    where connection.id = connection_notes.connection_id
      and (select private.current_attendee_id()) in (
        connection.attendee_a_id,
        connection.attendee_b_id
      )
  )
);

create policy "Attendees can update their own connection notes"
on public.connection_notes
for update
to authenticated
using (owner_attendee_id = (select private.current_attendee_id()))
with check (
  owner_attendee_id = (select private.current_attendee_id())
  and exists (
    select 1
    from public.connections as connection
    where connection.id = connection_notes.connection_id
      and (select private.current_attendee_id()) in (
        connection.attendee_a_id,
        connection.attendee_b_id
      )
  )
);

create policy "Attendees can delete their own connection notes"
on public.connection_notes
for delete
to authenticated
using (owner_attendee_id = (select private.current_attendee_id()));

create policy "Registered attendees can read event sponsors"
on public.sponsors
for select
to authenticated
using (
  exists (
    select 1
    from public.event_attendees as registration
    where registration.event_id = sponsors.event_id
      and registration.attendee_id = (select private.current_attendee_id())
  )
);

create policy "Sponsor members can read their own memberships"
on public.sponsor_memberships
for select
to authenticated
using (member_attendee_id = (select private.current_attendee_id()));

create policy "Sponsor members can read their sponsor leads"
on public.sponsor_leads
for select
to authenticated
using (
  exists (
    select 1
    from public.sponsor_memberships as membership
    where membership.sponsor_id = sponsor_leads.sponsor_id
      and membership.member_attendee_id = (select private.current_attendee_id())
  )
);

create policy "Sponsor members can insert their sponsor leads"
on public.sponsor_leads
for insert
to authenticated
with check (
  captured_by_member_attendee_id = (select private.current_attendee_id())
  and exists (
    select 1
    from public.sponsor_memberships as membership
    where membership.sponsor_id = sponsor_leads.sponsor_id
      and membership.member_attendee_id = (select private.current_attendee_id())
  )
);

create view public.my_event_context
with (security_invoker = true)
as
select
  event.id as event_id,
  event.slug as event_slug,
  event.name as event_name,
  event.starts_at,
  event.ends_at,
  event.timezone,
  event.venue,
  event.city,
  event.status as event_status,
  registration.id as registration_id,
  registration.attendee_id,
  registration.badge_number,
  registration.qr_token,
  registration.attendee_type,
  registration.checked_in_at,
  attendee.display_name,
  attendee.job_title,
  attendee.company,
  attendee.avatar_url,
  attendee.conversation_prompt
from public.event_attendees as registration
join public.events as event on event.id = registration.event_id
join public.attendee_profiles as attendee on attendee.id = registration.attendee_id
where registration.attendee_id = (select private.current_attendee_id());

create view public.my_connections
with (security_invoker = true)
as
select
  connection.id as connection_id,
  connection.event_id,
  connection.connected_at,
  connected_attendee.id as attendee_id,
  connected_attendee.display_name,
  connected_attendee.job_title,
  connected_attendee.company,
  connected_attendee.avatar_url,
  connected_attendee.conversation_prompt,
  connected_contact.email,
  connected_contact.phone,
  connected_contact.linkedin_url,
  own_note.id as note_id,
  own_note.note,
  own_note.tags,
  own_note.updated_at as note_updated_at
from public.connections as connection
join public.attendee_profiles as connected_attendee
  on connected_attendee.id = case
    when connection.attendee_a_id = (select private.current_attendee_id())
      then connection.attendee_b_id
    else connection.attendee_a_id
  end
left join public.attendee_contacts as connected_contact
  on connected_contact.attendee_id = connected_attendee.id
left join public.connection_notes as own_note
  on own_note.connection_id = connection.id
 and own_note.owner_attendee_id = (select private.current_attendee_id())
where (select private.current_attendee_id()) in (
  connection.attendee_a_id,
  connection.attendee_b_id
);

create view public.my_sponsor_context
with (security_invoker = true)
as
select
  sponsor.id as sponsor_id,
  sponsor.event_id,
  event.name as event_name,
  sponsor.slug as sponsor_slug,
  sponsor.name as sponsor_name,
  sponsor.description,
  sponsor.logo_url,
  membership.id as membership_id,
  membership.membership_role
from public.sponsor_memberships as membership
join public.sponsors as sponsor on sponsor.id = membership.sponsor_id
join public.events as event on event.id = sponsor.event_id
where membership.member_attendee_id = (select private.current_attendee_id());

revoke all on table public.my_event_context from public, anon, authenticated;
revoke all on table public.my_connections from public, anon, authenticated;
revoke all on table public.my_sponsor_context from public, anon, authenticated;

grant select on table
  public.my_event_context,
  public.my_connections,
  public.my_sponsor_context
to authenticated;
