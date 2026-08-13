insert into public.events (
  id, slug, name, starts_at, ends_at, timezone, venue, city, status
)
values (
  'd0d00000-0000-4000-8000-000000000001',
  'ddx-san-diego-2026',
  'DDX San Diego',
  '2026-09-17 09:00:00-07',
  '2026-09-17 20:00:00-07',
  'America/Los_Angeles',
  'Park & Market',
  'San Diego, CA',
  'active'
)
on conflict (id) do update
set slug = excluded.slug,
    name = excluded.name,
    starts_at = excluded.starts_at,
    ends_at = excluded.ends_at,
    timezone = excluded.timezone,
    venue = excluded.venue,
    city = excluded.city,
    status = excluded.status,
    updated_at = now();

insert into public.agenda_sessions (
  id, event_id, title, description, starts_at, ends_at, location, track, speaker_names
)
values
  ('a9e00000-0000-4000-8000-000000000001', 'd0d00000-0000-4000-8000-000000000001', 'Open Doors: Coffee & Networking', 'Welcome from the host and partners.', '2026-09-17 09:00:00-07', '2026-09-17 09:45:00-07', 'Lobby', 'Networking', '{}'),
  ('a9e00000-0000-4000-8000-000000000002', 'd0d00000-0000-4000-8000-000000000001', 'Opening Keynote', 'Opening perspective on humanity-centric design.', '2026-09-17 09:45:00-07', '2026-09-17 10:00:00-07', 'Main Stage', 'Keynote', array['Federico Casalegno']),
  ('a9e00000-0000-4000-8000-000000000003', 'd0d00000-0000-4000-8000-000000000001', 'The State of Humanity-Centric Innovation', 'Research and design for human-centered innovation.', '2026-09-17 10:30:00-07', '2026-09-17 11:00:00-07', 'Main Stage', 'Research', array['Rowan Salama']),
  ('a9e00000-0000-4000-8000-000000000004', 'd0d00000-0000-4000-8000-000000000001', 'Localizing UX Research', 'Making research meaningful across markets.', '2026-09-17 10:30:00-07', '2026-09-17 11:00:00-07', 'Foyer', 'Research', array['Scott Robinson']),
  ('a9e00000-0000-4000-8000-000000000005', 'd0d00000-0000-4000-8000-000000000001', 'Your Customer Is Not Human', 'Designing products for agentic customers.', '2026-09-17 11:00:00-07', '2026-09-17 11:30:00-07', 'Main Stage', 'AI', '{}'),
  ('a9e00000-0000-4000-8000-000000000006', 'd0d00000-0000-4000-8000-000000000001', 'Table Talks & Light Break', 'Coffee, networking, and expert discussions.', '2026-09-17 11:30:00-07', '2026-09-17 12:00:00-07', 'Lobby', 'Networking', array['Scott Robinson', 'Elizabeth Yeongmin', 'Natashia Tjandra']),
  ('a9e00000-0000-4000-8000-000000000007', 'd0d00000-0000-4000-8000-000000000001', 'Drive, Play, Eat', 'Lessons learned from designers shaping our culture.', '2026-09-17 12:00:00-07', '2026-09-17 13:00:00-07', 'Main Stage', 'Design Leadership', array['Brian LeDuc', 'Grace Rieger LeDuc']),
  ('a9e00000-0000-4000-8000-000000000008', 'd0d00000-0000-4000-8000-000000000001', 'Workshop: Service Design / Service Jam', 'A hands-on service design workshop.', '2026-09-17 12:00:00-07', '2026-09-17 13:00:00-07', 'Workshop', 'Workshop', '{}')
on conflict (id) do update
set event_id = excluded.event_id,
    title = excluded.title,
    description = excluded.description,
    starts_at = excluded.starts_at,
    ends_at = excluded.ends_at,
    location = excluded.location,
    track = excluded.track,
    speaker_names = excluded.speaker_names,
    updated_at = now();

