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
