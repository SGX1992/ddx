import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import test from 'node:test';

const here = dirname(fileURLToPath(import.meta.url));
const prototypePath = resolve(here, '../design/ddx-connect-hardened.html');

function readPrototype() {
  assert.ok(existsSync(prototypePath), 'hardened prototype file should exist');
  return readFileSync(prototypePath, 'utf8');
}

function screen(html, id) {
  const match = html.match(new RegExp(`<section[^>]+id="${id}"[\\s\\S]*?<\\/section>`));
  assert.ok(match, `screen #${id} should exist`);
  return match[0];
}

const requiredScreens = [
  'qrteaser', 'signin', 'sent', 'notfound', 'onboard',
  'home', 'event', 'agenda', 'list', 'settings',
  'camperm', 'scan', 'connecting', 'connected', 'detail', 'sponsor',
  'camdenied', 'qrerror', 'autherror', 'networkerror',
];

test('creates a separate hardened prototype', () => {
  assert.ok(existsSync(prototypePath));
});

test('implements the complete Event Lens screen inventory', () => {
  const html = readPrototype();
  requiredScreens.forEach((id) => screen(html, id));
  assert.equal(new Set(requiredScreens).size, 20);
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
  assert.match(screen(html, 'onboard'), /What do you do\?/);
});

test('includes the cold-scan handoff and recovery screens', () => {
  const html = readPrototype();
  const requiredScreens = ['qrteaser', 'connecting', 'autherror', 'networkerror', 'qrerror', 'camdenied'];
  requiredScreens.forEach((id) => screen(html, id));
  assert.match(screen(html, 'qrteaser'), /Sign in to save this connection/);
  assert.match(screen(html, 'networkerror'), /Try again/);
  assert.match(screen(html, 'camdenied'), /Use your phone camera instead/);
  assert.match(html, /Review hardened states/);
});

test('preserves a cold-scanned connection through authentication', () => {
  const html = readPrototype();
  assert.match(screen(html, 'qrteaser'), /You met[\s\S]*Maya/);
  assert.match(screen(html, 'qrteaser'), /scan is held safely/i);
  assert.match(screen(html, 'notfound'), /Nothing was lost/i);
  assert.match(screen(html, 'autherror'), /pending scan is safe/i);
  assert.match(html, /pendingColdScan:\s*false/);
});

test('uses the deterministic verification code', () => {
  const html = readPrototype();
  assert.match(html, /const PROTOTYPE_CODE = '481902'/);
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

test('builds the utility hub and four-place navigation', () => {
  const html = readPrototype();
  assert.match(screen(html, 'home'), /One person scans[\s\S]*both/i);
  assert.match(screen(html, 'event'), /DDX San Diego[\s\S]*September 17/i);
  assert.match(screen(html, 'agenda'), /Search sessions/);
  assert.match(screen(html, 'list'), /Search your people/);
  assert.match(screen(html, 'settings'), /What others receive/i);
  assert.match(html, /id:'scan',\s*label:'Scan'/);
  assert.doesNotMatch(html, /id:'settings',\s*label:'Profile'/);
  assert.match(html, /aria-label="Open profile"/);
});

test('implements the natural attendee connection journey', () => {
  const html = readPrototype();
  assert.match(screen(html, 'camperm'), /No images are saved/i);
  assert.match(screen(html, 'scan'), /Fit the QR code inside the frame/i);
  assert.match(screen(html, 'connecting'), /Saving to your people/i);
  assert.match(screen(html, 'connected'), /Scan another code/);
  assert.match(screen(html, 'detail'), /Met at Table Talks/);
  assert.match(html, /function completeScan\(result = 'person'\)/);
  assert.match(html, /function saveConnection\(personId, syncState = 'synced'\)/);
  assert.match(html, /if\(PROTOTYPE_STATE\.pendingColdScan\)return completeScan\(\)/);
  assert.match(screen(html, 'networkerror'), /onclick="saveConnection\('maya'\)">Try again/);
});

test('keeps saved contact actions legible on the warm sheet', () => {
  const html = readPrototype();
  assert.match(html, /#connected \.minipill:not\(\.li\)\{[^}]*color:var\(--ink\)/);
  assert.match(html, /#connected \.minipill:not\(\.li\) svg\{[^}]*stroke:var\(--ink\)/);
});

test('uses semantic controls for event utilities and the interactive Maya row', () => {
  const html = readPrototype();
  const event = screen(html, 'event');
  assert.match(event, /<button[^>]+class="hubcard[^>]*>[\s\S]*?Next session/);
  assert.match(event, /<button[^>]+class="hubcard[^>]*>[\s\S]*?Full agenda/);
  assert.match(event, /<button[^>]+class="hubcard[^>]*>[\s\S]*?Venue Wi-Fi/);
  assert.match(html, /<button type="button" class="person" aria-label="Open \$\{person\.name\}" onclick="go\('detail'\)">/);
});

test('gives agenda and people searches persistent accessible labels', () => {
  const html = readPrototype();
  assert.match(screen(html, 'agenda'), /<label class="sr-only" for="agenda-search">Search sessions<\/label>/);
  assert.match(screen(html, 'list'), /<label class="sr-only" for="people-search">Search your people<\/label>/);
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

test('returns from profile to the hub screen that opened it', () => {
  const html = readPrototype();
  assert.match(screen(html, 'event'), /onclick="openProfile\('event'\)"/);
  assert.match(screen(html, 'list'), /onclick="openProfile\('list'\)"/);
  assert.match(screen(html, 'settings'), /onclick="closeProfile\(\)"/);
  assert.match(html, /function openProfile\(origin\)[\s\S]*profileReturnScreen=origin[\s\S]*go\('settings'\)/);
  assert.match(html, /function closeProfile\(\)\{go\(profileReturnScreen\)\}/);
});

test('shows the scan-first CTA only when the collection is empty', () => {
  const html = readPrototype();
  assert.match(screen(html, 'list'), /id="scan-first-cta"/);
  assert.match(html, /const scanFirst=document\.getElementById\('scan-first-cta'\)/);
  assert.match(html, /scanFirst\.hidden=hasPeople/);
});

test('makes badge setup optional details editable', () => {
  const onboard = screen(readPrototype(), 'onboard');
  assert.match(onboard, /<input[^>]+id="linkedin"[^>]+type="url"/);
  assert.match(onboard, /<input[^>]+id="conversation-prompt"[^>]+type="text"/);
  assert.match(onboard, /<label class="optional-row" for="linkedin">/);
  assert.match(onboard, /<label class="optional-row" for="conversation-prompt">/);
});

test('includes a sponsor rapid-capture mode', () => {
  const html = readPrototype();
  const sponsor = screen(html, 'sponsor');
  assert.match(sponsor, /Sponsor capture/);
  assert.match(sponsor, /12 collected/);
  assert.match(sponsor, /Scan next/);
  assert.match(html, /class="actiondock/);
  assert.match(html, /#sponsor \.statewrap\{[^}]*padding-top:124px/);
});

test('retains reduced-motion fallbacks', () => {
  const html = readPrototype();
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.match(html, /animation:none\s*!important/);
});

test('supports direct links to each review screen', () => {
  const html = readPrototype();
  assert.match(html, /location\.hash\.slice\(1\)/);
  assert.match(html, /hashchange/);
});
