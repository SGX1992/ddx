import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SCREEN_IDS,
  createAppState,
  resolveInitialScreen,
} from '../src/state.js';

const SCREEN_INVENTORY = [
  'qrteaser', 'signin', 'sent', 'notfound', 'onboard',
  'home', 'event', 'agenda', 'list', 'settings',
  'camperm', 'scan', 'connecting', 'connected', 'detail', 'sponsor',
  'camdenied', 'qrerror', 'autherror', 'networkerror',
];

const STATE_KEYS = [
  'agenda', 'cameraDecision', 'connections', 'currentUser', 'error', 'event',
  'loading', 'pendingScan', 'screen', 'selectedPerson', 'session',
  'sponsorContext', 'syncState',
];

function authenticatedState(initial = {}) {
  return createAppState({
    session: { authenticated: true },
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
  const pendingScan = { queued: true };

  assert.equal(resolveInitialScreen({ hash: '#qrteaser', session: null, profileComplete: false, pendingScan: null }), 'signin');
  assert.equal(resolveInitialScreen({ hash: '#connected', session: null, profileComplete: false, pendingScan }), 'qrteaser');
  assert.equal(resolveInitialScreen({ hash: '#sent', session: {}, profileComplete: false, pendingScan }), 'connecting');

  const state = createAppState({ pendingScan });
  state.route('qrteaser');
  state.route('signin');
  state.route('sent');
  state.setState({ session: { authenticated: true } });
  state.route('connecting');

  assert.equal(state.getState().screen, 'connecting');
  assert.deepEqual(state.getState().pendingScan, { queued: true });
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
  const person = { id: 'attendee-maya', displayName: 'Maya Chen' };
  const state = authenticatedState({ pendingScan: { queued: true } });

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

  state.setState({ pendingScan: { queued: true }, syncState: 'pending', error: { code: 'NETWORK', retryable: true } });
  state.route('networkerror');
  assert.equal(state.getState().screen, 'networkerror');
  assert.equal(state.getState().syncState, 'pending');
});

test('models sponsor mode and clears authenticated data on sign-out', () => {
  const state = authenticatedState({
    connections: [{ id: 'connection-1', displayName: 'Maya Chen' }],
    event: { id: 'event-1', name: 'DDX San Diego' },
    sponsorContext: { sponsorId: 'sponsor-1', name: 'Synthetic Sponsor', count: 12 },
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
  assert.throws(() => state.setState({ unknown: true }), /state field/i);
  assert.throws(() => state.subscribe(null), /callback/i);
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

  const patch = { connections: [{ id: 'connection-1', displayName: 'Maya Chen' }] };
  state.setState(patch);
  patch.connections[0].accessToken = 'injected-after-validation';
  assert.deepEqual(state.getState().connections, [{ id: 'connection-1', displayName: 'Maya Chen' }]);

  const returned = state.getState();
  assert.throws(() => { returned.connections.push({ id: 'connection-2' }); }, TypeError);
  assert.throws(() => { returned.screen = 'admin'; }, TypeError);
  assert.deepEqual(state.getState().connections, [{ id: 'connection-1', displayName: 'Maya Chen' }]);
  assert.equal(state.getState().screen, 'signin');
});
