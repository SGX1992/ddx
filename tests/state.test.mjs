import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SCREEN_IDS,
  createAppState,
  resolveInitialScreen,
} from '../src/state.js';

const SCREEN_INVENTORY = [
  'signin', 'sent', 'notfound', 'qrteaser', 'connecting',
  'autherror', 'networkerror', 'qrerror', 'camdenied', 'onboard',
  'camperm', 'home', 'agenda', 'event', 'scan',
  'connected', 'sponsor', 'list', 'detail', 'settings',
];

const STATE_KEYS = [
  'agenda', 'cameraDecision', 'connections', 'currentUser', 'error', 'event',
  'loading', 'pendingScan', 'screen', 'selectedPerson', 'session',
  'sponsorContext', 'syncState',
];

const AUTH_USER_ID = '11111111-1111-4111-8111-111111111111';
const CURRENT_USER_ID = '22222222-2222-4222-8222-222222222222';
const EVENT_ID = '33333333-3333-4333-8333-333333333333';
const CONNECTION_ID = '44444444-4444-4444-8444-444444444444';
const PERSON_ID = '55555555-5555-4555-8555-555555555555';
const AGENDA_ID = '66666666-6666-4666-8666-666666666666';
const SPONSOR_ID = '77777777-7777-4777-8777-777777777777';
const MEMBER_ID = '88888888-8888-4888-8888-888888888888';

const SESSION = Object.freeze({ authenticated: true, userId: AUTH_USER_ID });
const CURRENT_USER = Object.freeze({ id: CURRENT_USER_ID, profileComplete: true });
const PENDING_SCAN = Object.freeze({ queued: true, eventId: EVENT_ID, queuedAt: 100 });
const SELECTED_PERSON = Object.freeze({
  connectionId: CONNECTION_ID,
  eventId: EVENT_ID,
  attendeeId: PERSON_ID,
});
const CONNECTION = Object.freeze({
  ...SELECTED_PERSON,
  connectedAt: '2026-09-17T17:31:00.000Z',
  status: 'synced',
  hasNote: true,
});
const EVENT = Object.freeze({
  id: EVENT_ID,
  status: 'active',
  startsAt: '2026-09-17T16:00:00.000Z',
  endsAt: '2026-09-18T03:00:00.000Z',
});
const AGENDA_ITEM = Object.freeze({
  id: AGENDA_ID,
  eventId: EVENT_ID,
  startsAt: '2026-09-17T17:00:00.000Z',
  endsAt: '2026-09-17T17:30:00.000Z',
  status: 'live',
  saved: true,
});
const SPONSOR_CONTEXT = Object.freeze({
  sponsorId: SPONSOR_ID,
  eventId: EVENT_ID,
  memberId: MEMBER_ID,
  memberRole: 'collector',
  count: 12,
});

function authenticatedState(initial = {}) {
  return createAppState({ session: SESSION, currentUser: CURRENT_USER, ...initial });
}

test('exports exactly the current hardened prototype screen inventory', () => {
  assert.deepEqual(SCREEN_IDS, SCREEN_INVENTORY);
});

test('resolves the required initial routing matrix', () => {
  assert.equal(resolveInitialScreen({ hash: '#scan', session: null, profileComplete: false, pendingScan: null }), 'signin');
  assert.equal(resolveInitialScreen({ hash: '#home', session: {}, profileComplete: false, pendingScan: null }), 'onboard');
  assert.equal(resolveInitialScreen({ hash: '#scan', session: {}, profileComplete: true, pendingScan: null }), 'scan');
  assert.equal(resolveInitialScreen({ hash: '#connected', session: {}, profileComplete: true, pendingScan: null }), 'home');
});

test('resumes a pending cold scan through sign-in and OTP without storing its QR payload', () => {
  assert.equal(resolveInitialScreen({ hash: '#qrteaser', session: null, profileComplete: false, pendingScan: null }), 'signin');
  assert.equal(resolveInitialScreen({ hash: '#connected', session: null, profileComplete: false, pendingScan: PENDING_SCAN }), 'qrteaser');
  assert.equal(resolveInitialScreen({ hash: '#sent', session: {}, profileComplete: false, pendingScan: PENDING_SCAN }), 'connecting');

  const state = createAppState({ pendingScan: PENDING_SCAN });
  state.route('qrteaser');
  state.route('signin');
  state.route('sent');
  state.setState({ session: SESSION });
  state.route('connecting');

  assert.equal(state.getState().screen, 'connecting');
  assert.deepEqual(state.getState().pendingScan, PENDING_SCAN);
});