insert into public.attendee_profiles (
  id, display_name, job_title, company, conversation_prompt
)
values
  ('a7700000-0000-4000-8000-000000000001', 'Maya Chen', 'Head of Design', 'Dscout', 'Ask me about building durable research systems.'),
  ('a7700000-0000-4000-8000-000000000002', 'Jordan Reyes', 'Staff PM', 'FreshForm', 'Ask me about product strategy for agentic customers.'),
  ('a7700000-0000-4000-8000-000000000003', 'Amara Okafor', 'UX Research Lead', 'GAIN', 'Ask me about localizing research across markets.'),
  ('a7700000-0000-4000-8000-000000000004', 'Dev Patel', 'Founder', 'Tidepool Labs', 'Ask me about starting design-led companies.')
on conflict (id) do update
set display_name = excluded.display_name,
    job_title = excluded.job_title,
    company = excluded.company,
    conversation_prompt = excluded.conversation_prompt,
    updated_at = now();

insert into public.attendee_contacts (
  attendee_id, email, phone, linkedin_url
)
values
  ('a7700000-0000-4000-8000-000000000001', 'maya.chen@example.com', '+1 619-555-0101', 'https://www.linkedin.com/in/ddx-demo-maya'),
  ('a7700000-0000-4000-8000-000000000002', 'jordan.reyes@example.com', '+1 619-555-0102', null),
  ('a7700000-0000-4000-8000-000000000003', 'amara.okafor@example.com', '+1 619-555-0103', null),
  ('a7700000-0000-4000-8000-000000000004', 'dev.patel@example.com', '+1 619-555-0104', null)
on conflict (attendee_id) do update
set email = excluded.email,
    phone = excluded.phone,
    linkedin_url = excluded.linkedin_url,
    updated_at = now();

insert into public.event_attendees (
  id, event_id, attendee_id, badge_number, qr_token, attendee_type, checked_in_at
)
values
  ('e7700000-0000-4000-8000-000000000001', 'd0d00000-0000-4000-8000-000000000001', 'a7700000-0000-4000-8000-000000000001', 'DDX26-0101', 'Y4n8Kp2vQ7mR5xT9cL3dW6sF1hJ8zB4uN0aE7gC2', 'speaker', '2026-09-17 09:12:00-07'),
  ('e7700000-0000-4000-8000-000000000002', 'd0d00000-0000-4000-8000-000000000001', 'a7700000-0000-4000-8000-000000000002', 'DDX26-0102', 'R6t1Vp9mD3xK8qW2fN7sJ4hC0zL5bG1uA9eY6nP3', 'sponsor', '2026-09-17 09:08:00-07'),
  ('e7700000-0000-4000-8000-000000000003', 'd0d00000-0000-4000-8000-000000000001', 'a7700000-0000-4000-8000-000000000003', 'DDX26-0103', 'H2c7Mz5wQ0nT8vB4kF9rL1xS6dP3jE7aU5gN0yK8', 'attendee', '2026-09-17 09:21:00-07'),
  ('e7700000-0000-4000-8000-000000000004', 'd0d00000-0000-4000-8000-000000000001', 'a7700000-0000-4000-8000-000000000004', 'DDX26-0104', 'B9q4Xn1sV7kC2mR8dF5zJ0pT6hW3yL9aE1uG7cN4', 'attendee', '2026-09-17 09:03:00-07')
on conflict (event_id, attendee_id) do update
set badge_number = excluded.badge_number,
    qr_token = excluded.qr_token,
    attendee_type = excluded.attendee_type,
    checked_in_at = excluded.checked_in_at;

insert into public.sponsors (
  id, event_id, slug, name, description
)
values (
  '50000000-0000-4000-8000-000000000001',
  'd0d00000-0000-4000-8000-000000000001',
  'ddx-demo-partner',
  'FreshForm Demo Partner',
  'Synthetic presenting partner used only for DDX Connect sponsor-mode testing.'
)
on conflict (id) do update
set event_id = excluded.event_id,
    slug = excluded.slug,
    name = excluded.name,
    description = excluded.description,
    updated_at = now();

insert into public.sponsor_memberships (
  id, sponsor_id, member_attendee_id, membership_role
)
values (
  '60000000-0000-4000-8000-000000000001',
  '50000000-0000-4000-8000-000000000001',
  'a7700000-0000-4000-8000-000000000002',
  'manager'
)
on conflict (sponsor_id, member_attendee_id) do update
set membership_role = excluded.membership_role;
