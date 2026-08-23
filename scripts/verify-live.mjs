import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

import { createClient } from '@supabase/supabase-js';

import { createAuthService } from '../src/auth.js';
import { createDataService } from '../src/data.js';
import { connectQr } from '../src/qr.js';
import { createSupabaseClient } from '../src/supabase-client.js';

const MAYA_SYNTHETIC_QR = 'ddx://connect/v1/Y4n8Kp2vQ7mR5xT9cL3dW6sF1hJ8zB4uN0aE7gC2';
const MAYA_ATTENDEE_ID = 'a7700000-0000-4000-8000-000000000001';
const NOTE_TAG = 'ddx-live-verifier';
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_CONNECTIONS = 2_000;
const MAX_NESTED_ITEMS = 100;
const MAX_RECORD_KEYS = 100;
const MAX_JSON_DEPTH = 8;
const RFC3339 = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|([+-])(\d{2}):(\d{2}))$/;
const REQUIRED_ENV = [
  'DDX_TEST_EMAIL',
  'DDX_TEST_OTP',
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY',
];
const AUTH_USER_REQUIRED_KEYS = [
  'app_metadata', 'aud', 'created_at', 'email', 'id', 'user_metadata',
];
const AUTH_USER_ALLOWED_KEYS = [
  ...AUTH_USER_REQUIRED_KEYS,
  'action_link', 'banned_until', 'confirmation_sent_at', 'confirmed_at',
  'deleted_at', 'email_change_sent_at', 'email_confirmed_at', 'factors',
  'identities', 'invited_at', 'is_anonymous', 'is_sso_user', 'last_sign_in_at',
  'new_email', 'new_phone', 'phone', 'phone_confirmed_at', 'recovery_sent_at',
  'role', 'updated_at',
];
const AUTH_USER_OPTIONAL_STRING_KEYS = [
  'action_link', 'new_email', 'new_phone', 'phone', 'role',
];
const AUTH_USER_OPTIONAL_TIMESTAMP_KEYS = [
  'banned_until', 'confirmation_sent_at', 'confirmed_at', 'deleted_at',
  'email_change_sent_at', 'email_confirmed_at', 'invited_at', 'last_sign_in_at',
  'phone_confirmed_at', 'recovery_sent_at', 'updated_at',
];
const AUTH_IDENTITY_REQUIRED_KEYS = [
  'id', 'identity_id', 'provider', 'user_id',
];
const AUTH_IDENTITY_ALLOWED_KEYS = [
  ...AUTH_IDENTITY_REQUIRED_KEYS,
  'created_at', 'email', 'identity_data', 'last_sign_in_at', 'updated_at',
];
const AUTH_FACTOR_REQUIRED_KEYS = [
  'created_at', 'factor_type', 'id', 'status', 'updated_at',
];
const AUTH_FACTOR_ALLOWED_KEYS = [
  ...AUTH_FACTOR_REQUIRED_KEYS, 'friendly_name', 'last_challenged_at',
];
const EVENT_KEYS = [
  'city', 'endsAt', 'id', 'name', 'slug', 'startsAt', 'status', 'timezone', 'venue',
];
const ATTENDEE_KEYS = [
  'avatarUrl', 'company', 'conversationPrompt', 'displayName', 'firstName', 'id',
  'jobTitle', 'lastName', 'linkedinUrl', 'location', 'phone', 'profileTags',
];
const REGISTRATION_KEYS = [
  'attendeeType', 'badgeNumber', 'checkedInAt', 'id', 'qrToken',
];
const CONNECTION_KEYS = [
  'attendeeId', 'avatarUrl', 'company', 'connectedAt', 'connectionId',
  'conversationPrompt', 'displayName', 'email', 'eventId', 'firstName', 'jobTitle',
  'lastName', 'linkedinUrl', 'location', 'note', 'noteId', 'noteUpdatedAt', 'phone',
  'profileTags', 'tags',
];
const CONNECTION_NULLABLE_STRING_KEYS = [
  'avatarUrl', 'company', 'conversationPrompt', 'email', 'firstName', 'jobTitle',
  'lastName', 'linkedinUrl', 'location', 'noteUpdatedAt', 'phone',
];

