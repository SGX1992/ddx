import assert from 'node:assert/strict';
import test from 'node:test';
import { createDataService } from '../src/data.js';

const EVENT_COLUMNS = 'event_id,event_slug,event_name,starts_at,ends_at,timezone,venue,city,event_status,registration_id,attendee_id,badge_number,qr_token,attendee_type,checked_in_at,display_name,first_name,last_name,job_title,company,location,avatar_url,conversation_prompt,profile_tags';
const AGENDA_COLUMNS = 'id,event_id,title,description,starts_at,ends_at,location,track,speaker_names';
const CONNECTION_COLUMNS = 'connection_id,event_id,connected_at,attendee_id,display_name,first_name,last_name,job_title,company,location,avatar_url,conversation_prompt,profile_tags,email,phone,linkedin_url,note_id,note,tags,note_updated_at';
const PROFILE_COLUMNS = 'id,display_name,first_name,last_name,job_title,company,location,avatar_url,conversation_prompt,tags';
const SELF_CONTACT_COLUMNS = 'phone,linkedin_url';
const SPONSOR_COLUMNS = 'sponsor_id,event_id,event_name,sponsor_slug,sponsor_name,description,logo_url,membership_id,membership_role,lead_count';
const LEAD_COLUMNS = 'id,sponsor_id,attendee_id,consent_status,captured_at';
const NOW = '2026-08-13T12:00:00.000Z';

class FakeQuery {
  constructor(responses, calls) {
    this.responses = responses;
    this.calls = calls;
  }
  select(value) { this.calls.push(['select', value]); return this; }
  eq(column, value) { this.calls.push(['eq', column, value]); return this; }
  gte(column, value) { this.calls.push(['gte', column, value]); return this; }
  in(column, value) { this.calls.push(['in', column, value]); return this; }
  order(column, options) { this.calls.push(['order', column, options]); return this; }
  limit(value) { this.calls.push(['limit', value]); return this; }
  update(value) { this.calls.push(['update', value]); return this; }
  upsert(value, options) { this.calls.push(['upsert', value, options]); return this; }
  single() { this.calls.push(['single']); return Promise.resolve(this.responses.shift()); }
  maybeSingle() { this.calls.push(['maybeSingle']); return Promise.resolve(this.responses.shift()); }
  then(resolve, reject) { return Promise.resolve(this.responses.shift()).then(resolve, reject); }
}

function fakeClient(responses) {
  const calls = [];
  return {
    calls,
    rpc(name, args) {
      calls.push(['rpc', name, args]);
      return Promise.resolve(responses.shift());
    },
    from(table) {
      calls.push(['from', table]);
      return new FakeQuery(responses, calls);
    },
  };
}

function service(client) {
  return createDataService(client, { now: () => new Date(NOW) });
}

function storageClient() {
  const calls = [];
  const bucket = {
    async upload(path, photo, options) {
      calls.push(['upload', path, photo, options]);
      return { data: { path }, error: null };
    },
    getPublicUrl(path) {
      calls.push(['getPublicUrl', path]);
      return {
        data: {
          publicUrl: `https://project.supabase.co/storage/v1/object/public/profile-photos/${path}`,
        },
      };
    },
    async remove(paths) {
      calls.push(['remove', paths]);
      return { data: [], error: null };
    },
  };
  return {
    calls,
    auth: {
      async getUser() {
        calls.push(['getUser']);
        return { data: { user: { id: 'auth-user-1' } }, error: null };
      },
    },
    storage: {
      from(name) {
        calls.push(['storage.from', name]);
        return bucket;
      },
    },
  };
}

function eventRow(overrides = {}) {
  return {
    event_id: 'event-1', event_slug: 'ddx-2026', event_name: 'DDX 2026',
    starts_at: '2026-08-13T09:00:00Z', ends_at: '2026-08-13T17:00:00Z',
    timezone: 'America/Los_Angeles', venue: 'Design Hall', city: 'San Francisco',
    event_status: 'active', registration_id: 'registration-1', attendee_id: 'owner-a',
    badge_number: 'DDX-001', qr_token: 'abcdefghijklmnopqrstuvwxyz123456',
    attendee_type: 'attendee', checked_in_at: null, display_name: 'Ari Chen',
    first_name: 'Ari', last_name: 'Chen', job_title: 'Designer', company: 'Northstar',
    location: 'San Diego', avatar_url: null, conversation_prompt: 'Ask me about systems.',
    profile_tags: ['product design', 'design systems'], ...overrides,
  };
}

