import assert from 'node:assert/strict';
import test from 'node:test';
import { readPublicConfig, validatePublicSupabaseConfig } from '../src/config.js';
import viteConfig from '../vite.config.js';

const VALID_KEY = 'sb_publishable_0123456789abcdefghijklmnopqrstuv';

test('accepts a Supabase URL and publishable browser key', () => {
  assert.deepEqual(readPublicConfig({
    VITE_SUPABASE_URL: 'https://wjoapjwxfxzoelnaubom.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: VALID_KEY,
    DEV: true,
  }), {
    supabaseUrl: 'https://wjoapjwxfxzoelnaubom.supabase.co',
    publishableKey: VALID_KEY,
    isDevelopment: true,
  });
});

test('uses one exported validator for hosted and local http(s) Supabase config', () => {
  assert.deepEqual(validatePublicSupabaseConfig({
    supabaseUrl: 'http://127.0.0.1:54321',
    publishableKey: VALID_KEY,
  }), {
    supabaseUrl: 'http://127.0.0.1:54321',
    publishableKey: VALID_KEY,
  });
});

test('rejects missing, malformed, implausible, whitespace-padded, and server-side config', () => {
  assert.throws(() => readPublicConfig({}), /Supabase configuration is missing/);
  const invalid = [
    ['not a URL', VALID_KEY],
    ['ftp://project.supabase.co', VALID_KEY],
    [' https://project.supabase.co ', VALID_KEY],
    ['https://project.supabase.co', 'sb_publishable_'],
    ['https://project.supabase.co', 'sb_publishable_short'],
    ['https://project.supabase.co', `${VALID_KEY} `],
    ['https://project.supabase.co', 'sb_secret_forbidden'],
    ['https://project.supabase.co', 'service_role_forbidden'],
  ];
  for (const [url, key] of invalid) {
    assert.throws(() => readPublicConfig({
      VITE_SUPABASE_URL: url,
      VITE_SUPABASE_PUBLISHABLE_KEY: key,
    }), /configuration|URL|publishable key/i);
  }
});

test('exposes only approved Supabase variables to client modules', () => {
  assert.deepEqual(viteConfig.envPrefix, [
    'VITE_SUPABASE_URL',
    'VITE_SUPABASE_PUBLISHABLE_KEY',
  ]);
});
