import assert from 'node:assert/strict';
import test from 'node:test';
import { readPublicConfig } from '../src/config.js';
import viteConfig from '../vite.config.js';

test('accepts a Supabase URL and publishable browser key', () => {
  assert.deepEqual(readPublicConfig({
    VITE_SUPABASE_URL: 'https://wjoapjwxfxzoelnaubom.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example',
    DEV: true,
  }), {
    supabaseUrl: 'https://wjoapjwxfxzoelnaubom.supabase.co',
    publishableKey: 'sb_publishable_example',
    isDevelopment: true,
  });
});

test('rejects missing config and server-side keys', () => {
  assert.throws(() => readPublicConfig({}), /Supabase configuration is missing/);
  assert.throws(() => readPublicConfig({
    VITE_SUPABASE_URL: 'https://wjoapjwxfxzoelnaubom.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_forbidden',
  }), /publishable key/);
});

test('exposes only approved Supabase variables to client modules', () => {
  assert.deepEqual(viteConfig.envPrefix, [
    'VITE_SUPABASE_URL',
    'VITE_SUPABASE_PUBLISHABLE_KEY',
  ]);
});