function normalizedContext(row, linkedinUrl = null, phone = null) {
  return {
    event: {
      id: row.event_id, slug: row.event_slug, name: row.event_name,
      startsAt: row.starts_at, endsAt: row.ends_at, timezone: row.timezone,
      venue: row.venue, city: row.city, status: row.event_status,
    },
    attendee: {
      id: row.attendee_id, displayName: row.display_name, jobTitle: row.job_title,
      firstName: row.first_name, lastName: row.last_name, company: row.company,
      location: row.location, avatarUrl: row.avatar_url,
      conversationPrompt: row.conversation_prompt, profileTags: row.profile_tags,
      linkedinUrl, phone,
    },
    registration: {
      id: row.registration_id, badgeNumber: row.badge_number, qrToken: row.qr_token,
      attendeeType: row.attendee_type, checkedInAt: row.checked_in_at,
    },
  };
}

const activeContextCalls = (columns = EVENT_COLUMNS) => [
  ['from', 'my_event_context'], ['select', columns], ['eq', 'event_status', 'active'],
  ['order', 'starts_at', { ascending: true }], ['order', 'event_id', { ascending: true }],
  ['limit', 1], ['maybeSingle'],
];

const upcomingContextCalls = (columns = EVENT_COLUMNS) => [
  ['from', 'my_event_context'], ['select', columns], ['in', 'event_status', ['active', 'draft']],
  ['gte', 'starts_at', NOW], ['order', 'starts_at', { ascending: true }],
  ['order', 'event_id', { ascending: true }],
  ['limit', 1], ['maybeSingle'],
];

const selfContactCalls = (attendeeId) => [
  ['from', 'attendee_contacts'], ['select', SELF_CONTACT_COLUMNS],
  ['eq', 'attendee_id', attendeeId], ['maybeSingle'],
];

test('loadEventContext returns the deterministic active registration with an exact limited query', async () => {
  const row = eventRow();
  const client = fakeClient([
    { data: row, error: null },
    { data: { phone: '+1 619 555 0188', linkedin_url: 'https://linkedin.com/in/ari' }, error: null },
  ]);
  assert.deepEqual(
    await service(client).loadEventContext(),
    normalizedContext(row, 'https://linkedin.com/in/ari', '+1 619 555 0188'),
  );
  assert.deepEqual(client.calls, [...activeContextCalls(), ...selfContactCalls(row.attendee_id)]);
});

test('loadEventContext repairs the legacy concatenated Gauravi profile name', async () => {
  const row = eventRow({
    display_name: 'gauravilinjara',
    first_name: 'gauravilinjara',
    last_name: null,
  });
  const client = fakeClient([
    { data: row, error: null },
    { data: { linkedin_url: null }, error: null },
  ]);

  const context = await service(client).loadEventContext();
  assert.equal(context.attendee.displayName, 'Gauravi Linjara');
  assert.equal(context.attendee.firstName, 'Gauravi');
  assert.equal(context.attendee.lastName, 'Linjara');
});

test('loadEventContext falls back to the earliest upcoming registration', async () => {
  const future = eventRow({
    event_id: 'event-future', event_status: 'draft',
    starts_at: '2026-09-01T09:00:00Z', ends_at: '2026-09-01T17:00:00Z',
  });
  const client = fakeClient([
    { data: null, error: null }, { data: future, error: null },
    { data: null, error: null },
  ]);
  assert.deepEqual(await service(client).loadEventContext(), normalizedContext(future));
  assert.deepEqual(client.calls, [
    ...activeContextCalls(), ...upcomingContextCalls(), ...selfContactCalls(future.attendee_id),
  ]);
});

test('loadEventContext returns null for zero active or upcoming registrations', async () => {
  const client = fakeClient([{ data: null, error: null }, { data: null, error: null }]);
  assert.equal(await service(client).loadEventContext(), null);
  assert.deepEqual(client.calls, [...activeContextCalls(), ...upcomingContextCalls()]);
});

