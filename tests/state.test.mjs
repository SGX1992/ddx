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

const PENDING_SCAN = Object.freeze({ queued: true, eventId: 'event-1', queuedAt: 100 });

function authenticatedState(initial = {}) {
  return createAppState({
    session: { authenticated: true, userId: 'auth-user-current' },
    currentUser: { id: 'attendee-current', displayName: 'Current Attendee' },
    ...initial,
  });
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

test('resumes a pending cold scan through sign-in and OTP without exposing its QR payload', () => {
  const pendingScan = PENDING_SCAN;

  assert.equal(resolveInitialScreen({ hash: '#qrteaser', session: null, profileComplete: false, pendingScan: null }), 'signin');
  assert.equal(resolveInitialScreen({ hash: '#connected', session: null, profileComplete: false, pendingScan }), 'qrteaser');
  assert.equal(resolveInitialScreen({ hash: '#sent', session: {}, profileComplete: false, pendingScan }), 'connecting');

  const state = createAppState({ pendingScan });
  state.route('qrteaser');
  state.route('signin');
  state.route('sent');
  state.setState({ session: { authenticated: true, userId: 'auth-user-current' } });
  state.route('connecting');

  assert.equal(state.getState().screen, 'connecting');
  assert.deepEqual(state.getState().pendingScan, PENDING_SCAN);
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
  const person = {
    connectionId: 'connection-1', eventId: 'event-1', connectedAt: '2026-09-17T10:31:00Z',
    attendeeId: 'attendee-maya', displayName: 'Maya Chen',
  };
  const state = authenticatedState({ pendingScan: PENDING_SCAN });

  state.route('connecting');
  state.setState({ selectedPerson: person, pendingScan: null, syncState: 'synced' });
  state.route('connected');
  assert.equal(state.getState().screen, 'connected');

  for (const code of ['duplicate', 'invalid', 'self']) {
    state.setState({ error: { code }, selectedPerson: code === 'duplicate' ? person : null });
    state.route('qrerror');
    assert.equal(state.getState().error.code, code);
    assert.equal(state.getState().screen, 'qrerror');
  }

  state.setState({ pendingScan: PENDING_SCAN, syncState: 'pending', error: { code: 'NETWORK', retryable: true } });
  state.route('networkerror');
  assert.equal(state.getState().screen, 'networkerror');
  assert.equal(state.getState().syncState, 'pending');
});

test('models sponsor mode and clears authenticated data on sign-out', () => {
  const state = authenticatedState({
    connections: [{
      connectionId: 'connection-1', eventId: 'event-1', connectedAt: '2026-09-17T10:31:00Z',
      attendeeId: 'attendee-maya', displayName: 'Maya Chen',
    }],
    event: { id: 'event-1', name: 'DDX San Diego' },
    sponsorContext: {
      sponsorId: 'sponsor-1', eventId: 'event-1', name: 'Synthetic Sponsor',
      memberRole: 'collector', count: 12,
    },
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
  assert.throws(() => { updates[0][0].currentUser.displayName = 'Mutated'; }, TypeError);
  assert.equal(state.getState().currentUser.displayName, 'Current Attendee');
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

test('accepts the exact redacted projections needed by live UI integration', () => {
  const state = createAppState({
    screen: 'event',
    session: { authenticated: true, userId: 'auth-user-1' },
    currentUser: {
      id: 'attendee-1', displayName: 'Ari Chen', jobTitle: 'Design Lead', company: 'DDX',
      avatarUrl: 'https://images.example.test/ari.png', conversationPrompt: 'Ask about agents',
    },
    event: {
      id: 'event-1', slug: 'ddx-san-diego', name: 'DDX San Diego',
      startsAt: '2026-09-17T09:00:00Z', endsAt: '2026-09-17T20:00:00Z',
      timezone: 'America/Los_Angeles', venue: 'Design Center', city: 'San Diego', status: 'active',
    },
    agenda: [{
      id: 'agenda-1', eventId: 'event-1', title: 'Human-centered agents', description: null,
      startsAt: '2026-09-17T10:00:00Z', endsAt: '2026-09-17T10:30:00Z',
      location: 'Main Stage', track: 'Design', speakerNames: ['Maya Chen'],
    }],
    connections: [{
      connectionId: 'connection-1', eventId: 'event-1', connectedAt: '2026-09-17T10:31:00Z',
      attendeeId: 'attendee-2', displayName: 'Maya Chen', jobTitle: 'Researcher', company: 'DDX',
      avatarUrl: null, conversationPrompt: 'Ask about field work', noteId: 'note-1',
      note: 'Follow up', tags: ['Research'], noteUpdatedAt: '2026-09-17T10:32:00Z',
    }],
    selectedPerson: {
      connectionId: 'connection-1', eventId: 'event-1', connectedAt: '2026-09-17T10:31:00Z',
      attendeeId: 'attendee-2', displayName: 'Maya Chen', jobTitle: 'Researcher', company: 'DDX',
      avatarUrl: null, conversationPrompt: 'Ask about field work', noteId: 'note-1',
      note: 'Follow up', tags: ['Research'], noteUpdatedAt: '2026-09-17T10:32:00Z',
    },
    cameraDecision: 'granted',
    pendingScan: PENDING_SCAN,
    syncState: 'pending',
    sponsorContext: {
      sponsorId: 'sponsor-1', eventId: 'event-1', name: 'Synthetic Sponsor',
      memberRole: 'collector', count: 12,
    },
    loading: true,
    error: { code: 'NETWORK', title: 'Connection interrupted', message: 'Try again.', retryable: true },
  });

  assert.equal(state.getState().session.userId, 'auth-user-1');
  assert.equal(state.getState().connections[0].displayName, 'Maya Chen');
  assert.deepEqual(state.getState().pendingScan, PENDING_SCAN);
});

test('positive schemas reject unknown keys, aliases, and raw Task 5 service results', () => {
  const rawConnection = {
    connectionId: 'connection-1', eventId: 'event-1', connectedAt: '2026-09-17T10:31:00Z',
    attendeeId: 'attendee-2', displayName: 'Maya Chen', jobTitle: 'Researcher', company: 'DDX',
    avatarUrl: null, conversationPrompt: 'Ask about field work', email: 'maya@example.test',
    phone: '+1 555 0100', linkedinUrl: 'https://linkedin.com/in/maya', noteId: 'note-1',
    note: 'Follow up', tags: ['Research'], noteUpdatedAt: '2026-09-17T10:32:00Z',
  };
  const forbidden = [
    { session: { authenticated: true, userId: 'auth-user-1', accessTokenValue: 'harmless-looking' } },
    { currentUser: { id: 'attendee-1', displayName: 'Ari', otpCode: '481902' } },
    { currentUser: { id: 'attendee-1', displayName: 'Ari', mobile: '5550100' } },
    { event: { id: 'event-1', name: 'DDX', registration: { id: 'registration-1' } } },
    { agenda: [{ id: 'agenda-1', eventId: 'event-1', title: 'Talk', private: false }] },
    { connections: [rawConnection] },
    { selectedPerson: rawConnection },
    { pendingScan: { queued: true, payload: 'not-even-a-real-token' } },
    { contactMap: { 'attendee-2': { email: 'maya@example.test' } } },
    { sponsorContext: { sponsorId: 'sponsor-1', eventId: 'event-1', name: 'Sponsor', memberRole: 'collector', count: 1, memberId: 'private' } },
    { error: { code: 'NETWORK', retryable: true, cause: 'private' } },
    { event: { id: 'event-1', name: 'DDX', supabase: { from() {} } } },
  ];

  for (const patch of forbidden) {
    assert.throws(() => createAppState(patch), /schema|field|allowed|state/i);
    assert.throws(() => createAppState().setState(patch), /schema|field|allowed|state/i);
  }
});

test('requires a complete literal-true numeric pending marker and ignores false routing markers', () => {
  assert.deepEqual(createAppState({ pendingScan: PENDING_SCAN }).getState().pendingScan, PENDING_SCAN);
  for (const pendingScan of [
    { queued: false, eventId: 'event-1', queuedAt: 100 },
    { queued: true, queuedAt: 100 },
    { queued: true, eventId: 'event-1' },
    { queued: true, eventId: 'event-1', queuedAt: '100' },
    { queued: true, eventId: 'event-1', queuedAt: -1 },
    { queued: true, eventId: 'event-1', queuedAt: Number.POSITIVE_INFINITY },
  ]) {
    assert.throws(() => createAppState({ pendingScan }), /pendingScan|schema/i);
  }
  assert.equal(resolveInitialScreen({
    hash: '#scan', session: null, profileComplete: false,
    pendingScan: { queued: false, eventId: 'event-1', queuedAt: 100 },
  }), 'signin');
});

test('rejects sensitive strings after trimming and when embedded in otherwise allowed fields', () => {
  const sensitiveValues = [
    '  maya@example.test  ',
    'Contact Maya at maya@example.test tomorrow',
    '  +1 (555) 010-1234 ',
    'Portfolio https://linkedin.com/in/maya',
    ' badge ddx://connect/v1/abcdefghijklmnopqrstuvwxyz123456 ',
    'key=sb_publishable_abcdefghijklmnopqrstuvwxyz123456',
    'session eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.abcdefghijklmnop',
  ];

  for (const displayName of sensitiveValues) {
    assert.throws(
      () => createAppState({ currentUser: { id: 'attendee-1', displayName } }),
      /sensitive|state/i,
    );
  }
});

test('applies field-specific text, error, and URL privacy validation without normal-copy false positives', () => {
  assert.doesNotThrow(() => createAppState({
    session: { authenticated: true, userId: '123e4567-e89b-12d3-a456-123456789012' },
    event: { id: 'event-1', name: 'DDX 2026', startsAt: '2026-09-17T09:00:00-07:00' },
    agenda: [{
      id: 'agenda-1', eventId: 'event-1', title: 'Design Systems 101',
      description: 'Session 2 begins at 10:30.',
    }],
    currentUser: {
      id: 'attendee-1', displayName: 'Ari Chen',
      avatarUrl: 'https://images.example.test/1234567890.png?monkey=banana#crop',
    },
    error: { code: 'NETWORK', title: 'Connection interrupted', message: 'Try again in 30 seconds.' },
  }));

  const sensitivePatches = [
    { error: { code: 'OTP_INVALID', title: 'OTP code 481902 rejected' } },
    { error: { code: 'OTP_INVALID', message: '481902 is the OTP code' } },
    { error: { code: 'UNKNOWN', message: 'Contact maya@example.test for help' } },
    { error: { code: 'UNKNOWN', message: 'Call 555-0100 for help' } },
    { currentUser: { id: 'attendee-1', displayName: 'Maya +1 (555) 010-1234' } },
    { event: { id: 'event-1', name: 'Use token=private-value' } },
    { event: { id: 'event-1', name: 'Leaked access token private-value' } },
    { currentUser: { id: 'attendee-1', displayName: 'Ari', avatarUrl: 'https://user:pass@images.example.test/a.png' } },
    { currentUser: { id: 'attendee-1', displayName: 'Ari', avatarUrl: 'https://images.example.test/a.png?access_token=private' } },
    { currentUser: { id: 'attendee-1', displayName: 'Ari', avatarUrl: 'https://images.example.test/a.png?verification_code=481902' } },
    { currentUser: { id: 'attendee-1', displayName: 'Ari', avatarUrl: 'https://images.example.test/a.png#code=481902' } },
    { currentUser: { id: 'attendee-1', displayName: 'Ari', avatarUrl: 'https://images.example.test/a.png#session=private' } },
    { currentUser: { id: 'attendee-1', displayName: 'Ari', avatarUrl: 'https://linkedin.com/in/ari' } },
    { currentUser: { id: 'attendee-1', displayName: 'Ari', avatarUrl: 'https://images.example.test/contact/ari' } },
  ];
  for (const patch of sensitivePatches) {
    assert.throws(() => createAppState(patch), /sensitive|URL|schema/i);
  }
});

test('requires meaningful IDs and labels and validates every timestamp field consistently', () => {
  const invalid = [
    { session: { authenticated: true, userId: '   ' } },
    { session: { authenticated: false, userId: 'auth-user-1' } },
    { currentUser: { id: '', displayName: 'Ari' } },
    { currentUser: { id: 'attendee-1', displayName: '  ' } },
    { currentUser: { id: 'attendee-1', displayName: 'Ari', company: '   ' } },
    { event: { id: 'event-1', name: 'DDX', startsAt: 'September someday' } },
    { event: { id: 'event-1', name: 'DDX', startsAt: '2026-02-31T10:00:00Z' } },
    { agenda: [{ id: 'agenda-1', eventId: 'event-1', title: 'Talk', endsAt: '2026-09-17 10:00' }] },
    { connections: [{
      connectionId: 'connection-1', eventId: 'event-1', attendeeId: 'attendee-2',
      displayName: 'Maya', connectedAt: 'tomorrow',
    }] },
    { selectedPerson: {
      connectionId: 'connection-1', eventId: 'event-1', attendeeId: 'attendee-2',
      displayName: 'Maya', noteUpdatedAt: '2026-99-99T10:00:00Z',
    } },
    { sponsorContext: {
      sponsorId: 'sponsor-1', eventId: 'event-1', name: '', memberRole: 'collector', count: 1,
    } },
  ];
  for (const patch of invalid) assert.throws(() => createAppState(patch), /schema/i);
});

test('rejects adversarial arrays and objects without invoking accessors', () => {
  let reads = 0;
  const getterArray = [];
  Object.defineProperty(getterArray, '0', { enumerable: true, get() { reads += 1; return 'private'; } });
  Object.defineProperty(getterArray, 'length', { value: 1 });

  const extraArray = ['Maya'];
  extraArray.private = 'hidden';
  const symbolArray = ['Maya'];
  symbolArray[Symbol('private')] = 'hidden';
  const getterObject = { id: 'attendee-1' };
  Object.defineProperty(getterObject, 'displayName', { enumerable: true, get() { reads += 1; return 'Maya'; } });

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
  assert.throws(() => createAppState({ agenda: [{
    id: 'agenda-1', eventId: 'event-1', title: 'Talk', speakerNames: new Array(101),
  }] }), /maximum|array|schema/i);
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
  const state = createAppState({
    session: { authenticated: true, userId: 'auth-user-1' },
  }, {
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
  const state = createAppState({
    session: { authenticated: true, userId: 'auth-user-1' },
  }, {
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
  state = createAppState({
    session: { authenticated: true, userId: 'auth-user-1' },
  }, {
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
    assert.throws(() => createAppState(patch), /serializable|sensitive|state/i);
    assert.throws(() => createAppState().setState(patch), /serializable|sensitive|state/i);
  }
});

test('caller and returned mutations cannot bypass state invariants', () => {
  const initial = { currentUser: { id: 'attendee-current', displayName: 'Before' } };
  const state = authenticatedState(initial);
  initial.currentUser.displayName = 'Mutated caller input';
  assert.equal(state.getState().currentUser.displayName, 'Before');

  const patch = { connections: [{
    connectionId: 'connection-1', eventId: 'event-1', attendeeId: 'attendee-maya',
    displayName: 'Maya Chen',
  }] };
  state.setState(patch);
  patch.connections[0].accessToken = 'injected-after-validation';
  assert.deepEqual(state.getState().connections, [{
    connectionId: 'connection-1', eventId: 'event-1', attendeeId: 'attendee-maya',
    displayName: 'Maya Chen',
  }]);

  const returned = state.getState();
  assert.throws(() => { returned.connections.push({ id: 'connection-2' }); }, TypeError);
  assert.throws(() => { returned.screen = 'admin'; }, TypeError);
  assert.deepEqual(state.getState().connections, [{
    connectionId: 'connection-1', eventId: 'event-1', attendeeId: 'attendee-maya',
    displayName: 'Maya Chen',
  }]);
  assert.equal(state.getState().screen, 'signin');
});
