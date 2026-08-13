export const SCREEN_IDS = Object.freeze([
  'signin', 'sent', 'notfound', 'qrteaser', 'connecting',
  'autherror', 'networkerror', 'qrerror', 'camdenied', 'onboard',
  'camperm', 'home', 'agenda', 'event', 'scan',
  'connected', 'sponsor', 'list', 'detail', 'settings',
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

const SENSITIVE_STRING_PATTERNS = [
  /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i,
  /(?:\+\s*\d|\(\s*\d{2,4}\s*\))[\d\s().-]{6,}\d/,
  /\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/,
  /https?:\/\/(?:[^/\s]+\.)?linkedin\.com(?:\/|\b)/i,
  /ddx:\/\/connect\/v1\/\S+/i,
  /\bsb_(?:secret|publishable)_[a-z0-9_-]+/i,
  /[a-z0-9_-]{8,}\.[a-z0-9_-]{8,}\.[a-z0-9_-]{8,}/i,
];

function fail(label, detail) {
  throw new TypeError(`${label} violates the application state schema: ${detail}`);
}

function inspectString(value, label, { allowHttp = false } = {}) {
  if (typeof value !== 'string') fail(label, 'expected a string');
  const inspected = value.trim();
  if (SENSITIVE_STRING_PATTERNS.some((pattern) => pattern.test(inspected))) {
    fail(label, 'sensitive string values are not allowed');
  }
  if (!allowHttp && /https?:\/\/\S+/i.test(inspected)) {
    fail(label, 'HTTP contact URLs are not allowed');
  }
  return value;
}

function stringValue(options) {
  return (value, label) => inspectString(value, label, options);
}

function nullable(validator) {
  return (value, label, ancestors) => (
    value === null ? null : validator(value, label, ancestors)
  );
}

function booleanValue(value, label) {
  if (typeof value !== 'boolean') fail(label, 'expected a boolean');
  return value;
}

function trueValue(value, label) {
  if (value !== true) fail(label, 'expected true');
  return true;
}

function countValue(value, label) {
  if (!Number.isSafeInteger(value) || value < 0) fail(label, 'expected a non-negative integer');
  return value;
}

function enumValue(values, name) {
  return (value, label) => {
    if (!values.has(value)) fail(label, `expected a known ${name}`);
    return value;
  };
}

const safeString = stringValue();
const safeImageUrl = nullable((value, label) => {
  inspectString(value, label, { allowHttp: true });
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    fail(label, 'expected an HTTP(S) image URL or null');
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    fail(label, 'expected a credential-free HTTP(S) image URL');
  }
  return value;
});
const nullableString = nullable(safeString);

function ownDataDescriptors(value, label, expectedPrototype) {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== expectedPrototype) {
    fail(label, expectedPrototype === Array.prototype ? 'expected an array' : 'expected a plain object');
  }
  if (Object.getOwnPropertySymbols(value).length > 0) fail(label, 'symbol properties are not allowed');
  const descriptors = Object.getOwnPropertyDescriptors(value);
  for (const [key, descriptor] of Object.entries(descriptors)) {
    if (!Object.hasOwn(descriptor, 'value')) fail(`${label}.${key}`, 'accessors are not allowed');
  }
  return descriptors;
}

function withAncestor(value, label, ancestors, read) {
  if (ancestors.has(value)) fail(label, 'cyclic values are not allowed');
  ancestors.add(value);
  try {
    return read();
  } finally {
    ancestors.delete(value);
  }
}

function recordSchema(fields, required = []) {
  const allowed = new Set(Object.keys(fields));
  return (value, label, ancestors = new Set()) => {
    const descriptors = ownDataDescriptors(value, label, Object.prototype);
    for (const key of Object.keys(descriptors)) {
      if (!allowed.has(key)) fail(`${label}.${key}`, 'field is not allowed');
      if (!descriptors[key].enumerable) fail(`${label}.${key}`, 'non-enumerable fields are not allowed');
    }
    for (const key of required) {
      if (!Object.hasOwn(descriptors, key)) fail(label, `missing required field ${key}`);
    }
    return withAncestor(value, label, ancestors, () => {
      const copy = {};
      for (const [key, descriptor] of Object.entries(descriptors)) {
        copy[key] = fields[key](descriptor.value, `${label}.${key}`, ancestors);
      }
      return copy;
    });
  };
}

function arrayOf(itemSchema) {
  return (value, label, ancestors = new Set()) => {
    const descriptors = ownDataDescriptors(value, label, Array.prototype);
    const length = descriptors.length?.value;
    if (!Number.isSafeInteger(length) || length < 0) fail(label, 'invalid array length');
    const expectedKeys = new Set(['length']);
    for (let index = 0; index < length; index += 1) expectedKeys.add(String(index));
    for (const [key, descriptor] of Object.entries(descriptors)) {
      if (!expectedKeys.has(key)) fail(`${label}.${key}`, 'extra array properties are not allowed');
      if (key !== 'length' && !descriptor.enumerable) fail(`${label}.${key}`, 'array items must be enumerable');
    }
    if (Object.keys(descriptors).length !== length + 1) fail(label, 'array must be dense');
    return withAncestor(value, label, ancestors, () => {
      const copy = [];
      for (let index = 0; index < length; index += 1) {
        const descriptor = descriptors[String(index)];
        if (!descriptor) fail(label, 'array must be dense');
        copy.push(itemSchema(descriptor.value, `${label}[${index}]`, ancestors));
      }
      return copy;
    });
  };
}

const sessionSchema = nullable(recordSchema({
  authenticated: trueValue,
  userId: safeString,
}, ['authenticated', 'userId']));