test('loadEventContext limits multi-registration results to the earliest active row', async () => {
  const earliest = eventRow({ event_id: 'event-earliest' });
  const client = fakeClient([
    { data: earliest, error: null }, { data: { linkedin_url: null }, error: null },
  ]);
  assert.equal((await service(client).loadEventContext()).event.id, 'event-earliest');
  assert.deepEqual(client.calls, [
    ...activeContextCalls(), ...selfContactCalls(earliest.attendee_id),
  ]);
});

test('loadAgenda emits the exact event-scoped ordered read and normalizes rows', async () => {
  const row = {
    id: 'session-1', event_id: 'event-1', title: 'Opening', description: null,
    starts_at: '2026-08-13T09:00:00Z', ends_at: '2026-08-13T10:00:00Z',
    location: 'Main stage', track: 'Design', speaker_names: ['Maya Patel'],
  };
  const client = fakeClient([{ data: [row], error: null }]);
  assert.deepEqual(await service(client).loadAgenda('event-1'), [{
    id: 'session-1', eventId: 'event-1', title: 'Opening', description: null,
    startsAt: '2026-08-13T09:00:00Z', endsAt: '2026-08-13T10:00:00Z',
    location: 'Main stage', track: 'Design', speakerNames: ['Maya Patel'],
  }]);
  assert.deepEqual(client.calls, [
    ['from', 'agenda_sessions'], ['select', AGENDA_COLUMNS], ['eq', 'event_id', 'event-1'],
    ['order', 'starts_at', { ascending: true }],
    ['order', 'id', { ascending: true }],
  ]);
});

test('loadConnections emits the exact owner-view read and normalizes rows', async () => {
  const row = {
    connection_id: 'connection-1', event_id: 'event-1', connected_at: '2026-08-13T12:00:00Z',
    attendee_id: 'attendee-2', display_name: 'Maya Patel', job_title: 'Researcher', company: 'DDX',
    first_name: 'Maya', last_name: 'Patel', location: 'San Diego', avatar_url: null,
    conversation_prompt: 'Ask about field work.', profile_tags: ['research', 'AI'], email: 'maya@example.com',
    phone: null, linkedin_url: 'https://linkedin.com/in/maya', note_id: 'note-1', note: 'Follow up',
    tags: ['research'], note_updated_at: '2026-08-13T12:30:00Z',
  };
  const client = fakeClient([{ data: [row], error: null }]);
  assert.deepEqual(await service(client).loadConnections(), [{
    connectionId: 'connection-1', eventId: 'event-1', connectedAt: '2026-08-13T12:00:00Z',
    attendeeId: 'attendee-2', displayName: 'Maya Patel', jobTitle: 'Researcher', company: 'DDX',
    firstName: 'Maya', lastName: 'Patel', location: 'San Diego', avatarUrl: null,
    conversationPrompt: 'Ask about field work.', profileTags: ['research', 'AI'],
    email: 'maya@example.com', phone: null,
    linkedinUrl: 'https://linkedin.com/in/maya', noteId: 'note-1', note: 'Follow up', tags: ['research'],
    noteUpdatedAt: '2026-08-13T12:30:00Z',
  }]);
  assert.deepEqual(client.calls, [
    ['from', 'my_connections'], ['select', CONNECTION_COLUMNS],
    ['order', 'connected_at', { ascending: false }],
    ['order', 'connection_id', { ascending: true }],
  ]);
});

