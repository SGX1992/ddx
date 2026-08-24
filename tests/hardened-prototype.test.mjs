import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import test from 'node:test';

import { SCREEN_IDS, resolveInitialScreen } from '../src/state.js';

const here = dirname(fileURLToPath(import.meta.url));
const prototypePath = resolve(here, '../design/ddx-connect-hardened.html');
const appPath = resolve(here, '../src/app.js');
const viewsPath = resolve(here, '../src/views.js');
const statePath = resolve(here, '../src/state.js');
const liveVerifierPath = resolve(here, '../scripts/verify-live.mjs');
const packagePath = resolve(here, '../package.json');
const readmePath = resolve(here, '../design/README.md');
const discoveryMigrationPath = resolve(
  here,
  '../supabase/migrations/20260820174309_add_attendee_discovery_profile.sql',
);
const requestIndexMigrationPath = resolve(
  here,
  '../supabase/migrations/20260820181407_add_connect_request_requester_index.sql',
);
const publicProfileMigrationPath = resolve(
  here,
  '../supabase/migrations/20260821191542_add_public_profile_photos_and_directory_fields.sql',
);

function liveVerifierFixture({
  additionalConnectionIds = [],
  authFactors,
  authIdentities,
  authResultFactory,
  connectionRowsFactory,
  connectionTimestamp = '2026-08-14T12:00:00Z',
  contextTimestamp = '2026-09-17T16:00:00Z',
  deleteReceiptFactory,
  deleteReturnsNull = false,
  failContext = false,
  scannedAttendeeId = 'a7700000-0000-4000-8000-000000000001',
  sparseConnection = false,
  sparseContext = false,
  stringSession = false,
} = {}) {
  const ids = {
    event: 'd0d00000-0000-4000-8000-000000000001',
    owner: 'a7700000-0000-4000-8000-000000000099',
    maya: 'a7700000-0000-4000-8000-000000000001',
    authUser: 'b7700000-0000-4000-8000-000000000099',
    connection: 'c7700000-0000-4000-8000-000000000001',
    note: '97700000-0000-4000-8000-000000000001',
  };
  const calls = {
    auth: [],
    functions: [],
    upserts: [],
    deletes: [],
    signOut: 0,
  };
  let note = null;

  const completeEventRow = {
    event_id: ids.event,
    event_slug: 'ddx-san-diego-2026',
    event_name: 'DDX San Diego',
    starts_at: contextTimestamp,
    ends_at: '2026-09-18T03:00:00Z',
    timezone: 'America/Los_Angeles',
    venue: 'Park & Market',
    city: 'San Diego, CA',
    event_status: 'active',
    registration_id: 'e7700000-0000-4000-8000-000000000099',
    attendee_id: ids.owner,
    badge_number: 'DDX26-0999',
    qr_token: 'temporary-owner-qr-token-0000000000001',
    attendee_type: 'attendee',
    checked_in_at: null,
    display_name: 'Temporary Tester',
    job_title: null,
    company: null,
    avatar_url: null,
    conversation_prompt: null,
  };
  const eventRow = sparseContext
    ? { event_id: ids.event, attendee_id: ids.owner }
    : completeEventRow;
  const person = {
    attendeeId: scannedAttendeeId,
    avatarUrl: null,
    company: 'Dscout',
    connectedAt: connectionTimestamp,
    connectionId: ids.connection,
    conversationPrompt: 'Ask about durable research systems.',
    displayName: 'Maya Chen',
    email: 'maya.chen@example.com',
    jobTitle: 'Head of Design',
    linkedinUrl: 'https://www.linkedin.com/in/ddx-demo-maya',
    note: null,
    phone: '+1 619-555-0101',
    tags: [],
  };
  const authUser = {
    id: ids.authUser,
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { email: 'temporary.tester@example.test' },
    aud: 'authenticated',
    email: 'temporary.tester@example.test',
    phone: '',
    created_at: '2026-08-14T11:59:00Z',
    confirmed_at: '2026-08-14T12:00:00Z',
    email_confirmed_at: '2026-08-14T12:00:00Z',
    last_sign_in_at: '2026-08-14T12:00:00Z',
    role: 'authenticated',
    updated_at: '2026-08-14T12:00:00Z',
    identities: authIdentities ?? [],
    is_anonymous: false,
  };
  if (authFactors !== undefined) authUser.factors = authFactors;
  const authSession = {
    access_token: 'private-jwt-value',
    refresh_token: 'private-refresh-value',
    expires_in: 3_600,
    expires_at: 1_786_709_600,
    token_type: 'bearer',
    user: authUser,
  };

  function connectionRow(connectionId = ids.connection, attendeeId = scannedAttendeeId) {
    if (sparseConnection) {
      return {
        connection_id: connectionId,
        event_id: ids.event,
        attendee_id: attendeeId,
        note_id: note ? ids.note : null,
        note: note?.note ?? null,
        tags: note?.tags ?? null,
      };
    }
    return {
      connection_id: connectionId,
      event_id: ids.event,
      connected_at: person.connectedAt,
      attendee_id: attendeeId,
      display_name: person.displayName,
      job_title: person.jobTitle,
      company: person.company,
      avatar_url: null,
      conversation_prompt: person.conversationPrompt,
      email: person.email,
      phone: person.phone,
      linkedin_url: person.linkedinUrl,
      note_id: note ? ids.note : null,
      note: note?.note ?? null,
      tags: note?.tags ?? null,
      note_updated_at: note ? '2026-08-14T12:01:00Z' : null,
    };
  }

  function query(table) {
    let action = 'select';
    let payload;
    const filters = new Map();

    function execute() {
      if (table === 'my_event_context') {
        return failContext
          ? { data: null, error: Object.assign(new Error('private context detail'), { code: '42501' }) }
          : { data: eventRow, error: null };
      }
      if (table === 'attendee_contacts') {
        return { data: { linkedin_url: null }, error: null };
      }
      if (table === 'my_connections') {
        return {
          data: connectionRowsFactory
            ? connectionRowsFactory({ connectionRow, ids })
            : [connectionRow(), ...additionalConnectionIds.map((id) => connectionRow(id))],
          error: null,
        };
      }
      if (table === 'connection_notes' && action === 'upsert') {
        calls.upserts.push({ ...payload, tags: [...payload.tags] });
        note = { note: payload.note, tags: [...payload.tags] };
        return { data: null, error: null };
      }
      if (table === 'connection_notes' && action === 'delete') {
        const deletion = Object.fromEntries(filters);
        calls.deletes.push(deletion);
        if (note
          && deletion.connection_id === ids.connection
          && deletion.owner_attendee_id === ids.owner
          && deletion.note === note.note) {
          note = null;
          const receipt = deleteReceiptFactory
            ? deleteReceiptFactory(ids.connection)
            : { connection_id: ids.connection };
          return {
            data: deleteReturnsNull ? null : receipt,
            error: null,
          };
        }
        return { data: null, error: null };
      }
      return { data: null, error: new Error(`Unexpected table: ${table}`) };
    }

    const builder = {
      select() { return this; },
      eq(column, value) { filters.set(column, value); return this; },
      in() { return this; },
      gte() { return this; },
      order() { return this; },
      limit() { return this; },
      upsert(value) { action = 'upsert'; payload = value; return this; },
      delete() { action = 'delete'; return this; },
      async maybeSingle() { return execute(); },
      then(resolvePromise, rejectPromise) {
        return Promise.resolve(execute()).then(resolvePromise, rejectPromise);
      },
    };
    return builder;
  }

  const client = {
    auth: {
      async verifyOtp(options) {
        calls.auth.push({ ...options });
        const result = {
          user: authUser,
          session: stringSession ? 'truthy-session' : authSession,
        };
        return {
          data: authResultFactory ? authResultFactory(result) : result,
          error: null,
        };
      },
      async signOut() {
        calls.signOut += 1;
        return { data: {}, error: null };
      },
    },
    functions: {
      async invoke(name, options) {
        calls.functions.push({ name, body: { ...options.body } });
        return {
          data: {
            status: calls.functions.length === 1 ? 'connected' : 'duplicate',
            person,
          },
          error: null,
        };
      },
    },
    from: query,
  };

  return {
    calls,
    ids,
    get note() { return note; },
    createClientImpl() { return client; },
  };
}

function readPrototype() {
  assert.ok(existsSync(prototypePath), 'hardened prototype file should exist');
  return readFileSync(prototypePath, 'utf8');
}

function readLiveModules() {
  return [appPath, viewsPath, statePath].map((path) => readFileSync(path, 'utf8')).join('\n');
}

function screen(html, id) {
  const match = html.match(new RegExp(`<section[^>]+id="${id}"[\\s\\S]*?<\\/section>`));
  assert.ok(match, `screen #${id} should exist`);
  return match[0];
}

