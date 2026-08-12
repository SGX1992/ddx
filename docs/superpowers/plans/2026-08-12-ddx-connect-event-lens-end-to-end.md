# DDX Connect Event Lens End-to-End Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the self-contained DDX Connect prototype as the approved Event Lens experience, with all 20 states, natural end-to-end transitions, visible test triggers, and a stable local URL.

**Architecture:** Keep the established single-file HTML/CSS/JavaScript prototype so local review stays deterministic. Organize that file internally into design tokens, shared Event Lens components, screen markup, deterministic fixtures, state/render helpers, and navigation/scenario helpers; protect the contract with Node structural tests and verify behavior in a real mobile browser.

**Tech Stack:** HTML5, CSS, vanilla JavaScript, SVG, Node.js built-in test runner, Python local HTTP server, responsive browser review.

## Global Constraints

- Local URL: `http://localhost:4173/design/ddx-connect-hardened.html`.
- Front-end prototype only: deterministic fixtures and browser-local state; no Supabase or other external data mutations.
- Implement all 20 approved states and keep each one directly reviewable.
- Primary target: `390 × 844` CSS pixels; usable from 360 CSS pixels upward.
- Tokens: DDX Yellow `#FFF200`, Event Black `#060606`, Warm Paper `#F3F2ED`, Surface White `#FFFEFA`, Ink `#11110F`, Muted `#72726D`.
- Product font stack begins with `-apple-system` and `BlinkMacSystemFont`; italic serif is limited to DDX editorial moments.
- Interactive targets are at least `44 × 44` CSS pixels; supporting text is at least 12 CSS pixels at the target viewport.
- Persistent navigation contains Event, My QR, Scan, and People. Profile is a header action.
- Photography appears only on cold-scan teaser, My QR, scanner, saved connection, and sponsor context.
- Primary actions and tab bars respect `env(safe-area-inset-bottom)` and never overlap content.
- Preserve visible focus, ARIA live feedback, icon labels, and `prefers-reduced-motion: reduce`.
- Add no runtime dependencies or production authentication, QR decoding, Apple Wallet generation, or Supabase integration.

---

## File structure

- Modify `design/ddx-connect-hardened.html`: complete prototype UI, fixtures, state router, and interactions.
- Modify `tests/hardened-prototype.test.mjs`: screen, visual-system, interaction-contract, accessibility, and direct-link tests.
- Modify `design/README.md`: local URL, test code, natural walkthroughs, and scenario-review instructions.
- Recreate `deliverables/ddx-connect-hardened-prototype.zip` only after verification.

## Shared interfaces

All tasks use these exact browser-global interfaces:

```js
const PROTOTYPE_CODE = '481902';

const PROTOTYPE_STATE = {
  currentScreen: 'signin',
  pendingColdScan: false,
  cameraDecision: 'unknown',
  scanMode: 'attendee',
  networkMode: 'online',
  syncState: 'synced',
  qrErrorMode: 'invalid',
  people: ['maya', 'ravi', 'lena'],
  notes: {},
  tags: {},
  sponsorPeople: ['maya'],
};

function go(id, options = {}) {}
function setScenario(name) {}
function completeScan(result = 'person') {}
function saveConnection(personId, syncState = 'synced') {}
function renderPeople(query = '') {}
function renderAgenda(query = '') {}
function toast(message) {}
```

`go()` is the only function that changes visible `.screen` state. `setScenario()` drives deterministic review states. Render helpers derive markup from fixtures and `PROTOTYPE_STATE` and never mutate external data.

---

### Task 1: Lock the Event Lens structural contract

**Files:**
- Modify: `tests/hardened-prototype.test.mjs`
- Modify: `design/ddx-connect-hardened.html`

**Interfaces:**
- Consumes: existing `screen(html, id)` test helper and self-contained prototype.
- Produces: the approved 20-screen contract and shared CSS tokens/components.

- [ ] **Step 1: Replace legacy visual assertions with the complete screen inventory**