test('updateProfile resolves the current owner on every mutation and emits exact safe writes', async () => {
  const ownerA = eventRow({ attendee_id: 'owner-a' });
  const ownerB = eventRow({ attendee_id: 'owner-b', display_name: 'Bea' });
  const profileA = { id: 'owner-a', display_name: 'Ari A', job_title: 'Lead', company: 'DDX', avatar_url: null, conversation_prompt: 'Hello' };
  const profileB = { ...profileA, id: 'owner-b', display_name: 'Bea B' };
  const client = fakeClient([
    { data: { attendee_id: ownerA.attendee_id }, error: null }, { data: profileA, error: null },
    { data: { attendee_id: ownerB.attendee_id }, error: null }, { data: profileB, error: null },
  ]);
  const data = service(client);
  assert.equal((await data.updateProfile({ displayName: 'Ari A', jobTitle: 'Lead', company: 'DDX', avatarUrl: null, conversationPrompt: 'Hello' })).id, 'owner-a');
  assert.equal((await data.updateProfile({ displayName: 'Bea B', jobTitle: 'Lead', company: 'DDX', avatarUrl: null, conversationPrompt: 'Hello' })).id, 'owner-b');

  const updateA = [
    ...activeContextCalls('attendee_id'),
    ['from', 'attendee_profiles'],
    ['update', { display_name: 'Ari A', job_title: 'Lead', company: 'DDX', avatar_url: null, conversation_prompt: 'Hello' }],
    ['eq', 'id', 'owner-a'], ['select', PROFILE_COLUMNS], ['single'],
  ];
  const updateB = [
    ...activeContextCalls('attendee_id'),
    ['from', 'attendee_profiles'],
    ['update', { display_name: 'Bea B', job_title: 'Lead', company: 'DDX', avatar_url: null, conversation_prompt: 'Hello' }],
    ['eq', 'id', 'owner-b'], ['select', PROFILE_COLUMNS], ['single'],
  ];
  assert.deepEqual(client.calls, [...updateA, ...updateB]);
});

test('updateProfile rejects fields outside the browser grant before any query', async () => {
  const client = fakeClient([]);
  await assert.rejects(service(client).updateProfile({ email: 'private@example.com' }), /Unsupported profile field/);
  assert.deepEqual(client.calls, []);
});

test('updateProfile writes the approved identity, discovery tags, and self LinkedIn fields', async () => {
  const profile = {
    id: 'owner-a', display_name: 'Ari Chen', first_name: 'Ari', last_name: 'Chen',
    job_title: 'Product designer', company: 'DDX', location: 'San Diego', avatar_url: null,
    conversation_prompt: 'Ask me about systems.', tags: ['product design', 'design systems'],
  };
  const client = fakeClient([
    { data: { attendee_id: 'owner-a' }, error: null },
    { data: profile, error: null },
    { data: { phone: '+1 619 555 0188', linkedin_url: 'https://www.linkedin.com/in/ari-chen' }, error: null },
  ]);

  assert.deepEqual(await service(client).updateProfile({
    firstName: 'Ari',
    lastName: 'Chen',
    jobTitle: 'Product designer',
    company: 'DDX',
    location: 'San Diego',
    profileTags: ['product design', 'design systems'],
    conversationPrompt: 'Ask me about systems.',
    linkedinUrl: 'https://www.linkedin.com/in/ari-chen',
    phone: '+1 619 555 0188',
  }), {
    id: 'owner-a', displayName: 'Ari Chen', firstName: 'Ari', lastName: 'Chen',
    jobTitle: 'Product designer', company: 'DDX', location: 'San Diego', avatarUrl: null,
    conversationPrompt: 'Ask me about systems.', profileTags: ['product design', 'design systems'],
    linkedinUrl: 'https://www.linkedin.com/in/ari-chen', phone: '+1 619 555 0188',
  });
  assert.deepEqual(client.calls, [
    ...activeContextCalls('attendee_id'),
    ['from', 'attendee_profiles'],
    ['update', {
      first_name: 'Ari', last_name: 'Chen', job_title: 'Product designer', company: 'DDX',
      location: 'San Diego', tags: ['product design', 'design systems'],
      conversation_prompt: 'Ask me about systems.', display_name: 'Ari Chen',
    }],
    ['eq', 'id', 'owner-a'], ['select', PROFILE_COLUMNS], ['single'],
    ['from', 'attendee_contacts'],
    ['update', { linkedin_url: 'https://www.linkedin.com/in/ari-chen', phone: '+1 619 555 0188' }],
    ['eq', 'attendee_id', 'owner-a'], ['select', SELF_CONTACT_COLUMNS], ['single'],
  ]);
});

