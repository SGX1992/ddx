create or replace function private.can_capture_sponsor_lead(
  target_sponsor_id uuid,
  target_attendee_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.sponsor_memberships as membership
      join public.attendee_profiles as collector
        on collector.id = membership.member_attendee_id
       and collector.auth_user_id = (select auth.uid())
      join public.sponsors as sponsor
        on sponsor.id = membership.sponsor_id
      join public.events as event
        on event.id = sponsor.event_id
       and event.status = 'active'
      join public.event_attendees as collector_registration
        on collector_registration.event_id = sponsor.event_id
       and collector_registration.attendee_id = collector.id
      join public.event_attendees as target_registration
        on target_registration.event_id = sponsor.event_id
       and target_registration.attendee_id = target_attendee_id
      where membership.sponsor_id = target_sponsor_id
    )
$function$;

revoke all on function private.can_capture_sponsor_lead(uuid, uuid)
from public, anon, authenticated;
grant execute on function private.can_capture_sponsor_lead(uuid, uuid)
to authenticated;

alter policy "Sponsor members can insert their sponsor leads"
on public.sponsor_leads
with check (
  (select auth.uid()) is not null
  and captured_by_member_attendee_id = (select private.current_attendee_id())
  and (
    select private.can_capture_sponsor_lead(
      sponsor_leads.sponsor_id,
      sponsor_leads.attendee_id
    )
  )
);

notify pgrst, 'reload schema';