Add:

```js
const requiredScreens = [
  'qrteaser', 'signin', 'sent', 'notfound', 'onboard',
  'home', 'event', 'agenda', 'list', 'settings',
  'camperm', 'scan', 'connecting', 'connected', 'detail', 'sponsor',
  'camdenied', 'qrerror', 'autherror', 'networkerror',
];

test('implements the complete Event Lens screen inventory', () => {
  const html = readPrototype();
  requiredScreens.forEach((id) => screen(html, id));
  assert.equal(new Set(requiredScreens).size, 20);
});
```

- [ ] **Step 2: Add failing visual-system tests**

```js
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
```

- [ ] **Step 3: Run tests and verify the new contract fails**

Run `npm test`.

Expected: missing token and Event Lens component assertions fail.

- [ ] **Step 4: Replace root tokens and add shared primitives**

Add to `design/ddx-connect-hardened.html`:

```css
:root{
  --ddx-yellow:#FFF200;--event-black:#060606;--warm-paper:#F3F2ED;
  --surface-white:#FFFEFA;--ink:#11110F;--muted:#72726D;
  --safe-bottom:max(18px,env(safe-area-inset-bottom));--tab-clearance:104px;
}
.event-surface{background:var(--event-black);color:#fff}
.utility-surface{background:var(--warm-paper);color:var(--ink)}
.glass-nav{background:rgba(24,24,22,.68);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(22px) saturate(135%)}
.content-sheet{background:var(--warm-paper);color:var(--ink);border-radius:36px 36px 0 0}
```

Set the body font stack to `-apple-system,BlinkMacSystemFont,"SF Pro Display","Helvetica Neue",Arial,sans-serif` and make every icon-only control at least 44 pixels.

- [ ] **Step 5: Run tests and commit the contract**

```bash
npm test
git add tests/hardened-prototype.test.mjs design/ddx-connect-hardened.html
git commit -m "test: lock Event Lens prototype contract"
```

---

### Task 2: Rebuild arrival and identity

**Files:**
- Modify: `design/ddx-connect-hardened.html`
- Modify: `tests/hardened-prototype.test.mjs`

**Interfaces:**
- Consumes: shared Event Lens primitives, `go(id, options)`, and `PROTOTYPE_CODE`.
- Produces: `qrteaser`, `signin`, `sent`, `notfound`, and `onboard`, plus standard and cold-scan authentication routes.

- [ ] **Step 1: Add failing arrival-flow tests**

```js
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
```

- [ ] **Step 2: Run `npm test` and confirm the state/code assertions fail**

- [ ] **Step 3: Rebuild the five screens**

Use event mode for the cold teaser and sign-in; use utility mode for verification, not-found, and badge setup. Give each exactly one primary action:

```html
<button class="primary-action" onclick="continueColdFlow()">Continue to save</button>
<button class="primary-action" onclick="sendCode()">Continue</button>
<button class="primary-action" onclick="verifyCode()">Verify code</button>
<button class="primary-action" onclick="go('signin')">Try another email</button>
<button class="primary-action" onclick="finishOnboarding()">Create my badge</button>
```

The cold teaser uses the approved attendee photo and warm sheet. Badge setup offers LinkedIn and conversation prompt as optional grouped rows.

- [ ] **Step 4: Implement deterministic authentication**

```js
const PROTOTYPE_CODE = '481902';

function continueColdFlow(){
  PROTOTYPE_STATE.pendingColdScan = true;
  go('signin');
}

function verifyCode(){
  const value = [...document.querySelectorAll('#codeboxes input')]
    .map((input) => input.value).join('');
  if(value !== PROTOTYPE_CODE) return toast('Enter the six-digit prototype code');
  go(PROTOTYPE_STATE.pendingColdScan ? 'connecting' : 'onboard');
}

function finishOnboarding(){
  PROTOTYPE_STATE.pendingColdScan = false;
  go('home');
}
```