test('uploadProfilePhoto writes a unique owner-scoped public object', async () => {
  const client = storageClient();
  const photo = new Blob(['photo'], { type: 'image/webp' });
  const data = createDataService(client, {
    now: () => new Date(NOW),
    randomId: () => 'fixed-id',
  });

  assert.deepEqual(await data.uploadProfilePhoto(photo), {
    path: 'auth-user-1/avatar-fixed-id.webp',
    publicUrl: 'https://project.supabase.co/storage/v1/object/public/profile-photos/auth-user-1/avatar-fixed-id.webp',
  });
  assert.deepEqual(client.calls, [
    ['getUser'],
    ['storage.from', 'profile-photos'],
    ['upload', 'auth-user-1/avatar-fixed-id.webp', photo, {
      cacheControl: '3600', contentType: 'image/webp', upsert: false,
    }],
    ['getPublicUrl', 'auth-user-1/avatar-fixed-id.webp'],
  ]);
});

test('removeProfilePhoto deletes exactly one previously uploaded object', async () => {
  const client = storageClient();
  const data = createDataService(client, { now: () => new Date(NOW) });

  await data.removeProfilePhoto('auth-user-1/avatar-fixed-id.webp');

  assert.deepEqual(client.calls, [
    ['storage.from', 'profile-photos'],
    ['remove', ['auth-user-1/avatar-fixed-id.webp']],
  ]);
});

test('loadDirectory returns only the approved public attendee and request fields', async () => {
  const client = fakeClient([{ data: [{
    attendee_id: 'attendee-2', display_name: 'Maya Chen', company: 'Dscout',
    location: 'San Diego', linkedin_url: 'https://www.linkedin.com/in/maya', connection_id: null,
    avatar_url: 'https://images.example/maya.webp', job_title: 'Head of Design',
    profile_tags: ['product design'], attendee_type: 'Partner',
    request_id: 'request-1', request_status: 'pending', request_direction: 'incoming',
  }], error: null }]);

  assert.deepEqual(await service(client).loadDirectory('event-1', 'AI agents'), [{
    attendeeId: 'attendee-2', displayName: 'Maya Chen', company: 'Dscout',
    location: 'San Diego', linkedinUrl: 'https://www.linkedin.com/in/maya',
    avatarUrl: 'https://images.example/maya.webp', jobTitle: 'Head of Design',
    profileTags: ['product design'], attendeeType: 'Partner',
    connectionId: null, requestId: 'request-1', requestStatus: 'pending',
    requestDirection: 'incoming',
  }]);
  assert.deepEqual(client.calls, [[
    'rpc', 'search_event_directory', {
      target_event_id: 'event-1', search_query: 'AI agents',
    },
  ]]);
});

test('loadDirectory bounds attendee-authored search text before the RPC', async () => {
  const client = fakeClient([{ data: [], error: null }]);
  await service(client).loadDirectory('event-1', `  ${'a'.repeat(120)}  `);
  assert.deepEqual(client.calls, [[
    'rpc', 'search_event_directory', {
      target_event_id: 'event-1', search_query: 'a'.repeat(80),
    },
  ]]);
});

test('connection request mutations use only protected database functions', async () => {
  const client = fakeClient([
    { data: { request_id: 'request-1', status: 'pending', connection_id: null }, error: null },
    { data: { request_id: 'request-1', status: 'accepted', connection_id: 'connection-1' }, error: null },
  ]);
  assert.deepEqual(await service(client).requestConnection('event-1', 'attendee-2'), {
    requestId: 'request-1', status: 'pending', connectionId: null,
  });
  assert.deepEqual(await service(client).respondToConnectionRequest('request-1', 'accepted'), {
    requestId: 'request-1', status: 'accepted', connectionId: 'connection-1',
  });
  assert.deepEqual(client.calls, [
    ['rpc', 'send_connect_request', {
      target_event_id: 'event-1', target_attendee_id: 'attendee-2',
    }],
    ['rpc', 'respond_connect_request', {
      target_request_id: 'request-1', decision: 'accepted',
    }],
  ]);
});

test('connection request responses reject unsupported decisions before network access', async () => {
  const client = fakeClient([]);
  await assert.rejects(
    service(client).respondToConnectionRequest('request-1', 'blocked'),
    /Unsupported connection decision/,
  );
  assert.deepEqual(client.calls, []);
});

