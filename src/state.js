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
const MAX_STATE_LIST_ITEMS = 2_000;
const MAX_NESTED_LIST_ITEMS = 100;

const SENSITIVE_STRING_PATTERNS = [
  /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i,
  /https?:\/\/(?:[^/\s]+\.)?linkedin\.com(?:\/|\b)/i,
  /ddx:\/\/connect\/v1\/\S+/i,
  /\bsb_(?:secret|publishable)_[a-z0-9_-]+/i,
  /[a-z0-9_-]{8,}\.[a-z0-9_-]{8,}\.[a-z0-9_-]{8,}/i,
  /\b(?:access[_ -]?token|refresh[_ -]?token|qr[_ -]?token|token|api[_ -]?key|secret[_ -]?key|publishable[_ -]?key)\s*[:=]\s*\S+/i,
  /\b(?:access[_ -]?token|refresh[_ -]?token|qr[_ -]?token|api[_ -]?key|secret[_ -]?key|publishable[_ -]?key|ddx[_ -]?token)\b\s+\S+/i,
];
const CONTACT_STRING_PATTERNS = [
  /(?:\+\s*\d|\(\s*\d{2,4}\s*\))[\d\s().-]{6,}\d/,
  /\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/,
  /\b\d{3}[-.\s]\d{4}\b/,
  /\b\d{10,15}\b/,
];
const SENSITIVE_URL_PARAMETER_NAMES = new Set([
  'accesstoken', 'refreshtoken', 'qrtoken', 'token', 'code', 'verificationcode',
  'key', 'apikey', 'publishablekey', 'email', 'phone', 'otp', 'secret',
  'session', 'password', 'credential', 'authorization', 'jwt',
]);
const RFC3339 = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|([+-])(\d{2}):(\d{2}))$/;
const ERROR_CODE_NUMBER = /\b(?:otp|one[- ]?time(?: password| code)?|verification code|code)\b[^\d]{0,12}\d{4,8}\b/i;
const NUMBER_ERROR_CODE = /\b\d{4,8}\b[^\d]{0,12}\b(?:otp|one[- ]?time(?: password| code)?|verification code|code)\b/i;

function fail(label, detail) {
  throw new TypeError(`${label} violates the application state schema: ${detail}`);
}

function inspectString(value, label, {
  allowHttp = false,
  contactText = false,
  errorText = false,
  required = false,
} = {}) {
  if (typeof value !== 'string') fail(label, 'expected a string');
  const inspected = value.trim();
  if (required && inspected.length === 0) fail(label, 'must not be blank');
  if (SENSITIVE_STRING_PATTERNS.some((pattern) => pattern.test(inspected))) {
    fail(label, 'sensitive string values are not allowed');
  }
  if (contactText && CONTACT_STRING_PATTERNS.some((pattern) => pattern.test(inspected))) {
    fail(label, 'phone-like string values are not allowed');
  }
  if (errorText && (ERROR_CODE_NUMBER.test(inspected) || NUMBER_ERROR_CODE.test(inspected))) {
    fail(label, 'OTP and code-number phrases are not allowed');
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

const safeString = stringValue({ contactText: true });
const meaningfulString = stringValue({ contactText: true, required: true });
const identifierString = stringValue({ required: true });
const errorText = stringValue({ contactText: true, errorText: true, required: true });
const timestampString = (value, label) => {
  inspectString(value, label, { required: true });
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
  return value;
};
const safeImageUrl = nullable((value, label) => {
  inspectString(value, label, { allowHttp: true, required: true });
  let parsed;
  try {
    parsed = new URL(value.trim());
  } catch {
    fail(label, 'expected an HTTP(S) image URL or null');
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    fail(label, 'expected a credential-free HTTP(S) image URL');
  }
  if (parsed.hostname === 'linkedin.com' || parsed.hostname.endsWith('.linkedin.com')) {
    fail(label, 'LinkedIn/contact URLs are not allowed');
  }
  if (/\/(?:contact|contacts)(?:\/|$)/i.test(parsed.pathname)) {
    fail(label, 'contact URLs are not allowed');
  }
  for (const [key, parameterValue] of parsed.searchParams) {
    if (isSensitiveUrlParameter(key)
      || [...SENSITIVE_STRING_PATTERNS, ...CONTACT_STRING_PATTERNS]
        .some((pattern) => pattern.test(parameterValue.trim()))) {
      fail(label, 'sensitive URL parameters are not allowed');
    }
  }
  let decodedHash = parsed.hash;
  try {
    decodedHash = decodeURIComponent(parsed.hash);
  } catch {
    // The raw hash is still inspected when percent-decoding is malformed.
  }
  if (hasSensitiveUrlFragment(decodedHash)) {
    fail(label, 'sensitive URL fragments are not allowed');
  }
  return value;
});
const nullableMeaningfulString = nullable(meaningfulString);
const nullableTimestamp = nullable(timestampString);

function queuedAtValue(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    fail(label, 'expected a finite non-negative Task 5 queue timestamp');
  }
  return value;
}

function isSensitiveUrlParameter(name) {
  return SENSITIVE_URL_PARAMETER_NAMES.has(name.replace(/[^a-z0-9]/gi, '').toLowerCase());
}

function hasSensitiveUrlFragment(hash) {
  const fragment = hash.replace(/^#/, '');
  return fragment.split(/[?&]/).some((component) => {
    const rawName = component.split(/[=:]/, 1)[0].split('/').at(-1);
    return rawName ? isSensitiveUrlParameter(rawName) : false;
  });
}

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
  userId: identifierString,
}, ['authenticated', 'userId']));

