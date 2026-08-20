alter table public.attendee_profiles
  add column first_name text,
  add column last_name text,
  add column location text,
  add column tags text[] not null default '{}'::text[];

alter table public.attendee_profiles
  add constraint attendee_profiles_first_name_length_check
    check (first_name is null or (first_name = btrim(first_name) and length(first_name) between 1 and 80)),
  add constraint attendee_profiles_last_name_length_check
    check (last_name is null or (last_name = btrim(last_name) and length(last_name) between 1 and 80)),
  add constraint attendee_profiles_location_length_check
    check (location is null or (location = btrim(location) and length(location) between 1 and 80)),
  add constraint attendee_profiles_tags_check
    check (
      cardinality(tags) <= 10
      and array_position(tags, null) is null
      and octet_length(array_to_string(tags, '')) <= 320
      and array_to_string(tags, '') !~ E'[\\n\\r\\t]'
    );

update public.attendee_profiles
set first_name = case
      when position(' ' in btrim(display_name)) > 0
        then split_part(btrim(display_name), ' ', 1)
      else btrim(display_name)
    end,
    last_name = case
      when position(' ' in btrim(display_name)) > 0
        then nullif(btrim(substring(btrim(display_name) from position(' ' in btrim(display_name)) + 1)), '')
      else null
    end
where first_name is null
  and last_name is null;

drop view public.my_connections;
drop view public.my_event_context;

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
  attendee.first_name,
  attendee.last_name,
  attendee.job_title,
  attendee.company,
  attendee.location,
  attendee.avatar_url,
  attendee.conversation_prompt,
  attendee.tags as profile_tags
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
  connected_attendee.first_name,
  connected_attendee.last_name,
  connected_attendee.job_title,
  connected_attendee.company,
  connected_attendee.location,
  connected_attendee.avatar_url,
  connected_attendee.conversation_prompt,
  connected_attendee.tags as profile_tags,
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

revoke all on table public.my_event_context from public, anon, authenticated;
revoke all on table public.my_connections from public, anon, authenticated;
grant select on table public.my_event_context, public.my_connections to authenticated;

grant update (
  first_name,
  last_name,
  location,
  tags
)
on table public.attendee_profiles
to authenticated;

grant update (linkedin_url)
on table public.attendee_contacts
to authenticated;

create policy "Attendees can update their own contact"
on public.attendee_contacts
for update
to authenticated
using (
  (select auth.uid()) is not null
  and attendee_id = (select private.current_attendee_id())
)
with check (
  (select auth.uid()) is not null
  and attendee_id = (select private.current_attendee_id())
);

create table public.connect_requests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  requester_attendee_id uuid not null references public.attendee_profiles(id) on delete cascade,
  recipient_attendee_id uuid not null references public.attendee_profiles(id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint connect_requests_distinct_people
    check (requester_attendee_id <> recipient_attendee_id),
  constraint connect_requests_status_check
    check (status in ('pending', 'accepted', 'declined'))
);

create unique index connect_requests_pending_pair_key
on public.connect_requests (
  event_id,
  least(requester_attendee_id, recipient_attendee_id),
  greatest(requester_attendee_id, recipient_attendee_id)
)
where status = 'pending';

create index connect_requests_recipient_status_idx
on public.connect_requests (recipient_attendee_id, status, created_at desc);

alter table public.connect_requests enable row level security;
revoke all on table public.connect_requests from public, anon, authenticated;

create policy "Attendees can read participating connect requests"
on public.connect_requests
for select
to authenticated
using (
  (select auth.uid()) is not null
  and (select private.current_attendee_id()) in (
    requester_attendee_id,
    recipient_attendee_id
  )
);

create or replace function public.search_event_directory(
  target_event_id uuid,
  search_query text default ''
)
returns table (
  attendee_id uuid,
  display_name text,
  company text,
  location text,
  linkedin_url text,
  connection_id uuid,
  request_id uuid,
  request_status text,
  request_direction text
)
language sql
stable
security definer
set search_path = ''
as $function$
  with current_identity as (
    select private.current_attendee_id() as attendee_id
  )
  select
    profile.id,
    profile.display_name,
    profile.company,
    profile.location,
    contact.linkedin_url,
    connection.id,
    request.id,
    request.status,
    case
      when request.requester_attendee_id = current_identity.attendee_id then 'outgoing'
      when request.recipient_attendee_id = current_identity.attendee_id then 'incoming'
      else null
    end
  from current_identity
  join public.event_attendees as own_registration
    on own_registration.event_id = target_event_id
   and own_registration.attendee_id = current_identity.attendee_id
  join public.event_attendees as registration
    on registration.event_id = own_registration.event_id
   and registration.attendee_id <> current_identity.attendee_id
  join public.attendee_profiles as profile
    on profile.id = registration.attendee_id
  left join public.attendee_contacts as contact
    on contact.attendee_id = profile.id
  left join public.connections as connection
    on connection.event_id = target_event_id
   and connection.attendee_a_id = least(current_identity.attendee_id, profile.id)
   and connection.attendee_b_id = greatest(current_identity.attendee_id, profile.id)
  left join lateral (
    select candidate.*
    from public.connect_requests as candidate
    where candidate.event_id = target_event_id
      and candidate.status = 'pending'
      and least(candidate.requester_attendee_id, candidate.recipient_attendee_id)
        = least(current_identity.attendee_id, profile.id)
      and greatest(candidate.requester_attendee_id, candidate.recipient_attendee_id)
        = greatest(current_identity.attendee_id, profile.id)
    order by candidate.created_at desc, candidate.id
    limit 1
  ) as request on true
  where current_identity.attendee_id is not null
    and (
      nullif(btrim(left(search_query, 80)), '') is null
      or position(
        lower(btrim(left(search_query, 80)))
        in lower(concat_ws(
          ' ',
          profile.display_name,
          profile.first_name,
          profile.last_name,
          profile.job_title,
          profile.company,
          array_to_string(profile.tags, ' ')
        ))
      ) > 0
    )
  order by profile.display_name, profile.id