Retain six-digit auto-advance, Backspace, and paste behavior.

- [ ] **Step 5: Run tests and manually verify both routes**

Verify `Sign in → Code → Badge setup → My QR` and `Cold teaser → Sign in → Code → Connecting`.

- [ ] **Step 6: Commit arrival and identity**

```bash
git add design/ddx-connect-hardened.html tests/hardened-prototype.test.mjs
git commit -m "feat: rebuild Event Lens arrival flow"
```

---

### Task 3: Build the four-place event hub

**Files:**
- Modify: `design/ddx-connect-hardened.html`
- Modify: `tests/hardened-prototype.test.mjs`

**Interfaces:**
- Consumes: `go`, `renderAgenda`, `renderPeople`, shared utility groups.
- Produces: `home`, `event`, `agenda`, `list`, and `settings`; four-place `TABS`; profile header entry.

- [ ] **Step 1: Add failing hub tests**

```js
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
```

- [ ] **Step 2: Run `npm test` and confirm hub assertions fail**

- [ ] **Step 3: Replace the tab model**

```js
const TABS = [
  {id:'event', label:'Event', icon:'event'},
  {id:'home', label:'My QR', icon:'qr'},
  {id:'scan', label:'Scan', icon:'scan', transient:true},
  {id:'list', label:'People', icon:'people'},
];
```

Scan routes to `camperm` until `PROTOTYPE_STATE.cameraDecision === 'granted'`. Add this action to Event and People:

```html
<button class="icon-button profile-entry" aria-label="Open profile" onclick="go('settings')">GL</button>
```

- [ ] **Step 4: Rebuild the five hub screens**

- My QR: event-photo header, warm sheet, square QR, identity, one-scan explanation, Wallet toast.
- Event: date, venue, next session, weather, and venue-map row.
- Agenda: searchable/filterable chronological sessions using `SESSIONS`.
- People: populated/empty variants driven by `PROTOTYPE_STATE.people`.
- Profile: grouped identity, LinkedIn, prompt, and plain-language privacy rows.

Use inputs with `oninput="renderAgenda(this.value)"` and `oninput="renderPeople(this.value)"`.

- [ ] **Step 5: Implement query-aware render helpers**

```js
function renderPeople(query = ''){
  const needle = query.trim().toLowerCase();
  const rows = PEOPLE.filter((person) => PROTOTYPE_STATE.people.includes(person.id))
    .filter((person) => `${person.name} ${person.role} ${person.org} ${person.context} ${PROTOTYPE_STATE.notes[person.id] || ''} ${(PROTOTYPE_STATE.tags[person.id] || []).join(' ')}`
      .toLowerCase().includes(needle));
  renderPeopleRows(rows);
}

function renderAgenda(query = ''){
  const needle = query.trim().toLowerCase();
  const rows = SESSIONS.filter((session) => {
    const filterMatch = curFilter === 'all' ||
      (curFilter === 'mine' && starred.has(`${session.s}|${session.t}`)) ||
      session.r === curFilter;
    return filterMatch && `${session.t} ${session.k} ${ROOMS[session.r]}`
      .toLowerCase().includes(needle);
  });
  renderAgendaRows(rows);
}
```

Define `renderPeopleRows(rows)` and `renderAgendaRows(rows)` immediately before these helpers.

- [ ] **Step 6: Run tests, verify tabs/search, and commit**

```bash
npm test
git add design/ddx-connect-hardened.html tests/hardened-prototype.test.mjs
git commit -m "feat: build Event Lens event hub"
```

---

### Task 4: Implement the attendee connection journey

**Files:**
- Modify: `design/ddx-connect-hardened.html`
- Modify: `tests/hardened-prototype.test.mjs`

**Interfaces:**
- Consumes: `PROTOTYPE_STATE`, `go`, `renderPeople`, and People fixtures.
- Produces: `camperm`, `scan`, `connecting`, `connected`, `detail`, `completeScan`, and `saveConnection`.

