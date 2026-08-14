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
  'action_link', 'banned_until', 'confirmation_sent_at', 'confirmed_at',
  'deleted_at', 'email_change_sent_at', 'email_confirmed_at', 'invited_at',
  'last_sign_in_at', 'new_email', 'new_phone', 'phone', 'phone_confirmed_at',
  'recovery_sent_at', 'role', 'updated_at',
];
const EVENT_KEYS = [
  'city', 'endsAt', 'id', 'name', 'slug', 'startsAt', 'status', 'timezone', 'venue',
];
const ATTENDEE_KEYS = [
  'avatarUrl', 'company', 'conversationPrompt', 'displayName', 'id', 'jobTitle',
  'linkedinUrl',
];
const REGISTRATION_KEYS = [
  'attendeeType', 'badgeNumber', 'checkedInAt', 'id', 'qrToken',
];
const CONNECTION_KEYS = [
  'attendeeId', 'avatarUrl', 'company', 'connectedAt', 'connectionId',
  'conversationPrompt', 'displayName', 'email', 'eventId', 'jobTitle',
  'linkedinUrl', 'note', 'noteId', 'noteUpdatedAt', 'phone', 'tags',
];
const CONNECTION_NULLABLE_STRING_KEYS = [
  'avatarUrl', 'company', 'conversationPrompt', 'email', 'jobTitle',
  'linkedinUrl', 'noteUpdatedAt', 'phone',
];

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasExactKeys(value, keys) {
  if (!isRecord(value)) return false;
  const actual = Reflect.ownKeys(value);
  return actual.length === keys.length
    && actual.every((key) => typeof key === 'string' && keys.includes(key));
}

function hasAllowedKeys(value, required, allowed) {
  if (!isRecord(value)) return false;
  const actual = Reflect.ownKeys(value);
  return actual.every((key) => typeof key === 'string' && allowed.includes(key))
    && required.every((key) => actual.includes(key));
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
  return isText(value) && Number.isFinite(Date.parse(value));
}

function isAuthUser(value) {
  if (!hasAllowedKeys(value, AUTH_USER_REQUIRED_KEYS, AUTH_USER_ALLOWED_KEYS)
    || !isUuid(value.id)
    || !isRecord(value.app_metadata)
    || !isRecord(value.user_metadata)
    || !isText(value.aud)
    || !isText(value.email)
    || !isTimestamp(value.created_at)
    || AUTH_USER_OPTIONAL_STRING_KEYS.some((key) => (
      Object.hasOwn(value, key) && typeof value[key] !== 'string'
    ))
    || ['is_anonymous', 'is_sso_user'].some((key) => (
      Object.hasOwn(value, key) && typeof value[key] !== 'boolean'
    ))
    || ['factors', 'identities'].some((key) => (
      Object.hasOwn(value, key) && !Array.isArray(value[key])
    ))) {
    return false;
  }
  return true;
}

function isAuthSession(value, expectedUser) {
  const required = [
    'access_token', 'expires_in', 'refresh_token', 'token_type', 'user',
  ];
  const allowed = [
    ...required, 'expires_at', 'provider_refresh_token', 'provider_token',
  ];
  return hasAllowedKeys(value, required, allowed)
    && isText(value.access_token)
    && isText(value.refresh_token)
    && Number.isFinite(value.expires_in)
    && value.expires_in > 0
    && (!Object.hasOwn(value, 'expires_at') || Number.isFinite(value.expires_at))
    && value.token_type === 'bearer'
    && ['provider_refresh_token', 'provider_token'].every((key) => (
      !Object.hasOwn(value, key) || isNullableText(value[key])
    ))
    && isAuthUser(value.user)
    && value.user.id === expectedUser.id;
}

function assertAuthenticatedResult(value) {
  if (!hasExactKeys(value, ['session', 'user'])
    || !isAuthUser(value.user)
    || !isAuthSession(value.session, value.user)) {
    throw new Error('Authenticated session is unavailable');
  }
}

function assertEventContext(value) {
  if (!hasExactKeys(value, ['attendee', 'event', 'registration'])
    || !hasExactKeys(value.event, EVENT_KEYS)
    || !isUuid(value.event.id)
    || !['slug', 'name', 'timezone', 'venue', 'city'].every((key) => isText(value.event[key]))
    || !isTimestamp(value.event.startsAt)
    || !isTimestamp(value.event.endsAt)
    || !['active', 'cancelled', 'completed', 'draft'].includes(value.event.status)
    || !hasExactKeys(value.attendee, ATTENDEE_KEYS)
    || !isUuid(value.attendee.id)
    || !isText(value.attendee.displayName)
    || ['avatarUrl', 'company', 'conversationPrompt', 'jobTitle', 'linkedinUrl']
      .some((key) => !isNullableText(value.attendee[key]))
    || !hasExactKeys(value.registration, REGISTRATION_KEYS)
    || !isUuid(value.registration.id)
    || !isText(value.registration.badgeNumber)
    || !isText(value.registration.qrToken)
    || !['attendee', 'speaker', 'sponsor', 'staff'].includes(value.registration.attendeeType)
    || (value.registration.checkedInAt !== null
      && !isTimestamp(value.registration.checkedInAt))) {
    throw new Error('Event context is unavailable');
  }
}

function assertConnection(value) {
  if (!hasExactKeys(value, CONNECTION_KEYS)
    || !isUuid(value.connectionId)
    || !isUuid(value.eventId)
    || !isUuid(value.attendeeId)
    || !isTimestamp(value.connectedAt)
    || !isText(value.displayName)
    || CONNECTION_NULLABLE_STRING_KEYS.some((key) => !isNullableText(value[key]))
    || (value.noteId !== null && !isUuid(value.noteId))
    || typeof value.note !== 'string'
    || !Array.isArray(value.tags)
    || value.tags.some((tag) => typeof tag !== 'string')) {
    throw new Error('Invalid durable connection');
  }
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
  if (!Array.isArray(rows)) throw new Error('Expected durable connections');
  rows.forEach(assertConnection);
  const matches = rows.filter((row) => row.eventId === identity.eventId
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
  if (!hasExactKeys(deleted, ['connection_id'])
    || deleted.connection_id !== identity.connectionId) {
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
      assertEventContext(result);
      return result;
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