function dataRecord(value, {
  allowed = null,
  maximum = MAX_RECORD_KEYS,
  required = [],
} = {}) {
  if (value === null || typeof value !== 'object'
    || Object.getPrototypeOf(value) !== Object.prototype) {
    return null;
  }

  const keys = Reflect.ownKeys(value);
  if (keys.length > maximum || keys.some((key) => typeof key !== 'string')) return null;
  if (allowed && keys.some((key) => !allowed.includes(key))) return null;
  if (required.some((key) => !keys.includes(key))) return null;

  const snapshot = Object.create(null);
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) return null;
    Object.defineProperty(snapshot, key, {
      configurable: false,
      enumerable: true,
      value: descriptor.value,
      writable: false,
    });
  }
  return snapshot;
}

function exactDataRecord(value, keys) {
  return dataRecord(value, { allowed: keys, maximum: keys.length, required: keys });
}

function allowedDataRecord(value, required, allowed) {
  return dataRecord(value, { allowed, maximum: allowed.length, required });
}

function dataArray(value, maximum = MAX_NESTED_ITEMS) {
  if (value === null || typeof value !== 'object'
    || Object.getPrototypeOf(value) !== Array.prototype) {
    return null;
  }

  const lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
  if (!lengthDescriptor || !Object.hasOwn(lengthDescriptor, 'value')
    || !Number.isSafeInteger(lengthDescriptor.value)
    || lengthDescriptor.value < 0
    || lengthDescriptor.value > maximum) {
    return null;
  }

  const length = lengthDescriptor.value;
  const keys = Reflect.ownKeys(value);
  if (keys.length !== length + 1 || keys.some((key) => (
    typeof key !== 'string'
    || (key !== 'length' && (!/^(?:0|[1-9]\d*)$/.test(key) || Number(key) >= length))
  ))) return null;

  const snapshot = [];
  for (let index = 0; index < length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) return null;
    snapshot.push(descriptor.value);
  }
  return snapshot;
}

function isBoundedJsonValue(value, depth = 0, ancestors = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object' || depth >= MAX_JSON_DEPTH || ancestors.has(value)) return false;

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      const items = dataArray(value);
      return items !== null
        && items.every((item) => isBoundedJsonValue(item, depth + 1, ancestors));
    }
    const record = dataRecord(value);
    return record !== null
      && Object.values(record).every((item) => (
        isBoundedJsonValue(item, depth + 1, ancestors)
      ));
  } finally {
    ancestors.delete(value);
  }
}

function isBoundedJsonRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && isBoundedJsonValue(value);
}