test('upsertConnectionNote resolves the current owner and emits the exact granted upsert', async () => {
  const client = fakeClient([
    { data: { attendee_id: 'owner-a' }, error: null }, { data: null, error: null },
  ]);
  assert.equal(await service(client).upsertConnectionNote('connection-1', 'Hi', ['design']), undefined);
  assert.deepEqual(client.calls, [
    ...activeContextCalls('attendee_id'),
    ['from', 'connection_notes'],
    ['upsert', {
      connection_id: 'connection-1', owner_attendee_id: 'owner-a', note: 'Hi', tags: ['design'],
    }, { onConflict: 'connection_id,owner_attendee_id' }],
  ]);
});

const sponsorRow = {
  sponsor_id: 'sponsor-1', event_id: 'event-1', event_name: 'DDX 2026', sponsor_slug: 'partner',
  sponsor_name: 'Partner', description: 'A partner', logo_url: null, membership_id: 'member-1',
  membership_role: 'collector', lead_count: 7,
};

const sponsorCalls = (eventId = 'event-1') => [
  ['from', 'my_sponsor_context'], ['select', SPONSOR_COLUMNS],
  ['eq', 'event_id', eventId],
  ['order', 'sponsor_name', { ascending: true }],
  ['order', 'sponsor_id', { ascending: true }], ['limit', 1], ['maybeSingle'],
];

test('loadSponsorContext uses a deterministic optional narrow read', async () => {
  const client = fakeClient([
    { data: { event_id: 'event-1' }, error: null }, { data: sponsorRow, error: null },
  ]);
  assert.deepEqual(await service(client).loadSponsorContext(), {
    sponsor: { id: 'sponsor-1', eventId: 'event-1', eventName: 'DDX 2026', slug: 'partner', name: 'Partner', description: 'A partner', logoUrl: null },
    member: { id: 'member-1', role: 'collector' }, count: 7,
  });
  assert.deepEqual(client.calls, [...activeContextCalls('event_id'), ...sponsorCalls()]);
});

test('loadSponsorContext returns null when no membership exists', async () => {
  const client = fakeClient([
    { data: { event_id: 'event-1' }, error: null }, { data: null, error: null },
  ]);
  assert.equal(await service(client).loadSponsorContext(), null);
  assert.deepEqual(client.calls, [...activeContextCalls('event_id'), ...sponsorCalls()]);
});

test('loadSponsorContext performs no sponsor read when there is no current event', async () => {
  const client = fakeClient([{ data: null, error: null }, { data: null, error: null }]);
  assert.equal(await service(client).loadSponsorContext(), null);
  assert.deepEqual(client.calls, [
    ...activeContextCalls('event_id'), ...upcomingContextCalls('event_id'),
  ]);
});

const insertedLead = {
  id: 'lead-1', sponsor_id: 'sponsor-1', attendee_id: 'target-1',
  consent_status: 'granted', captured_at: '2026-08-13T12:05:00Z',
};

const leadPayload = {
  sponsor_id: 'sponsor-1', attendee_id: 'target-1',
  captured_by_member_attendee_id: 'owner-a', consent_status: 'granted',
};

const leadUpsertCalls = (payload = leadPayload) => [
  ['from', 'sponsor_leads'],
  ['upsert', payload, { onConflict: 'sponsor_id,attendee_id', ignoreDuplicates: true }],
  ['select', LEAD_COLUMNS], ['maybeSingle'],
];

const leadSelectCalls = (attendeeId = 'target-1') => [
  ['from', 'sponsor_leads'], ['select', LEAD_COLUMNS],
  ['eq', 'sponsor_id', 'sponsor-1'], ['eq', 'attendee_id', attendeeId],
  ['limit', 1], ['maybeSingle'],
];

test('recordSponsorLead returns the first insert through an insert-safe conflict strategy', async () => {
  const client = fakeClient([
    { data: { event_id: 'event-1', attendee_id: 'owner-a' }, error: null },
    { data: sponsorRow, error: null },
    { data: insertedLead, error: null },
  ]);
  assert.deepEqual(await service(client).recordSponsorLead('target-1', 'granted'), {
    id: 'lead-1', sponsorId: 'sponsor-1', attendeeId: 'target-1',
    consentState: 'granted', capturedAt: '2026-08-13T12:05:00Z',
  });
  assert.deepEqual(client.calls, [
    ...activeContextCalls('event_id,attendee_id'), ...sponsorCalls(), ...leadUpsertCalls(),
  ]);
});

