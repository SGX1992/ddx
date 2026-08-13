export const SCREEN_IDS = Object.freeze([
  'qrteaser', 'signin', 'sent', 'notfound', 'onboard',
  'home', 'event', 'agenda', 'list', 'settings',
  'camperm', 'scan', 'connecting', 'connected', 'detail', 'sponsor',
  'camdenied', 'qrerror', 'autherror', 'networkerror',
]);

const SCREEN_SET = new Set(SCREEN_IDS);
const PUBLIC_HASH_SCREENS = new Set(['signin', 'sent', 'notfound', 'autherror']);
const PUBLIC_ROUTE_SCREENS = new Set(['qrteaser', ...PUBLIC_HASH_SCREENS]);
const AUTHENTICATED_HASH_SCREENS = new Set([
  'home', 'event', 'agenda', 'list', 'settings', 'camperm', 'scan',
]);
const HASH_SAFE_SCREENS = new Set([
  ...PUBLIC_ROUTE_SCREENS,
  'onboard',
  ...AUTHENTICATED_HASH_SCREENS,
]);
const CAMERA_DECISIONS = new Set(['prompt', 'granted', 'denied']);
const SYNC_STATES = new Set(['idle', 'loading', 'synced', 'pending', 'error']);
const STATE_KEYS = new Set([
  'screen', 'session', 'currentUser', 'event', 'agenda', 'connections',
  'selectedPerson', 'cameraDecision', 'pendingScan', 'syncState',
  'sponsorContext', 'loading', 'error',
]);

const FORBIDDEN_KEYS = new Set([
  'accesstoken', 'refreshtoken', 'providertoken', 'providerrefreshtoken',
  'token', 'webtoken', 'jwt', 'otp', 'onetimepassword', 'verificationcode',
  'qrtoken', 'qrpayload', 'payload',
  'email', 'emailaddress', 'phone', 'phonenumber', 'linkedin', 'linkedinurl',
  'contact', 'contacts', 'contactdetail', 'contactdetails', 'address',
  'client', 'supabase', 'supabaseclient',
  'element', 'htmlelement', 'node', 'nodetype', 'document', 'window',
  'stream', 'camerastream', 'mediastream', 'srcobject', 'tracks',
  'prototype', 'constructor', 'proto',
]);

function normalizedKey(key) {
  return key.replace(/[^a-z0-9]/gi, '').toLowerCase();
}

function assertSafeKey(key) {
  const normalized = normalizedKey(key);
  if (FORBIDDEN_KEYS.has(normalized)
    || normalized.endsWith('accesstoken')
    || normalized.endsWith('refreshtoken')
    || normalized.endsWith('qrtoken')) {
    throw new TypeError(`Sensitive state field is not allowed: ${key}`);
  }
}

function assertSafeString(value) {
  if (/^ddx:\/\/connect\/v1\//i.test(value)
    || /^sb_(?:secret|publishable)_/i.test(value)
    || /^https?:\/\/[^\s/]*linkedin\.com\//i.test(value)
    || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
    || /^[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/.test(value)) {
    throw new TypeError('Sensitive string values are not allowed in application state');
  }
}

function cloneSerializable(value, ancestors = new Set()) {
  if (value === null) return null;

  const type = typeof value;
  if (type === 'string') {
    assertSafeString(value);
    return value;
  }
  if (type === 'boolean') return value;
  if (type === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('State values must be JSON-serializable');
    return value;
  }
  if (type !== 'object') throw new TypeError('State values must be JSON-serializable');
  if (ancestors.has(value)) throw new TypeError('State values must be acyclic and JSON-serializable');

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      const copy = [];
      for (let index = 0; index < value.length; index += 1) {
        if (!Object.hasOwn(value, index)) {
          throw new TypeError('Sparse arrays are not allowed in application state');
        }
        copy.push(cloneSerializable(value[index], ancestors));
      }
      return copy;
    }

    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError('State values must contain only plain serializable objects');
    }
    if (Object.getOwnPropertySymbols(value).length > 0) {
      throw new TypeError('Symbol state fields are not JSON-serializable');
    }

    const copy = {};
    for (const key of Object.getOwnPropertyNames(value)) {
      assertSafeKey(key);
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !Object.hasOwn(descriptor, 'value')) {
        throw new TypeError('State accessors are not serializable');
      }
      copy[key] = cloneSerializable(descriptor.value, ancestors);
    }
    return copy;
  } finally {
    ancestors.delete(value);
  }
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) deepFreeze(value[key]);
  return value;
}