- [ ] **Step 1: Add failing connection tests**

```js
test('implements the natural attendee connection journey', () => {
  const html = readPrototype();
  assert.match(screen(html, 'camperm'), /No images are saved/i);
  assert.match(screen(html, 'scan'), /Fit the QR code inside the frame/i);
  assert.match(screen(html, 'connecting'), /Saving to your people/i);
  assert.match(screen(html, 'connected'), /Scan another code/);
  assert.match(screen(html, 'detail'), /Met at Table Talks/);
  assert.match(html, /function completeScan\(result = 'person'\)/);
  assert.match(html, /function saveConnection\(personId, syncState = 'synced'\)/);
});
```

- [ ] **Step 2: Run `npm test` and confirm helper assertions fail**

- [ ] **Step 3: Rebuild the five connection screens**

Permission education uses utility mode. Scanner uses full-screen approved DDX photography, glass navigation, target frame, yellow scan line, and visible test menu. Connecting shows recognized identity and honest progress. Saved uses the selected event-photo/warm-sheet layout. Person detail reuses the data on a calm utility screen.

The prototype does not request a real camera; the simulated permission and scan outcomes are visibly labeled in review controls.

- [ ] **Step 4: Implement scan and save helpers**

```js
function grantCamera(){
  PROTOTYPE_STATE.cameraDecision = 'granted';
  go('scan');
}

function completeScan(result = 'person'){
  clearTimeout(scanTimer);
  if(result === 'invalid'){
    PROTOTYPE_STATE.qrErrorMode = 'invalid';
    return go('qrerror');
  }
  if(result === 'self'){
    PROTOTYPE_STATE.qrErrorMode = 'self';
    return go('qrerror');
  }
  if(result === 'duplicate'){
    PROTOTYPE_STATE.qrErrorMode = 'duplicate';
    return go('qrerror');
  }
  if(result === 'denied') return go('camdenied');
  if(result === 'sponsor') return go('sponsor');
  go('connecting');
  scanTimer = setTimeout(() => saveConnection('maya'), 900);
}

function saveConnection(personId, syncState = 'synced'){
  if(!PROTOTYPE_STATE.people.includes(personId)) PROTOTYPE_STATE.people.unshift(personId);
  PROTOTYPE_STATE.syncState = syncState;
  PROTOTYPE_STATE.pendingColdScan = false;
  renderPeople();
  go(syncState === 'pending' ? 'networkerror' : 'connected');
}
```

- [ ] **Step 5: Persist notes and tags in session state**

```js
function setPersonNote(personId, value){
  PROTOTYPE_STATE.notes[personId] = value;
  document.querySelectorAll(`[data-note-for="${personId}"]`).forEach((field) => {
    if(field.value !== value) field.value = value;
  });
}

function togglePersonTag(personId, tag, button){
  const current = new Set(PROTOTYPE_STATE.tags[personId] || []);
  current.has(tag) ? current.delete(tag) : current.add(tag);
  PROTOTYPE_STATE.tags[personId] = [...current];
  button.setAttribute('aria-pressed', String(current.has(tag)));
  button.classList.toggle('on', current.has(tag));
}
```

- [ ] **Step 6: Run tests, walk the journey, and commit**

```bash
npm test
git add design/ddx-connect-hardened.html tests/hardened-prototype.test.mjs
git commit -m "feat: implement Event Lens connection journey"
```

Verify `Permission → Scanner → Connecting → Saved → Person detail` and `Scan another code → Scanner`.

---

### Task 5: Build sponsor and recovery scenarios

**Files:**
- Modify: `design/ddx-connect-hardened.html`
- Modify: `tests/hardened-prototype.test.mjs`

**Interfaces:**
- Consumes: `PROTOTYPE_STATE`, `go`, `completeScan`, and `toast`.
- Produces: `sponsor`, `camdenied`, `qrerror`, `autherror`, `networkerror`, and visible `setScenario(name)` controls.

