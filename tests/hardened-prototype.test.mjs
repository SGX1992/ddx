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

test('creates a separate hardened prototype', () => {
  assert.ok(existsSync(prototypePath));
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

test('includes a sponsor rapid-capture mode', () => {
  const html = readPrototype();
  const sponsor = screen(html, 'sponsor');
  assert.match(sponsor, /Sponsor capture/);
  assert.match(sponsor, /12 collected/);
  assert.match(sponsor, /Scan next/);
  assert.match(html, /class="actiondock/);
  assert.match(html, /#sponsor \.statewrap\{[^}]*padding-top:124px/);
});

test('hardens contrast, action labels, and fixed navigation clearance', () => {
  const html = readPrototype();
  const home = screen(html, 'home');
  assert.match(html, /--mut2:rgba\(255,255,255,\.52\)/);
  assert.match(html, />Email Maya</);
  assert.match(html, /--tab-clearance:112px/);
  assert.match(html, /data-static-partners/);
  assert.equal((home.match(/FreshForm/g) || []).length, 1);
  assert.match(html, /\[data-static-partners\] \.mtrack\{animation:none/);
  assert.match(screen(html, 'settings'), /class="profiledock"/);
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