test('allows an in-memory cold scan to present the signed-out teaser without making direct hashes public', () => {
  const state = createAppState();

  state.route('qrteaser');

  assert.equal(state.getState().screen, 'qrteaser');
  assert.equal(state.getState().pendingScan, null);
  assert.equal(resolveInitialScreen({
    hash: '#qrteaser', session: null, profileComplete: false, pendingScan: null,
  }), 'signin');
});

test('models camera grant and denial transitions', () => {
  const state = authenticatedState();

  state.route('camperm');
  state.setState({ cameraDecision: 'granted' });
  state.route('scan');
  assert.equal(state.getState().screen, 'scan');

  state.setState({ cameraDecision: 'denied' });
  state.route('camdenied');
  assert.equal(state.getState().screen, 'camdenied');
  assert.equal(state.getState().cameraDecision, 'denied');
});

test('models connected, duplicate, invalid, self, and pending-network scan outcomes', () => {
  const state = authenticatedState({ pendingScan: PENDING_SCAN });

  state.route('connecting');
  state.setState({ selectedPerson: SELECTED_PERSON, pendingScan: null, syncState: 'synced' });
  state.route('connected');
  assert.equal(state.getState().screen, 'connected');

  for (const code of ['duplicate', 'invalid', 'self']) {
    state.setState({
      error: { code, retryable: false },
      selectedPerson: code === 'duplicate' ? SELECTED_PERSON : null,
    });
    state.route('qrerror');
    assert.equal(state.getState().error.code, code);
    assert.equal(state.getState().screen, 'qrerror');
  }

  state.setState({
    pendingScan: PENDING_SCAN,
    syncState: 'pending',
    error: { code: 'NETWORK', retryable: true },
  });
  state.route('networkerror');
  assert.equal(state.getState().screen, 'networkerror');
  assert.equal(state.getState().syncState, 'pending');
});

test('models sponsor mode and clears authenticated indexes on sign-out', () => {
  const state = authenticatedState({
    connections: [CONNECTION],
    event: EVENT,
    sponsorContext: SPONSOR_CONTEXT,
  });

  state.route('sponsor');
  assert.equal(state.getState().screen, 'sponsor');
  assert.equal(state.getState().sponsorContext.count, 12);

  state.setState({ session: null });
  assert.deepEqual(state.getState(), {
    screen: 'signin',
    session: null,
    currentUser: null,
    event: null,
    agenda: [],
    connections: [],
    selectedPerson: null,
    cameraDecision: 'prompt',
    pendingScan: null,
    syncState: 'idle',
    sponsorContext: null,
    loading: false,
    error: null,
  });
});

test('uses the explicit state shape and notifies subscribers with immutable snapshots', () => {
  const state = authenticatedState();
  const updates = [];
  const unsubscribe = state.subscribe((next, previous) => updates.push([next, previous]));

  assert.deepEqual(Object.keys(state.getState()).sort(), STATE_KEYS);
  state.setState({ loading: true });
  unsubscribe();
  state.setState({ loading: false });

  assert.equal(updates.length, 1);
  assert.equal(updates[0][0].loading, true);
  assert.equal(updates[0][1].loading, false);
  assert.ok(Object.isFrozen(updates[0][0]));
  assert.throws(() => { updates[0][0].currentUser.profileComplete = false; }, TypeError);
  assert.equal(state.getState().currentUser.profileComplete, true);
});

test('validates screen, camera, sync, patch, and subscription boundaries', () => {
  const state = authenticatedState();

  assert.throws(() => state.route('admin'), /screen/i);
  assert.throws(() => state.setState({ screen: 'admin' }), /screen/i);
  assert.throws(() => state.setState({ cameraDecision: 'recording' }), /camera/i);
  assert.throws(() => state.setState({ syncState: 'secretly-uploading' }), /sync/i);
  assert.throws(() => state.setState({ unknown: true }), /state.*field/i);
  assert.throws(() => state.subscribe(null), /callback/i);
});

