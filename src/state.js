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
const EVENT_STATUSES = new Set(['draft', 'active', 'completed', 'cancelled']);
const AGENDA_STATUSES = new Set(['upcoming', 'live', 'past']);
const CONNECTION_STATUSES = new Set(['synced', 'pending', 'error']);
const SPONSOR_ROLES = new Set(['collector', 'manager']);
const ERROR_CODES = new Set([
  'CONFIG_MISSING', 'OTP_INVALID', 'OTP_EXPIRED', 'SESSION_EXPIRED', 'NETWORK',
  'CAMERA_DENIED', 'FORBIDDEN', 'UNKNOWN', 'INVALID_QR', 'INVALID_QR_RESPONSE',
  'duplicate', 'invalid', 'self',
]);
const MAX_STATE_LIST_ITEMS = 2_000;
const MAX_NESTED_LIST_ITEMS = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RFC3339 = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|([+-])(\d{2}):(\d{2}))$/;

function fail(label, detail) {
  throw new TypeError(`${label} violates the application state schema: ${detail}`);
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
    if (typeof value !== 'string') fail(label, `expected a known ${name}`);
    const canonical = value.trim();
    if (!values.has(canonical)) fail(label, `expected a known ${name}`);
    return canonical;
  };
}

function uuidValue(value, label) {
  if (typeof value !== 'string') fail(label, 'expected a canonical UUID');
  const canonical = value.trim().toLowerCase();
  if (!UUID.test(canonical)) fail(label, 'expected a canonical UUID');
  return canonical;
}

const timestampString = (value, label) => {
  if (typeof value !== 'string') fail(label, 'expected an RFC3339 timestamp');
  const inspected = value.trim();
  const match = inspected.match(RFC3339);
  if (!match || !Number.isFinite(Date.parse(inspected))) {
    fail(label, 'expected an RFC3339 timestamp');
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const offsetHour = match[10] === undefined ? 0 : Number(match[10]);
  const offsetMinute = match[11] === undefined ? 0 : Number(match[11]);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth[month - 1]
    || hour > 23 || minute > 59 || second > 59 || offsetHour > 23 || offsetMinute > 59) {
    fail(label, 'expected a real RFC3339 calendar timestamp');
  }
  return new Date(inspected).toISOString();
};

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

function arrayOf(itemSchema, maximum = MAX_NESTED_LIST_ITEMS) {
  return (value, label, ancestors = new Set()) => {
    if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Array.prototype) {
      fail(label, 'expected an array');
    }
    if (Object.getOwnPropertySymbols(value).length > 0) fail(label, 'symbol properties are not allowed');
    const lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
    if (!lengthDescriptor || !Object.hasOwn(lengthDescriptor, 'value')) {
      fail(label, 'array length must be a data property');
    }
    const length = lengthDescriptor.value;
    if (!Number.isSafeInteger(length) || length < 0) fail(label, 'invalid array length');
    if (length > maximum) fail(label, `array exceeds maximum length ${maximum}`);
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const descriptorKeys = Object.keys(descriptors);
    if (descriptorKeys.length !== length + 1) fail(label, 'array must be dense');
    for (const [key, descriptor] of Object.entries(descriptors)) {
      if (!Object.hasOwn(descriptor, 'value')) fail(`${label}.${key}`, 'accessors are not allowed');
      if (key !== 'length' && (!/^(?:0|[1-9]\d*)$/.test(key) || Number(key) >= length)) {
        fail(`${label}.${key}`, 'extra array properties are not allowed');
      }
      if (key !== 'length' && !descriptor.enumerable) fail(`${label}.${key}`, 'array items must be enumerable');
    }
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
  userId: uuidValue,
}, ['authenticated', 'userId']));

const currentUserSchema = recordSchema({
  id: uuidValue,
  profileComplete: booleanValue,
}, ['id', 'profileComplete']);

const eventSchema = recordSchema({
  id: uuidValue,
  status: enumValue(EVENT_STATUSES, 'event status'),
  startsAt: timestampString,
  endsAt: timestampString,
}, ['id', 'status', 'startsAt', 'endsAt']);

