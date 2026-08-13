import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import test from 'node:test';

import { SCREEN_IDS } from '../src/state.js';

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
  assert.match(screen(html, 'onboard'), /What do you do\?/);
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
  assert.match(screen(html, 'event'), /DDX San Diego[\s\S]*September 17/i);
  assert.match(screen(html, 'agenda'), /Search sessions/);
  assert.match(screen(html, 'list'), /Search your people/);
  assert.match(screen(html, 'settings'), /What others receive/i);
  assert.match(html, /id:'scan',\s*label:'Scan'/);
  assert.doesNotMatch(html, /id:'settings',\s*label:'Profile'/);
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
  assert.match(screen(html, 'detail'), /Met at Table Talks/);
  assert.match(html, /function completeScan\(result = 'person'\)/);
  assert.match(html, /function saveConnection\(personId, syncState = 'synced'\)/);
  assert.match(html, /if\(PROTOTYPE_STATE\.pendingColdScan\)return completeScan\(\)/);
  assert.match(screen(html, 'networkerror'), /onclick="saveConnection\('maya'\)">Try again/);
});

test('presents scanning as QR recognition rather than face recognition', () => {
  const html = readPrototype();
  assertQrOnlyScanner(html);
  assert.match(html, /querySelectorAll\('\[data-demo-qr\]'\)/);
  assert.match(html, /svgs\.forEach\(svg=>svg\.innerHTML=cells\)/);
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
  assert.match(saved, /<button type="button" class="minipill li" aria-label="Open Maya Chen on LinkedIn"/);
  assert.match(saved, /<button type="button" class="minipill" aria-label="Copy Maya Chen's email"/);
  assert.match(detail, /<button type="button" class="inforow tap" aria-label="Copy Maya Chen's email"/);
  assert.match(detail, /<button type="button" class="inforow tap" aria-label="Copy Maya Chen's phone number"/);
  assert.match(detail, /<button type="button" class="inforow tap" aria-label="Open Maya Chen on LinkedIn"/);
  assert.doesNotMatch(saved, /<span class="minipill[^>]+onclick=/);
  assert.doesNotMatch(detail, /<div class="inforow tap"[^>]+onclick=/);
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

test('keeps sponsor and recovery states actionable', () => {
  const html = readPrototype();
  assert.match(screen(html, 'sponsor'), /Scan next badge/);
  assert.match(screen(html, 'sponsor'), /Add a private note|Add a note/);
  assert.match(screen(html, 'camdenied'), /Open Settings[\s\S]*My QR/);
  assert.match(screen(html, 'qrerror'), /not a DDX badge|isn’t a DDX badge/i);
  assert.match(screen(html, 'autherror'), /Send a new code/);
  assert.match(screen(html, 'networkerror'), /Saved on this device[\s\S]*Pending sync/i);
  assert.match(html, /function setScenario\(name\)/);
});

test('opens review scenarios from Profile as an accessible dialog', () => {
  const html = readPrototype();
  const profile = screen(html, 'settings');
  assert.match(profile, /Review states/);
  assert.match(profile, /onclick="openScenarioMenu\(this\)"/);
  assert.match(html, /id="scenariomenu"[^>]+role="dialog"[^>]+aria-modal="true"[^>]+tabindex="-1"[^>]+hidden/);
  assert.match(html, /onclick="setScenario\('invalid-qr'\)"[^>]*>Invalid QR/);
  assert.match(html, /onclick="setScenario\('self-scan'\)"[^>]*>Self scan/);
  assert.match(html, /onclick="setScenario\('duplicate-scan'\)"[^>]*>Duplicate scan/);
  assert.match(html, /function openScenarioMenu\(trigger\)[\s\S]*scenarioReturnFocus=trigger[\s\S]*dialog\.focus\(\)/);
  assert.match(html, /function closeScenarioMenu\(restoreFocus=true\)[\s\S]*scenarioReturnFocus\?\.focus\(\)/);
  assert.match(html, /if\(event\.key==='Escape'\)closeScenarioMenu\(\)/);
});

test('restores focus on dialog dismissal but moves it to the selected destination', () => {
  const html = readPrototype();
  assert.match(html, /function closeScenarioMenu\(restoreFocus=true\)[\s\S]*if\(restoreFocus\)scenarioReturnFocus\?\.focus\(\)/);
  assert.match(html, /onclick="closeScenarioMenu\(\)"/);
  assert.match(html, /if\(event\.key==='Escape'\)closeScenarioMenu\(\)/);
  assert.match(html, /function setScenario\(name\)[\s\S]*closeScenarioMenu\(false\)[\s\S]*go\(routes\[name\]\)[\s\S]*focusScreenDestination\(routes\[name\]\)/);
  assert.match(html, /function focusScreenDestination\(id\)[\s\S]*querySelector\('h1,h2,h3'\)[\s\S]*setAttribute\('tabindex','-1'\)[\s\S]*target\.focus\(\)/);
});

test('renders distinct invalid, self, and duplicate QR recovery copy', () => {
  const html = readPrototype();
  const recovery = screen(html, 'qrerror');
  assert.match(recovery, /id="qrerror-title"/);
  assert.match(recovery, /id="qrerror-copy"/);
  assert.match(recovery, /id="qrerror-primary"/);
  assert.match(recovery, /id="qrerror-secondary"/);
  assert.match(html, /const QR_ERROR_CONTENT=\{[\s\S]*invalid:[\s\S]*isn’t a DDX badge/i);
  assert.match(html, /self:[\s\S]*cannot connect to your own badge/i);
  assert.match(html, /duplicate:[\s\S]*already saved/i);
  assert.match(html, /function renderQrError\(\)/);
  assert.match(html, /if\(id==='qrerror'\)renderQrError\(\)/);
  assert.match(html, /invalid:[\s\S]*primaryLabel:'Scan again'[\s\S]*secondaryLabel:'My QR'/);
});

test('increments sponsor captures once and preserves the count for duplicates', () => {
  const html = readPrototype();
  const sponsor = screen(html, 'sponsor');
  assert.match(sponsor, /id="sponsor-count"/);
  assert.match(sponsor, /id="sponsor-count-value"/);
  assert.match(html, /sponsorPeople:\s*\[/);
  assert.match(html, /function recordSponsorScan\(personId\)[\s\S]*sponsorPeople\.includes\(personId\)[\s\S]*Already captured — count unchanged[\s\S]*sponsorPeople\.push\(personId\)[\s\S]*renderSponsorCount\(\)/);
  assert.match(html, /function renderSponsorCount\(\)[\s\S]*sponsorPeople\.length/);
  assert.match(html, /if\(sponsorMode&&result==='person'\)[\s\S]*recordSponsorScan\('maya'\)[\s\S]*go\('sponsor'\)/);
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

test('hardens mobile layout and accessibility', () => {
  const html = readPrototype();
  assert.match(html, /env\(safe-area-inset-bottom\)/);
  assert.match(html, /min-(?:width|height):44px/);
  assert.match(html, /:focus-visible/);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /role="dialog"/);
  assert.match(html, /location\.hash\.slice\(1\)/);
  assert.match(html, /hashchange/);
});

test('uses local fixtures with a public module entry', () => {
  const html = readPrototype();
  for (const name of ['Gauravi Linjara', 'Maya Chen', 'Jordan Reyes', 'Amara Okafor']) {
    assert.match(html, new RegExp(name));
  }
  assert.match(html, /\/src\/app\.js/);
  assert.doesNotMatch(html, /service_role|sb_secret_/i);
});