test('accepts only the identity/status projections needed by Task 8 and canonicalizes strings', () => {
  const upper = (value) => `  ${value.toUpperCase()}  `;
  const state = createAppState({
    screen: 'event',
    session: { authenticated: true, userId: upper(AUTH_USER_ID) },
    currentUser: { id: upper(CURRENT_USER_ID), profileComplete: true },
    event: {
      id: upper(EVENT_ID), status: ' active ',
      startsAt: ' 2026-09-17T09:00:00-07:00 ',
      endsAt: '2026-09-17T20:00:00-07:00',
    },
    agenda: [{
      id: upper(AGENDA_ID), eventId: upper(EVENT_ID),
      startsAt: '2026-09-17T10:00:00-07:00', endsAt: '2026-09-17T10:30:00-07:00',
      status: ' live ', saved: true,
    }],
    connections: [{
      connectionId: upper(CONNECTION_ID), eventId: upper(EVENT_ID),
      attendeeId: upper(PERSON_ID), connectedAt: '2026-09-17T10:31:00-07:00',
      status: ' synced ', hasNote: true,
    }],
    selectedPerson: {
      connectionId: upper(CONNECTION_ID), eventId: upper(EVENT_ID), attendeeId: upper(PERSON_ID),
    },
    cameraDecision: ' granted ',
    pendingScan: { queued: true, eventId: upper(EVENT_ID), queuedAt: 100 },
    syncState: ' pending ',
    sponsorContext: {
      sponsorId: upper(SPONSOR_ID), eventId: upper(EVENT_ID), memberId: upper(MEMBER_ID),
      memberRole: ' collector ', count: 12,
    },
    loading: true,
    error: { code: ' NETWORK ', retryable: true },
  });

  assert.deepEqual(state.getState(), {
    screen: 'event',
    session: SESSION,
    currentUser: CURRENT_USER,
    event: EVENT,
    agenda: [AGENDA_ITEM],
    connections: [CONNECTION],
    selectedPerson: SELECTED_PERSON,
    cameraDecision: 'granted',
    pendingScan: PENDING_SCAN,
    syncState: 'pending',
    sponsorContext: SPONSOR_CONTEXT,
    loading: true,
    error: { code: 'NETWORK', retryable: true },
  });
});

test('rejects raw Task 5 results, aliases, display text, contact data, and service objects', () => {
  const rawConnection = {
    connectionId: CONNECTION_ID,
    eventId: EVENT_ID,
    connectedAt: '2026-09-17T10:31:00Z',
    attendeeId: PERSON_ID,
    displayName: 'Maya Chen',
    jobTitle: 'Researcher',
    company: 'DDX',
    avatarUrl: null,
    conversationPrompt: 'Ask about field work',
    email: 'maya@example.test',
    phone: '+1 555 0100',
    linkedinUrl: 'https://linkedin.com/in/maya',
    noteId: '99999999-9999-4999-8999-999999999999',
    note: 'Follow up',
    tags: ['Research'],
    noteUpdatedAt: '2026-09-17T10:32:00Z',
  };
  const forbidden = [
    { session: { authenticated: true, userId: AUTH_USER_ID, accessTokenValue: 'harmless-looking' } },
    { currentUser: { id: CURRENT_USER_ID, profileComplete: true, displayName: 'Ari Chen' } },
    { currentUser: { id: CURRENT_USER_ID, profileComplete: true, otpCode: '481902' } },
    { currentUser: { id: CURRENT_USER_ID, profileComplete: true, mobile: '5550100' } },
    { currentUser: { id: CURRENT_USER_ID, profileComplete: true, avatarUrl: 'https://images.test/a.png' } },
    { event: { ...EVENT, name: 'DDX 2026' } },
    { event: { ...EVENT, slug: 'ddx-san-diego' } },
    { event: { ...EVENT, registration: { id: MEMBER_ID } } },
    { agenda: [{ ...AGENDA_ITEM, title: 'Design Systems 101' }] },
    { agenda: [{ ...AGENDA_ITEM, description: 'Session 2 begins at 10:30.' }] },
    { agenda: [{ ...AGENDA_ITEM, speakerNames: ['Maya Chen'] }] },
    { connections: [rawConnection] },
    { selectedPerson: rawConnection },
    { selectedPerson: { ...SELECTED_PERSON, company: 'DDX' } },
    { pendingScan: { ...PENDING_SCAN, payload: 'ddx://connect/v1/private' } },
    { contactMap: { [PERSON_ID]: { email: 'maya@example.test' } } },
    { sponsorContext: { ...SPONSOR_CONTEXT, name: 'Synthetic Sponsor' } },
    { error: { code: 'NETWORK', retryable: true, title: 'Connection interrupted' } },
    { error: { code: 'NETWORK', retryable: true, message: 'Try again in 30 seconds.' } },
    { event: { ...EVENT, supabase: { from() {} } } },
  ];

  for (const patch of forbidden) {
    assert.throws(() => createAppState(patch), /schema|field|allowed|state/i);
    assert.throws(() => createAppState().setState(patch), /schema|field|allowed|state/i);
  }
});