- [ ] **Step 1: Add failing sponsor/recovery tests**

```js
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
```

- [ ] **Step 2: Run `npm test` and verify the assertions fail**

- [ ] **Step 3: Rebuild sponsor and recovery screens**

Sponsor uses Scan next badge as the fixed primary action and keeps notes collapsed with `aria-expanded`. Camera denied offers Open Settings and My QR. Invalid QR offers Scan again and My QR. Expired code offers Send a new code and preserves the pending scan. Offline save confirms local storage, Pending sync, and Keep going.

- [ ] **Step 4: Add the review-state dialog and routes**

```js
function setScenario(name){
  const routes = {
    'cold-scan':'qrteaser','guest-not-found':'notfound','expired-code':'autherror',
    'camera-denied':'camdenied','invalid-qr':'qrerror','self-scan':'qrerror',
    'duplicate-scan':'qrerror','offline-save':'networkerror','sponsor':'sponsor',
    'people-empty':'list',
  };
  if(name === 'people-empty') PROTOTYPE_STATE.people = [];
  if(name === 'offline-save') PROTOTYPE_STATE.syncState = 'pending';
  if(name === 'self-scan') PROTOTYPE_STATE.qrErrorMode = 'self';
  if(name === 'duplicate-scan') PROTOTYPE_STATE.qrErrorMode = 'duplicate';
  closeScenarioMenu();
  go(routes[name]);
}
```

Expose Review states from Profile with visible Invalid QR, Self scan, and Duplicate scan controls. Render `qrerror` copy from `PROTOTYPE_STATE.qrErrorMode`: invalid identifies a non-DDX code, self explains that an attendee cannot connect to their own badge, and duplicate confirms the person is already saved. The sheet uses `role="dialog"`, `aria-modal="true"`, focus on open, Escape close, and focus restoration.

- [ ] **Step 5: Implement sponsor duplicate/count behavior**

```js
function recordSponsorScan(personId){
  if(PROTOTYPE_STATE.sponsorPeople.includes(personId)){
    return toast('Already captured — count unchanged');
  }
  PROTOTYPE_STATE.sponsorPeople.push(personId);
  renderSponsorCount();
  toast(`${PROTOTYPE_STATE.sponsorPeople.length} collected`);
}
```

- [ ] **Step 6: Run tests, verify scenario controls, and commit**

```bash
npm test
git add design/ddx-connect-hardened.html tests/hardened-prototype.test.mjs
git commit -m "feat: add Event Lens sponsor and recovery flows"
```

---

### Task 6: Harden accessibility, direct links, and responsive layout

**Files:**
- Modify: `design/ddx-connect-hardened.html`
- Modify: `tests/hardened-prototype.test.mjs`

**Interfaces:**
- Consumes: all screens and shared functions.
- Produces: safe-area layout, reduced motion, keyboard focus, dialog focus, direct hashes, and regression coverage.

- [ ] **Step 1: Add failing hardening tests**

```js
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

test('uses local fixtures without production integration', () => {
  const html = readPrototype();
  for (const name of ['Gauravi Linjara', 'Maya Chen', 'Ravi Shah', 'Lena Novak']) {
    assert.match(html, new RegExp(name));
  }
  assert.doesNotMatch(html, /createClient\(|supabase\.co|service_role/i);
});
```

- [ ] **Step 2: Run `npm test` and confirm missing hardening fails**

- [ ] **Step 3: Apply safe-area, focus, and reduced-motion rules**

```css
.screen-scroll{padding-bottom:calc(var(--tab-clearance) + env(safe-area-inset-bottom))}
.primary-dock{bottom:var(--safe-bottom)}
button,a,input,textarea,[role="button"]{min-height:44px}
:focus-visible{outline:3px solid var(--ddx-yellow);outline-offset:3px}
@media (prefers-reduced-motion:reduce){
  *,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;scroll-behavior:auto!important;transition-duration:.01ms!important}
}
```

