import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import * as configModule from '../src/config.js';
import viteConfig from '../vite.config.js';

const { readPublicConfig, validatePublicSupabaseConfig } = configModule;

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
    'VITE_DDX_AGENDA_URL',
    'VITE_DDX_MAPS_URL',
    'VITE_DDX_VENUE_MAP_URL',
    'VITE_DDX_WHATSAPP_URL',
    'VITE_DDX_FEEDBACK_URL',
    'VITE_DDX_WIFI_NAME',
    'VITE_DDX_WIFI_PASSWORD',
  ]);
});

test('builds the legacy and parallel React HTML entries', () => {
  assert.deepEqual(viteConfig.build.rollupOptions.input, {
    root: resolve('index.html'),
    legacy: resolve('design/ddx-connect-hardened.html'),
    react: resolve('design/ddx-connect-react.html'),
  });
});

test('provides the approved San Diego event links and passwordless guest Wi-Fi', () => {
  assert.equal(typeof configModule.readEventHubConfig, 'function');
  assert.deepEqual(configModule.readEventHubConfig({}), {
    agendaUrl: 'https://www.ddxconference.com/sd-agenda',
    mapsUrl: 'https://maps.app.goo.gl/kp8mMvWGzbiZmq7y5',
    venueMapUrl: 'https://ddxconference.com/sandiego/floorplan',
    whatsappUrl: 'https://chat.whatsapp.com/DCOyhIDPwf74sGdLn7AFjG?s=cl&p=i&ilr=2',
    feedbackUrl: 'https://sgx.notion.site/14af9c27f8dc48b0b787cf3b2dfd7956?pvs=105',
    wifiName: 'UCSD-GUEST',
    wifiPassword: null,
  });
});

test('accepts only exact safe HTTPS event links and bounded Wi-Fi copy', () => {
  assert.equal(typeof configModule.readEventHubConfig, 'function');
  assert.deepEqual(configModule.readEventHubConfig({
    VITE_DDX_AGENDA_URL: 'https://www.ddxconference.com/sandiego-agenda',
    VITE_DDX_MAPS_URL: 'https://maps.google.com/?q=Park%20%26%20Market',
    VITE_DDX_VENUE_MAP_URL: 'https://www.ddxconference.com/venue-map.png',
    VITE_DDX_WHATSAPP_URL: 'https://chat.whatsapp.com/example',
    VITE_DDX_FEEDBACK_URL: 'https://feedback.example.com/ddx',
    VITE_DDX_WIFI_NAME: 'Park & Market Guest',
    VITE_DDX_WIFI_PASSWORD: 'DDX guest 2026!',
  }), {
    agendaUrl: 'https://www.ddxconference.com/sandiego-agenda',
    mapsUrl: 'https://maps.google.com/?q=Park%20%26%20Market',
    venueMapUrl: 'https://www.ddxconference.com/venue-map.png',
    whatsappUrl: 'https://chat.whatsapp.com/example',
    feedbackUrl: 'https://feedback.example.com/ddx',
    wifiName: 'Park & Market Guest',
    wifiPassword: 'DDX guest 2026!',
  });
});

test('fails closed for malformed event links and unsafe Wi-Fi values', () => {
  assert.equal(typeof configModule.readEventHubConfig, 'function');
  assert.deepEqual(configModule.readEventHubConfig({
    VITE_DDX_AGENDA_URL: ' javascript:alert(1)',
    VITE_DDX_MAPS_URL: 'http://maps.example.com',
    VITE_DDX_VENUE_MAP_URL: 'https://user:pass@example.com/map.png',
    VITE_DDX_WHATSAPP_URL: 'https://chat.whatsapp.com/example ',
    VITE_DDX_FEEDBACK_URL: 'javascript:alert(1)',
    VITE_DDX_WIFI_NAME: ' Guest Wi-Fi ',
    VITE_DDX_WIFI_PASSWORD: `bad\npassword`,
  }), {
    agendaUrl: null,
    mapsUrl: null,
    venueMapUrl: null,
    whatsappUrl: null,
    feedbackUrl: null,
    wifiName: null,
    wifiPassword: null,
  });
});
