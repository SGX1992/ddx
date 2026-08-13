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