function isUuid(value) {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isText(value) {
  return typeof value === 'string' && value.length > 0;
}

function isNullableText(value) {
  return value === null || typeof value === 'string';
}

function isTimestamp(value) {
  if (typeof value !== 'string') return false;
  const match = value.match(RFC3339);
  if (!match || !Number.isFinite(Date.parse(value))) return false;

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

  return month >= 1 && month <= 12
    && day >= 1 && day <= daysInMonth[month - 1]
    && hour <= 23 && minute <= 59 && second <= 59
    && offsetHour <= 23 && offsetMinute <= 59;
}

function isAuthIdentity(value, expectedUserId, expectedUserEmail) {
  const identity = allowedDataRecord(
    value,
    AUTH_IDENTITY_REQUIRED_KEYS,
    AUTH_IDENTITY_ALLOWED_KEYS,
  );
  if (!identity
    || !isText(identity.id)
    || identity.user_id !== expectedUserId
    || !isText(identity.identity_id)
    || !isText(identity.provider)
    || (Object.hasOwn(identity, 'email') && identity.email !== expectedUserEmail)
    || (Object.hasOwn(identity, 'identity_data')
      && !isBoundedJsonRecord(identity.identity_data))) {
    return false;
  }
  return ['created_at', 'last_sign_in_at', 'updated_at'].every((key) => (
    !Object.hasOwn(identity, key) || isTimestamp(identity[key])
  ));
}

function isAuthFactor(value) {
  const factor = allowedDataRecord(value, AUTH_FACTOR_REQUIRED_KEYS, AUTH_FACTOR_ALLOWED_KEYS);
  return factor !== null
    && isText(factor.id)
    && ['totp', 'phone', 'webauthn'].includes(factor.factor_type)
    && ['verified', 'unverified'].includes(factor.status)
    && isTimestamp(factor.created_at)
    && isTimestamp(factor.updated_at)
    && (!Object.hasOwn(factor, 'friendly_name') || typeof factor.friendly_name === 'string')
    && (!Object.hasOwn(factor, 'last_challenged_at')
      || isTimestamp(factor.last_challenged_at));
}

function validatedAuthUser(value) {
  const user = allowedDataRecord(value, AUTH_USER_REQUIRED_KEYS, AUTH_USER_ALLOWED_KEYS);
  if (!user
    || !isUuid(user.id)
    || !isBoundedJsonRecord(user.app_metadata)
    || !isBoundedJsonRecord(user.user_metadata)
    || !isText(user.aud)
    || !isText(user.email)
    || !isTimestamp(user.created_at)
    || AUTH_USER_OPTIONAL_STRING_KEYS.some((key) => (
      Object.hasOwn(user, key) && typeof user[key] !== 'string'
    ))
    || AUTH_USER_OPTIONAL_TIMESTAMP_KEYS.some((key) => (
      Object.hasOwn(user, key) && !isTimestamp(user[key])
    ))
    || ['is_anonymous', 'is_sso_user'].some((key) => (
      Object.hasOwn(user, key) && typeof user[key] !== 'boolean'
    ))) {
    return null;
  }

  if (Object.hasOwn(user, 'identities')) {
    const identities = dataArray(user.identities);
    if (identities === null
      || identities.some((identity) => !isAuthIdentity(identity, user.id, user.email))) return null;
  }
  if (Object.hasOwn(user, 'factors')) {
    const factors = dataArray(user.factors);
    if (factors === null || factors.some((factor) => !isAuthFactor(factor))) return null;
  }
  return user;
}

function isAuthSession(value, expectedUser) {
  const required = [
    'access_token', 'expires_in', 'refresh_token', 'token_type', 'user',
  ];
  const allowed = [
    ...required, 'expires_at', 'provider_refresh_token', 'provider_token',
  ];
  const session = allowedDataRecord(value, required, allowed);
  if (!session) return false;
  const sessionUser = validatedAuthUser(session.user);
  return isText(session.access_token)
    && isText(session.refresh_token)
    && Number.isFinite(session.expires_in)
    && session.expires_in > 0
    && (!Object.hasOwn(session, 'expires_at') || Number.isFinite(session.expires_at))
    && session.token_type === 'bearer'
    && ['provider_refresh_token', 'provider_token'].every((key) => (
      !Object.hasOwn(session, key) || isNullableText(session[key])
    ))
    && sessionUser !== null
    && sessionUser.id === expectedUser.id;
}

function assertAuthenticatedResult(value) {
  const result = exactDataRecord(value, ['session', 'user']);
  const user = result && validatedAuthUser(result.user);
  if (!result || !user || !isAuthSession(result.session, user)) {
    throw new Error('Authenticated session is unavailable');
  }
}

function assertEventContext(value) {
  const context = exactDataRecord(value, ['attendee', 'event', 'registration']);
  const event = context && exactDataRecord(context.event, EVENT_KEYS);
  const attendee = context && exactDataRecord(context.attendee, ATTENDEE_KEYS);
  const registration = context && exactDataRecord(context.registration, REGISTRATION_KEYS);
  const profileTags = attendee && dataArray(attendee.profileTags, MAX_NESTED_ITEMS);
  if (!context
    || !event
    || !isUuid(event.id)
    || !['slug', 'name', 'timezone', 'venue', 'city'].every((key) => isText(event[key]))
    || !isTimestamp(event.startsAt)
    || !isTimestamp(event.endsAt)
    || !['active', 'cancelled', 'completed', 'draft'].includes(event.status)
    || !attendee
    || !isUuid(attendee.id)
    || !isText(attendee.displayName)
    || ['avatarUrl', 'company', 'conversationPrompt', 'firstName', 'jobTitle', 'lastName', 'linkedinUrl', 'location', 'phone']
      .some((key) => !isNullableText(attendee[key]))
    || profileTags === null
    || profileTags.some((tag) => !isText(tag))
    || !registration
    || !isUuid(registration.id)
    || !isText(registration.badgeNumber)
    || !isText(registration.qrToken)
    || !['attendee', 'speaker', 'sponsor', 'staff'].includes(registration.attendeeType)
    || (registration.checkedInAt !== null && !isTimestamp(registration.checkedInAt))) {
    throw new Error('Event context is unavailable');
  }
  return { attendee, event, registration };
}

function validatedConnection(value) {
  const connection = exactDataRecord(value, CONNECTION_KEYS);
  const tags = connection && dataArray(connection.tags);
  const profileTags = connection && dataArray(connection.profileTags, MAX_NESTED_ITEMS);
  if (!connection
    || !isUuid(connection.connectionId)
    || !isUuid(connection.eventId)
    || !isUuid(connection.attendeeId)
    || !isTimestamp(connection.connectedAt)
    || !isText(connection.displayName)
    || CONNECTION_NULLABLE_STRING_KEYS.some((key) => !isNullableText(connection[key]))
    || (connection.noteId !== null && !isUuid(connection.noteId))
    || typeof connection.note !== 'string'
    || tags === null
    || tags.some((tag) => typeof tag !== 'string')
    || profileTags === null
    || profileTags.some((tag) => !isText(tag))) {
    throw new Error('Invalid durable connection');
  }
  return { ...connection, profileTags, tags };
}

function requiredEnvironment(env) {
  const values = {};
  for (const name of REQUIRED_ENV) {
    const value = env?.[name];
    if (typeof value !== 'string' || value.length === 0 || value !== value.trim()) {
      throw new Error('Temporary verification configuration is missing');
    }
    values[name] = value;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.DDX_TEST_EMAIL)
    || !/^\d{6}$/.test(values.DDX_TEST_OTP)) {
    throw new Error('Temporary verification configuration is invalid');
  }
  return values;
}