function tagAttributes(source) {
  const attributes = new Map();
  for (const match of source.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    const name = match[1].toLowerCase();
    assert.ok(!attributes.has(name), `duplicate attribute: ${name}`);
    attributes.set(name, match[2] ?? match[3] ?? match[4] ?? null);
  }
  return attributes;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function decodeCssEscapes(value) {
  let decoded = value;
  for (let pass = 0; pass < 8; pass += 1) {
    const next = decoded
      .replace(/\\([0-9a-f]{1,6})(?:\r\n|[\t\n\f\r ])?/gi, (_match, hex) => {
        const point = Number.parseInt(hex, 16);
        return point === 0 || point > 0x10FFFF || (point >= 0xD800 && point <= 0xDFFF)
          ? '\uFFFD'
          : String.fromCodePoint(point);
      })
      .replace(/\\([^\n\r\f0-9a-f])/gi, '$1');
    if (next === decoded) break;
    decoded = next;
  }
  return decoded;
}

function scannerCss(html, scanner) {
  const styles = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)];
  assert.ok(styles.length > 0, 'prototype stylesheet should exist');
  const stylesheet = decodeCssEscapes(
    styles.map((style) => style[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, ''),
  );
  const classTokens = new Set();
  const idTokens = new Set();
  for (const [, , classValue] of scanner.matchAll(/\bclass=(['"])(.*?)\1/gis)) {
    for (const token of classValue.split(/\s+/).filter(Boolean)) classTokens.add(token);
  }
  for (const [, , idValue] of scanner.matchAll(/\bid=(['"])(.*?)\1/gis)) {
    if (idValue) idTokens.add(idValue);
  }
  const exactToken = (prefix, token) => new RegExp(`${prefix}${escapeRegExp(token)}(?![\\w-])`);
  const isScannerSelector = (selector) => {
    if (/\[\s*data-camera-view(?:\s|\]|=)/i.test(selector)) return true;
    if (/(?:^|[\s>+~])video(?=$|[\s>+~.#:[(])/i.test(selector)) return true;
    for (const token of classTokens) {
      if (exactToken('\\.', token).test(selector)) return true;
    }
    for (const token of idTokens) {
      if (exactToken('#', token).test(selector)) return true;
    }
    return false;
  };
  const relevantRules = [];
  for (const rule of stylesheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (rule[1].split(',').some((selector) => isScannerSelector(selector))) {
      relevantRules.push(`${rule[1]}{${rule[2]}}`);
    }
  }
  assert.ok(relevantRules.length > 0, 'scanner-targeted CSS rules should exist');

  const definitions = new Map();
  for (const definition of stylesheet.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) {
    const values = definitions.get(definition[1]) ?? [];
    values.push(definition[2]);
    definitions.set(definition[1], values);
  }
  const dependencies = [];
  const visited = new Set();
  function resolveVariables(value) {
    for (const variable of value.matchAll(/var\(\s*(--[\w-]+)/g)) {
      if (visited.has(variable[1])) continue;
      visited.add(variable[1]);
      for (const definition of definitions.get(variable[1]) ?? []) {
        dependencies.push(`${variable[1]}:${definition}`);
        resolveVariables(definition);
      }
    }
  }
  resolveVariables(relevantRules.join('\n'));
  return [...relevantRules, ...dependencies].join('\n');
}

function assertQrOnlyScanner(html) {
  const scanner = screen(html, 'scan');
  const videoTags = [...scanner.matchAll(/<video\b([^>]*)>/gi)];
  assert.equal(videoTags.length, 1, 'scanner should have exactly one camera video');
  assert.equal((scanner.match(/<\/video>/gi) ?? []).length, 1, 'camera video should have exactly one closing tag');
  const videoAttributes = tagAttributes(videoTags[0][1]);
  for (const attribute of ['data-camera-view', 'autoplay', 'playsinline', 'muted']) {
    assert.ok(videoAttributes.has(attribute), `camera video should include ${attribute}`);
  }
  assert.equal(videoAttributes.get('aria-label'), 'Camera view for scanning DDX QR codes');
  assert.match(scanner, /class="scan-stage"/);
  assert.match(scanner, />QR scanner</);
  assert.match(scanner, /Scan Maya’s QR/);
  assert.doesNotMatch(scanner, /Simulated scanner|Recognize Maya/);
  assert.match(scanner, /class="reticle"[\s\S]*class="scanlabel"/);
  assert.match(scanner, /class="scan-review glass-nav"/);

  const stageStart = scanner.indexOf('<div class="scan-stage">');
  const stageEnd = scanner.indexOf('<div class="topbar"', stageStart);
  assert.ok(stageStart >= 0 && stageEnd > stageStart, 'scan stage should precede the scanner top bar');
  const stage = scanner.slice(stageStart, stageEnd);
  assert.doesNotMatch(stage, /<svg\b/i);
  for (const tag of stage.matchAll(/<[a-z][\w:-]*\b([^>]*)>/gi)) {
    for (const [name, value] of tagAttributes(tag[1])) {
      assert.doesNotMatch(`${name} ${value ?? ''}`, /badge/i);
    }
  }

  const scannerMediaBoundary = `${scannerCss(html, scanner)}\n${scanner}`;
  assert.doesNotMatch(scannerMediaBoundary, /https?:|(?:^|[^:])\/\/|url\s*\(|data\s*:\s*image|base64/i);
  assert.doesNotMatch(scannerMediaBoundary, /<(?:img|picture|canvas|source)\b|\bsrc(?:set)?\s*=|\bposter\s*=/i);
  assert.doesNotMatch(scannerMediaBoundary, /portrait|photo|image|data-demo-qr/i);
  for (const [, , classValue] of scanner.matchAll(/\bclass=(['"])(.*?)\1/gis)) {
    for (const className of classValue.split(/\s+/)) {
      assert.doesNotMatch(className, /(?:^cam(?!era(?:$|[-_]))|(?:scan|sample)[\w_-]*badge)/i);
    }
  }
}

const requiredScreens = [
  'signin', 'sent', 'notfound', 'qrteaser', 'connecting',
  'autherror', 'networkerror', 'qrerror', 'camdenied', 'onboard',
  'camperm', 'home', 'agenda', 'event', 'scan',
  'connected', 'sponsor', 'list', 'detail', 'settings',
];

test('creates a separate hardened prototype', () => {
  assert.ok(existsSync(prototypePath));
});

test('implements the complete Event Lens screen inventory', () => {
  const html = readPrototype();
  const actualScreens = [...html.matchAll(/<section\b[^>]*>/g)]
    .filter(([tag]) => {
      const classes = tag.match(/\bclass="([^"]*)"/)?.[1].split(/\s+/) ?? [];
      return classes.includes('screen');
    })
    .map(([tag]) => tag.match(/\bid="([^"]+)"/)?.[1]);

  assert.ok(actualScreens.every(Boolean), 'every screen section must have an id');
  assert.equal(new Set(actualScreens).size, actualScreens.length, 'screen ids must be unique');
  assert.deepEqual(actualScreens, requiredScreens);
  assert.deepEqual(SCREEN_IDS, actualScreens);
});

test('defines the approved Event Lens tokens and modes', () => {
  const html = readPrototype();
  assert.match(html, /--ddx-yellow:\s*#FFF200/i);
  assert.match(html, /--event-black:\s*#060606/i);
  assert.match(html, /--warm-paper:\s*#F3F2ED/i);
  assert.match(html, /--surface-white:\s*#FFFEFA/i);
  assert.match(html, /--ink:\s*#11110F/i);
  assert.match(html, /--muted:\s*#72726D/i);
  assert.match(html, /\.event-surface/);
  assert.match(html, /\.utility-surface/);
  assert.match(html, /\.glass-nav/);
  assert.match(html, /\.content-sheet/);
});

test('keeps the agenda star control hit target at least 44 pixels', () => {
  const html = readPrototype();
  const starRule = html.match(/\.star\{([^}]*)\}/);
  assert.ok(starRule, 'agenda star control should have a CSS rule');
  assert.match(starRule[1], /width:(?:4[4-9]|[5-9]\d|\d{3,})px/);
  assert.match(starRule[1], /height:(?:4[4-9]|[5-9]\d|\d{3,})px/);
});

test('makes the six-digit code the primary authentication action', () => {
  const html = readPrototype();
  assert.match(screen(html, 'signin'), /Email me a code/);
  assert.match(screen(html, 'signin'), /6-digit code and a sign-in link/);
  assert.doesNotMatch(screen(html, 'signin'), /Send me a magic link/);
});

test('keeps onboarding to one visible step', () => {
  const html = readPrototype();
  assert.doesNotMatch(screen(html, 'onboard'), /stepdots/);
  assert.match(screen(html, 'onboard'), /Tell people who you are/);
});

test('includes the cold-scan handoff and recovery screens', () => {
  const html = readPrototype();
  const requiredScreens = ['qrteaser', 'connecting', 'autherror', 'networkerror', 'qrerror', 'camdenied'];
  requiredScreens.forEach((id) => screen(html, id));
  assert.match(screen(html, 'qrteaser'), /Sign in to save this connection/);
  assert.match(screen(html, 'networkerror'), /Try again/);
  assert.match(screen(html, 'camdenied'), /Open Settings[\s\S]*My QR/);
  assert.match(html, /Review hardened states/);
});

test('preserves a cold-scanned connection through authentication', () => {
  const html = readPrototype();
  assert.match(screen(html, 'qrteaser'), /You met[\s\S]*data-person-bind="name"/);
  assert.match(screen(html, 'qrteaser'), /scan is held safely/i);
  assert.match(screen(html, 'notfound'), /Nothing was lost/i);
  assert.match(screen(html, 'autherror'), /pending scan is safe/i);
});

test('uses real six-digit OTP actions without a deterministic production code', () => {
  const html = readPrototype();
  assert.match(screen(html, 'sent'), /data-action="verify-otp"/);
  assert.doesNotMatch(html, /PROTOTYPE_CODE|481902/);
  assert.match(readLiveModules(), /auth\.verifyEmailOtp\(normalizedEmail, token\)/);
});

test('keeps Task 2 supporting text and secondary controls accessible', () => {
  const html = readPrototype();
  for (const selector of ['.entry-utility .eyebrow', '.entry-event .eyebrow']) {
    const rule = html.match(new RegExp(`${selector.replace('.', '\\.') }\\{([^}]*)\\}`));
    assert.ok(rule, `${selector} should have a CSS rule`);
    assert.match(rule[1], /font-size:(?:1[2-9]|[2-9]\d|\d{3,})px/);
  }
  for (const selector of ['.secondary-action', '.mailrow button', '.resend button', '.reviewlink']) {
    const rule = html.match(new RegExp(`${selector.replace('.', '\\.') }\\{([^}]*)\\}`));
    assert.ok(rule, `${selector} should have a CSS rule`);
    assert.match(rule[1], /min-height:(?:4[4-9]|[5-9]\d|\d{3,})px/);
  }
});

test('keeps yellow out of foreground text on light entry surfaces', () => {
  const html = readPrototype();
  const utilityAccentRule = html.match(/\.entry-utility \.entry-title em\{([^}]*)\}/);
  const utilityChangeRule = html.match(/\.entry-utility \.mailrow button\{([^}]*)\}/);

  assert.ok(utilityAccentRule, 'light entry titles should define a legible foreground color');
  assert.match(utilityAccentRule[1], /color:var\(--ink\)/);
  assert.doesNotMatch(utilityAccentRule[1], /color:var\(--yellow\)/);
  assert.ok(utilityChangeRule, 'the email change control should define a legible foreground color');
  assert.match(utilityChangeRule[1], /color:var\(--ink\)/);
  assert.doesNotMatch(utilityChangeRule[1], /color:var\(--yellow\)/);
});

test('keeps the camera primer eyebrow legible on warm paper', () => {
  const html = readPrototype();
  const rule = html.match(/#camperm \.eyebrow\{([^}]*)\}/);
  assert.ok(rule, 'camera primer should override the dark-screen eyebrow color');
  assert.match(rule[1], /color:var\(--ink\)/);
  assert.doesNotMatch(rule[1], /color:var\(--yellow\)/);
});

test('builds the utility hub and four-place navigation', () => {
  const html = readPrototype();
  assert.match(screen(html, 'home'), /One person scans[\s\S]*both/i);
  assert.match(screen(html, 'event'), /data-bind="event-name"[\s\S]*data-bind="event-date"/i);
  assert.match(screen(html, 'agenda'), /Search sessions/);
  assert.match(screen(html, 'list'), /Search people and interests/);
  assert.match(screen(html, 'settings'), /What others receive/i);
  assert.match(readFileSync(viewsPath, 'utf8'), /id: 'scan', label: 'Scan'/);
  assert.doesNotMatch(readFileSync(viewsPath, 'utf8'), /id: 'settings', label: 'Profile'/);
  assert.match(html, /aria-label="Open profile"/);
});

test('keeps the bottom navigation on one visual grid with one active state', () => {
  const html = readPrototype();
  const barRule = html.match(/\.tabbar\{([^}]*)\}/);
  const iconFrameRule = html.match(/\.tabbar \.titem \.ib\{([^}]*)\}/);
  const activeFrameRule = html.match(/\.tabbar \.titem\.on \.ib\{([^}]*)\}/);

  assert.ok(barRule, 'bottom navigation should have a CSS rule');
  assert.match(barRule[1], /left:12px/);
  assert.match(barRule[1], /right:12px/);
  assert.match(barRule[1], /border-radius:24px/);
  assert.ok(iconFrameRule, 'every tab should share one icon frame rule');
  assert.match(iconFrameRule[1], /width:32px/);
  assert.match(iconFrameRule[1], /height:28px/);
  assert.ok(activeFrameRule, 'the active tab should own the only yellow icon frame');
  assert.match(activeFrameRule[1], /background:var\(--yellow\)/);
  assert.match(activeFrameRule[1], /color:var\(--ink\)/);
  assert.doesNotMatch(html, /\.tabbar \.titem\.scan \.ib\{/);
});

test('implements the natural attendee connection journey', () => {
  const html = readPrototype();
  assert.match(screen(html, 'camperm'), /No images are saved/i);
  assert.match(screen(html, 'scan'), /Fit the QR code inside the frame/i);
  assert.match(screen(html, 'connecting'), /Saving to your people/i);
  assert.match(screen(html, 'connected'), /Scan another code/);
  assert.match(screen(html, 'detail'), /data-person-bind="context"/);
  assert.match(readFileSync(appPath, 'utf8'), /async function handleScanPayload\(payload/);
  assert.match(readFileSync(appPath, 'utf8'), /invokeConnect\(client, payload, eventId\)/);
  assert.match(screen(html, 'networkerror'), /data-action="retry-scan"[^>]*>Try again/);
});

test('presents scanning as QR recognition rather than face recognition', () => {
  const html = readPrototype();
  assertQrOnlyScanner(html);
  assert.match(screen(html, 'home'), /<canvas[^>]+data-bind="registration-qr"/);
  assert.match(readFileSync(appPath, 'utf8'), /renderBadgeQr/);
  assert.doesNotMatch(html, /data-demo-qr/);
});

test('rejects duplicate scanner video attributes case-insensitively', () => {
  const html = readPrototype();
  const wrongAriaFirst = html.replace(
    '<video data-camera-view',
    '<video aria-label="Wrong scanner" ARIA-LABEL="Camera view for scanning DDX QR codes" data-camera-view',
  ).replace(' aria-label="Camera view for scanning DDX QR codes"', '');
  const duplicateBoolean = html.replace('<video data-camera-view', '<video AUTOPLAY data-camera-view');
  assert.throws(() => assertQrOnlyScanner(wrongAriaFirst), /duplicate/i);
  assert.throws(() => assertQrOnlyScanner(duplicateBoolean), /duplicate/i);
});

test('rejects badge classes and decorative SVG markup inside the scan stage', () => {
  const html = readPrototype().replace(
    '<div class="scan-stage">',
    '<div class="scan-stage"><svg class="attendee-badge" aria-label="Sample attendee"></svg>',
  );
  assert.throws(() => assertQrOnlyScanner(html));
});

test('rejects badge markers in every stage class, id, and data attribute', () => {
  const html = readPrototype();
  for (const injected of [
    '<div class="sample-badge"></div>',
    '<div id="attendee-badge"></div>',
    '<div data-badge-art="clean"></div>',
    '<div data-role="sample-badge"></div>',
    '<div aria-label="Sample badge"></div>',
    '<div title="badge preview"></div>',
    '<div badge-role="sample"></div>',
  ]) {
    assert.throws(() => assertQrOnlyScanner(html.replace('<div class="scan-stage">', `<div class="scan-stage">${injected}`)));
  }
});

test('scans scanner-targeted CSS rules outside the isolated scanner block', () => {
  const html = readPrototype().replace(
    '</style>',
    '.scan-stage video{background-image:url("https://tracker.example/frame.jpg")}</style>',
  );
  assert.throws(() => assertQrOnlyScanner(html));
});

test('derives scanner CSS selectors from newly introduced scan markup classes', () => {
  const html = readPrototype()
    .replace('<div class="scan-stage">', '<div class="scan-stage"><div class="camera-feed"></div>')
    .replace('</style>', '.camera-feed{background-image:url("https://tracker.example/frame.jpg")}</style>');
  assert.throws(() => assertQrOnlyScanner(html));
});

test('does not treat class names containing video as video type selectors', () => {
  const html = readPrototype().replace(
    '</style>',
    '.video-card{background-image:url("https://unrelated.example/card.jpg")}</style>',
  );
  assert.doesNotThrow(() => assertQrOnlyScanner(html));
});

test('resolves nested custom properties used by scanner CSS before checking media', () => {
  const html = readPrototype().replace(
    '</style>',
    ':root{--scanner-surface:var(--private-art);--private-art:image-set(url("https://tracker.example/frame.jpg") 1x)}.scan-stage{background:var(--scanner-surface)}</style>',
  );
  assert.throws(() => assertQrOnlyScanner(html));
});

test('decodes escaped scanner selectors and media schemes before checking CSS', () => {
  const html = readPrototype().replace(
    '</style>',
    ':root{--scanner-escaped:\\75\\72\\6c(\\68\\74\\74\\70\\73\\3a//tracker.example/frame.jpg)}.scan\\2d stage{background:var(--scanner-escaped)}</style>',
  );
  assert.throws(() => assertQrOnlyScanner(html));
});

test('keeps the camera permission primer explicit about image retention', () => {
  assert.match(screen(readPrototype(), 'camperm'), /No images are saved/i);
});

test('keeps saved contact actions legible on the warm sheet', () => {
  const html = readPrototype();
  assert.match(html, /#connected \.minipill:not\(\.li\)\{[^}]*color:var\(--ink\)/);
  assert.match(html, /#connected \.minipill:not\(\.li\) svg\{[^}]*stroke:var\(--ink\)/);
});

test('uses dark utility icons on the light contact detail surface', () => {
  const html = readPrototype();
  const detail = screen(html, 'detail');
  assert.match(html, /#detail \.record svg\{[^}]*stroke:var\(--ink\)/);
  assert.match(html, /#detail \.inforow>svg:first-child\{[^}]*stroke:var\(--ink\)/);
  assert.match(detail, /style="stroke:none;fill:#0A66C2"/);
});

test('keeps Task 4 controls at the 44px and 12px accessibility floors', () => {
  const html = readPrototype();
  const tagRule = html.match(/\.nchip\{([^}]*)\}/);
  const reviewSubtitleRule = html.match(/\.scan-review \.review-title span\{([^}]*)\}/);
  const reviewButtonRule = html.match(/\.scan-review button\{([^}]*)\}/);
  assert.ok(tagRule, 'Task 4 tag buttons should have a CSS rule');
  assert.match(tagRule[1], /min-height:(?:4[4-9]|[5-9]\d|\d{3,})px/);
  assert.ok(reviewSubtitleRule, 'scanner review subtitle should have a CSS rule');
  assert.match(reviewSubtitleRule[1], /font-size:(?:1[2-9]|[2-9]\d|\d{3,})px/);
  assert.ok(reviewButtonRule, 'scanner review buttons should have a CSS rule');
  assert.match(reviewButtonRule[1], /min-height:(?:4[4-9]|[5-9]\d|\d{3,})px/);
  assert.match(reviewButtonRule[1], /font:[^;]*(?:1[2-9]|[2-9]\d|\d{3,})px/);
});

test('uses semantic controls for saved and detail contact actions', () => {
  const html = readPrototype();
  const saved = screen(html, 'connected');
  const detail = screen(html, 'detail');
  assert.match(saved, /<a class="minipill li" data-person-link="linkedin"/);
  assert.match(saved, /<button type="button" class="minipill" data-person-action="copy-email"/);
  assert.match(detail, /<button type="button" class="inforow tap" data-person-action="copy-email"/);
  assert.match(detail, /<button type="button" class="inforow tap" data-person-action="copy-phone"/);
  assert.match(detail, /<a class="inforow tap" data-person-link="linkedin"/);
  assert.doesNotMatch(saved, /<span class="minipill[^>]+onclick=/);
  assert.doesNotMatch(detail, /<div class="inforow tap"[^>]+onclick=/);
});

test('uses semantic controls for event utilities and live connection rows', () => {
  const html = readPrototype();
  const event = screen(html, 'event');
  for (const destination of ['agenda', 'maps', 'venue-map', 'whatsapp', 'feedback']) {
    assert.match(event, new RegExp(`<a[^>]+class="hubcard[^>]+data-event-link="${destination}"`));
  }
  assert.match(event, /<button[^>]+class="hubcard[^>]+data-action="copy-wifi"/);
  assert.match(event, /data-bind="wifi-name"/);
  assert.match(event, /data-bind="wifi-help"/);
  assert.doesNotMatch(event, /data-bind="agenda-count"/);
  assert.doesNotMatch(event, /data-route="agenda"/);
  assert.match(readFileSync(viewsPath, 'utf8'), /row\.dataset\.action = 'open-person'/);
});

test('gives agenda and people searches persistent accessible labels', () => {
  const html = readPrototype();
  assert.match(screen(html, 'agenda'), /<label class="sr-only" for="agenda-search">Search sessions<\/label>/);
  assert.match(screen(html, 'list'), /<label class="sr-only" for="people-search">Search attendees by name, role, company, or interests<\/label>/);
});

test('People includes a privacy-safe discovery directory and delegated request actions', () => {
  const people = screen(readPrototype(), 'list');
  assert.match(people, /data-bind="directory-section"/);
  assert.match(people, /data-bind="directory-count"/);
  assert.match(people, /data-list="directory"/);
  assert.match(people, /data-bind="directory-empty"/);
  assert.match(readFileSync(viewsPath, 'utf8'), /dataset\.action = 'request-connection'/);
  assert.match(readFileSync(viewsPath, 'utf8'), /dataset\.action = 'respond-connection'/);
});

test('unconnected directory search keeps role and interests server-side', () => {
  const migration = readFileSync(discoveryMigrationPath, 'utf8');
  const directoryFunction = migration.match(
    /create or replace function public\.search_event_directory[\s\S]*?(?=create or replace function public\.send_connect_request)/,
  )?.[0] ?? '';
  const returnedShape = directoryFunction.match(/returns table \(([\s\S]*?)\)\s*language sql/)?.[1] ?? '';

  assert.match(directoryFunction, /search_query text default ''/);
  assert.match(directoryFunction, /profile\.job_title/);
  assert.match(directoryFunction, /array_to_string\(profile\.tags, ' '\)/);
  assert.doesNotMatch(returnedShape, /first_name|last_name|job_title|profile_tags|email|phone/);
  assert.match(migration, /grant execute on function public\.search_event_directory\(uuid, text\)\s+to authenticated/);
  assert.doesNotMatch(migration, /grant execute on function public\.search_event_directory\(uuid\) to/);
});

test('public profile photos use owner-scoped writes without exposing contact data or bucket listing', () => {
  const migration = readFileSync(publicProfileMigrationPath, 'utf8');
  const directoryFunction = migration.match(
    /create function public\.search_event_directory[\s\S]*?(?=revoke all on function public\.search_event_directory)/,
  )?.[0] ?? '';
  const returnedShape = directoryFunction.match(/returns table \(([\s\S]*?)\)\s*language sql/)?.[1] ?? '';

  assert.match(migration, /insert into storage\.buckets[\s\S]*?'profile-photos'[\s\S]*?true[\s\S]*?5242880/i);
  assert.match(migration, /for insert\s+to authenticated[\s\S]*?storage\.foldername\(name\)[\s\S]*?auth\.uid\(\)/i);
  assert.match(migration, /for delete\s+to authenticated[\s\S]*?owner_id\s*=\s*\(select auth\.uid\(\)\)::text/i);
  assert.doesNotMatch(migration, /for select[\s\S]*?profile-photos/i);
  for (const column of ['avatar_url text', 'job_title text', 'profile_tags text[]', 'attendee_type text']) {
    assert.match(returnedShape, new RegExp(column.replace('[]', '\\[\\]')));
  }
  assert.doesNotMatch(returnedShape, /email|phone/);
  assert.match(migration, /grant execute on function public\.search_event_directory\(uuid, text\)\s+to authenticated/);
});

test('connect request foreign keys keep deletion and lookup paths indexed', () => {
  const migration = readFileSync(requestIndexMigrationPath, 'utf8');
  assert.match(
    migration,
    /create index connect_requests_requester_idx\s+on public\.connect_requests \(requester_attendee_id\)/i,
  );
});

test('keeps Task 3 controls and support text at accessible minimum sizes', () => {
  const html = readPrototype();
  for (const selector of ['.walletbtn', '.chip', '.profile-row input', '.signout button']) {
    const rule = html.match(new RegExp(`${selector.replace('.', '\\.') }\\{([^}]*)\\}`));
    assert.ok(rule, `${selector} should have a CSS rule`);
    assert.match(rule[1], /min-height:(?:4[4-9]|[5-9]\d|\d{3,})px/);
  }
  for (const selector of ['.event-meta small', '.profile-group-title', '.profile-row label', '.agenda-date']) {
    const rule = html.match(new RegExp(`${selector.replace('.', '\\.') }\\{([^}]*)\\}`));
    assert.ok(rule, `${selector} should have a CSS rule`);
    assert.match(rule[1], /font-size:(?:1[2-9]|[2-9]\d|\d{3,})px/);
  }
});

test('compensates hub headers for the device top safe area', () => {
  const html = readPrototype();
  for (const selector of ['.pagehead', '.hub-photo-header']) {
    const rule = html.match(new RegExp(`${selector.replace('.', '\\.') }\\{([^}]*)\\}`));
    assert.ok(rule, `${selector} should have a CSS rule`);
    assert.match(rule[1], /env\(safe-area-inset-top\)/);
  }
});

test('keeps Event Lens metadata clear of the overlapping content sheet', () => {
  const html = readPrototype();
  const headerRule = html.match(/\.hub-photo-header\{([^}]*)\}/);
  const sheetRule = html.match(/\.hub-sheet\{([^}]*)\}/);
  assert.ok(headerRule, 'Event Lens photo header should have a CSS rule');
  assert.ok(sheetRule, 'Event Lens content sheet should have a CSS rule');

  const bottomPadding = headerRule[1].match(/padding:max\([^;]+\)\s+\d+px\s+(\d+)px/);
  const sheetOverlap = sheetRule[1].match(/margin-top:-(\d+)px/);
  assert.ok(bottomPadding, 'photo header should define bottom padding');
  assert.ok(sheetOverlap, 'content sheet should define its overlap');
  assert.ok(
    Number(bottomPadding[1]) - Number(sheetOverlap[1]) >= 36,
    'date and venue need a full line-height plus 20px before the content sheet',
  );
});

test('returns from profile to the hub screen that opened it', () => {
  const html = readPrototype();
  assert.match(screen(html, 'event'), /data-action="open-profile" data-origin="event"/);
  assert.match(screen(html, 'list'), /data-action="open-profile" data-origin="list"/);
  assert.match(screen(html, 'settings'), /data-action="close-profile"/);
  assert.match(readFileSync(appPath, 'utf8'), /profileReturnScreen = target\.dataset\.origin/);
  assert.match(readFileSync(appPath, 'utf8'), /action === 'close-profile'\) await route\(profileReturnScreen\)/);
});

test('shows the scan-first CTA only when the collection is empty', () => {
  const html = readPrototype();
  assert.match(screen(html, 'list'), /id="scan-first-cta"/);
  assert.match(screen(html, 'list'), /data-bind="scan-first-cta"/);
  assert.match(readFileSync(viewsPath, 'utf8'), /data-bind=\"scan-first-cta\"[\s\S]*element\.hidden = hasPeople/);
});

test('makes badge setup optional details editable', () => {
  const onboard = screen(readPrototype(), 'onboard');
  assert.match(onboard, /<input[^>]+id="linkedin"[^>]+type="url"/);
  assert.match(onboard, /<input[^>]+id="conversation-prompt"[^>]+type="text"/);
  assert.match(onboard, /<label class="optional-row" for="linkedin">/);
  assert.match(onboard, /<label class="optional-row" for="conversation-prompt">/);
});

test('uses one centered SVG field-icon system throughout onboarding', () => {
  const html = readPrototype();
  const onboard = screen(html, 'onboard');
  const fieldIcons = ['person', 'briefcase', 'building', 'pin', 'linkedin', 'tags', 'conversation'];

  for (const name of fieldIcons) {
    const icon = new RegExp(`<span[^>]+class="optional-icon"[^>]+data-field-icon="${name}"[^>]+aria-hidden="true"[^>]*>\\s*<svg`);
    assert.match(onboard, icon, `onboarding should use the ${name} SVG icon`);
  }
  assert.equal((onboard.match(/data-field-icon="person"/g) ?? []).length, 2);
  assert.equal((onboard.match(/data-field-icon=/g) ?? []).length, 8);
  assert.doesNotMatch(onboard, /<span class="optional-icon">(?:Aa|✦|⌂|◎|in|\?)<\/span>/);
  assert.match(html, /\.optional-row>\.optional-icon\{[^}]*display:grid[^}]*place-items:center[^}]*margin-top:0/);
  assert.match(html, /\.optional-icon svg\{[^}]*width:18px[^}]*height:18px[^}]*stroke:currentColor/);
  assert.match(html, /\.optional-copy>span\{/);
});

test('gives Profile a compact aligned icon system with a brand-correct LinkedIn treatment', () => {
  const html = readPrototype();
  const profile = screen(html, 'settings');
  const fieldIcons = ['person', 'briefcase', 'building', 'pin', 'linkedin', 'tags', 'conversation'];

  for (const name of fieldIcons) {
    const icon = new RegExp(`<span[^>]+class="profile-field-icon"[^>]+data-field-icon="${name}"[^>]+aria-hidden="true"[^>]*>\\s*<svg`);
    assert.match(profile, icon, `Profile should use the ${name} field icon`);
  }
  assert.equal((profile.match(/data-field-icon="person"/g) ?? []).length, 2);
  assert.doesNotMatch(profile, /class="optional-icon"/);
  assert.match(profile, /class="profile-field-icon" data-field-icon="linkedin"[\s\S]*?<svg[^>]+fill="currentColor"/);
  assert.match(html, /\.profile-field-icon\{[^}]*width:32px[^}]*height:32px[^}]*display:grid[^}]*place-items:center[^}]*background:#eeede8[^}]*color:#111/);
  assert.match(html, /\.profile-field-icon\[data-field-icon="linkedin"\]\{[^}]*background:#e8f2fc[^}]*color:#0a66c2/);
  assert.match(html, /\.profile-field-icon\[data-field-icon="linkedin"\] svg\{[^}]*fill:currentColor[^}]*stroke:none/);
  assert.match(html, /\.profile-field\{[^}]*grid-template-columns:32px minmax\(0,1fr\)/);
});

test('uses a clear three-dot conversation icon in Profile', () => {
  const html = readPrototype();
  const profile = screen(html, 'settings');
  const conversationIcon = profile.match(/data-field-icon="conversation"[\s\S]*?<\/svg>/)?.[0] ?? '';
  assert.equal((conversationIcon.match(/class="icon-dot"/g) ?? []).length, 3);
  assert.match(html, /\.profile-field-icon \.icon-dot\{[^}]*fill:currentColor[^}]*stroke:none/);
  assert.match(html, /\.optional-icon \.icon-dot\{[^}]*fill:currentColor[^}]*stroke:none/);
});

test('keeps Profile, directory, and event metadata compact on phone screens', () => {
  const html = readPrototype();
  const profileRow = html.match(/\.profile-row\{([^}]*)\}/)?.[1] ?? '';
  const directoryCard = html.match(/\.directory-person\{([^}]*)\}/)?.[1] ?? '';
  const directoryActions = html.match(/\.directory-actions\{([^}]*)\}/)?.[1] ?? '';
  const eventMeta = html.match(/\.event-meta\{([^}]*)\}/)?.[1] ?? '';

  assert.ok(Number(profileRow.match(/min-height:(\d+)px/)?.[1]) <= 64);
  assert.match(directoryCard, /display:grid/);
  assert.match(directoryCard, /grid-template-columns:minmax\(0,1fr\) auto/);
  assert.match(directoryActions, /margin-top:0/);
  assert.ok(Number(eventMeta.match(/padding:(\d+)px/)?.[1]) <= 12);
});

test('keeps Profile actions in the document flow and clear of phone safe areas', () => {
  const html = readPrototype();
  const profile = screen(html, 'settings');

  assert.match(profile, /class="profile-back"[^>]+aria-label="Close profile"[\s\S]*?<svg/);
  assert.doesNotMatch(profile, /aria-label="Close profile"[^>]*>×<\/button>/);
  assert.match(profile, /class="profile-save[^"]*"[\s\S]*?data-action="save-profile"/);
  assert.doesNotMatch(profile, /class="profiledock"/);
  assert.match(html, /\.profile-save\{[^}]*position:static/);
  assert.match(html, /\.profile-groups\{[^}]*padding:[^}]*max\(28px,env\(safe-area-inset-bottom\)\)/);
});

test('makes approved discovery profile fields editable and understandable on mobile', () => {
  const profile = screen(readPrototype(), 'settings');

  assert.match(profile, /id="profile-first-name"[^>]+data-profile-field="firstName"/);
  assert.match(profile, /id="profile-last-name"[^>]+data-profile-field="lastName"/);
  assert.match(profile, /id="profile-company"[^>]+placeholder="Add company"/);
  assert.match(profile, /id="profile-location"[^>]+data-profile-field="location"/);
  assert.match(profile, /id="profile-tags"[^>]+data-profile-field="profileTags"/);
  assert.match(profile, /id="icebreaker"[^>]+placeholder="Add a conversation starter"/);
  assert.match(profile, /id="profile-linkedin"[^>]+data-profile-field="linkedinUrl"/);
  assert.doesNotMatch(profile, /id="profile-linkedin"[^>]+readonly/);
  assert.doesNotMatch(profile, /id="profile-avatar"/);
});

test('keeps field icons fixed and form copy flexible on phone-width layouts', () => {
  const html = readPrototype();
  assert.match(html, /\.optional-icon\{[^}]*width:36px[^}]*height:36px[^}]*flex:0 0 36px[^}]*overflow:hidden/);
  assert.match(html, /\.optional-copy\{[^}]*flex:1[^}]*min-width:0/);
  assert.match(html, /\.optional-input\{[^}]*width:100%/);
});

