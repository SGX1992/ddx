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