const agendaItemSchema = recordSchema({
  id: uuidValue,
  eventId: uuidValue,
  startsAt: timestampString,
  endsAt: timestampString,
  status: enumValue(AGENDA_STATUSES, 'agenda status'),
  saved: booleanValue,
}, ['id', 'eventId', 'startsAt', 'endsAt', 'status', 'saved']);

const connectionSchema = recordSchema({
  connectionId: uuidValue,
  eventId: uuidValue,
  connectedAt: timestampString,
  attendeeId: uuidValue,
  status: enumValue(CONNECTION_STATUSES, 'connection status'),
  hasNote: booleanValue,
}, ['connectionId', 'eventId', 'connectedAt', 'attendeeId', 'status', 'hasNote']);

const selectedPersonSchema = recordSchema({
  connectionId: uuidValue,
  eventId: uuidValue,
  attendeeId: uuidValue,
}, ['connectionId', 'eventId', 'attendeeId']);

const pendingScanSchema = nullable(recordSchema({
  queued: trueValue,
  eventId: uuidValue,
  queuedAt: countValue,
}, ['queued', 'eventId', 'queuedAt']));

const sponsorContextSchema = nullable(recordSchema({
  sponsorId: uuidValue,
  eventId: uuidValue,
  memberId: uuidValue,
  memberRole: enumValue(SPONSOR_ROLES, 'sponsor member role'),
  count: countValue,
}, ['sponsorId', 'eventId', 'memberId', 'memberRole', 'count']));

const errorSchema = nullable(recordSchema({
  code: enumValue(ERROR_CODES, 'error code'),
  retryable: booleanValue,
}, ['code', 'retryable']));

const STATE_SCHEMA = Object.freeze({
  screen: enumValue(SCREEN_SET, 'screen'),
  session: sessionSchema,
  currentUser: nullable(currentUserSchema),
  event: nullable(eventSchema),
  agenda: arrayOf(agendaItemSchema, MAX_STATE_LIST_ITEMS),
  connections: arrayOf(connectionSchema, MAX_STATE_LIST_ITEMS),
  selectedPerson: nullable(selectedPersonSchema),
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
  const hasPendingScan = pendingScan?.queued === true;
  if (!session) {
    if (hasPendingScan) return 'qrteaser';
    return requested && PUBLIC_HASH_SCREENS.has(requested) ? requested : 'signin';
  }
  if (hasPendingScan) return 'connecting';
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
  let commitDepth = 0;

  function getState() {
    return state;
  }

  function drainTransitions() {
    if (notifying || commitDepth > 0) return;
    notifying = true;
    let didThrow = false;
    let firstThrown;
    try {
      while (transitions.length > 0) {
        const transition = transitions.shift();
        for (const subscriber of transition.subscribers) {
          try {
            subscriber(transition.next, transition.previous);
          } catch (error) {
            if (!didThrow) {
              didThrow = true;
              firstThrown = error;
            }
          }
        }
      }
    } finally {
      notifying = false;
    }
    if (didThrow) throw firstThrown;
  }

  function setState(patch) {
    const safePatch = copyPatch(patch);
    const previous = state;
    const signingOut = Object.hasOwn(safePatch, 'session')
      && safePatch.session === null
      && previous.session !== null;
    let committed;
    commitDepth += 1;
    try {
      const next = signingOut ? signedOutState() : { ...previous, ...safePatch };
      const requestedScreen = next.screen;
      next.screen = sanitizeScreen(next.screen, next);
      committed = deepFreeze(next);
      state = committed;
      transitions.push({
        next: committed,
        previous,
        subscribers: [...subscribers],
      });
      if (signingOut || Object.hasOwn(safePatch, 'screen') || requestedScreen !== next.screen) {
        updateHash(next.screen, writeHash);
      }
    } finally {
      commitDepth -= 1;
    }
    drainTransitions();
    return committed;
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
