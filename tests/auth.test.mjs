import assert from 'node:assert/strict';
import test from 'node:test';
import { createSupabaseClient } from '../src/supabase-client.js';
import { createAuthRedirectUrl, createAuthService } from '../src/auth.js';

const VALID_KEY = 'sb_publishable_0123456789abcdefghijklmnopqrstuv';

test('creates one browser client with persistent, refreshing URL-aware auth', () => {
  const calls = [];
  const client = {};
  const result = createSupabaseClient({
    supabaseUrl: 'https://wjoapjwxfxzoelnaubom.supabase.co',
    publishableKey: VALID_KEY,
  }, (...args) => {
    calls.push(args);
    return client;
  });

  assert.equal(result, client);
  assert.deepEqual(calls, [[
    'https://wjoapjwxfxzoelnaubom.supabase.co',
    VALID_KEY,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    },
  ]]);
});

test('rejects a server-side key before constructing a browser client', () => {
  assert.throws(() => createSupabaseClient({
    supabaseUrl: 'https://wjoapjwxfxzoelnaubom.supabase.co',
    publishableKey: 'sb_secret_forbidden',
  }, () => assert.fail('client constructor must not run')), /publishable key/i);
});

test('rejects malformed browser URLs and implausible publishable keys before construction', () => {
  const invalidConfigs = [
    { supabaseUrl: 'not a URL', publishableKey: VALID_KEY },
    { supabaseUrl: 'ftp://project.supabase.co', publishableKey: VALID_KEY },
    { supabaseUrl: ' https://project.supabase.co ', publishableKey: VALID_KEY },
    { supabaseUrl: 'https://project.supabase.co', publishableKey: 'sb_publishable_' },
    { supabaseUrl: 'https://project.supabase.co', publishableKey: 'sb_publishable_short' },
    { supabaseUrl: 'https://project.supabase.co', publishableKey: 'sb_publishable_   ' },
    { supabaseUrl: 'https://project.supabase.co', publishableKey: 'service_role_forbidden' },
    { supabaseUrl: 'https://project.supabase.co', publishableKey: 'sb_secret_forbidden' },
  ];
  for (const config of invalidConfigs) {
    assert.throws(
      () => createSupabaseClient(config, () => assert.fail('client constructor must not run')),
      /configuration|URL|publishable key/i,
    );
  }
});

test('requests and verifies email OTPs with the exact Supabase auth contract', async () => {
  const calls = [];
  const client = {
    auth: {
      async signInWithOtp(options) {
        calls.push(['signInWithOtp', options]);
        return { data: { messageId: 'message-1' }, error: null };
      },
      async verifyOtp(options) {
        calls.push(['verifyOtp', options]);
        return { data: { session: { access_token: 'kept-in-memory' } }, error: null };
      },
    },
  };
  const auth = createAuthService(client, {
    emailRedirectTo: 'http://localhost:4173/design/ddx-connect-hardened.html',
  });

  assert.deepEqual(await auth.requestOtp('tester@example.com'), { messageId: 'message-1' });
  assert.deepEqual(await auth.verifyEmailOtp('tester@example.com', '123456'), {
    session: { access_token: 'kept-in-memory' },
  });
  assert.deepEqual(calls, [
    ['signInWithOtp', {
      email: 'tester@example.com',
      options: {
        shouldCreateUser: true,
        emailRedirectTo: 'http://localhost:4173/design/ddx-connect-hardened.html',
      },
    }],
    ['verifyOtp', {
      email: 'tester@example.com',
      token: '123456',
      type: 'email',
    }],
  ]);
});

test('builds the email callback from the active app page without query or hash state', () => {
  assert.equal(createAuthRedirectUrl({
    origin: 'http://localhost:4173',
    pathname: '/design/ddx-connect-hardened.html',
    search: '?review=1',
    hash: '#signin',
  }), 'http://localhost:4173/design/ddx-connect-hardened.html');
});

test('restores sessions, subscribes with cleanup, and signs out', async () => {
  const events = [];
  const callbackEvents = [];
  const callback = (...args) => {
    callbackEvents.push(args);
    return true;
  };
  let authListener = null;
  const client = {
    auth: {
      async getSession() {
        events.push('getSession');
        return { data: { session: { user: { id: 'user-1' } } }, error: null };
      },
      onAuthStateChange(received) {
        authListener = received;
        events.push('onAuthStateChange');
        return { data: { subscription: { unsubscribe: () => events.push('unsubscribe') } } };
      },
      async signOut() {
        events.push('signOut');
        return { error: null };
      },
    },
  };
  const auth = createAuthService(client);

  assert.deepEqual(await auth.getSession(), { user: { id: 'user-1' } });
  const unsubscribe = auth.onAuthStateChange(callback);
  assert.equal(typeof unsubscribe, 'function');
  const session = { user: { id: 'user-2', email: 'external@example.test' } };
  assert.equal(await authListener('SIGNED_IN', session), true);
  assert.deepEqual(callbackEvents, [['SIGNED_IN', session, null]]);
  unsubscribe();
  assert.equal(await auth.signOut(), undefined);
  assert.deepEqual(events, [
    'getSession',
    'onAuthStateChange',
    'unsubscribe',
    'signOut',
  ]);
});

test('throws original Supabase auth errors for centralized normalization', async () => {
  const original = Object.assign(new Error('Token has expired'), { code: 'otp_expired' });
  const auth = createAuthService({
    auth: {
      async signInWithOtp() {
        return { data: null, error: original };
      },
    },
  });

  await assert.rejects(auth.requestOtp('tester@example.com'), (error) => error === original);
});
