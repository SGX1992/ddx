insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'profile-photos',
  'profile-photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "users upload their own profile photos" on storage.objects;
create policy "users upload their own profile photos"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'profile-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "users delete their own profile photos" on storage.objects;
create policy "users delete their own profile photos"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'profile-photos'
  and owner_id = (select auth.uid())::text
);

drop function if exists public.search_event_directory(uuid, text);

create function public.search_event_directory(
  target_event_id uuid,
  search_query text default ''
)
returns table (
  attendee_id uuid,
  display_name text,
  company text,
  location text,
  linkedin_url text,
  avatar_url text,
  job_title text,
  profile_tags text[],
  attendee_type text,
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
    profile.avatar_url,
    profile.job_title,
    profile.tags,
    registration.attendee_type,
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

revoke all on function public.search_event_directory(uuid, text)
from public, anon, authenticated;

grant execute on function public.search_event_directory(uuid, text)
to authenticated;