test('requires canonical UUID identities and rejects OTP, phone, and alias strings in every ID role', () => {
  const invalidIds = [
    '481902', '+1 (555) 010-1234', 'auth-user-1', 'maya@example.test', '   ',
    '00000000-0000-0000-0000-000000000000',
    '11111111-1111-0111-8111-111111111111',
    '11111111-1111-4111-7111-111111111111',
  ];
  const patches = (id) => [
    { session: { authenticated: true, userId: id } },
    { currentUser: { id, profileComplete: true } },
    { event: { ...EVENT, id } },
    { agenda: [{ ...AGENDA_ITEM, id }] },
    { agenda: [{ ...AGENDA_ITEM, eventId: id }] },
    { connections: [{ ...CONNECTION, connectionId: id }] },
    { connections: [{ ...CONNECTION, eventId: id }] },
    { connections: [{ ...CONNECTION, attendeeId: id }] },
    { selectedPerson: { ...SELECTED_PERSON, attendeeId: id } },
    { sponsorContext: { ...SPONSOR_CONTEXT, sponsorId: id } },
    { sponsorContext: { ...SPONSOR_CONTEXT, memberId: id } },
    { pendingScan: { ...PENDING_SCAN, eventId: id } },
  ];

  for (const id of invalidIds) {
    for (const patch of patches(id)) assert.throws(() => createAppState(patch), /UUID|schema/i);
  }
});

test('requires a complete literal-true safe-integer pending marker and ignores false routing markers', () => {
  assert.deepEqual(createAppState({ pendingScan: PENDING_SCAN }).getState().pendingScan, PENDING_SCAN);
  for (const pendingScan of [
    { queued: false, eventId: EVENT_ID, queuedAt: 100 },
    { queued: true, queuedAt: 100 },
    { queued: true, eventId: EVENT_ID },
    { queued: true, eventId: EVENT_ID, queuedAt: '100' },
    { queued: true, eventId: EVENT_ID, queuedAt: -1 },
    { queued: true, eventId: EVENT_ID, queuedAt: 1.5 },
    { queued: true, eventId: EVENT_ID, queuedAt: Number.MAX_SAFE_INTEGER + 1 },
    { queued: true, eventId: EVENT_ID, queuedAt: Number.POSITIVE_INFINITY },
  ]) {
    assert.throws(() => createAppState({ pendingScan }), /pendingScan|schema/i);
  }
  assert.equal(resolveInitialScreen({
    hash: '#scan', session: null, profileComplete: false,
    pendingScan: { queued: false, eventId: EVENT_ID, queuedAt: 100 },
  }), 'signin');
});

test('allows only controlled codes and canonical RFC3339 timestamps', () => {
  const invalid = [
    { session: { authenticated: false, userId: AUTH_USER_ID } },
    { currentUser: { id: CURRENT_USER_ID, profileComplete: 'yes' } },
    { event: { ...EVENT, status: 'published' } },
    { event: { ...EVENT, startsAt: 'September someday' } },
    { event: { ...EVENT, startsAt: '2026-02-31T10:00:00Z' } },
    { agenda: [{ ...AGENDA_ITEM, endsAt: '2026-09-17 10:00' }] },
    { agenda: [{ ...AGENDA_ITEM, status: 'cancelled' }] },
    { connections: [{ ...CONNECTION, connectedAt: 'tomorrow' }] },
    { connections: [{ ...CONNECTION, status: 'uploaded' }] },
    { sponsorContext: { ...SPONSOR_CONTEXT, memberRole: 'owner' } },
    { sponsorContext: { ...SPONSOR_CONTEXT, count: 1.5 } },
    { error: { code: 'SOME_RAW_SERVER_MESSAGE', retryable: false } },
    { error: { code: 'NETWORK', retryable: 'yes' } },
  ];
  for (const patch of invalid) assert.throws(() => createAppState(patch), /schema/i);
});

