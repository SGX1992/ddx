import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

import { createClient } from '@supabase/supabase-js';

import { createAuthService } from '../src/auth.js';
import { createDataService } from '../src/data.js';
import { connectQr } from '../src/qr.js';
import { createSupabaseClient } from '../src/supabase-client.js';

const MAYA_SYNTHETIC_QR = 'ddx://connect/v1/Y4n8Kp2vQ7mR5xT9cL3dW6sF1hJ8zB4uN0aE7gC2';
const NOTE_TAG = 'ddx-live-verifier';
const REQUEST_TIMEOUT_MS = 10_000;
const REQUIRED_ENV = [
  'DDX_TEST_EMAIL',
  'DDX_TEST_OTP',
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY',
];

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
  const matches = (rows ?? []).filter((row) => row.connectionId === identity.connectionId
    && row.eventId === identity.eventId
    && row.attendeeId === identity.attendeeId);
  if (matches.length !== 1) throw new Error('Expected one durable connection');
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
  if (deleted && deleted.connection_id !== identity.connectionId) {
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
      if (!result?.session) throw new Error('Authenticated session is unavailable');
    });

    const context = await step('context', async () => {
      const result = await data.loadEventContext();
      if (!result?.event?.id || !result?.attendee?.id) {
        throw new Error('Event context is unavailable');
      }
      return result;
    });

    const first = await step('qr:first', async () => {
      const result = await connectQr(client, MAYA_SYNTHETIC_QR, context.event.id);
      if (!['connected', 'duplicate'].includes(result?.status) || !result.person) {
        throw new Error('Synthetic QR connection failed');
      }
      return result;
    });

    const repeated = await step('qr:repeat', async () => {
      const result = await connectQr(client, MAYA_SYNTHETIC_QR, context.event.id);
      if (result?.status !== 'duplicate' || !result.person
        || result.person.connectionId !== first.person.connectionId
        || result.person.attendeeId !== first.person.attendeeId) {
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
