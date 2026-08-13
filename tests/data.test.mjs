import assert from 'node:assert/strict';
import test from 'node:test';
import { createDataService } from '../src/data.js';

class FakeQuery {
  constructor(table, responses, calls) {
    this.table = table;
    this.responses = responses;
    this.calls = calls;
  }

  select(columns) { this.calls.push(['select', columns]); return this; }
  eq(column, value) { this.calls.push(['eq', column, value]); return this; }
  order(column, options) { this.calls.push(['order', column, options]); return this; }
  update(value) { this.calls.push(['update', value]); return this; }
  insert(value) { this.calls.push(['insert', value]); return this; }
  upsert(value, options) { this.calls.push(['upsert', value, options]); return this; }
  single() { this.calls.push(['single']); return Promise.resolve(this.responses.shift()); }
  maybeSingle() { this.calls.push(['maybeSingle']); return Promise.resolve(this.responses.shift()); }
  then(resolve, reject) { return Promise.resolve(this.responses.shift()).then(resolve, reject); }
}

function fakeClient(responseList) {
  const calls = [];
  return {
    calls,
    from(table) {
      calls.push(['from', table]);
      return new FakeQuery(table, responseList, calls);
    },
  };
}

const eventRow = {
  event_id: 'event-1',
  event_slug: 'ddx-2026',
  event_name: 'DDX 2026',
  starts_at: '2026-08-13T09:00:00Z',
  ends_at: '2026-08-13T17:00:00Z',
  timezone: 'America/Los_Angeles',
  venue: 'Design Hall',
  city: 'San Francisco',
  event_status: 'active',
  registration_id: 'registration-1',
  attendee_id: 'attendee-owner',
  badge_number: 'DDX-001',
  qr_token: 'abcdefghijklmnopqrstuvwxyz123456',
  attendee_type: 'attendee',
  checked_in_at: null,
  display_name: 'Ari Chen',
  job_title: 'Designer',
  company: 'Northstar',
  avatar_url: null,
  conversation_prompt: 'Ask me about systems.',
};

test('loads one event context from the narrow view and normalizes its boundary', async () => {
  const client = fakeClient([{ data: eventRow, error: null }]);

  assert.deepEqual(await createDataService(client).loadEventContext(), {
    event: {
      id: 'event-1', slug: 'ddx-2026', name: 'DDX 2026',
      startsAt: '2026-08-13T09:00:00Z', endsAt: '2026-08-13T17:00:00Z',
      timezone: 'America/Los_Angeles', venue: 'Design Hall', city: 'San Francisco', status: 'active',
    },
    attendee: {
      id: 'attendee-owner', displayName: 'Ari Chen', jobTitle: 'Designer', company: 'Northstar',
      avatarUrl: null, conversationPrompt: 'Ask me about systems.',
    },
    registration: {
      id: 'registration-1', badgeNumber: 'DDX-001', qrToken: 'abcdefghijklmnopqrstuvwxyz123456',
      attendeeType: 'attendee', checkedInAt: null,
    },
  });
  assert.equal(client.calls[0][1], 'my_event_context');
  assert.ok(client.calls.some((call) => call[0] === 'single'));
});

test('loads event-scoped agenda rows in start order and normalizes them', async () => {
  const rows = [{
    id: 'session-1', event_id: 'event-1', title: 'Opening', description: null,
    starts_at: '2026-08-13T09:00:00Z', ends_at: '2026-08-13T10:00:00Z',
    location: 'Main stage', track: 'Design', speaker_names: ['Maya Patel'],
  }];
  const client = fakeClient([{ data: rows, error: null }]);

  assert.deepEqual(await createDataService(client).loadAgenda('event-1'), [{
    id: 'session-1', eventId: 'event-1', title: 'Opening', description: null,
    startsAt: '2026-08-13T09:00:00Z', endsAt: '2026-08-13T10:00:00Z',
    location: 'Main stage', track: 'Design', speakerNames: ['Maya Patel'],
  }]);
  assert.deepEqual(client.calls.filter((call) => ['from', 'eq', 'order'].includes(call[0])), [
    ['from', 'agenda_sessions'],
    ['eq', 'event_id', 'event-1'],
    ['order', 'starts_at', { ascending: true }],
  ]);
});

test('loads only connected-person view fields including the owner note and tags', async () => {
  const client = fakeClient([{ data: [{
    connection_id: 'connection-1', event_id: 'event-1', connected_at: '2026-08-13T12:00:00Z',
    attendee_id: 'attendee-2', display_name: 'Maya Patel', job_title: 'Researcher', company: 'DDX',
    avatar_url: null, conversation_prompt: 'Ask about field work.', email: 'maya@example.com',
    phone: null, linkedin_url: 'https://linkedin.com/in/maya', note_id: 'note-1', note: 'Follow up',
    tags: ['research'], note_updated_at: '2026-08-13T12:30:00Z',
  }], error: null }]);

  const result = await createDataService(client).loadConnections();
  assert.deepEqual(result, [{
    connectionId: 'connection-1', eventId: 'event-1', connectedAt: '2026-08-13T12:00:00Z',
    attendeeId: 'attendee-2', displayName: 'Maya Patel', jobTitle: 'Researcher', company: 'DDX',
    avatarUrl: null, conversationPrompt: 'Ask about field work.', email: 'maya@example.com',
    phone: null, linkedinUrl: 'https://linkedin.com/in/maya', noteId: 'note-1', note: 'Follow up',
    tags: ['research'], noteUpdatedAt: '2026-08-13T12:30:00Z',
  }]);
  assert.equal(client.calls[0][1], 'my_connections');
});