async function boundedFetch(input, init = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const upstreamSignal = init.signal;
  const abortFromUpstream = () => controller.abort(upstreamSignal.reason);
  if (upstreamSignal?.aborted) abortFromUpstream();
  else upstreamSignal?.addEventListener('abort', abortFromUpstream, { once: true });

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
    upstreamSignal?.removeEventListener('abort', abortFromUpstream);
  }
}

function createBoundedClient(url, key, options) {
  return createClient(url, key, {
    ...options,
    global: {
      ...options?.global,
      fetch: boundedFetch,
    },
  });
}

function matchingConnection(rows, identity) {
  const boundedRows = dataArray(rows, MAX_CONNECTIONS);
  if (boundedRows === null) throw new Error('Expected durable connections');
  const connections = boundedRows.map(validatedConnection);
  const matches = connections.filter((row) => row.eventId === identity.eventId
    && row.attendeeId === MAYA_ATTENDEE_ID);
  if (matches.length !== 1
    || matches[0].connectionId !== identity.connectionId
    || identity.attendeeId !== MAYA_ATTENDEE_ID) {
    throw new Error('Expected one durable connection');
  }
  return matches[0];
}

function assertEmptyNote(connection) {
  if (connection.noteId !== null || connection.note !== '' || connection.tags.length !== 0) {
    throw new Error('Refusing to overwrite an existing private note');
  }
}

async function deleteTemporaryNote(client, data, identity, temporaryNote) {
  const { data: deleted, error } = await client
    .from('connection_notes')
    .delete()
    .eq('connection_id', identity.connectionId)
    .eq('owner_attendee_id', identity.ownerAttendeeId)
    .eq('note', temporaryNote)
    .select('connection_id')
    .maybeSingle();
  if (error) throw error;
  const receipt = exactDataRecord(deleted, ['connection_id']);
  if (!receipt || receipt.connection_id !== identity.connectionId) {
    throw new Error('Unexpected temporary note deletion');
  }

  const connection = matchingConnection(await data.loadConnections(), identity);
  assertEmptyNote(connection);
}