test('rejects adversarial arrays and objects without invoking accessors', () => {
  let reads = 0;
  const getterArray = [];
  Object.defineProperty(getterArray, '0', {
    enumerable: true,
    get() { reads += 1; return AGENDA_ITEM; },
  });
  Object.defineProperty(getterArray, 'length', { value: 1 });

  const extraArray = [AGENDA_ITEM];
  extraArray.private = 'hidden';
  const symbolArray = [AGENDA_ITEM];
  symbolArray[Symbol('private')] = 'hidden';
  const getterObject = { id: CURRENT_USER_ID };
  Object.defineProperty(getterObject, 'profileComplete', {
    enumerable: true,
    get() { reads += 1; return true; },
  });

  for (const patch of [
    { agenda: getterArray },
    { agenda: extraArray },
    { agenda: symbolArray },
    { currentUser: getterObject },
  ]) {
    assert.throws(() => createAppState(patch), /accessor|array|symbol|schema|state/i);
  }
  assert.equal(reads, 0);
});

test('rejects enormous sparse and over-limit arrays in bounded time', () => {
  const enormous = new Array(4_000_000_000);
  const started = performance.now();
  assert.throws(() => createAppState({ agenda: enormous }), /maximum|array|schema/i);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 250, `huge sparse array rejection took ${elapsed.toFixed(1)}ms`);

  assert.throws(() => createAppState({ connections: new Array(2_001) }), /maximum|array|schema/i);
});

test('queues reentrant subscriber transitions in commit order with coherent snapshots', () => {
  const state = authenticatedState();
  const seen = [];
  let unsubscribeSecond;
  let nested = false;

  state.subscribe((next, previous) => {
    seen.push(`first:${previous.loading}->${next.loading}:${next.screen}`);
    if (next.loading === true && !nested) {
      nested = true;
      unsubscribeSecond();
      state.route('event');
    }
  });
  unsubscribeSecond = state.subscribe((next, previous) => {
    seen.push(`second:${previous.loading}->${next.loading}:${next.screen}`);
  });

  state.setState({ loading: true });

  assert.deepEqual(seen, [
    'first:false->true:signin',
    'second:false->true:signin',
    'first:true->true:event',
  ]);
  assert.equal(state.getState().screen, 'event');
});

test('contains hash writer failures without disrupting commits or notifications', () => {
  const seen = [];
  const state = createAppState({ session: SESSION }, {
    writeHash() { throw new Error('hash unavailable'); },
  });
  state.subscribe((next, previous) => seen.push([next.screen, previous.screen]));

  assert.doesNotThrow(() => state.route('event'));
  assert.doesNotThrow(() => state.setState({ session: null }));
  assert.deepEqual(seen, [['event', 'signin'], ['signin', 'event']]);
  assert.equal(state.getState().session, null);
});

test('keeps nested route hash writes in the same order as committed transitions', () => {
  const hashes = [];
  const state = createAppState({ session: SESSION }, {
    writeHash(hash) { hashes.push(hash); },
  });
  let nested = false;
  state.subscribe((next) => {
    if (next.screen === 'home' && !nested) {
      nested = true;
      state.route('event');
    }
  });

  state.route('home');

  assert.deepEqual(hashes, ['#home', '#event']);
  assert.equal(state.getState().screen, 'event');
});