const attendeeSchema = recordSchema({
  id: safeString,
  displayName: safeString,
  jobTitle: nullableString,
  company: nullableString,
  avatarUrl: safeImageUrl,
  conversationPrompt: nullableString,
}, ['id', 'displayName']);

const eventSchema = recordSchema({
  id: safeString,
  slug: safeString,
  name: safeString,
  startsAt: safeString,
  endsAt: safeString,
  timezone: safeString,
  venue: nullableString,
  city: nullableString,
  status: safeString,
}, ['id', 'name']);

const agendaItemSchema = recordSchema({
  id: safeString,
  eventId: safeString,
  title: safeString,
  description: nullableString,
  startsAt: safeString,
  endsAt: safeString,
  location: nullableString,
  track: nullableString,
  speakerNames: arrayOf(safeString),
}, ['id', 'eventId', 'title']);

const connectionSchema = recordSchema({
  connectionId: safeString,
  eventId: safeString,
  connectedAt: safeString,
  attendeeId: safeString,
  displayName: safeString,
  jobTitle: nullableString,
  company: nullableString,
  avatarUrl: safeImageUrl,
  conversationPrompt: nullableString,
  noteId: nullableString,
  note: safeString,
  tags: arrayOf(safeString),
  noteUpdatedAt: nullableString,
}, ['connectionId', 'eventId', 'attendeeId', 'displayName']);

const pendingScanSchema = nullable(recordSchema({
  queued: booleanValue,
  eventId: safeString,
  queuedAt: safeString,
}, ['queued']));

const sponsorContextSchema = nullable(recordSchema({
  sponsorId: safeString,
  eventId: safeString,
  name: safeString,
  memberRole: safeString,
  count: countValue,
}, ['sponsorId', 'eventId', 'name', 'memberRole', 'count']));

const errorSchema = nullable(recordSchema({
  code: safeString,
  title: safeString,
  message: safeString,
  retryable: booleanValue,
}, ['code']));

const STATE_SCHEMA = Object.freeze({
  screen: enumValue(SCREEN_SET, 'screen'),
  session: sessionSchema,
  currentUser: nullable(attendeeSchema),
  event: nullable(eventSchema),
  agenda: arrayOf(agendaItemSchema),
  connections: arrayOf(connectionSchema),
  selectedPerson: nullable(connectionSchema),
  cameraDecision: enumValue(CAMERA_DECISIONS, 'camera decision'),
  pendingScan: pendingScanSchema,
  syncState: enumValue(SYNC_STATES, 'sync state'),
  sponsorContext: sponsorContextSchema,
  loading: booleanValue,
  error: errorSchema,
});

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) deepFreeze(value[key]);
  return value;
}

function sanitizeScreen(screen, { session, pendingScan }) {
  if (!SCREEN_SET.has(screen)) fail('state.screen', 'expected a known screen');
  if (!session && (!PUBLIC_ROUTE_SCREENS.has(screen) || (screen === 'qrteaser' && !pendingScan))) {
    return 'signin';
  }
  return screen;
}

function copyPatch(patch) {
  const descriptors = ownDataDescriptors(patch, 'state patch', Object.prototype);
  const copy = {};
  for (const [key, descriptor] of Object.entries(descriptors)) {
    if (!Object.hasOwn(STATE_SCHEMA, key)) fail(`state.${key}`, 'field is not allowed');
    if (!descriptor.enumerable) fail(`state.${key}`, 'non-enumerable fields are not allowed');
    copy[key] = STATE_SCHEMA[key](descriptor.value, `state.${key}`, new Set());
  }
  return copy;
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

function defaultWriteHash(hash) {
  const location = globalThis.location;
  if (location && location.hash !== hash) location.hash = hash;
}

function updateHash(screen, writeHash) {
  if (!HASH_SAFE_SCREENS.has(screen)) return;
  try {
    writeHash(`#${screen}`);
  } catch {
    // Routing state remains authoritative when browser history is unavailable.
  }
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

export function createAppState(initial = {}, { writeHash = defaultWriteHash } = {}) {
  if (typeof writeHash !== 'function') throw new TypeError('writeHash must be a function');
  const initialPatch = copyPatch(initial);
  const initialState = { ...signedOutState(), ...initialPatch };
  initialState.screen = sanitizeScreen(initialState.screen, initialState);

  let state = deepFreeze(initialState);
  const subscribers = new Set();
  const transitions = [];
  let notifying = false;

  function getState() {
    return state;
  }

  function notifyCommitted(next, previous) {
    transitions.push({ next, previous, subscribers: [...subscribers] });
    if (notifying) return;
    notifying = true;
    let firstError = null;
    try {
      while (transitions.length > 0) {
        const transition = transitions.shift();
        for (const subscriber of transition.subscribers) {
          try {
            subscriber(transition.next, transition.previous);
          } catch (error) {
            firstError ??= error;
          }
        }
      }
    } finally {
      notifying = false;
    }
    if (firstError) throw firstError;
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
    state = deepFreeze(next);
    if (signingOut || Object.hasOwn(safePatch, 'screen') || requestedScreen !== next.screen) {
      updateHash(next.screen, writeHash);
    }
    notifyCommitted(state, previous);
    return state;
  }

  function subscribe(callback) {
    if (typeof callback !== 'function') throw new TypeError('Subscription callback must be a function');
    subscribers.add(callback);
    return () => subscribers.delete(callback);
  }

  function route(screen) {
    if (!SCREEN_SET.has(screen)) fail('state.screen', 'expected a known screen');
    const destination = sanitizeScreen(screen, state);
    setState({ screen: destination });
    return destination;
  }

  return Object.freeze({ getState, setState, subscribe, route });
}