test('owner-filters profile and note writes and sends only allowlisted columns', async () => {
  const updatedProfile = { ...eventRow, display_name: 'New Name', job_title: 'Lead', company: 'DDX' };
  const client = fakeClient([
    { data: eventRow, error: null },
    { data: {
      id: 'attendee-owner', display_name: 'New Name', job_title: 'Lead', company: 'DDX',
      avatar_url: null, conversation_prompt: 'Hello',
    }, error: null },
    { data: { connection_id: 'connection-1', owner_attendee_id: 'attendee-owner', note: 'Hi', tags: ['design'] }, error: null },
  ]);
  const data = createDataService(client);
  await data.loadEventContext();
  assert.deepEqual(await data.updateProfile({
    displayName: 'New Name', jobTitle: 'Lead', company: 'DDX', avatarUrl: null, conversationPrompt: 'Hello',
  }), {
    id: 'attendee-owner', displayName: 'New Name', jobTitle: 'Lead', company: 'DDX',
    avatarUrl: null, conversationPrompt: 'Hello',
  });
  await data.upsertConnectionNote('connection-1', 'Hi', ['design']);

  assert.ok(client.calls.some((call) => call[0] === 'update' && assert.deepEqual(call[1], {
    display_name: 'New Name', job_title: 'Lead', company: 'DDX', avatar_url: null, conversation_prompt: 'Hello',
  }) === undefined));
  assert.ok(client.calls.some((call) => call[0] === 'eq' && call[1] === 'id' && call[2] === 'attendee-owner'));
  assert.ok(client.calls.some((call) => call[0] === 'upsert' && assert.deepEqual(call.slice(1), [{
    connection_id: 'connection-1', owner_attendee_id: 'attendee-owner', note: 'Hi', tags: ['design'],
  }, { onConflict: 'connection_id,owner_attendee_id' }]) === undefined));
});

test('rejects profile fields outside the browser update grant', async () => {
  const data = createDataService(fakeClient([]));
  await assert.rejects(data.updateProfile({ authUserId: 'someone-else' }), /Unsupported profile field/);
});

test('loads optional sponsor context and records an owner-bound lead', async () => {
  const sponsorRow = {
    sponsor_id: 'sponsor-1', event_id: 'event-1', event_name: 'DDX 2026', sponsor_slug: 'partner',
    sponsor_name: 'Partner', description: 'A partner', logo_url: null, membership_id: 'member-1',
    membership_role: 'collector', lead_count: 7,
  };
  const client = fakeClient([
    { data: eventRow, error: null },
    { data: sponsorRow, error: null },
    { data: sponsorRow, error: null },
    { data: { id: 'lead-1', sponsor_id: 'sponsor-1', attendee_id: 'attendee-target', consent_status: 'granted', captured_at: 'now' }, error: null },
  ]);
  const data = createDataService(client);
  await data.loadEventContext();
  assert.deepEqual(await data.loadSponsorContext(), {
    sponsor: { id: 'sponsor-1', eventId: 'event-1', eventName: 'DDX 2026', slug: 'partner', name: 'Partner', description: 'A partner', logoUrl: null },
    member: { id: 'member-1', role: 'collector', attendeeId: 'attendee-owner' },
    count: 7,
  });
  assert.deepEqual(await data.recordSponsorLead('attendee-target', 'granted'), {
    id: 'lead-1', sponsorId: 'sponsor-1', attendeeId: 'attendee-target', consentState: 'granted', capturedAt: 'now',
  });
  assert.ok(client.calls.some((call) => call[0] === 'insert' && assert.deepEqual(call[1], {
    sponsor_id: 'sponsor-1', attendee_id: 'attendee-target',
    captured_by_member_attendee_id: 'attendee-owner', consent_status: 'granted',
  }) === undefined));
});

test('returns null when the authenticated attendee has no sponsor membership', async () => {
  const client = fakeClient([{ data: null, error: null }]);
  assert.equal(await createDataService(client).loadSponsorContext(), null);
  assert.ok(client.calls.some((call) => call[0] === 'maybeSingle'));
});

test('throws the original database error', async () => {
  const original = Object.assign(new Error('denied'), { code: '42501' });
  const data = createDataService(fakeClient([{ data: null, error: original }]));
  await assert.rejects(data.loadConnections(), (error) => error === original);
});