test('queues transitions before a reentrant hash writer calls route and setState', () => {
  const hashes = [];
  const seen = [];
  let state;
  state = createAppState({ session: SESSION }, {
    writeHash(hash) {
      hashes.push(hash);
      if (hash === '#home') state.route('event');
      if (hash === '#event') state.setState({ loading: true });
    },
  });
  state.subscribe((next, previous) => {
    seen.push(`${previous.screen}:${previous.loading}->${next.screen}:${next.loading}`);
  });

  state.route('home');

  assert.deepEqual(hashes, ['#home', '#event']);
  assert.deepEqual(seen, [
    'signin:false->home:false',
    'home:false->event:false',
    'event:false->event:true',
  ]);
  assert.equal(state.getState().screen, 'event');
  assert.equal(state.getState().loading, true);
});

test('rethrows exact falsy subscriber values after draining nested transitions', () => {
  for (const thrown of [null, false, 0, '']) {
    const state = authenticatedState();
    const seen = [];
    let nested = false;
    state.subscribe((next, previous) => {
      seen.push(`first:${previous.loading}->${next.loading}:${next.screen}`);
      if (!nested) {
        nested = true;
        state.route('event');
        throw thrown;
      }
    });
    state.subscribe((next, previous) => {
      seen.push(`second:${previous.loading}->${next.loading}:${next.screen}`);
    });

    const sentinel = Symbol('not-thrown');
    let caught = sentinel;
    try {
      state.setState({ loading: true });
    } catch (error) {
      caught = error;
    }

    assert.notEqual(caught, sentinel);
    assert.ok(Object.is(caught, thrown));
    assert.deepEqual(seen, [
      'first:false->true:signin',
      'second:false->true:signin',
      'first:true->true:event',
      'second:true->true:event',
    ]);
  }
});

test('updates hashes only for stable review-safe destinations and sanitizes signed-out routes', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'location');
  globalThis.location = { hash: '#connected' };

  try {
    const signedOut = createAppState();
    signedOut.route('detail');
    assert.equal(signedOut.getState().screen, 'signin');
    assert.equal(globalThis.location.hash, '#signin');

    const signedIn = authenticatedState();
    signedIn.route('scan');
    assert.equal(globalThis.location.hash, '#scan');
    signedIn.route('connecting');
    assert.equal(globalThis.location.hash, '#scan');
    signedIn.route('connected');
    assert.equal(globalThis.location.hash, '#scan');
    signedIn.setState({ session: null });
    assert.equal(globalThis.location.hash, '#signin');
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'location', descriptor);
    else delete globalThis.location;
  }
});

test('recursively rejects sensitive and nonserializable values from initial state and patches', () => {
  const forbidden = [
    { session: { access_token: 'access-secret' } },
    { currentUser: { profile: { otp: '481902' } } },
    { pendingScan: { qrToken: 'opaque-secret' } },
    { connections: [{ contactDetails: { email: 'maya@example.test' } }] },
    { selectedPerson: { phone: '+1 555 0100' } },
    { sponsorContext: { client: { from() {} } } },
    { event: { element: { nodeType: 1 } } },
    { event: { stream: { getTracks() { return []; } } } },
    { agenda: [{ startsAt: new Date() }] },
    { error: { cause: new Error('private') } },
    { currentUser: { calculate() {} } },
    { event: { unsupported: 1n } },
    { event: { missing: undefined } },
  ];

  const cyclic = {};
  cyclic.self = cyclic;
  forbidden.push({ event: cyclic });

  for (const patch of forbidden) {
    assert.throws(() => createAppState(patch), /schema|state/i);
    assert.throws(() => createAppState().setState(patch), /schema|state/i);
  }
});

test('caller and returned mutations cannot bypass state invariants', () => {
  const initial = { currentUser: { id: CURRENT_USER_ID, profileComplete: false } };
  const state = authenticatedState(initial);
  initial.currentUser.profileComplete = true;
  assert.equal(state.getState().currentUser.profileComplete, false);

  const patch = { connections: [{ ...CONNECTION, hasNote: false }] };
  state.setState(patch);
  patch.connections[0].accessToken = 'injected-after-validation';
  assert.deepEqual(state.getState().connections, [{ ...CONNECTION, hasNote: false }]);

  const returned = state.getState();
  assert.throws(() => { returned.connections.push(CONNECTION); }, TypeError);
  assert.throws(() => { returned.screen = 'admin'; }, TypeError);
  assert.deepEqual(state.getState().connections, [{ ...CONNECTION, hasNote: false }]);
  assert.equal(state.getState().screen, 'signin');
});