const attendeeSchema = recordSchema({
  id: identifierString,
  displayName: meaningfulString,
  jobTitle: nullableMeaningfulString,
  company: nullableMeaningfulString,
  avatarUrl: safeImageUrl,
  conversationPrompt: nullableMeaningfulString,
}, ['id', 'displayName']);

const eventSchema = recordSchema({
  id: identifierString,
  slug: identifierString,
  name: meaningfulString,
  startsAt: timestampString,
  endsAt: timestampString,
  timezone: meaningfulString,
  venue: nullableMeaningfulString,
  city: nullableMeaningfulString,
  status: identifierString,
}, ['id', 'name']);

const agendaItemSchema = recordSchema({
  id: identifierString,
  eventId: identifierString,
  title: meaningfulString,
  description: nullableMeaningfulString,
  startsAt: timestampString,
  endsAt: timestampString,
  location: nullableMeaningfulString,
  track: nullableMeaningfulString,
  speakerNames: arrayOf(meaningfulString),
}, ['id', 'eventId', 'title']);

const connectionSchema = recordSchema({
  connectionId: identifierString,
  eventId: identifierString,
  connectedAt: timestampString,
  attendeeId: identifierString,
  displayName: meaningfulString,
  jobTitle: nullableMeaningfulString,
  company: nullableMeaningfulString,
  avatarUrl: safeImageUrl,
  conversationPrompt: nullableMeaningfulString,
  noteId: nullable(identifierString),
  note: safeString,
  tags: arrayOf(meaningfulString),
  noteUpdatedAt: nullableTimestamp,
}, ['connectionId', 'eventId', 'attendeeId', 'displayName']);

const pendingScanSchema = nullable(recordSchema({
  queued: trueValue,
  eventId: identifierString,
  queuedAt: queuedAtValue,
}, ['queued', 'eventId', 'queuedAt']));

const sponsorContextSchema = nullable(recordSchema({
  sponsorId: identifierString,
  eventId: identifierString,
  name: meaningfulString,
  memberRole: meaningfulString,
  count: countValue,
}, ['sponsorId', 'eventId', 'name', 'memberRole', 'count']));

const errorSchema = nullable(recordSchema({
  code: identifierString,
  title: errorText,
  message: errorText,
  retryable: booleanValue,
}, ['code']));

const STATE_SCHEMA = Object.freeze({
  screen: enumValue(SCREEN_SET, 'screen'),
  session: sessionSchema,
  currentUser: nullable(attendeeSchema),
  event: nullable(eventSchema),
  agenda: arrayOf(agendaItemSchema, MAX_STATE_LIST_ITEMS),
  connections: arrayOf(connectionSchema, MAX_STATE_LIST_ITEMS),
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