$function$;

create or replace function public.send_connect_request(
  target_event_id uuid,
  target_attendee_id uuid
)
returns table (request_id uuid, status text, connection_id uuid)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_attendee_id uuid := private.current_attendee_id();
  existing_request public.connect_requests%rowtype;
begin
  if current_attendee_id is null or current_attendee_id = target_attendee_id then
    raise exception using errcode = '42501', message = 'connect_request_not_allowed';
  end if;

  if not exists (
    select 1
    from public.event_attendees as own_registration
    join public.event_attendees as target_registration
      on target_registration.event_id = own_registration.event_id
    where own_registration.event_id = target_event_id
      and own_registration.attendee_id = current_attendee_id
      and target_registration.attendee_id = target_attendee_id
  ) then
    raise exception using errcode = '42501', message = 'connect_request_not_allowed';
  end if;

  if exists (
    select 1
    from public.connections as connection
    where connection.event_id = target_event_id
      and connection.attendee_a_id = least(current_attendee_id, target_attendee_id)
      and connection.attendee_b_id = greatest(current_attendee_id, target_attendee_id)
  ) then
    raise exception using errcode = '23514', message = 'already_connected';
  end if;

  select request.*
  into existing_request
  from public.connect_requests as request
  where request.event_id = target_event_id
    and request.status = 'pending'
    and least(request.requester_attendee_id, request.recipient_attendee_id)
      = least(current_attendee_id, target_attendee_id)
    and greatest(request.requester_attendee_id, request.recipient_attendee_id)
      = greatest(current_attendee_id, target_attendee_id)
  order by request.created_at desc, request.id
  limit 1;

  if existing_request.id is null then
    begin
      insert into public.connect_requests (
        event_id,
        requester_attendee_id,
        recipient_attendee_id
      ) values (
        target_event_id,
        current_attendee_id,
        target_attendee_id
      )
      returning * into existing_request;
    exception
      when unique_violation then
        select request.*
        into existing_request
        from public.connect_requests as request
        where request.event_id = target_event_id
          and request.status = 'pending'
          and least(request.requester_attendee_id, request.recipient_attendee_id)
            = least(current_attendee_id, target_attendee_id)
          and greatest(request.requester_attendee_id, request.recipient_attendee_id)
            = greatest(current_attendee_id, target_attendee_id)
        order by request.created_at desc, request.id
        limit 1;
    end;
  end if;

  return query select existing_request.id, existing_request.status, null::uuid;
end
$function$;

create or replace function public.respond_connect_request(
  target_request_id uuid,
  decision text
)
returns table (request_id uuid, status text, connection_id uuid)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_attendee_id uuid := private.current_attendee_id();
  request public.connect_requests%rowtype;
  resulting_connection_id uuid;
begin
  if current_attendee_id is null or decision not in ('accepted', 'declined') then
    raise exception using errcode = '42501', message = 'connect_request_not_allowed';
  end if;

  select candidate.*
  into request
  from public.connect_requests as candidate
  where candidate.id = target_request_id
    and candidate.recipient_attendee_id = current_attendee_id
    and candidate.status = 'pending'
  for update;

  if request.id is null then
    raise exception using errcode = '42501', message = 'connect_request_not_allowed';
  end if;

  update public.connect_requests
  set status = decision,
      responded_at = now()
  where id = request.id;

  if decision = 'accepted' then
    insert into public.connections (
      event_id,
      attendee_a_id,
      attendee_b_id,
      created_by_attendee_id
    ) values (
      request.event_id,
      least(request.requester_attendee_id, request.recipient_attendee_id),
      greatest(request.requester_attendee_id, request.recipient_attendee_id),
      current_attendee_id
    )
    on conflict on constraint connections_event_pair_key do nothing
    returning id into resulting_connection_id;

    if resulting_connection_id is null then
      select connection.id
      into resulting_connection_id
      from public.connections as connection
      where connection.event_id = request.event_id
        and connection.attendee_a_id = least(request.requester_attendee_id, request.recipient_attendee_id)
        and connection.attendee_b_id = greatest(request.requester_attendee_id, request.recipient_attendee_id);
    end if;
  end if;

  return query select request.id, decision, resulting_connection_id;
end
$function$;

revoke all on function public.search_event_directory(uuid, text) from public, anon, authenticated;
revoke all on function public.send_connect_request(uuid, uuid) from public, anon, authenticated;
revoke all on function public.respond_connect_request(uuid, text) from public, anon, authenticated;
grant execute on function public.search_event_directory(uuid, text) to authenticated;
grant execute on function public.send_connect_request(uuid, uuid) to authenticated;
grant execute on function public.respond_connect_request(uuid, text) to authenticated;