Audit every icon-only control for an `aria-label` and every supporting/interactive label for a minimum 12-pixel size at 390 pixels.

- [ ] **Step 4: Make dialog focus and hashes deterministic**

```js
let scenarioReturnFocus = null;
function openScenarioMenu(trigger){
  scenarioReturnFocus = trigger;
  const dialog = document.getElementById('scenario-dialog');
  dialog.hidden = false;
  dialog.querySelector('button').focus();
}
function closeScenarioMenu(){
  const dialog = document.getElementById('scenario-dialog');
  dialog.hidden = true;
  scenarioReturnFocus?.focus();
}
```

Retain `openHashScreen()`. On screen change, use `history.replaceState(null, '', '#' + id)` without invoking a second navigation.

- [ ] **Step 5: Run tests and commit hardening**

```bash
npm test
git add design/ddx-connect-hardened.html tests/hardened-prototype.test.mjs
git commit -m "fix: harden Event Lens accessibility and routing"
```

---

### Task 7: Document, package, host, and verify

**Files:**
- Modify: `design/README.md`
- Recreate: `deliverables/ddx-connect-hardened-prototype.zip`
- Verify: `design/ddx-connect-hardened.html`
- Verify: `tests/hardened-prototype.test.mjs`

**Interfaces:**
- Consumes: completed prototype and passing tests.
- Produces: reviewer instructions, fresh archive, browser evidence, and a running server on port 4173.

- [ ] **Step 1: Replace the README walkthrough**

```markdown
# DDX Connect Event Lens prototype

Run `python3 -m http.server 4173` from the repository root, then open:
http://localhost:4173/design/ddx-connect-hardened.html

Prototype verification code: `481902`

Natural walkthroughs:
- Standard entry: Sign in → Code → Badge setup → My QR
- Cold scan: Review states → Cold scan → Sign in → Code → Connecting → Saved
- Attendee scan: Scan → Permission → Scanner → Attendee → Connecting → Saved
- Sponsor: Review states → Sponsor → Scan next badge
- Recovery: Profile → Review states → choose a recovery state
```

- [ ] **Step 2: Run automated verification**

```bash
npm test
git diff --check
```

Expected: all tests pass and `git diff --check` prints no output.

- [ ] **Step 3: Start or reuse the local server**

Run `python3 -m http.server 4173` from the worktree root. Open `http://localhost:4173/design/ddx-connect-hardened.html` and confirm HTTP 200.

- [ ] **Step 4: Verify all five walkthroughs at 390 × 844**

For each README walkthrough, reload, complete every visible action, confirm destination title/active navigation, confirm the primary action remains above the safe area, and confirm no browser console errors. Capture Sign in, My QR, Scanner, Connection saved, People, Sponsor capture, and Offline save.

- [ ] **Step 5: Verify 360 × 800, 390 × 844, and 1440 × 1000**

At 360 pixels, confirm no horizontal overflow and a square QR. At desktop, confirm the mobile prototype stays centered. With keyboard navigation, confirm visible focus and dialog focus restoration. With reduced motion, confirm decorative movement is effectively disabled.

- [ ] **Step 6: Recreate and inspect the archive**

```bash
zip -j -FS deliverables/ddx-connect-hardened-prototype.zip design/ddx-connect-hardened.html design/README.md
unzip -l deliverables/ddx-connect-hardened-prototype.zip
```

Expected entries: `ddx-connect-hardened.html` and `README.md`.

- [ ] **Step 7: Commit the verified package**

```bash
git add design/README.md deliverables/ddx-connect-hardened-prototype.zip
git commit -m "docs: package Event Lens prototype"
```

- [ ] **Step 8: Run final verification**

```bash
npm test
git status --short
curl -I http://localhost:4173/design/ddx-connect-hardened.html
```

Expected: tests pass, no uncommitted implementation changes remain, and the local URL returns HTTP 200.