test('recordSponsorLead reads and returns the existing allowed row after a duplicate', async () => {
  const existing = { ...insertedLead, consent_status: 'pending', captured_at: '2026-08-13T11:00:00Z' };
  const client = fakeClient([
    { data: { event_id: 'event-1', attendee_id: 'owner-a' }, error: null },
    { data: sponsorRow, error: null },
    { data: null, error: null }, { data: existing, error: null },
  ]);
  assert.deepEqual(await service(client).recordSponsorLead('target-1', 'granted'), {
    id: 'lead-1', sponsorId: 'sponsor-1', attendeeId: 'target-1',
    consentState: 'pending', capturedAt: '2026-08-13T11:00:00Z',
  });
  assert.deepEqual(client.calls, [
    ...activeContextCalls('event_id,attendee_id'), ...sponsorCalls(), ...leadUpsertCalls(),
    ...leadSelectCalls(),
  ]);
});

test('recordSponsorLead throws the original upsert error without attempting fallback', async () => {
  const original = Object.assign(new Error('private upsert detail'), { code: '42501' });
  const client = fakeClient([
    { data: { event_id: 'event-1', attendee_id: 'owner-a' }, error: null },
    { data: sponsorRow, error: null }, { data: null, error: original },
  ]);
  await assert.rejects(
    service(client).recordSponsorLead('target-1', 'granted'),
    (error) => error === original,
  );
  assert.deepEqual(client.calls, [
    ...activeContextCalls('event_id,attendee_id'), ...sponsorCalls(), ...leadUpsertCalls(),
  ]);
});

test('recordSponsorLead throws the original fallback SELECT error', async () => {
  const original = Object.assign(new Error('private fallback detail'), { code: '42501' });
  const client = fakeClient([
    { data: { event_id: 'event-1', attendee_id: 'owner-a' }, error: null },
    { data: sponsorRow, error: null }, { data: null, error: null },
    { data: null, error: original },
  ]);
  await assert.rejects(
    service(client).recordSponsorLead('target-1', 'granted'),
    (error) => error === original,
  );
  assert.deepEqual(client.calls, [
    ...activeContextCalls('event_id,attendee_id'), ...sponsorCalls(), ...leadUpsertCalls(),
    ...leadSelectCalls(),
  ]);
});

test('recordSponsorLead returns a fixed safe error if neither path yields a row', async () => {
  const client = fakeClient([
    { data: { event_id: 'event-1', attendee_id: 'owner-a' }, error: null },
    { data: sponsorRow, error: null }, { data: null, error: null },
    { data: null, error: null },
  ]);
  await assert.rejects(
    service(client).recordSponsorLead('target-private-value', 'granted'),
    (error) => error?.code === 'UNKNOWN'
      && error.message === 'Unable to record sponsor lead'
      && !error.message.includes('target-private-value'),
  );
  const privatePayload = {
    ...leadPayload,
    attendee_id: 'target-private-value',
  };
  assert.deepEqual(client.calls, [
    ...activeContextCalls('event_id,attendee_id'), ...sponsorCalls(),
    ...leadUpsertCalls(privatePayload), ...leadSelectCalls('target-private-value'),
  ]);
});

test('all data reads use exact column lists without wildcard or authorization columns', async () => {
  const selectLists = [EVENT_COLUMNS, AGENDA_COLUMNS, CONNECTION_COLUMNS, PROFILE_COLUMNS, SELF_CONTACT_COLUMNS, SPONSOR_COLUMNS, LEAD_COLUMNS, 'attendee_id'];
  for (const columns of selectLists) {
    assert.doesNotMatch(columns, /(^|,)\*(,|$)|auth_user_id|created_by_attendee_id|owner_attendee_id/);
  }
});

test('throws original database errors without replacing their identity', async () => {
  const original = Object.assign(new Error('denied'), { code: '42501' });
  const data = service(fakeClient([{ data: null, error: original }]));
  await assert.rejects(data.loadConnections(), (error) => error === original);
});