export async function runLiveVerification({
  env = process.env,
  createClientImpl = createBoundedClient,
  writeLine = (line) => console.log(line),
} = {}) {
  let activeStep = 'config';
  let workflowPassed = false;
  let cleanupPassed = true;
  let signOutPassed = true;
  let client = null;
  let auth = null;
  let data = null;
  let noteIdentity = null;
  let temporaryNote = null;
  let temporaryNoteMayExist = false;

  const pass = (label) => writeLine(`${label}: pass`);
  const fail = (label) => writeLine(`${label}: fail`);
  const step = async (label, operation) => {
    activeStep = label;
    const result = await operation();
    pass(label);
    return result;
  };

  try {
    const values = requiredEnvironment(env);
    client = createSupabaseClient({
      supabaseUrl: values.VITE_SUPABASE_URL,
      publishableKey: values.VITE_SUPABASE_PUBLISHABLE_KEY,
    }, createClientImpl);
    auth = createAuthService(client);
    data = createDataService(client);
    pass('config');

    await step('auth', async () => {
      const result = await auth.verifyEmailOtp(values.DDX_TEST_EMAIL, values.DDX_TEST_OTP);
      assertAuthenticatedResult(result);
    });

    const context = await step('context', async () => {
      const result = await data.loadEventContext();
      return assertEventContext(result);
    });

    const first = await step('qr:first', async () => {
      const result = await connectQr(client, MAYA_SYNTHETIC_QR, context.event.id);
      if (!['connected', 'duplicate'].includes(result?.status) || !result.person
        || result.person.attendeeId !== MAYA_ATTENDEE_ID) {
        throw new Error('Synthetic QR connection failed');
      }
      return result;
    });

    const repeated = await step('qr:repeat', async () => {
      const result = await connectQr(client, MAYA_SYNTHETIC_QR, context.event.id);
      if (result?.status !== 'duplicate' || !result.person
        || result.person.connectionId !== first.person.connectionId
        || first.person.attendeeId !== MAYA_ATTENDEE_ID
        || result.person.attendeeId !== MAYA_ATTENDEE_ID) {
        throw new Error('Synthetic QR duplicate proof failed');
      }
      return result;
    });

    noteIdentity = {
      connectionId: repeated.person.connectionId,
      eventId: context.event.id,
      attendeeId: repeated.person.attendeeId,
      ownerAttendeeId: context.attendee.id,
    };
    const connection = await step('connection', async () => {
      const result = matchingConnection(await data.loadConnections(), noteIdentity);
      assertEmptyNote(result);
      return result;
    });

    temporaryNote = `DDX live verifier temporary note ${randomUUID()}`;
    await step('note:write', async () => {
      temporaryNoteMayExist = true;
      await data.upsertConnectionNote(connection.connectionId, temporaryNote, [NOTE_TAG]);
    });

    await step('note:read', async () => {
      const result = matchingConnection(await data.loadConnections(), noteIdentity);
      if (result.note !== temporaryNote
        || result.tags.length !== 1
        || result.tags[0] !== NOTE_TAG) {
        throw new Error('Temporary note readback failed');
      }
    });
    workflowPassed = true;
  } catch {
    fail(activeStep);
  } finally {
    if (temporaryNoteMayExist) {
      try {
        await deleteTemporaryNote(client, data, noteIdentity, temporaryNote);
        pass('note:delete');
      } catch {
        cleanupPassed = false;
        fail('note:delete');
      }
    }
    if (auth) {
      try {
        await auth.signOut();
        pass('signout');
      } catch {
        signOutPassed = false;
        fail('signout');
      }
    }
  }

  const passed = workflowPassed && cleanupPassed && signOutPassed;
  if (passed) pass('verify');
  else fail('verify');
  return passed;
}

const invokedDirectly = process.argv[1]
  && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const passed = await runLiveVerification();
  if (!passed) process.exitCode = 1;
}
