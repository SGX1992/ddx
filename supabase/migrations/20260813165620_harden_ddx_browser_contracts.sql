create or replace function private.current_attendee_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $function$
  select attendee.id
  from public.attendee_profiles as attendee
  where (select auth.uid()) is not null
    and attendee.auth_user_id = (select auth.uid())
  limit 1
$function$;

revoke all on function private.current_attendee_id() from public, anon, authenticated;
grant execute on function private.current_attendee_id() to authenticated;

alter policy "Registered attendees can read their events"
on public.events
using (
  (select auth.uid()) is not null
  and exists (
    select 1
    from public.event_attendees as registration
    where registration.event_id = events.id
      and registration.attendee_id = (select private.current_attendee_id())
  )
);

alter policy "Registered attendees can read their agenda"
on public.agenda_sessions
using (
  (select auth.uid()) is not null
  and exists (
    select 1
    from public.event_attendees as registration
    where registration.event_id = agenda_sessions.event_id
      and registration.attendee_id = (select private.current_attendee_id())
  )
);

alter policy "Attendees can read self and connected profiles"
on public.attendee_profiles
using (
  (select auth.uid()) is not null
  and (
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
  )
);

grant update (
  display_name,
  job_title,
  company,
  avatar_url,
  conversation_prompt
)
on table public.attendee_profiles
to authenticated;

create policy "Attendees can update their own profile"
on public.attendee_profiles
for update
to authenticated
using (
  (select auth.uid()) is not null
  and id = (select private.current_attendee_id())
)
with check (
  (select auth.uid()) is not null
  and id = (select private.current_attendee_id())
);

alter policy "Attendees can read self and connected contacts"
on public.attendee_contacts
using (
  (select auth.uid()) is not null
  and (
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
  )
);

alter policy "Attendees can read their own registrations"
on public.event_attendees
using (
  (select auth.uid()) is not null
  and attendee_id = (select private.current_attendee_id())
);

alter policy "Attendees can read participating connections"
on public.connections
using (
  (select auth.uid()) is not null
  and (select private.current_attendee_id()) in (attendee_a_id, attendee_b_id)
);

alter policy "Attendees can read their own connection notes"
on public.connection_notes
using (
  (select auth.uid()) is not null
  and owner_attendee_id = (select private.current_attendee_id())
);

alter policy "Attendees can insert their own connection notes"
on public.connection_notes
with check (
  (select auth.uid()) is not null
  and owner_attendee_id = (select private.current_attendee_id())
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

alter policy "Attendees can update their own connection notes"
on public.connection_notes
using (
  (select auth.uid()) is not null
  and owner_attendee_id = (select private.current_attendee_id())
)
with check (
  (select auth.uid()) is not null
  and owner_attendee_id = (select private.current_attendee_id())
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

alter policy "Attendees can delete their own connection notes"
on public.connection_notes
using (
  (select auth.uid()) is not null
  and owner_attendee_id = (select private.current_attendee_id())
);

alter policy "Registered attendees can read event sponsors"
on public.sponsors
using (
  (select auth.uid()) is not null
  and exists (
    select 1
    from public.event_attendees as registration
    where registration.event_id = sponsors.event_id
      and registration.attendee_id = (select private.current_attendee_id())
  )
);

alter policy "Sponsor members can read their own memberships"
on public.sponsor_memberships
using (
  (select auth.uid()) is not null
  and member_attendee_id = (select private.current_attendee_id())
);

grant select on table public.sponsor_leads to authenticated;
grant insert (
  sponsor_id,
  attendee_id,
  captured_by_member_attendee_id,
  consent_status
)
on table public.sponsor_leads
to authenticated;

alter policy "Sponsor members can read their sponsor leads"
on public.sponsor_leads
using (
  (select auth.uid()) is not null
  and exists (
    select 1
    from public.sponsor_memberships as membership
    join public.sponsors as sponsor
      on sponsor.id = membership.sponsor_id
    join public.events as event
      on event.id = sponsor.event_id
     and event.status = 'active'
    join public.event_attendees as registration
      on registration.event_id = sponsor.event_id
     and registration.attendee_id = membership.member_attendee_id
    where membership.sponsor_id = sponsor_leads.sponsor_id
      and membership.member_attendee_id = (select private.current_attendee_id())
  )
);

alter policy "Sponsor members can insert their sponsor leads"
on public.sponsor_leads
with check (
  (select auth.uid()) is not null
  and captured_by_member_attendee_id = (select private.current_attendee_id())
  and exists (
    select 1
    from public.sponsor_memberships as membership
    join public.sponsors as sponsor
      on sponsor.id = membership.sponsor_id
    join public.events as event
      on event.id = sponsor.event_id
     and event.status = 'active'
    join public.event_attendees as collector_registration
      on collector_registration.event_id = sponsor.event_id
     and collector_registration.attendee_id = membership.member_attendee_id
    where membership.sponsor_id = sponsor_leads.sponsor_id
      and membership.member_attendee_id = (select private.current_attendee_id())
  )
);

create or replace view public.my_sponsor_context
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
  membership.membership_role,
  (
    select count(*)
    from public.sponsor_leads as lead
    where lead.sponsor_id = sponsor.id
  ) as lead_count
from public.sponsor_memberships as membership
join public.sponsors as sponsor on sponsor.id = membership.sponsor_id
join public.events as event on event.id = sponsor.event_id
where membership.member_attendee_id = (select private.current_attendee_id());

revoke all on table public.my_sponsor_context from public, anon, authenticated;
grant select on table public.my_sponsor_context to authenticated;

notify pgrst, 'reload schema';
