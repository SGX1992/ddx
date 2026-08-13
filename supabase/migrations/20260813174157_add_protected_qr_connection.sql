grant usage on schema private to service_role;

create or replace function private.connect_badge(
  scanner_user_id uuid,
  badge_token text,
  event_id uuid
)
returns table (
  status text,
  connection_id uuid,
  attendee_id uuid,
  display_name text,
  job_title text,
  company text,
  avatar_url text,
  conversation_prompt text,
  email text,
  phone text,
  linkedin_url text,
  connected_at timestamptz,
  note text,
  tags text[]
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  scanner_attendee_id uuid;
  target_attendee_id uuid;
  canonical_attendee_a_id uuid;
  canonical_attendee_b_id uuid;
  target_display_name text;
  target_job_title text;
  target_company text;
  target_avatar_url text;
  target_conversation_prompt text;
  target_email text;
  target_phone text;
  target_linkedin_url text;
begin
  select scanner.id
  into scanner_attendee_id
  from public.attendee_profiles as scanner
  join public.event_attendees as scanner_registration
    on scanner_registration.attendee_id = scanner.id
   and scanner_registration.event_id = connect_badge.event_id
  where scanner.auth_user_id = connect_badge.scanner_user_id
  limit 1;

  if scanner_attendee_id is null then
    status := 'invalid';
    return next;
    return;
  end if;

  select
    target.id,
    target.display_name,
    target.job_title,
    target.company,
    target.avatar_url,
    target.conversation_prompt,
    contact.email,
    contact.phone,
    contact.linkedin_url
  into
    target_attendee_id,
    target_display_name,
    target_job_title,
    target_company,
    target_avatar_url,
    target_conversation_prompt,
    target_email,
    target_phone,
    target_linkedin_url
  from public.event_attendees as target_registration
  join public.attendee_profiles as target
    on target.id = target_registration.attendee_id
  left join public.attendee_contacts as contact
    on contact.attendee_id = target.id
  where target_registration.event_id = connect_badge.event_id
    and target_registration.qr_token = connect_badge.badge_token
  limit 1;

  if target_attendee_id is null then
    status := 'invalid';
    return next;
    return;
  end if;

  if target_attendee_id = scanner_attendee_id then
    status := 'self';
    return next;
    return;
  end if;

  canonical_attendee_a_id := least(scanner_attendee_id, target_attendee_id);
  canonical_attendee_b_id := greatest(scanner_attendee_id, target_attendee_id);

  insert into public.connections (
    event_id,
    attendee_a_id,
    attendee_b_id,
    created_by_attendee_id
  )
  values (
    connect_badge.event_id,
    canonical_attendee_a_id,
    canonical_attendee_b_id,
    scanner_attendee_id
  )
  on conflict on constraint connections_event_pair_key do nothing
  returning connections.id, connections.connected_at
  into connection_id, connected_at;

  if connection_id is null then
    select existing.id, existing.connected_at
    into connection_id, connected_at
    from public.connections as existing
    where existing.event_id = connect_badge.event_id
      and existing.attendee_a_id = canonical_attendee_a_id
      and existing.attendee_b_id = canonical_attendee_b_id;

    status := 'duplicate';
  else
    status := 'connected';
  end if;

  attendee_id := target_attendee_id;
  display_name := target_display_name;
  job_title := target_job_title;
  company := target_company;
  avatar_url := target_avatar_url;
  conversation_prompt := target_conversation_prompt;
  email := target_email;
  phone := target_phone;
  linkedin_url := target_linkedin_url;
  note := null;
  tags := '{}'::text[];

  return next;
end
$function$;

revoke all on function private.connect_badge(uuid, text, uuid)
from public, anon, authenticated;
grant execute on function private.connect_badge(uuid, text, uuid)
to service_role;

create or replace function public.connect_badge_service(
  scanner_user_id uuid,
  badge_token text,
  event_id uuid
)
returns table (
  status text,
  connection_id uuid,
  attendee_id uuid,
  display_name text,
  job_title text,
  company text,
  avatar_url text,
  conversation_prompt text,
  email text,
  phone text,
  linkedin_url text,
  connected_at timestamptz,
  note text,
  tags text[]
)
language sql
volatile
security definer
set search_path = ''
as $function$
  select *
  from private.connect_badge(scanner_user_id, badge_token, event_id)
$function$;

revoke all on function public.connect_badge_service(uuid, text, uuid)
from public, anon, authenticated;
grant execute on function public.connect_badge_service(uuid, text, uuid)
to service_role;

notify pgrst, 'reload schema';