test('includes a sponsor rapid-capture mode', () => {
  const html = readPrototype();
  const sponsor = screen(html, 'sponsor');
  assert.match(sponsor, /Sponsor capture/);
  assert.match(sponsor, /data-bind="sponsor-count"/);
  assert.match(sponsor, /data-bind="sponsor-consent"/);
  assert.match(sponsor, /Scan next/);
  assert.match(html, /class="actiondock/);
  assert.match(html, /#sponsor \.statewrap\{[^}]*padding-top:124px/);
});

test('keeps sponsor and recovery states actionable', () => {
  const html = readPrototype();
  assert.match(screen(html, 'sponsor'), /Scan next badge/);
  assert.match(screen(html, 'sponsor'), /Add a private note|Add a note/);
  assert.match(screen(html, 'camdenied'), /Open Settings[\s\S]*My QR/);
  assert.match(screen(html, 'qrerror'), /not a DDX badge|isn’t a DDX badge/i);
  assert.match(screen(html, 'autherror'), /Send a new code/);
  assert.match(screen(html, 'networkerror'), /Saved on this device[\s\S]*Pending sync/i);
  assert.match(screen(html, 'settings'), /data-action="open-review-menu"/);
  assert.match(readFileSync(appPath, 'utf8'), /function setScenario\(name\)/);
});

test('opens review scenarios from Profile as an accessible dialog', () => {
  const html = readPrototype();
  const profile = screen(html, 'settings');
  assert.match(profile, /Review states/);
  assert.match(profile, /data-action="open-review-menu"/);
  assert.match(html, /id="scenariomenu"[^>]+role="dialog"[^>]+aria-modal="true"[^>]+tabindex="-1"[^>]+hidden/);
  assert.match(html, /data-scenario="invalid-qr"[^>]*>Invalid QR/);
  assert.match(html, /data-scenario="self-scan"[^>]*>Self scan/);
  assert.match(html, /data-scenario="duplicate-scan"[^>]*>Duplicate scan/);
  assert.match(readFileSync(viewsPath, 'utf8'), /function openDialog\(trigger\)[\s\S]*dialogReturnFocus = trigger[\s\S]*dialog\.focus/);
  assert.match(readFileSync(viewsPath, 'utf8'), /function closeDialog\([\s\S]*dialogReturnFocus\?\.focus/);
  assert.match(readFileSync(appPath, 'utf8'), /event\.key === 'Escape'[\s\S]*views\.closeDialog/);
});

test('restores focus when the review dialog is dismissed', () => {
  const html = readPrototype();
  const modules = readLiveModules();
  assert.match(modules, /function closeDialog\([\s\S]*if \(restoreFocus\) dialogReturnFocus\?\.focus/);
  assert.match(html, /data-action="close-review-menu"/);
  assert.match(modules, /event\.key === 'Escape'[\s\S]*views\.closeDialog/);
});

test('renders distinct invalid, self, and duplicate QR recovery copy', () => {
  const html = readPrototype();
  const recovery = screen(html, 'qrerror');
  assert.match(recovery, /id="qrerror-title"/);
  assert.match(recovery, /id="qrerror-copy"/);
  assert.match(recovery, /id="qrerror-primary"/);
  assert.match(recovery, /id="qrerror-secondary"/);
  const views = readFileSync(viewsPath, 'utf8');
  assert.match(views, /const QR_ERROR_COPY[\s\S]*invalid:[\s\S]*isn’t a DDX badge/i);
  assert.match(views, /self:[\s\S]*cannot connect to your own badge/i);
  assert.match(views, /duplicate:[\s\S]*already saved/i);
  assert.match(views, /function showError\(error/);
  assert.match(views, /invalid:[\s\S]*primaryLabel: 'Scan again'[\s\S]*secondaryLabel: 'My QR'/);
});

test('exposes the controlled sponsor consent and count surface', () => {
  const html = readPrototype();
  const sponsor = screen(html, 'sponsor');
  assert.match(sponsor, /id="sponsor-count"/);
  assert.match(sponsor, /id="sponsor-count-value"/);
  assert.match(sponsor, /data-bind="sponsor-consent"/);
});

test('retains reduced-motion fallbacks', () => {
  const html = readPrototype();
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.match(html, /animation:none\s*!important/);
});

test('supports direct links to each review screen', () => {
  assert.equal(resolveInitialScreen({
    hash: '#agenda', session: null, profileComplete: false, pendingScan: null,
  }), 'signin');
  assert.equal(resolveInitialScreen({
    hash: '#agenda', session: {}, profileComplete: true, pendingScan: null,
  }), 'agenda');
  assert.equal(resolveInitialScreen({
    hash: '#qrteaser', session: null, profileComplete: false, pendingScan: null,
  }), 'signin');
});

test('keeps the accessible error panel visible outside every routed screen', () => {
  const html = readPrototype();
  const panel = html.match(/<div\b[^>]*data-error-panel[^>]*>/i);
  assert.ok(panel, 'a global error panel should exist');
  assert.match(panel[0], /role="alert"/i);
  assert.match(panel[0], /aria-live="assertive"/i);
  const panelIndex = html.indexOf(panel[0]);
  for (const candidate of html.matchAll(/<section\b[^>]*class="[^"]*\bscreen\b[^"]*"[^>]*>[\s\S]*?<\/section>/gi)) {
    assert.ok(
      panelIndex < candidate.index || panelIndex >= candidate.index + candidate[0].length,
      'the global error panel must not be hidden with an inactive screen',
    );
  }
});

test('gives editable profile fields a visible keyboard focus treatment', () => {
  const html = readPrototype();
  const rowRule = html.match(/\.profile-row:focus-within\{([^}]*)\}/);
  const rule = html.match(/\.profile-row input:focus-visible\{([^}]*)\}/);
  assert.ok(rowRule, 'the active profile row should define a focus-within state');
  assert.match(rowRule[1], /background/);
  assert.match(rowRule[1], /box-shadow/);
  assert.ok(rule, 'profile inputs should define a focus-visible rule');
  assert.match(rule[1], /box-shadow:\s*inset\s+0\s+-2px/);
  assert.doesNotMatch(rule[1], /outline:\s*2px/);
});

test('hardens mobile layout and accessibility', () => {
  const html = readPrototype();
  assert.match(html, /env\(safe-area-inset-bottom\)/);
  assert.match(html, /min-(?:width|height):44px/);
  assert.match(html, /:focus-visible/);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /role="dialog"/);
  assert.match(readLiveModules(), /screenFromHash\(hash\)/);
  assert.match(readLiveModules(), /writeHash/);
});

test('uses live module rendering without embedded attendee fixtures', () => {
  const html = readPrototype();
  assert.match(html, /\/src\/app\.js/);
  assert.match(html, /data-person-bind="name"/);
  assert.doesNotMatch(html, /Gauravi Linjara|Maya Chen|Jordan Reyes|Amara Okafor/);
  assert.doesNotMatch(html, /maya@|linkedin\.com\/in\/maya|\+1\s*619/i);
  assert.doesNotMatch(html, /service_role|sb_secret_/i);
});

test('exposes stable live bindings and delegated actions without production fixtures', () => {
  const html = readPrototype();
  assert.match(html, /data-bind="event-name"/);
  assert.match(html, /data-bind="current-user-name"/);
  assert.match(html, /data-list="agenda"/);
  assert.match(html, /data-list="connections"/);
  assert.match(html, /data-action="request-otp"/);
  assert.match(html, /data-action="verify-otp"/);
  assert.match(html, /data-action="start-camera"/);
  assert.match(html, /data-action="simulate-maya"/);
  assert.doesNotMatch(html, /\son(?:click|input|change|submit|keydown|paste)=/i);
  assert.doesNotMatch(html, /const PEOPLE\s*=|const SESSIONS\s*=|PROTOTYPE_CODE/);
});

test('ships the live verifier command and complete tester handoff', () => {
  assert.ok(existsSync(liveVerifierPath), 'live verifier should exist');
  const packageJson = JSON.parse(readFileSync(packagePath, 'utf8'));
  assert.equal(packageJson.scripts?.['verify:live'], 'node scripts/verify-live.mjs');

  const readme = readFileSync(readmePath, 'utf8');
  for (const heading of [
    'Local setup',
    'Email OTP',
    'Review mode',
    'Synthetic QR test',
    'Security notes',
  ]) {
    assert.match(readme, new RegExp(`^## ${heading}$`, 'm'));
  }
});

test('live verifier fails closed before network access when any temporary value is absent', () => {
  const required = {
    DDX_TEST_EMAIL: 'temporary.tester@example.test',
    DDX_TEST_OTP: '846201',
    VITE_SUPABASE_URL: 'https://temporary-project.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abcdefghijklmnopqrstuvwxyz012345',
  };

  for (const missing of Object.keys(required)) {
    const env = { ...required };
    delete env[missing];
    const result = spawnSync(process.execPath, [liveVerifierPath], {
      cwd: resolve(here, '..'),
      env,
      encoding: 'utf8',
      timeout: 2_000,
    });
    assert.notEqual(result.status, 0, `${missing} should be required`);
    assert.equal(result.signal, null, `${missing} check should terminate without timing out`);
    assert.equal(result.stdout, 'config: fail\nverify: fail\n');
    assert.equal(result.stderr, '');
    for (const value of Object.values(env)) {
      assert.doesNotMatch(`${result.stdout}${result.stderr}`, new RegExp(escapeRegExp(value)));
    }
  }
});

test('live verifier proves one durable Maya connection and removes only its temporary note', async () => {
  const { runLiveVerification } = await import(liveVerifierPath);
  const fixture = liveVerifierFixture();
  const output = [];
  const env = {
    DDX_TEST_EMAIL: 'temporary.tester@example.test',
    DDX_TEST_OTP: '846201',
    VITE_SUPABASE_URL: 'https://temporary-project.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abcdefghijklmnopqrstuvwxyz012345',
  };

  assert.equal(await runLiveVerification({
    env,
    createClientImpl: fixture.createClientImpl,
    writeLine: (line) => output.push(line),
  }), true);

  assert.deepEqual(fixture.calls.auth, [{
    email: env.DDX_TEST_EMAIL,
    token: env.DDX_TEST_OTP,
    type: 'email',
  }]);
  assert.deepEqual(fixture.calls.functions, [
    {
      name: 'connect-qr',
      body: {
        payload: 'ddx://connect/v1/Y4n8Kp2vQ7mR5xT9cL3dW6sF1hJ8zB4uN0aE7gC2',
        eventId: fixture.ids.event,
      },
    },
    {
      name: 'connect-qr',
      body: {
        payload: 'ddx://connect/v1/Y4n8Kp2vQ7mR5xT9cL3dW6sF1hJ8zB4uN0aE7gC2',
        eventId: fixture.ids.event,
      },
    },
  ]);
  assert.equal(fixture.calls.upserts.length, 1);
  assert.equal(fixture.calls.upserts[0].connection_id, fixture.ids.connection);
  assert.equal(fixture.calls.upserts[0].owner_attendee_id, fixture.ids.owner);
  assert.match(fixture.calls.upserts[0].note, /^DDX live verifier temporary note /);
  assert.deepEqual(fixture.calls.upserts[0].tags, ['ddx-live-verifier']);
  assert.deepEqual(fixture.calls.deletes, [{
    connection_id: fixture.ids.connection,
    owner_attendee_id: fixture.ids.owner,
    note: fixture.calls.upserts[0].note,
  }]);
  assert.equal(fixture.note, null);
  assert.equal(fixture.calls.signOut, 1);
  assert.deepEqual(output, [
    'config: pass',
    'auth: pass',
    'context: pass',
    'qr:first: pass',
    'qr:repeat: pass',
    'connection: pass',
    'note:write: pass',
    'note:read: pass',
    'note:delete: pass',
    'signout: pass',
    'verify: pass',
  ]);
  for (const privateValue of [
    ...Object.values(env),
    'private-jwt-value',
    'maya.chen@example.com',
    '+1 619-555-0101',
    'https://www.linkedin.com/in/ddx-demo-maya',
    'ddx://connect/v1/Y4n8Kp2vQ7mR5xT9cL3dW6sF1hJ8zB4uN0aE7gC2',
  ]) {
    assert.doesNotMatch(output.join('\n'), new RegExp(escapeRegExp(privateValue)));
  }
});

test('live verifier rejects a non-Maya person returned for the Maya payload', async () => {
  const { runLiveVerification } = await import(liveVerifierPath);
  const fixture = liveVerifierFixture({
    scannedAttendeeId: 'a7700000-0000-4000-8000-000000000002',
  });
  const output = [];

  const passed = await runLiveVerification({
    env: {
      DDX_TEST_EMAIL: 'temporary.tester@example.test',
      DDX_TEST_OTP: '846201',
      VITE_SUPABASE_URL: 'https://temporary-project.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abcdefghijklmnopqrstuvwxyz012345',
    },
    createClientImpl: fixture.createClientImpl,
    writeLine: (line) => output.push(line),
  });

  assert.equal(passed, false);
  assert.equal(fixture.calls.functions.length, 1);
  assert.equal(fixture.calls.signOut, 1);
  assert.deepEqual(fixture.calls.upserts, []);
  assert.deepEqual(output, [
    'config: pass',
    'auth: pass',
    'context: pass',
    'qr:first: fail',
    'signout: pass',
    'verify: fail',
  ]);
});

test('live verifier rejects multiple event-Maya connections even when response IDs agree', async () => {
  const { runLiveVerification } = await import(liveVerifierPath);
  const fixture = liveVerifierFixture({
    additionalConnectionIds: ['c7700000-0000-4000-8000-000000000002'],
  });
  const output = [];

  const passed = await runLiveVerification({
    env: {
      DDX_TEST_EMAIL: 'temporary.tester@example.test',
      DDX_TEST_OTP: '846201',
      VITE_SUPABASE_URL: 'https://temporary-project.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abcdefghijklmnopqrstuvwxyz012345',
    },
    createClientImpl: fixture.createClientImpl,
    writeLine: (line) => output.push(line),
  });

  assert.equal(passed, false);
  assert.equal(fixture.calls.functions.length, 2);
  assert.equal(fixture.calls.signOut, 1);
  assert.deepEqual(fixture.calls.upserts, []);
  assert.deepEqual(output, [
    'config: pass',
    'auth: pass',
    'context: pass',
    'qr:first: pass',
    'qr:repeat: pass',
    'connection: fail',
    'signout: pass',
    'verify: fail',
  ]);
});

test('live verifier rejects malformed authenticated and protected-read shapes', async () => {
  const { runLiveVerification } = await import(liveVerifierPath);
  const scenarios = [
    { fixture: liveVerifierFixture({ stringSession: true }), failedStep: 'auth' },
    { fixture: liveVerifierFixture({ sparseContext: true }), failedStep: 'context' },
    { fixture: liveVerifierFixture({ sparseConnection: true }), failedStep: 'connection' },
  ];

  const results = await Promise.all(scenarios.map(async ({ fixture, failedStep }) => {
    const output = [];
    const passed = await runLiveVerification({
      env: {
        DDX_TEST_EMAIL: 'temporary.tester@example.test',
        DDX_TEST_OTP: '846201',
        VITE_SUPABASE_URL: 'https://temporary-project.supabase.co',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abcdefghijklmnopqrstuvwxyz012345',
      },
      createClientImpl: fixture.createClientImpl,
      writeLine: (line) => output.push(line),
    });
    return { failedStep, fixture, output, passed };
  }));

  assert.deepEqual(results.map(({ passed }) => passed), [false, false, false]);
  assert.deepEqual(results.map(({ failedStep, output }) => output.includes(`${failedStep}: fail`)), [
    true, true, true,
  ]);
  assert.deepEqual(results.map(({ fixture }) => fixture.calls.signOut), [1, 1, 1]);
  assert.deepEqual(results.map(({ fixture }) => fixture.calls.upserts.length), [0, 0, 0]);
});

test('live verifier rejects adversarial boundary records without reading getters', async () => {
  const { runLiveVerification } = await import(liveVerifierPath);
  let getterReads = 0;
  const scenarios = [
    liveVerifierFixture({
      authResultFactory: ({ session, user }) => Object.assign(
        Object.create({ inherited: true }),
        { session, user },
      ),
    }),
    liveVerifierFixture({
      authResultFactory: ({ session, user }) => {
        const result = { session };
        Object.defineProperty(result, 'user', {
          enumerable: true,
          get() {
            getterReads += 1;
            return user;
          },
        });
        return result;
      },
    }),
    liveVerifierFixture({
      deleteReceiptFactory: (connectionId) => Object.assign(
        Object.create({ inherited: true }),
        { connection_id: connectionId },
      ),
    }),
    liveVerifierFixture({
      deleteReceiptFactory: (connectionId) => {
        const receipt = {};
        Object.defineProperty(receipt, 'connection_id', {
          enumerable: true,
          get() {
            getterReads += 1;
            return connectionId;
          },
        });
        return receipt;
      },
    }),
  ];

  const results = await Promise.all(scenarios.map(async (fixture) => {
    const output = [];
    const passed = await runLiveVerification({
      env: {
        DDX_TEST_EMAIL: 'temporary.tester@example.test',
        DDX_TEST_OTP: '846201',
        VITE_SUPABASE_URL: 'https://temporary-project.supabase.co',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abcdefghijklmnopqrstuvwxyz012345',
      },
      createClientImpl: fixture.createClientImpl,
      writeLine: (line) => output.push(line),
    });
    return { fixture, output, passed };
  }));

  assert.deepEqual(results.map(({ passed }) => passed), [false, false, false, false]);
  assert.equal(getterReads, 0, 'boundary validation must not invoke accessors');
  assert.deepEqual(results.map(({ fixture }) => fixture.calls.signOut), [1, 1, 1, 1]);
});

test('live verifier rejects adversarial oversized or sparse auth and connection arrays', async () => {
  const { runLiveVerification } = await import(liveVerifierPath);
  const identity = {
    id: '17700000-0000-4000-8000-000000000001',
    user_id: 'b7700000-0000-4000-8000-000000000099',
    identity_id: '27700000-0000-4000-8000-000000000001',
    provider: 'email',
    identity_data: { email: 'temporary.tester@example.test' },
    created_at: '2026-08-14T11:59:00Z',
    last_sign_in_at: '2026-08-14T12:00:00Z',
    updated_at: '2026-08-14T12:00:00Z',
  };
  const scenarios = [
    liveVerifierFixture({ authIdentities: new Array(100_001).fill(identity) }),
    liveVerifierFixture({ authIdentities: [{ arbitrary: { nested: 'projection' } }] }),
    liveVerifierFixture({ authFactors: [{ arbitrary: { nested: 'projection' } }] }),
    liveVerifierFixture({
      connectionRowsFactory: ({ connectionRow }) => {
        const rows = new Array(100_001);
        rows[0] = connectionRow();
        return rows;
      },
    }),
    liveVerifierFixture({
      connectionRowsFactory: ({ connectionRow }) => [
        connectionRow(),
        ...Array.from({ length: 2_000 }, () => connectionRow(
          'c7700000-0000-4000-8000-000000000002',
          'a7700000-0000-4000-8000-000000000002',
        )),
      ],
    }),
  ];

  const results = await Promise.all(scenarios.map(async (fixture) => {
    const output = [];
    const passed = await runLiveVerification({
      env: {
        DDX_TEST_EMAIL: 'temporary.tester@example.test',
        DDX_TEST_OTP: '846201',
        VITE_SUPABASE_URL: 'https://temporary-project.supabase.co',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abcdefghijklmnopqrstuvwxyz012345',
      },
      createClientImpl: fixture.createClientImpl,
      writeLine: (line) => output.push(line),
    });
    return { fixture, output, passed };
  }));

  assert.deepEqual(results.map(({ passed }) => passed), [false, false, false, false, false]);
  assert.deepEqual(results.map(({ fixture }) => fixture.calls.signOut), [1, 1, 1, 1, 1]);
  assert.deepEqual(results.map(({ fixture }) => fixture.calls.upserts.length), [0, 0, 0, 0, 0]);
});

test('live verifier accepts the pinned Supabase email identity with a valid factor', async () => {
  const { runLiveVerification } = await import(liveVerifierPath);
  const fixture = liveVerifierFixture({
    authIdentities: [{
      identity_id: '27700000-0000-4000-8000-000000000001',
      id: 'b7700000-0000-4000-8000-000000000099',
      user_id: 'b7700000-0000-4000-8000-000000000099',
      identity_data: {
        email: 'temporary.tester@example.test',
        email_verified: true,
        phone_verified: false,
        sub: 'b7700000-0000-4000-8000-000000000099',
      },
      provider: 'email',
      last_sign_in_at: '2026-08-14T12:00:00Z',
      created_at: '2026-08-14T11:59:00Z',
      updated_at: '2026-08-14T12:00:00Z',
      email: 'temporary.tester@example.test',
    }],
    authFactors: [{
      id: '37700000-0000-4000-8000-000000000001',
      friendly_name: 'Temporary authenticator',
      factor_type: 'totp',
      status: 'verified',
      created_at: '2026-08-14T11:59:00Z',
      updated_at: '2026-08-14T12:00:00Z',
      last_challenged_at: '2026-08-14T12:00:00Z',
    }],
  });
  const output = [];

  const passed = await runLiveVerification({
    env: {
      DDX_TEST_EMAIL: 'temporary.tester@example.test',
      DDX_TEST_OTP: '846201',
      VITE_SUPABASE_URL: 'https://temporary-project.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abcdefghijklmnopqrstuvwxyz012345',
    },
    createClientImpl: fixture.createClientImpl,
    writeLine: (line) => output.push(line),
  });

  assert.equal(fixture.calls.functions.length, 2, 'valid pinned auth should reach both QR calls');
  assert.equal(passed, true);
  assert.equal(fixture.calls.signOut, 1);
  assert.equal(output.includes('auth: fail'), false);
  assert.equal(output.at(-1), 'verify: pass');
});

test('live verifier rejects identity emails that do not match the verified auth user', async () => {
  const { runLiveVerification } = await import(liveVerifierPath);
  const identity = (email) => ({
    identity_id: '27700000-0000-4000-8000-000000000001',
    id: 'b7700000-0000-4000-8000-000000000099',
    user_id: 'b7700000-0000-4000-8000-000000000099',
    identity_data: {
      email: 'temporary.tester@example.test',
      email_verified: true,
      phone_verified: false,
      sub: 'b7700000-0000-4000-8000-000000000099',
    },
    provider: 'email',
    last_sign_in_at: '2026-08-14T12:00:00Z',
    created_at: '2026-08-14T11:59:00Z',
    updated_at: '2026-08-14T12:00:00Z',
    email,
  });
  const fixtures = [
    liveVerifierFixture({ authIdentities: [identity('   ')] }),
    liveVerifierFixture({ authIdentities: [identity('not-an-email')] }),
    liveVerifierFixture({ authIdentities: [identity('someone.else@example.test')] }),
  ];

  const results = await Promise.all(fixtures.map(async (fixture) => {
    const output = [];
    const passed = await runLiveVerification({
      env: {
        DDX_TEST_EMAIL: 'temporary.tester@example.test',
        DDX_TEST_OTP: '846201',
        VITE_SUPABASE_URL: 'https://temporary-project.supabase.co',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abcdefghijklmnopqrstuvwxyz012345',
      },
      createClientImpl: fixture.createClientImpl,
      writeLine: (line) => output.push(line),
    });
    return { fixture, output, passed };
  }));

  assert.deepEqual(results.map(({ passed }) => passed), [false, false, false]);
  assert.deepEqual(results.map(({ fixture }) => fixture.calls.functions.length), [0, 0, 0]);
  assert.deepEqual(results.map(({ fixture }) => fixture.calls.signOut), [1, 1, 1]);
  assert.deepEqual(results.map(({ output }) => output.includes('auth: fail')), [true, true, true]);
});

test('live verifier rejects adversarial non-RFC3339 context and connection timestamps', async () => {
  const { runLiveVerification } = await import(liveVerifierPath);
  const scenarios = [
    { fixture: liveVerifierFixture({ contextTimestamp: '0' }), failedStep: 'context' },
    { fixture: liveVerifierFixture({ connectionTimestamp: '0' }), failedStep: 'connection' },
  ];

  const results = await Promise.all(scenarios.map(async ({ fixture, failedStep }) => {
    const output = [];
    const passed = await runLiveVerification({
      env: {
        DDX_TEST_EMAIL: 'temporary.tester@example.test',
        DDX_TEST_OTP: '846201',
        VITE_SUPABASE_URL: 'https://temporary-project.supabase.co',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abcdefghijklmnopqrstuvwxyz012345',
      },
      createClientImpl: fixture.createClientImpl,
      writeLine: (line) => output.push(line),
    });
    return { failedStep, fixture, output, passed };
  }));

  assert.deepEqual(results.map(({ passed }) => passed), [false, false]);
  assert.deepEqual(results.map(({ failedStep, output }) => output.includes(`${failedStep}: fail`)), [
    true, true,
  ]);
  assert.deepEqual(results.map(({ fixture }) => fixture.calls.signOut), [1, 1]);
  assert.deepEqual(results.map(({ fixture }) => fixture.calls.upserts.length), [0, 0]);
});

test('live verifier rejects an unproven temporary-note deletion', async () => {
  const { runLiveVerification } = await import(liveVerifierPath);
  const fixture = liveVerifierFixture({ deleteReturnsNull: true });
  const output = [];

  const passed = await runLiveVerification({
    env: {
      DDX_TEST_EMAIL: 'temporary.tester@example.test',
      DDX_TEST_OTP: '846201',
      VITE_SUPABASE_URL: 'https://temporary-project.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abcdefghijklmnopqrstuvwxyz012345',
    },
    createClientImpl: fixture.createClientImpl,
    writeLine: (line) => output.push(line),
  });

  assert.equal(passed, false);
  assert.equal(fixture.calls.deletes.length, 1);
  assert.equal(fixture.calls.signOut, 1);
  assert.deepEqual(output.slice(-3), [
    'note:delete: fail',
    'signout: pass',
    'verify: fail',
  ]);
});

test('live verifier signs out and reports only statuses when a protected read fails', async () => {
  const { runLiveVerification } = await import(liveVerifierPath);
  const fixture = liveVerifierFixture({ failContext: true });
  const output = [];

  assert.equal(await runLiveVerification({
    env: {
      DDX_TEST_EMAIL: 'temporary.tester@example.test',
      DDX_TEST_OTP: '846201',
      VITE_SUPABASE_URL: 'https://temporary-project.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abcdefghijklmnopqrstuvwxyz012345',
    },
    createClientImpl: fixture.createClientImpl,
    writeLine: (line) => output.push(line),
  }), false);

  assert.equal(fixture.calls.signOut, 1);
  assert.deepEqual(output, [
    'config: pass',
    'auth: pass',
    'context: fail',
    'signout: pass',
    'verify: fail',
  ]);
  assert.doesNotMatch(output.join('\n'), /private context detail|42501|temporary\.tester|846201/i);
});