function assertNullableObject(value, field) {
  if (value !== null && (typeof value !== 'object' || Array.isArray(value))) {
    throw new TypeError(`${field} must be a serializable object or null`);
  }
}

function validateState(state) {
  if (!SCREEN_SET.has(state.screen)) throw new TypeError(`Unknown screen: ${state.screen}`);
  if (!CAMERA_DECISIONS.has(state.cameraDecision)) {
    throw new TypeError(`Unknown camera decision: ${state.cameraDecision}`);
  }
  if (!SYNC_STATES.has(state.syncState)) throw new TypeError(`Unknown sync state: ${state.syncState}`);
  if (typeof state.loading !== 'boolean') throw new TypeError('loading must be a boolean');
  if (!Array.isArray(state.agenda)) throw new TypeError('agenda must be an array');
  if (!Array.isArray(state.connections)) throw new TypeError('connections must be an array');
  for (const field of ['session', 'currentUser', 'event', 'selectedPerson', 'pendingScan', 'sponsorContext', 'error']) {
    assertNullableObject(state[field], field);
  }
}

function sanitizeScreen(screen, { session, pendingScan }) {
  if (!SCREEN_SET.has(screen)) throw new TypeError(`Unknown screen: ${screen}`);
  if (!session && (!PUBLIC_ROUTE_SCREENS.has(screen) || (screen === 'qrteaser' && !pendingScan))) {
    return 'signin';
  }
  return screen;
}

function copyPatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)
    || (Object.getPrototypeOf(patch) !== Object.prototype && Object.getPrototypeOf(patch) !== null)) {
    throw new TypeError('State patch must be a plain object');
  }
  for (const key of Object.getOwnPropertyNames(patch)) {
    if (!STATE_KEYS.has(key)) throw new TypeError(`Unknown state field: ${key}`);
  }
  return cloneSerializable(patch);
}

function signedOutState() {
  return {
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
  };
}

function updateHash(screen) {
  if (!HASH_SAFE_SCREENS.has(screen) || !globalThis.location) return;
  const nextHash = `#${screen}`;
  if (globalThis.location.hash !== nextHash) globalThis.location.hash = nextHash;
}

function screenFromHash(hash) {
  if (typeof hash !== 'string' || !hash.startsWith('#')) return null;
  const screen = hash.slice(1);
  return SCREEN_SET.has(screen) ? screen : null;
}

export function resolveInitialScreen({ hash, session, profileComplete, pendingScan }) {
  const requested = screenFromHash(hash);
  if (!session) {
    if (pendingScan) return 'qrteaser';
    return requested && PUBLIC_HASH_SCREENS.has(requested) ? requested : 'signin';
  }
  if (pendingScan) return 'connecting';
  if (!profileComplete) return 'onboard';
  return requested && AUTHENTICATED_HASH_SCREENS.has(requested) ? requested : 'home';
}

export function createAppState(initial = {}) {
  const initialPatch = copyPatch(initial);
  const initialState = { ...signedOutState(), ...initialPatch };
  initialState.screen = sanitizeScreen(initialState.screen, initialState);
  validateState(initialState);

  let state = deepFreeze(initialState);
  const subscribers = new Set();

  function getState() {
    return state;
  }

  function setState(patch) {
    const safePatch = copyPatch(patch);
    const previous = state;
    const signingOut = Object.hasOwn(safePatch, 'session')
      && safePatch.session === null
      && previous.session !== null;
    const next = signingOut ? signedOutState() : { ...previous, ...safePatch };
    const requestedScreen = next.screen;
    next.screen = sanitizeScreen(next.screen, next);
    validateState(next);
    state = deepFreeze(next);
    if (signingOut || requestedScreen !== next.screen) updateHash(next.screen);
    for (const subscriber of [...subscribers]) subscriber(state, previous);
    return state;
  }

  function subscribe(callback) {
    if (typeof callback !== 'function') throw new TypeError('Subscription callback must be a function');
    subscribers.add(callback);
    return () => subscribers.delete(callback);
  }

  function route(screen) {
    if (!SCREEN_SET.has(screen)) throw new TypeError(`Unknown screen: ${screen}`);
    const destination = sanitizeScreen(screen, state);
    setState({ screen: destination });
    updateHash(destination);
    return destination;
  }

  return Object.freeze({ getState, setState, subscribe, route });
}
