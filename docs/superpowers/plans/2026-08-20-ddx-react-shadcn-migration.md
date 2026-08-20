# DDX Connect React and shadcn Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a parallel React, TypeScript, Tailwind CSS, and shadcn/ui implementation of all 20 DDX Connect screens, prove parity with the existing hardened prototype, and cut it over with a one-deployment rollback path.

**Architecture:** Keep `src/auth.js`, `src/config.js`, `src/data.js`, `src/errors.js`, `src/qr.js`, and `src/state.js` authoritative. Extract the existing controller's DOM-event commands into an explicit action API, feed its existing view calls into an immutable React external store, and render the React application from a separate HTML entry until parity is proven. React components never call Supabase, storage, camera, or the QR worker directly.

**Tech Stack:** Vite 8.2.0, React 19.2.8, React DOM 19.2.8, TypeScript 7.0.2, Tailwind CSS 4.3.3, shadcn 4.18.0 source components with Radix primitives, Lucide React 1.33.0, Vitest 4.1.11, Testing Library, jsdom 30.0.1, and Playwright 1.62.1.

**Spec:** `docs/superpowers/specs/2026-08-20-ddx-react-shadcn-migration-design.md`

## Global Constraints

- Preserve the 20 screen IDs exactly and in this order: `signin`, `sent`, `notfound`, `qrteaser`, `connecting`, `autherror`, `networkerror`, `qrerror`, `camdenied`, `onboard`, `camperm`, `home`, `agenda`, `event`, `scan`, `connected`, `sponsor`, `list`, `detail`, `settings`.
- Keep `/design/ddx-connect-hardened.html` as the working public entry until Task 11; develop React at `/design/ddx-connect-react.html`.
- Do not change Supabase schema, functions, Edge Functions, grants, RLS policies, browser queries, or QR payload contracts in this migration.
- Do not rewrite `src/qr.js`; React may only bind its video element and call the existing scanner lifecycle through the controller.
- Do not add React Router, Next.js, server rendering, a new API layer, or a global state library.
- Use exact dependency versions and commit the generated `package-lock.json`; do not introduce `^`, `~`, `latest`, or `next` ranges.
- Preserve DDX Night `#060606`, DDX Yellow `#FFF200`, Warm Paper `#F3F2ED`, Surface White `#FFFEFA`, Ink `#11110F`, Muted `#72726D`, and reserved LinkedIn blue `#0A66C2`.
- Use the existing system/SF Pro stack for interface text and Playfair Display italic only for editorial phrases.
- Keep every interactive target at least 44 by 44 CSS pixels and support widths `320`, `375`, `390`, `430`, and `768` CSS pixels plus iOS safe areas.
- Never place OTPs, raw QR payloads, private notes, contact values, Supabase sessions, sponsor consent, or private attendee fixtures in route hashes, logs, analytics, or persisted React state.
- The browser bundle may contain only the public Supabase URL and publishable key; it must not contain service-role or secret keys, deterministic OTPs, synthetic contacts, or development QR payloads.
- Existing `node:test` behavior remains green throughout the parallel migration.

---

## File and Responsibility Map

### Existing files retained as authoritative

- `src/app.js`: controller sequencing, private maps, action implementation, route authorization, and legacy bootstrap.
- `src/views.js`: legacy DOM renderer used only by the hardened/legacy entry.
- `src/state.js`: validated route and application-state model.
- `src/auth.js`, `src/config.js`, `src/data.js`, `src/errors.js`, `src/qr.js`, `src/supabase-client.js`: framework-neutral service boundaries.
- `design/ddx-connect-hardened.html`: public legacy entry until cutover.

### New React files

- `design/ddx-connect-react.html`: parallel React entry with only `#root` and a module bootstrap.
- `src/react/main.tsx`: configuration, Supabase service construction, controller bridge startup, and teardown.
- `src/react/app.tsx`: external-store subscription, screen selection, global alert/toast/dialog layers.
- `src/react/model.ts`: exact public React view types; no secrets or unredacted session values.
- `src/react/actions.ts`: exact `DdxActions` type and controller action adapter.
- `src/react/view-store.ts`: immutable snapshot store implementing the controller's view-sink methods.
- `src/react/controller-bridge.ts`: lifecycle wrapper, camera-video binding, and private My QR rendering handle.
- `src/react/styles/globals.css`: Tailwind import, semantic DDX tokens, safe-area and motion rules.
- `src/react/components/ui/*`: owned shadcn primitives added only when consumed.
- `src/react/components/ddx/*`: DDX composition components and brand SVGs.
- `src/react/screens/*`: one focused component per approved screen or tightly related recovery group.
- `src/react/test/render-ddx.tsx`: safe React test harness and synthetic display-only fixtures.
- `tests/react/*.test.tsx`: component, bridge, screen, accessibility, and privacy tests.
- `e2e/ddx-mobile.spec.ts`: critical browser/mobile journeys.
- `playwright.config.ts`, `vitest.config.ts`, `tsconfig.json`, `components.json`: tool configuration.

---

### Task 1: Pin the React toolchain and create the parallel entry

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `vite.config.js`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Create: `components.json`
- Create: `design/ddx-connect-react.html`
- Create: `src/react/main.tsx`
- Create: `src/react/styles/globals.css`
- Create: `tests/react/foundation.test.tsx`
- Modify: `tests/config.test.mjs`

**Interfaces:**
- Consumes: existing Vite entry `design/ddx-connect-hardened.html` and public `import.meta.env` values.
- Produces: `/design/ddx-connect-react.html`, a typed `#root` bootstrap, `npm run test:react`, and a multi-entry production build that still emits the legacy page.

- [ ] **Step 1: Pin the exact runtime and test dependencies**

Run the following exact installs so `package.json` and `package-lock.json` contain no ranges:

```bash
npm install --save-exact react@19.2.8 react-dom@19.2.8 lucide-react@1.33.0 \
  @radix-ui/react-dialog@1.1.23 @radix-ui/react-alert-dialog@1.1.23 \
  @radix-ui/react-checkbox@1.3.11 @radix-ui/react-tabs@1.1.21 \
  @radix-ui/react-switch@1.3.7 @radix-ui/react-toggle@1.1.18 \
  @radix-ui/react-scroll-area@1.2.18 @radix-ui/react-visually-hidden@1.2.11 \
  sonner@2.0.8 class-variance-authority@0.7.1 clsx@2.1.1 tailwind-merge@3.6.0
npm install --save-dev --save-exact typescript@7.0.2 @types/node@26.2.0 \
  @types/react@19.2.18 @types/react-dom@19.2.4 @vitejs/plugin-react@6.1.0 \
  tailwindcss@4.3.3 @tailwindcss/vite@4.3.3 shadcn@4.18.0 \
  vitest@4.1.11 jsdom@30.0.1 @testing-library/dom@10.4.1 \
  @testing-library/react@16.3.2 @testing-library/user-event@14.6.5 \
  @testing-library/jest-dom@7.0.1 @playwright/test@1.62.1
```

Set the scripts exactly:

```json
{
  "scripts": {
    "dev": "vite --host 127.0.0.1 --port 4173",
    "build": "vite build",
    "preview": "vite preview --host 127.0.0.1 --port 4173",
    "test": "node --test tests/*.test.mjs",
    "test:react": "vitest run",
    "test:e2e": "playwright test",
    "test:all": "npm test && npm run test:react",
    "verify:live": "node scripts/verify-live.mjs"
  }
}
```

- [ ] **Step 2: Write the failing parallel-entry contract**

Create `tests/react/foundation.test.tsx`:

```tsx
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('React migration foundation', () => {
  it('ships a separate root without changing the legacy entry', () => {
    const legacy = readFileSync(resolve('design/ddx-connect-hardened.html'), 'utf8')
    const react = readFileSync(resolve('design/ddx-connect-react.html'), 'utf8')
    expect(legacy).toContain('/src/app.js')
    expect(react).toContain('<div id="root"></div>')
    expect(react).toContain('/src/react/main.tsx')
    expect(react).not.toContain('/src/app.js')
  })
})
```

- [ ] **Step 3: Run the test and verify the missing React entry is the only failure**

Run: `npm run test:react -- tests/react/foundation.test.tsx`

Expected: FAIL because `design/ddx-connect-react.html` does not exist.

- [ ] **Step 4: Create the Vite, TypeScript, shadcn, and CSS foundation**

Configure `vite.config.js` with React and Tailwind plugins and both HTML inputs:

```js
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': resolve(import.meta.dirname, 'src/react') } },
  envPrefix: [
    'VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY',
    'VITE_DDX_AGENDA_URL', 'VITE_DDX_MAPS_URL', 'VITE_DDX_VENUE_MAP_URL',
    'VITE_DDX_WHATSAPP_URL', 'VITE_DDX_WIFI_NAME', 'VITE_DDX_WIFI_PASSWORD',
  ],
  server: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: {
    rollupOptions: {
      input: {
        legacy: resolve(import.meta.dirname, 'design/ddx-connect-hardened.html'),
        react: resolve(import.meta.dirname, 'design/ddx-connect-react.html'),
      },
    },
  },
});
```

Create `design/ddx-connect-react.html` with a viewport that supports safe areas:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <meta name="theme-color" content="#060606">
    <title>DDX Connect</title>
  </head>
  <body><div id="root"></div><script type="module" src="/src/react/main.tsx"></script></body>
</html>
```

Create `src/react/main.tsx` as a temporary visible bootstrap:

```tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/globals.css'

const root = document.getElementById('root')
if (!root) throw new Error('DDX React root is missing')
createRoot(root).render(<StrictMode><main data-react-ddx>DDX Connect React</main></StrictMode>)
```

Create `components.json` with `style: "new-york"`, `tsx: true`, CSS variables enabled, `baseColor: "neutral"`, and aliases rooted at `@/components`, `@/lib`, `@/hooks`, and `@/components/ui`. Create `tsconfig.json` with `strict: true`, `allowJs: true`, `checkJs: false`, `jsx: "react-jsx"`, `moduleResolution: "Bundler"`, `noEmit: true`, and `@/* -> src/react/*`. Configure Vitest for `jsdom`, `tests/react/**/*.test.ts?(x)`, and a setup file that imports `@testing-library/jest-dom/vitest`.

- [ ] **Step 5: Verify both entries and both test runners**

Run:

```bash
npm test
npm run test:react -- tests/react/foundation.test.tsx
npm run build
```

Expected: existing Node suite PASS, foundation test PASS, and `dist/design/` contains both `ddx-connect-hardened.html` and `ddx-connect-react.html`.

- [ ] **Step 6: Commit the foundation**

```bash
git add package.json package-lock.json vite.config.js tsconfig.json vitest.config.ts components.json design/ddx-connect-react.html src/react/main.tsx src/react/styles/globals.css tests/react/foundation.test.tsx tests/config.test.mjs
git commit -m "build: add parallel React frontend"
```

---

### Task 2: Expose an explicit controller action surface without changing legacy behavior

**Files:**
- Modify: `src/app.js`
- Modify: `src/views.js`
- Modify: `tests/views.test.mjs`
- Create: `src/react/actions.ts`
- Create: `tests/react/actions.test.ts`

**Interfaces:**
- Consumes: `createAppController(options)` and its private implementations for routing, OTP, profile, agenda, people, notes, requests, camera, sponsor mode, and review states.
- Produces: `controller.actions` matching `DdxActions`; the legacy delegated event handlers call these same methods rather than duplicating mutations.

- [ ] **Step 1: Write the failing controller API test**

Add a Node test that constructs the existing controller harness and asserts these exact action keys:

```js
assert.deepEqual(Object.keys(controller.actions).sort(), [
  'closeProfile', 'closeReviewMenu', 'copyContact', 'copyWifi', 'emailPerson',
  'exitSponsor', 'finishOnboarding', 'leaveScanner', 'openPerson', 'openProfile',
  'openReviewMenu', 'requestConnection', 'requestOtp', 'respondToConnection',
  'retryPendingScan', 'route', 'saveProfile', 'setAgendaFilter', 'setAgendaQuery',
  'setPeopleQuery', 'setReviewScenario', 'setSponsorConsent',
  'setSponsorNotesVisible', 'signOut', 'startCamera', 'startSponsorScan',
  'toggleAgenda', 'togglePersonTag', 'updateNote', 'verifyOtp',
].sort())
```

Also assert one representative delegated action and direct action produce the same state transition:

```js
await direct.actions.route('event')
delegated.document.click('[data-action="route"][data-route="event"]')
assert.equal(direct.getState().screen, delegated.getState().screen)
```

- [ ] **Step 2: Run the Node test to verify it fails**

Run: `node --test --test-name-pattern='explicit controller actions' tests/views.test.mjs`

Expected: FAIL because `controller.actions` is undefined.

- [ ] **Step 3: Define the exact TypeScript action contract**

Create `src/react/actions.ts` with the approved unions and signatures:

```ts
export type AgendaFilter = 'all' | 'mine' | 'main-stage' | 'foyer' | 'workshop' | 'networking'
export type PersonTag = 'Follow up' | 'Hiring' | 'Qualified lead' | 'Same industry' | 'Send demo' | 'Wants intro'
export type ConnectionDecision = 'accepted' | 'declined'
export type ReviewScenario = 'camera-denied' | 'cold-scan' | 'duplicate-scan' | 'expired-code' | 'guest-not-found' | 'invalid-qr' | 'offline-save' | 'people-empty' | 'self-scan' | 'sponsor'
export type ProfileInput = {
  firstName: string; lastName: string; jobTitle: string; company: string
  location: string; linkedinUrl: string; profileTags: string[]
  conversationPrompt: string
}
export type DdxActions = {
  route(screen: import('../state.js').ScreenId): Promise<void> | void
  requestOtp(email: string): Promise<unknown> | null
  verifyOtp(email: string, code: string): Promise<unknown> | null
  saveProfile(input: ProfileInput): Promise<unknown>
  finishOnboarding(input: ProfileInput): Promise<unknown>
  openProfile(): Promise<void> | void
  closeProfile(): Promise<void> | void
  signOut(): Promise<void>
  setAgendaQuery(query: string): void
  setAgendaFilter(filter: AgendaFilter): void
  toggleAgenda(sessionId: string): void
  setPeopleQuery(query: string): void
  openPerson(connectionId: string): void
  togglePersonTag(connectionId: string, tag: PersonTag): void
  updateNote(connectionId: string, note: string): void
  copyContact(connectionId: string, kind: 'email' | 'phone'): Promise<void> | void
  emailPerson(connectionId: string): void
  requestConnection(attendeeId: string): Promise<void>
  respondToConnection(requestId: string, decision: ConnectionDecision): Promise<void>
  copyWifi(): Promise<void>
  startCamera(): Promise<void>
  leaveScanner(): Promise<void> | void
  retryPendingScan(): Promise<void>
  setSponsorConsent(consent: boolean): void
  startSponsorScan(): Promise<void>
  exitSponsor(): Promise<void> | void
  setSponsorNotesVisible(visible: boolean): void
  openReviewMenu(trigger: HTMLElement): void
  closeReviewMenu(): void
  setReviewScenario(scenario: ReviewScenario): Promise<void> | void
}
```

Create `src/state.d.ts` as the TypeScript declaration paired with the existing JavaScript module:

```ts
export const SCREEN_IDS: readonly [
  'signin', 'sent', 'notfound', 'qrteaser', 'connecting',
  'autherror', 'networkerror', 'qrerror', 'camdenied', 'onboard',
  'camperm', 'home', 'agenda', 'event', 'scan',
  'connected', 'sponsor', 'list', 'detail', 'settings',
]
export type ScreenId = (typeof SCREEN_IDS)[number]
export function resolveInitialScreen(input: {
  hash: string; session: unknown; profileComplete: boolean; pendingScan: unknown
}): ScreenId
```

The declaration must describe, not replace, the runtime `SCREEN_IDS` array; no second route list may be imported at runtime.

- [ ] **Step 4: Extract commands and make DOM delegation call them**

Inside `createAppController`, wrap the existing implementations in one frozen object:

```js
const actions = Object.freeze({
  route,
  requestOtp,
  verifyOtp,
  saveProfile: (input) => saveProfile(input),
  finishOnboarding: (input) => saveProfile(input, { onboarding: true }),
  openProfile: () => { profileReturnScreen = store.getState().screen; return route('settings'); },
  closeProfile: () => route(profileReturnScreen),
  signOut,
  setAgendaQuery: (query) => { agendaQuery = String(query ?? ''); renderState(); },
  setAgendaFilter: (filter) => { agendaFilter = filter; renderState(); },
  toggleAgenda,
  setPeopleQuery,
  openPerson,
  togglePersonTag: toggleTag,
  updateNote,
  copyContact: (connectionId, kind) => copyContact(connectionId, kind, kind === 'email' ? 'Email copied ✓' : 'Phone copied ✓'),
  emailPerson,
  requestConnection,
  respondToConnection,
  copyWifi,
  startCamera: beginCameraAction,
  leaveScanner,
  retryPendingScan,
  setSponsorConsent,
  startSponsorScan,
  exitSponsor,
  setSponsorNotesVisible,
  openReviewMenu: (trigger) => views.openDialog?.(trigger),
  closeReviewMenu: () => views.closeDialog?.(),
  setReviewScenario: setScenario,
});
```

Move the current inline branches into the named functions shown above. Keep validation, generation guards, consent clearing, toasts, and route behavior byte-for-byte equivalent. Change `onClick` and `onInput` to call `actions.*`; do not leave a second implementation in the delegates. Add `actions` to the returned controller API.

Replace the sponsor note DOM branch with controller-owned state:

```js
let sponsorNotesVisible = false;
function setSponsorNotesVisible(visible) {
  sponsorNotesVisible = visible === true;
  views.setSponsorNotesVisible?.(sponsorNotesVisible);
}
```

Add `setSponsorNotesVisible(visible)` to `createViews()` to update the legacy panel, trigger copy, and `aria-expanded`. Reset the value through this function on sponsor exit, terminal sponsor attempt, private clear, and principal replacement. This gives React a projection without changing sponsor behavior.

- [ ] **Step 5: Verify legacy parity and type compatibility**

Run:

```bash
node --test tests/views.test.mjs tests/state.test.mjs
npm run test:react -- tests/react/actions.test.ts
npm test
```

Expected: direct/delegated parity PASS, exact action-key test PASS, TypeScript contract test PASS, and the full Node suite remains green.

- [ ] **Step 6: Commit the action boundary**

```bash
git add src/app.js src/views.js src/state.d.ts src/react/actions.ts tests/views.test.mjs tests/react/actions.test.ts
git commit -m "refactor: expose DDX controller actions"
```

---

### Task 3: Build the immutable React view store and controller bridge

**Files:**
- Create: `src/react/model.ts`
- Create: `src/react/view-store.ts`
- Create: `src/react/controller-bridge.ts`
- Create: `tests/react/view-store.test.ts`
- Create: `tests/react/controller-bridge.test.ts`
- Modify: `src/app.js`
- Modify: `tests/views.test.mjs`

**Interfaces:**
- Consumes: the legacy view-sink method names and `createAppController({ views, getCameraVideo, delegateDomEvents })`.
- Produces: `createReactViewStore()`, `createControllerBridge(options)`, `ViewStore`, `DdxViewSnapshot`, `bindCameraVideo(video)`, and `renderMyQr(canvas)`.

- [ ] **Step 1: Write failing privacy and immutability tests**

Create a view-store test with these assertions:

```ts
const store = createReactViewStore()
const first = store.getSnapshot()
store.views.renderAuth({ email: 'person@example.test', profile: { displayName: 'A Person' } })
const second = store.getSnapshot()
expect(second).not.toBe(first)
expect(Object.isFrozen(second)).toBe(true)
expect(second.auth.email).toBe('person@example.test')
expect(JSON.stringify(second)).not.toMatch(/access_token|refresh_token|qr_token|123456/)
store.clearPrivate()
expect(store.getSnapshot().auth.email).toBe('')
expect(store.getSnapshot().person).toBeNull()
```

Add a bridge test proving the controller receives the currently bound camera video and that QR payload material never enters `getSnapshot()`:

```ts
bridge.bindCameraVideo(video)
await bridge.actions.startCamera()
expect(scannerFactory).toHaveBeenCalledWith(video, expect.any(Function), expect.any(Function))
await bridge.renderMyQr(canvas)
expect(drawQr).toHaveBeenCalledWith(canvas, expect.any(String))
expect(JSON.stringify(bridge.store.getSnapshot())).not.toContain('qr:')
```

- [ ] **Step 2: Run the focused tests to verify missing modules**

Run: `npm run test:react -- tests/react/view-store.test.ts tests/react/controller-bridge.test.ts`

Expected: FAIL with module-not-found errors for `view-store` and `controller-bridge`.

- [ ] **Step 3: Define the exact display-only snapshot**

In `model.ts`, define readonly display records for auth, event, agenda, connection, directory, person, sponsor, safe error, UI status, and review mode. The root shape is:

```ts
export type DdxViewSnapshot = Readonly<{
  screen: ScreenId
  loading: boolean
  auth: Readonly<{ email: string; profile: ProfileView | null; clearVersion: number }>
  event: EventView | null
  eventHub: EventHubView
  agenda: readonly AgendaView[]
  agendaQuery: string
  agendaFilter: AgendaFilter
  connections: readonly ConnectionView[]
  peopleQuery: string
  directory: readonly DirectoryPersonView[]
  person: PersonView | null
  noteStatus: 'saved' | 'pending' | 'error' | null
  myQrVersion: number
  sponsor: SponsorView | null
  sponsorEnabled: boolean
  sponsorConsent: boolean
  sponsorNotesVisible: boolean
  error: SafeUiError | null
  toast: Readonly<{ id: number; message: string }> | null
  reviewMode: boolean
  reviewMenuOpen: boolean
  connectedBurstVersion: number
}>
```

Use separate `PublicDirectoryPersonView` and `ConnectedPersonView` types so public cards cannot accidentally acquire `email`, `phone`, `note`, or private tags. Every array is copied, every nested object is plain-data copied, and the committed snapshot is recursively frozen.

- [ ] **Step 4: Implement a view sink that only commits display projections**

`createReactViewStore()` returns:

```ts
export type ViewStore = {
  getSnapshot(): DdxViewSnapshot
  subscribe(listener: () => void): () => void
  clearPrivate(): void
  views: ReactViewSink
  takeQrRenderer(): ((canvas: HTMLCanvasElement) => Promise<void>) | null
}
```

Each `views.render*` method replaces only its slice, increments `clearVersion` when `clearSensitive` is true, and notifies a subscriber snapshot captured at commit time. `renderMyQr` captures a closure over `payload` and `drawQr` in a module-private variable; it stores only `myQrVersion` in the snapshot. `showToast` accepts existing controller copy but caps it at 160 characters and increments an ID. `clearPrivate()` synchronously erases auth, person, connection, directory, sponsor, QR renderer, note status, errors, and toast before notifying.

- [ ] **Step 5: Make camera lookup injectable and implement bridge lifecycle**

Change the controller camera lookup to:

```js
const getCameraVideo = options.getCameraVideo
  ?? (() => documentObject.querySelector('[data-camera-view]'));
// inside ensureCameraStarted
const video = getCameraVideo();
```

Add `const delegateDomEvents = options.delegateDomEvents !== false` to the controller. `start()` registers legacy `click`, `input`, `keydown`, and `paste` handlers only when the flag is true; `destroy()` removes them only when registered. The legacy bootstrap keeps the default `true`. Add a Node test proving `delegateDomEvents: false` registers no delegated document handlers while controller state/auth subscriptions still start.

`createControllerBridge` receives the real `document`, `location`, and `window`, creates the view store, and passes `delegateDomEvents: false` plus `getCameraVideo: () => cameraVideo`. It returns:

```ts
export type ControllerBridge = {
  store: ViewStore
  actions: DdxActions
  start(): Promise<void>
  destroy(): void
  bindCameraVideo(video: HTMLVideoElement | null): void
  renderMyQr(canvas: HTMLCanvasElement): Promise<void>
}
```

`destroy()` must unbind the video, destroy the controller, and call `store.clearPrivate()` synchronously.

- [ ] **Step 6: Run behavior, privacy, and full regression tests**

Run:

```bash
npm run test:react -- tests/react/view-store.test.ts tests/react/controller-bridge.test.ts
node --test tests/views.test.mjs tests/qr.test.mjs
npm test
```

Expected: all pass; bridge tests prove raw QR and full sessions are absent from snapshots and cleanup precedes notification.

- [ ] **Step 7: Commit the bridge**

```bash
git add src/app.js src/react/model.ts src/react/view-store.ts src/react/controller-bridge.ts tests/views.test.mjs tests/react/view-store.test.ts tests/react/controller-bridge.test.ts
git commit -m "feat: bridge DDX controller to React"
```

---

### Task 4: Establish shadcn behavior primitives and the exact DDX component system

**Files:**
- Create: `src/react/lib/utils.ts`
- Create: `src/react/components/ui/button.tsx`
- Create: `src/react/components/ui/input.tsx`
- Create: `src/react/components/ui/textarea.tsx`
- Create: `src/react/components/ui/dialog.tsx`
- Create: `src/react/components/ui/alert-dialog.tsx`
- Create: `src/react/components/ui/checkbox.tsx`
- Create: `src/react/components/ui/switch.tsx`
- Create: `src/react/components/ui/tabs.tsx`
- Create: `src/react/components/ui/toggle.tsx`
- Create: `src/react/components/ui/scroll-area.tsx`
- Create: `src/react/components/ui/alert.tsx`
- Create: `src/react/components/ui/sonner.tsx`
- Create: `src/react/components/ddx/ddx-wordmark.tsx`
- Create: `src/react/components/ddx/surfaces.tsx`
- Create: `src/react/components/ddx/ddx-button.tsx`
- Create: `src/react/components/ddx/ddx-field.tsx`
- Create: `src/react/components/ddx/icon-frame.tsx`
- Create: `src/react/components/ddx/linkedin-icon.tsx`
- Create: `src/react/components/ddx/safe-area-page.tsx`
- Create: `src/react/components/ddx/status-panel.tsx`
- Create: `tests/react/design-system.test.tsx`
- Modify: `src/react/styles/globals.css`

**Interfaces:**
- Consumes: Radix behavior and shadcn owned-source conventions.
- Produces: DDX-owned components whose variants prevent per-screen styling drift.

- [ ] **Step 1: Generate only the consumed shadcn source files**

Run:

```bash
npx shadcn@4.18.0 add button input textarea dialog alert-dialog checkbox switch tabs toggle scroll-area alert sonner --yes
```

Review the diff and keep all generated files under `src/react/components/ui/`; reject any generated route, page, demo, stock gray theme, or dependency range.

- [ ] **Step 2: Write failing token, icon, target-size, and focus tests**

```tsx
render(<DdxButton variant="primary">Continue</DdxButton>)
expect(screen.getByRole('button')).toHaveClass('bg-primary', 'text-primary-foreground')
expect(screen.getByRole('button')).toHaveClass('min-h-11')

render(<LinkedInIcon title="LinkedIn" />)
expect(screen.getByTitle('LinkedIn')).toBeInTheDocument()
expect(screen.getByTitle('LinkedIn').closest('svg')).toHaveAttribute('viewBox', '0 0 24 24')

render(<DdxField label="Registration email" name="email" />)
expect(screen.getByLabelText('Registration email')).toBeVisible()
```

Add a CSS-source assertion for all six token hex values, safe-area variables, `prefers-reduced-motion`, and a selector that applies visible focus with both outline/ring and offset.

- [ ] **Step 3: Run the tests to establish RED**

Run: `npm run test:react -- tests/react/design-system.test.tsx`

Expected: FAIL because DDX composition components and semantic tokens are absent.

- [ ] **Step 4: Implement the semantic theme and DDX compositions**

Start `globals.css` with:

```css
@import "tailwindcss";

:root {
  --ddx-night: #060606;
  --ddx-yellow: #FFF200;
  --ddx-paper: #F3F2ED;
  --ddx-surface: #FFFEFA;
  --ddx-ink: #11110F;
  --ddx-muted: #72726D;
  --ddx-linkedin: #0A66C2;
  --radius-sm: 12px;
  --radius-md: 16px;
  --radius-lg: 22px;
}

@theme inline {
  --color-background: var(--ddx-paper);
  --color-foreground: var(--ddx-ink);
  --color-primary: var(--ddx-yellow);
  --color-primary-foreground: var(--ddx-ink);
  --color-card: var(--ddx-surface);
  --color-muted-foreground: var(--ddx-muted);
}

:focus-visible { outline: 3px solid var(--ddx-yellow); outline-offset: 3px; }
.safe-area-page { padding-top: env(safe-area-inset-top); padding-bottom: env(safe-area-inset-bottom); }
@media (prefers-reduced-motion: reduce) { *,::before,::after { scroll-behavior:auto!important; animation-duration:.01ms!important; transition-duration:.01ms!important; } }
```

Export `DdxWordmark`, `EventLens`, `UtilitySheet`, `DdxButton`, `DdxField`, `IconFrame`, `LinkedInIcon`, `SafeAreaPage`, and `StatusPanel` from the files listed above. `DdxWordmark` owns the three-chevron SVG and DDX lettering. `EventLens` always uses Night with white primary text. `UtilitySheet` always uses Warm Paper with Ink text. `DdxButton` exposes only `primary`, `secondary`, `ghost`, `danger`, and `icon` variants. `IconFrame` fixes a 44-pixel frame and centers one 20-pixel icon. `LinkedInIcon` uses the reviewed brand path and `currentColor`; the parent controls reserved blue. `SafeAreaPage` applies the page inset contract once, and `StatusPanel` maps safe status/error copy to the appropriate shadcn Alert variant. No component may render yellow body copy on paper.

- [ ] **Step 5: Verify behavior and visual contracts**

Run:

```bash
npm run test:react -- tests/react/design-system.test.tsx
npm run build
```

Expected: component tests PASS and the production build resolves all `@/` imports.

- [ ] **Step 6: Commit the design system**

```bash
git add src/react/lib src/react/components/ui src/react/components/ddx src/react/styles/globals.css tests/react/design-system.test.tsx
git commit -m "feat: add DDX shadcn component system"
```

---

### Task 5: Build the React shell, all route destinations, navigation, errors, and dialogs

**Files:**
- Create: `src/react/app.tsx`
- Create: `src/react/components/ddx/bottom-navigation.tsx`
- Create: `src/react/components/ddx/global-error.tsx`
- Create: `src/react/components/ddx/review-dialog.tsx`
- Create: `src/react/screens/screen-registry.tsx`
- Create: `src/react/screens/placeholder-screen.tsx`
- Create: `src/react/test/render-ddx.tsx`
- Create: `tests/react/app-shell.test.tsx`
- Modify: `src/react/main.tsx`

**Interfaces:**
- Consumes: `ControllerBridge`, `DdxViewSnapshot`, `DdxActions`, DDX surfaces, and `SCREEN_IDS`.
- Produces: one route renderer for every screen, global error/toast/dialog layers, and the four-place Event / My QR / People / Profile navigation.

- [ ] **Step 1: Write the failing complete-screen inventory test**

```tsx
for (const screenId of SCREEN_IDS) {
  const { rerender } = renderDdx({ screen: screenId })
  expect(screen.getByTestId(`screen-${screenId}`)).toHaveAttribute('id', screenId)
  expect(screen.getByTestId(`screen-${screenId}`)).toHaveAttribute('aria-hidden', 'false')
  rerender(<></>)
}
expect(Object.keys(SCREEN_COMPONENTS)).toEqual([...SCREEN_IDS])
```

Add tests that only one bottom-nav item has `aria-current="page"`, the Scan control calls `actions.startCamera`, a retryable safe error renders its safe title/message, and the review dialog restores focus to its trigger.

- [ ] **Step 2: Run the shell test and verify RED**

Run: `npm run test:react -- tests/react/app-shell.test.tsx`

Expected: FAIL because `App`, the registry, and shell components are missing.

- [ ] **Step 3: Implement the external-store App and exact registry**

Use the store without a second state library:

```tsx
export function App({ bridge }: { bridge: ControllerBridge }) {
  const view = useSyncExternalStore(bridge.store.subscribe, bridge.store.getSnapshot, bridge.store.getSnapshot)
  const Screen = SCREEN_COMPONENTS[view.screen]
  return (
    <>
      <Screen id={view.screen} view={view} actions={bridge.actions} bridge={bridge} />
      <GlobalError error={view.error} onRetry={() => bridge.actions.route('signin')} />
      <ReviewDialog open={view.reviewMenuOpen} actions={bridge.actions} />
      <Toaster position="bottom-center" />
    </>
  )
}
```

Define `SCREEN_COMPONENTS` with all 20 keys explicitly; temporary components display the approved screen name inside the correct Event Lens or Utility Sheet surface. Render only the active screen. On route change, focus its `h1` or `h2` exactly once with a layout effect.

- [ ] **Step 4: Implement navigation and global interaction layers**

Export `BottomNavigation` from `bottom-navigation.tsx`. It contains:

```ts
const items = [
  { screen: 'event', label: 'Event', icon: CalendarDays },
  { screen: 'home', label: 'My QR', icon: QrCode },
  { screen: 'list', label: 'People', icon: Users },
  { screen: 'settings', label: 'Profile', icon: UserRound },
] as const
```

The center scan action is a separate 56-pixel primary circle and never receives `aria-current`. `GlobalError` accepts only the safe projected error. `ReviewDialog` is absent unless `view.reviewMode` is true and uses Radix focus trap/restore.

- [ ] **Step 5: Start and destroy the bridge from the real entry**

In `main.tsx`, construct configuration, client, auth, data, and bridge through existing functions, render `<App bridge={bridge} />`, call `await bridge.start()`, and register one teardown that calls both `root.unmount()` and `bridge.destroy()`. Configuration failure creates a store containing only `toUiError(error)` and renders the same `GlobalError`; raw errors are never interpolated.

- [ ] **Step 6: Verify inventory, routing, focus, and legacy regression**

Run:

```bash
npm run test:react -- tests/react/app-shell.test.tsx
npm test
npm run build
```

Expected: 20/20 route destinations render; focus, nav, dialog, and safe errors pass; existing tests and build remain green.

- [ ] **Step 7: Commit the shell**

```bash
git add src/react/app.tsx src/react/main.tsx src/react/components/ddx/bottom-navigation.tsx src/react/components/ddx/global-error.tsx src/react/components/ddx/review-dialog.tsx src/react/screens/screen-registry.tsx src/react/screens/placeholder-screen.tsx src/react/test/render-ddx.tsx tests/react/app-shell.test.tsx
git commit -m "feat: add React route shell"
```

---

### Task 6: Migrate sign-in, OTP, recovery, onboarding, and Profile

**Files:**
- Create: `src/react/components/ddx/profile-form.tsx`
- Create: `src/react/components/ddx/profile-field.tsx`
- Create: `src/react/components/ddx/otp-input.tsx`
- Create: `src/react/screens/signin-screen.tsx`
- Create: `src/react/screens/sent-screen.tsx`
- Create: `src/react/screens/not-found-screen.tsx`
- Create: `src/react/screens/qr-teaser-screen.tsx`
- Create: `src/react/screens/auth-recovery-screens.tsx`
- Create: `src/react/screens/onboard-screen.tsx`
- Create: `src/react/screens/settings-screen.tsx`
- Create: `tests/react/identity-flow.test.tsx`
- Modify: `src/react/screens/screen-registry.tsx`

**Interfaces:**
- Consumes: `actions.requestOtp`, `verifyOtp`, `finishOnboarding`, `saveProfile`, `openProfile`, `closeProfile`, `signOut`; `view.auth.clearVersion`; safe auth errors.
- Produces: approved identity flows with first/last name split, role, company, location, LinkedIn, tags, conversation prompt, and synchronous sensitive-field clearing.

- [ ] **Step 1: Write failing identity-flow behavior tests**

Cover these exact behaviors:

```tsx
await user.type(screen.getByLabelText('Registration email'), 'person@example.test')
await user.click(screen.getByRole('button', { name: 'Continue' }))
expect(actions.requestOtp).toHaveBeenCalledWith('person@example.test')

await user.paste(screen.getByLabelText('Verification code'), '123456')
expect(actions.verifyOtp).toHaveBeenCalledWith('person@example.test', '123456')

rerenderIdentity({ clearVersion: 2 })
expect(screen.getByLabelText('Verification code')).toHaveValue('')

await user.click(screen.getByRole('button', { name: 'Save profile' }))
expect(actions.saveProfile).toHaveBeenCalledWith({
  firstName: 'Gauravi', lastName: 'Linjara', jobTitle: 'Product designer',
  company: '', location: '', linkedinUrl: 'https://www.linkedin.com/in/gauravi',
  profileTags: ['product design', 'UI strategist'], conversationPrompt: '',
})
```

Also test: request buttons disable while loading; authenticated hidden sign-in controls cannot issue OTP; OTP paste filters to six digits; resend clears all digits only after the active request succeeds; stale request results do not mutate the current form; LinkedIn renders through `LinkedInIcon`; closing Profile calls `closeProfile`; sign-out immediately clears visible private data.

- [ ] **Step 2: Run identity tests to verify placeholder failure**

Run: `npm run test:react -- tests/react/identity-flow.test.tsx`

Expected: FAIL because placeholder screens have no forms or actions.

- [ ] **Step 3: Implement controlled identity components**

`OtpInput` owns a single six-digit string, exposes one accessible label, renders six visual cells, supports numeric paste and backspace, and clears whenever `clearVersion` changes. It passes the code only to the submit callback and never writes it to the store.

`ProfileField` composes `IconFrame`, a persistent label, supporting copy, and one `Input` or `Textarea` without allowing the screen to restyle raw shadcn controls. `ProfileForm` keeps draft values local and calls:

```tsx
onSubmit({
  firstName: form.firstName.trim(),
  lastName: form.lastName.trim(),
  jobTitle: form.jobTitle.trim(),
  company: form.company.trim(),
  location: form.location.trim(),
  linkedinUrl: form.linkedinUrl.trim(),
  profileTags: form.profileTags.split(',').map(tag => tag.trim()).filter(Boolean).slice(0, 10),
  conversationPrompt: form.conversationPrompt.trim(),
})
```

Every field has a persistent label. Use `LinkedInIcon` in the LinkedIn frame, not a Lucide approximation. Display the existing privacy copy: public-before-connection versus full-after-connection and notes-private.

- [ ] **Step 4: Replace the nine identity/recovery placeholders**

Map `signin`, `sent`, `notfound`, `qrteaser`, `autherror`, `networkerror`, `onboard`, `settings`, and the identity-facing `connecting` state to their real components. Preserve approved Event Lens/Utility Sheet choices and exact recovery routes. `networkerror` calls `retryPendingScan`; it does not inspect offline queue storage.

- [ ] **Step 5: Verify identity privacy and legacy parity**

Run:

```bash
npm run test:react -- tests/react/identity-flow.test.tsx
node --test --test-name-pattern='OTP|profile|principal|sign-out|cold-scan' tests/views.test.mjs
npm run test:react
npm test
```

Expected: all identity tests pass; no React snapshot or rendered debug output contains the six-digit test value after clear/sign-out/principal replacement.

- [ ] **Step 6: Commit identity screens**

```bash
git add src/react/components/ddx/profile-form.tsx src/react/components/ddx/profile-field.tsx src/react/components/ddx/otp-input.tsx src/react/screens src/react/screens/screen-registry.tsx tests/react/identity-flow.test.tsx
git commit -m "feat: migrate DDX identity flows to React"
```

---

### Task 7: Migrate My QR, Event utilities, and Agenda

**Files:**
- Create: `src/react/components/ddx/event-header.tsx`
- Create: `src/react/components/ddx/qr-badge.tsx`
- Create: `src/react/components/ddx/event-utility-row.tsx`
- Create: `src/react/screens/home-screen.tsx`
- Create: `src/react/screens/event-screen.tsx`
- Create: `src/react/screens/agenda-screen.tsx`
- Create: `tests/react/event-flow.test.tsx`
- Modify: `src/react/screens/screen-registry.tsx`

**Interfaces:**
- Consumes: `bridge.renderMyQr(canvas)`, `actions.copyWifi`, `setAgendaQuery`, `setAgendaFilter`, `toggleAgenda`, and safe event-hub URLs from the snapshot.
- Produces: My QR, event hub, direct external utilities, agenda search/filter/save, and compact event metadata.

- [ ] **Step 1: Write failing Event and Agenda tests**

```tsx
renderDdx({ screen: 'event', eventHub: configuredHub })
expect(screen.getByRole('link', { name: 'Agenda' })).toHaveAttribute('href', configuredHub.agendaUrl)
expect(screen.getByRole('link', { name: 'Find venue' })).toHaveAttribute('target', '_blank')
await user.click(screen.getByRole('button', { name: /copy.*Wi-Fi/i }))
expect(actions.copyWifi).toHaveBeenCalledOnce()

renderDdx({ screen: 'agenda', agenda: [mainStage, workshop] })
await user.type(screen.getByRole('searchbox', { name: 'Search sessions' }), 'research')
expect(actions.setAgendaQuery).toHaveBeenLastCalledWith('research')
await user.click(screen.getByRole('button', { name: 'Save Research systems' }))
expect(actions.toggleAgenda).toHaveBeenCalledWith(mainStage.id)
```

Test that unavailable links render disabled non-links, My QR calls `bridge.renderMyQr` on its canvas, and clearing `myQrVersion` wipes the canvas without exposing a payload prop.

- [ ] **Step 2: Run the focused suite and verify RED**

Run: `npm run test:react -- tests/react/event-flow.test.tsx`

Expected: FAIL because the event placeholders do not render utilities, agenda, or QR.

- [ ] **Step 3: Implement the three real screens**

Export `EventHeader`, `QrBadge`, and `EventUtilityRow` from their named files. `QrBadge` accepts only `{ version, render(canvas) }`; its effect calls `render`, and cleanup clears the backing store with `clearRect` plus `canvas.width = canvas.width`. `EventUtilityRow` renders external configured URLs with `target="_blank" rel="noopener noreferrer"`, but Wi-Fi is a button. Venue map remains a direct PNG/web URL so mobile pinch-to-zoom is handled by the browser.

Agenda filters use the approved union and `aria-pressed`; search is controlled from `view.agendaQuery`. Group sessions by exact `startsAt`, label live/upcoming/past, and use a 44-pixel save toggle with an explicit session title in its accessible name.

- [ ] **Step 4: Verify compact mobile behavior and links**

Run:

```bash
npm run test:react -- tests/react/event-flow.test.tsx
npm run test:react
npm run build
```

Expected: direct links use only validated `https:` URLs, My QR contains one canvas, and Event metadata wraps without horizontal overflow at 320 pixels.

- [ ] **Step 5: Commit Event and Agenda**

```bash
git add src/react/components/ddx/event-header.tsx src/react/components/ddx/qr-badge.tsx src/react/components/ddx/event-utility-row.tsx src/react/screens/home-screen.tsx src/react/screens/event-screen.tsx src/react/screens/agenda-screen.tsx src/react/screens/screen-registry.tsx tests/react/event-flow.test.tsx
git commit -m "feat: migrate DDX event experience to React"
```

---

### Task 8: Migrate People, directory search, connection requests, detail, and private notes

**Files:**
- Create: `src/react/components/ddx/person-row.tsx`
- Create: `src/react/components/ddx/directory-card.tsx`
- Create: `src/react/components/ddx/connection-card.tsx`
- Create: `src/react/components/ddx/person-detail.tsx`
- Create: `src/react/screens/list-screen.tsx`
- Create: `src/react/screens/detail-screen.tsx`
- Create: `src/react/screens/connected-screen.tsx`
- Create: `tests/react/people-flow.test.tsx`
- Modify: `src/react/screens/screen-registry.tsx`

**Interfaces:**
- Consumes: separate public and connected person types plus `setPeopleQuery`, `requestConnection`, `respondToConnection`, `openPerson`, `copyContact`, `emailPerson`, `togglePersonTag`, and `updateNote`.
- Produces: compact People search/results, public/private visibility enforcement, request states, connected detail, and owner-only note UX.

- [ ] **Step 1: Write failing visibility and action tests**

```tsx
renderDdx({ screen: 'list', directory: [publicMaya], connections: [] })
expect(screen.getByText('Maya Chen')).toBeVisible()
expect(screen.getByText('Dscout')).toBeVisible()
expect(screen.getByRole('link', { name: /Maya Chen.*LinkedIn/i })).toBeVisible()
expect(screen.queryByText('maya@example.test')).not.toBeInTheDocument()
expect(screen.queryByText('+1 619')).not.toBeInTheDocument()

await user.click(screen.getByRole('button', { name: 'Request to connect with Maya Chen' }))
expect(actions.requestConnection).toHaveBeenCalledWith(publicMaya.attendeeId)

renderDdx({ screen: 'detail', person: connectedMaya })
expect(screen.getByText('maya@example.test')).toBeVisible()
await user.type(screen.getByLabelText('Private note'), 'Follow up Thursday')
expect(actions.updateNote).toHaveBeenLastCalledWith(connectedMaya.connectionId, 'Follow up Thursday')
```

Also test incoming Accept/Decline, outgoing Requested disabled state, exact search fields (name, role, company, tags; never email), LinkedIn brand icon, no empty oversized cards, compact 44-pixel action layout, selected tag `aria-pressed`, and note status isolation when switching people.

- [ ] **Step 2: Run People tests and verify RED**

Run: `npm run test:react -- tests/react/people-flow.test.tsx`

Expected: FAIL because People and detail still render placeholders.

- [ ] **Step 3: Implement type-enforced public and connected cards**

Export `PersonRow`, `DirectoryCard`, and `ConnectionCard` from their named files. `DirectoryCard` accepts `PublicDirectoryPersonView` only. It renders name, company, location, tags used for matching, LinkedIn, and request state; its props do not include email, phone, note, or private tags. `ConnectionCard` accepts a connected view and opens detail. All LinkedIn controls use `LinkedInIcon` in the reserved blue frame.

Keep the mobile directory row compact:

```css
.directory-card { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:.625rem; padding:.75rem; border-radius:1rem; }
.directory-card__avatar { width:2.5rem; height:2.5rem; }
.directory-card__action { min-width:2.75rem; min-height:2.75rem; }
```

- [ ] **Step 4: Implement detail actions and local note editing**

The note textarea keeps a local draft initialized by `connectionId`; changing `connectionId` replaces the draft and status atomically. Input calls the debounced controller action already responsible for persistence. Copy/email controls exist only when the connected projection contains the value. Tags call `togglePersonTag(connectionId, tag)` and never mutate local arrays optimistically.

- [ ] **Step 5: Verify privacy boundaries and behavior**

Run:

```bash
npm run test:react -- tests/react/people-flow.test.tsx
node --test --test-name-pattern='directory|connection request|note|contact|search' tests/data.test.mjs tests/views.test.mjs
npm run test:react
npm test
```

Expected: all pass; serialized public-card props contain no `email`, `phone`, `note`, or private tag values.

- [ ] **Step 6: Commit People and detail screens**

```bash
git add src/react/components/ddx/person-row.tsx src/react/components/ddx/directory-card.tsx src/react/components/ddx/connection-card.tsx src/react/components/ddx/person-detail.tsx src/react/screens/list-screen.tsx src/react/screens/detail-screen.tsx src/react/screens/connected-screen.tsx src/react/screens/screen-registry.tsx tests/react/people-flow.test.tsx
git commit -m "feat: migrate DDX people experience to React"
```

---

### Task 9: Migrate camera permission, QR scan/recovery, and sponsor capture

**Files:**
- Create: `src/react/components/ddx/scanner-stage.tsx`
- Create: `src/react/screens/camera-permission-screen.tsx`
- Create: `src/react/screens/camera-denied-screen.tsx`
- Create: `src/react/screens/scan-screen.tsx`
- Create: `src/react/screens/qr-result-screens.tsx`
- Create: `src/react/screens/sponsor-screen.tsx`
- Create: `tests/react/scanner-flow.test.tsx`
- Create: `tests/react/sponsor-flow.test.tsx`
- Modify: `src/react/screens/screen-registry.tsx`

**Interfaces:**
- Consumes: `bridge.bindCameraVideo`, existing scanner/controller lifecycle, `startCamera`, `leaveScanner`, `retryPendingScan`, sponsor actions, and safe QR error projections.
- Produces: one-video scanner UI, explicit permission primer, recovery routes, and once-per-attempt sponsor consent.

- [ ] **Step 1: Write failing scanner DOM and lifecycle tests**

```tsx
const { unmount } = renderDdx({ screen: 'scan' })
const video = screen.getByLabelText('DDX QR scanner')
expect(document.querySelectorAll('[data-camera-view]')).toHaveLength(1)
expect(document.querySelectorAll('#scan img, #scan canvas')).toHaveLength(0)
expect(bridge.bindCameraVideo).toHaveBeenCalledWith(video)
unmount()
expect(bridge.bindCameraVideo).toHaveBeenLastCalledWith(null)
expect(actions.leaveScanner).toHaveBeenCalledOnce()
```

Test that `camperm` starts only after the user presses “Open camera,” denial routes through safe error state, invalid/self/duplicate outcomes use the approved labels/actions, and route exit/sign-out destroys the active scanner through the bridge.

- [ ] **Step 2: Write failing sponsor-consent isolation tests**

```tsx
await user.click(screen.getByRole('checkbox', { name: /consented/i }))
expect(actions.setSponsorConsent).toHaveBeenCalledWith(true)
await user.click(screen.getByRole('button', { name: 'Scan next badge' }))
expect(actions.startSponsorScan).toHaveBeenCalledOnce()
rerenderSponsor({ sponsorConsent: false })
expect(screen.getByRole('checkbox', { name: /consented/i })).not.toBeChecked()
```

Repeat for invalid payload, camera denial, failed connection, success, duplicate, route exit, and principal replacement; every terminal path must render unchecked on the next attempt.

- [ ] **Step 3: Run focused scanner and sponsor tests to verify RED**

Run: `npm run test:react -- tests/react/scanner-flow.test.tsx tests/react/sponsor-flow.test.tsx`

Expected: FAIL because scanner and sponsor placeholders have no video binding or controls.

- [ ] **Step 4: Implement the scanner without media duplication**

`ScannerStage` renders exactly:

```tsx
export function ScannerStage({ bridge, actions }: Props) {
  const ref = useRef<HTMLVideoElement>(null)
  useLayoutEffect(() => {
    bridge.bindCameraVideo(ref.current)
    return () => { bridge.bindCameraVideo(null); void actions.leaveScanner() }
  }, [bridge, actions])
  return <video ref={ref} data-camera-view aria-label="DDX QR scanner" playsInline muted />
}
```

Do not render scanner `img` or `canvas`; do not call `getUserMedia`, construct `Worker`, import `qr-scanner`, or decode frames from React. Keep the My QR canvas in Task 7 separate.

- [ ] **Step 5: Implement sponsor controls as controlled projections**

The checkbox value comes only from `view.sponsorConsent`. Clicking it calls `setSponsorConsent(next)`. The note drawer value comes from `view.sponsorNotesVisible` and calls `setSponsorNotesVisible(next)`. “Scan next badge” remains disabled until consent is true. Exiting calls `exitSponsor`; it does not manually clear controller data.

- [ ] **Step 6: Verify camera and sponsor boundaries**

Run:

```bash
npm run test:react -- tests/react/scanner-flow.test.tsx tests/react/sponsor-flow.test.tsx
node --test tests/qr.test.mjs
npm run test:react
npm test
npm run build
```

Expected: all pass; source scan finds no `getUserMedia`, `new Worker`, `scanImage`, or QR payload literal under `src/react/`.

- [ ] **Step 7: Commit scanner and sponsor screens**

```bash
git add src/react/components/ddx/scanner-stage.tsx src/react/screens/camera-permission-screen.tsx src/react/screens/camera-denied-screen.tsx src/react/screens/scan-screen.tsx src/react/screens/qr-result-screens.tsx src/react/screens/sponsor-screen.tsx src/react/screens/screen-registry.tsx tests/react/scanner-flow.test.tsx tests/react/sponsor-flow.test.tsx
git commit -m "feat: migrate DDX scan and sponsor flows to React"
```

---

### Task 10: Prove accessibility, responsive behavior, privacy clearing, and end-to-end parity

**Files:**
- Create: `playwright.config.ts`
- Create: `e2e/fixtures/ddx-services.ts`
- Create: `e2e/ddx-mobile.spec.ts`
- Create: `tests/react/accessibility.test.tsx`
- Create: `tests/react/privacy-lifecycle.test.tsx`
- Create: `scripts/audit-react-bundle.mjs`
- Modify: `package.json`
- Modify: `design/README.md`

**Interfaces:**
- Consumes: complete React entry and controlled framework-neutral service fixtures.
- Produces: repeatable mobile flows, static privacy audit, responsive/a11y evidence, and a documented parallel-preview test procedure.

- [ ] **Step 1: Write failing accessibility and private-clear tests**

Assert every screen has one accessible heading, every form control has a label, icon buttons have names, current navigation is unique, dialogs trap/restore focus, and route changes focus the heading once. Add this principal-clear test:

```tsx
const { bridge, replacePrincipal } = renderDdx({ screen: 'detail', person: connectedMaya })
expect(screen.getByText('maya@example.test')).toBeVisible()
replacePrincipal(null)
expect(screen.queryByText('maya@example.test')).not.toBeInTheDocument()
expect(bridge.store.getSnapshot().person).toBeNull()
```

Test clear during pending OTP, note save, QR draw, directory load, and camera start; late results must not repopulate the UI.

- [ ] **Step 2: Run React safety tests to establish RED for remaining gaps**

Run: `npm run test:react -- tests/react/accessibility.test.tsx tests/react/privacy-lifecycle.test.tsx`

Expected: any missing label, focus rule, or stale-result guard fails by its accessible role or private value.

- [ ] **Step 3: Fix only the failing component contracts**

Apply fixes in the owning components: labels through `htmlFor`/`id`, 44-pixel targets through DDX variants, `aria-live="polite"` for status without private values, `aria-current="page"` for one nav item, and generation/keyed effects for pending view work. Do not weaken tests or expose controller internals.

- [ ] **Step 4: Create controlled Playwright fixtures**

`e2e/fixtures/ddx-services.ts` installs Playwright routes for `**/auth/v1/**`, `**/rest/v1/**`, and `**/functions/v1/connect-qr`, plus browser stubs for clipboard and `navigator.mediaDevices.getUserMedia`. Export this exact control surface:

```ts
export type DdxE2eControls = {
  auth: { restore(user: 'none' | 'incomplete' | 'complete'): void; issueOtp(): string }
  directory: { set(state: 'empty' | 'public' | 'incoming' | 'connected'): void }
  scan: { set(result: 'valid' | 'invalid' | 'self' | 'duplicate' | 'offline'): void }
  camera: { set(result: 'granted' | 'denied'): void }
  sponsor: { set(result: 'success' | 'error'): void }
  calls: { count(name: string): number; last(name: string): unknown }
}
```

All network responses use canonical synthetic UUIDs and `example.test` addresses. `issueOtp()` generates a fresh six-digit value with `crypto.getRandomValues`, retains it only in the fixture closure for that test, and clears it after verification. The fixture records calls but never writes real Supabase data. It covers authenticated restore, onboarding, request pending/accept/decline, connected detail, camera denied, valid/invalid/self/duplicate scan, offline retry, sponsor success/error, and sign-out.

- [ ] **Step 5: Write the ten mobile journeys**

In `e2e/ddx-mobile.spec.ts`, use the fixture above and commit these complete flows:

```ts
test('sign-in, OTP, restore, and sign-out', async ({ page, ddx }) => {
  ddx.auth.restore('none'); const otp = ddx.auth.issueOtp()
  await page.goto('/design/ddx-connect-react.html#signin')
  await page.getByLabel('Registration email').fill('attendee@example.test')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByLabel('Verification code').fill(otp)
  await page.getByRole('button', { name: 'Verify code' }).click()
  await expect(page.locator('#home')).toBeVisible()
  await page.getByRole('button', { name: 'Profile' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.locator('#signin')).toBeVisible()
})

test('first-time onboarding and Profile save', async ({ page, ddx }) => {
  ddx.auth.restore('incomplete'); await page.goto('/design/ddx-connect-react.html')
  await page.getByLabel('First name').fill('Avery'); await page.getByLabel('Last name').fill('Stone')
  await page.getByLabel('LinkedIn').fill('https://www.linkedin.com/in/avery-stone')
  await page.getByRole('button', { name: 'Create my badge' }).click()
  await expect.poll(() => ddx.calls.count('profile:update')).toBe(1)
})

test('event utilities and agenda', async ({ page, ddx }) => {
  ddx.auth.restore('complete'); await page.goto('/design/ddx-connect-react.html#event')
  await expect(page.getByRole('link', { name: 'Agenda' })).toHaveAttribute('target', '_blank')
  await page.getByRole('button', { name: /Wi-Fi/i }).click()
  await page.getByRole('button', { name: 'Open agenda' }).click()
  await page.getByRole('searchbox', { name: 'Search sessions' }).fill('research')
  await expect(page.getByText('Research systems')).toBeVisible()
})

test('People search uses approved public fields', async ({ page, ddx }) => {
  ddx.auth.restore('complete'); ddx.directory.set('public')
  await page.goto('/design/ddx-connect-react.html#list')
  await page.getByRole('searchbox', { name: /Search attendees/i }).fill('Dscout')
  await expect(page.getByText('Maya Chen')).toBeVisible()
  await page.getByRole('searchbox', { name: /Search attendees/i }).fill('maya@example.test')
  await expect(page.getByText('Maya Chen')).toBeHidden()
})

test('request, accept, decline, and connected visibility', async ({ page, ddx }) => {
  ddx.auth.restore('complete'); ddx.directory.set('public')
  await page.goto('/design/ddx-connect-react.html#list')
  await page.getByRole('button', { name: 'Request to connect with Maya Chen' }).click()
  await expect.poll(() => ddx.calls.count('connection:request')).toBe(1)
  ddx.directory.set('incoming'); await page.reload()
  await page.getByRole('button', { name: 'Accept' }).click(); ddx.directory.set('connected')
  await page.reload(); await page.getByRole('button', { name: /Open Maya Chen/i }).click()
  await expect(page.getByText('maya@example.test')).toBeVisible()
})

test('camera primer and QR terminal states', async ({ page, ddx }) => {
  ddx.auth.restore('complete'); ddx.camera.set('denied')
  await page.goto('/design/ddx-connect-react.html#camperm')
  await page.getByRole('button', { name: 'Open camera' }).click()
  await expect(page.locator('#camdenied')).toBeVisible()
  for (const result of ['invalid', 'self', 'duplicate'] as const) {
    ddx.camera.set('granted'); ddx.scan.set(result)
    await page.goto('/design/ddx-connect-react.html#camperm')
    await page.getByRole('button', { name: 'Open camera' }).click()
    await expect(page.locator('#qrerror')).toBeVisible()
  }
})

test('offline scan recovery', async ({ page, ddx }) => {
  ddx.auth.restore('complete'); ddx.camera.set('granted'); ddx.scan.set('offline')
  await page.goto('/design/ddx-connect-react.html#camperm')
  await page.getByRole('button', { name: 'Open camera' }).click()
  await expect(page.locator('#networkerror')).toBeVisible()
  ddx.scan.set('valid'); await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('#connected')).toBeVisible()
})

test('sponsor consent is consumed per attempt', async ({ page, ddx }) => {
  ddx.auth.restore('complete'); ddx.sponsor.set('success')
  await page.goto('/design/ddx-connect-react.html#sponsor')
  const consent = page.getByRole('checkbox', { name: /consented/i })
  await consent.check(); await page.getByRole('button', { name: 'Scan next badge' }).click()
  await expect(consent).not.toBeChecked()
  ddx.sponsor.set('error'); await consent.check(); await page.getByRole('button', { name: 'Scan next badge' }).click()
  await expect(consent).not.toBeChecked()
})

test('all 20 deep links honor auth guards', async ({ page, ddx }) => {
  ddx.auth.restore('none')
  for (const id of SCREEN_IDS) {
    await page.goto(`/design/ddx-connect-react.html#${id}`)
    const expected = ['signin', 'sent', 'notfound', 'autherror'].includes(id) ? id : 'signin'
    await expect(page.locator(`#${expected}`)).toBeVisible()
  }
})

test('safe areas, keyboard, focus, and bottom navigation', async ({ page, ddx }) => {
  ddx.auth.restore('complete')
  for (const width of [320, 375, 390, 430, 768]) {
    await page.setViewportSize({ width, height: 844 }); await page.goto('/design/ddx-connect-react.html#event')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expect(page.locator('#event h1,#event h2').first()).toBeFocused()
    await expect(page.getByRole('button', { current: 'page' })).toHaveCount(1)
  }
})
```

The committed file contains no empty or skipped test, real email, real QR value, or direct production write.

- [ ] **Step 6: Add the bundle and scanner audit**

`scripts/audit-react-bundle.mjs` reads `dist` and fails on plausible `service_role`, `sb_secret_` values, JWTs, six-digit OTP fixtures, synthetic emails, development QR payloads, or real-contact fixtures. It parses the React HTML/bundle and asserts exactly one scanner `<video>` can be created by `ScanScreen`, no scanner image/canvas exists, and the only QR canvas is owned by `QrBadge`.

Add `"audit:react": "node scripts/audit-react-bundle.mjs"` to scripts.

- [ ] **Step 7: Run the complete local release candidate**

Run:

```bash
npm test
npm run test:react
npm run build
npm run audit:react
npm run test:e2e
git diff --check
```

Expected: all commands PASS at all configured mobile widths with no skipped tests or unexpected Vite warnings.

- [ ] **Step 8: Commit parity verification**

```bash
git add playwright.config.ts e2e tests/react/accessibility.test.tsx tests/react/privacy-lifecycle.test.tsx scripts/audit-react-bundle.mjs package.json package-lock.json design/README.md
git commit -m "test: verify React migration parity"
```

---

### Task 11: Run live verification, preserve rollback, and cut over the preview

**Files:**
- Create: `design/ddx-connect-legacy.html`
- Modify: `design/ddx-connect-hardened.html`
- Modify: `vite.config.js`
- Modify: `tests/auth.test.mjs`
- Modify: `tests/hardened-prototype.test.mjs`
- Modify: `design/README.md`

**Interfaces:**
- Consumes: fully verified React entry, existing Vercel project, existing Supabase Auth redirect allowlist, and `npm run verify:live` temporary authorized credentials.
- Produces: React at the existing public path, legacy rollback at `/design/ddx-connect-legacy.html`, recorded deployment ID, and live-data parity evidence.

- [ ] **Step 1: Capture the pre-cutover deployment and run live verification on the React path**

This step changes hosted state. Before running it, obtain explicit user approval for the exact Vercel preview deployment and Supabase Auth Redirect URL addition. Record the current Vercel deployment URL and ID in the release section of `design/README.md`. Deploy the parallel build without aliasing it to the primary URL, capture the exact HTTPS origin printed by that deployment as `REACT_PREVIEW_URL`, reject any value that is not an `https://*.vercel.app` origin, and add `${REACT_PREVIEW_URL}/design/ddx-connect-react.html` to the existing Supabase Auth Redirect URLs. Then run:

```bash
DDX_VERIFY_URL="${REACT_PREVIEW_URL}/design/ddx-connect-react.html" \
DDX_VERIFY_EMAIL="$DDX_VERIFY_EMAIL" \
DDX_VERIFY_OTP="$DDX_VERIFY_OTP" \
DDX_VERIFY_QR_PAYLOAD="$DDX_VERIFY_QR_PAYLOAD" \
npm run verify:live
```

The live verifier must pass login, event context, Profile read/save/restore, People read/search, connection request/response fixture, QR connected/duplicate, private note write/delete, and sign-out. Verify its temporary row cleanup before proceeding. The command output remains status-only.

- [ ] **Step 2: Check Supabase advisors without changing database policy**

Run the project security and performance advisors. Compare with the recorded baseline and stop cutover if any new frontend-migration-caused finding appears. Do not change RLS, grants, schema, functions, or Auth policy as part of this task.

- [ ] **Step 3: Write the failing cutover-path test**

Update `tests/hardened-prototype.test.mjs` to assert:

```js
const primary = readFileSync(resolve('design/ddx-connect-hardened.html'), 'utf8')
const legacy = readFileSync(resolve('design/ddx-connect-legacy.html'), 'utf8')
assert.match(primary, /id="root"/)
assert.match(primary, /\/src\/react\/main\.tsx/)
assert.match(legacy, /\/src\/app\.js/)
assert.doesNotMatch(primary, /\/src\/app\.js/)
```

Run: `node --test --test-name-pattern='cutover keeps one legacy rollback entry' tests/hardened-prototype.test.mjs`

Expected: FAIL because the primary path still contains the legacy implementation and the rollback entry does not exist.

- [ ] **Step 4: Perform the file-level cutover without changing behavior**

Copy the current approved legacy HTML to `design/ddx-connect-legacy.html`. Replace `design/ddx-connect-hardened.html` with the React entry markup, keeping its URL stable. Add all three HTML inputs to Vite during the first release. Update `createAuthRedirectUrl` tests to prove both the stable primary callback and temporary React preview callback strip hashes/tokens and resolve to their own exact pathname.

- [ ] **Step 5: Run the final gate before public alias promotion**

Run:

```bash
npm test
npm run test:react
npm run build
npm run audit:react
npm run test:e2e
npm run verify:live
git diff --check
```

Manually verify the primary deployed URL on current iOS Safari and Android Chrome for sign-in email return, Profile, People, detail, camera permission, scan, and sign-out. Confirm Supabase redirect URLs include the exact primary HTTPS URL and do not depend on localhost.

- [ ] **Step 6: Promote and verify rollback readiness**

Promote the verified deployment to the existing Vercel preview alias. Open the exact public path and verify its build/deployment ID matches the recorded candidate. Open `/design/ddx-connect-legacy.html` and confirm the previous UI still boots against the same configuration. Keep the pre-cutover deployment ID and legacy route documented for one preview release.

- [ ] **Step 7: Commit the cutover**

```bash
git add design/ddx-connect-hardened.html design/ddx-connect-legacy.html vite.config.js tests/auth.test.mjs tests/hardened-prototype.test.mjs design/README.md
git commit -m "feat: promote React DDX experience"
```

- [ ] **Step 8: Record the release result**

Append the exact deployed URL, deployment ID, verification date, passing command counts, advisor comparison, temporary-row cleanup result, legacy rollback URL, and rollback deployment ID to `design/README.md`. If any live check fails, reassign the alias to the recorded legacy deployment and leave the React candidate available only at its non-primary preview URL.

---

## Final Definition of Done

- All 20 stable route IDs render through React and retain existing authorization behavior.
- Legacy Node tests, React tests, Playwright mobile tests, production build, bundle audit, and live verifier all pass.
- Authentication, OTP, onboarding, Profile, event links, Agenda, People, request/response, detail, notes, QR, offline recovery, sponsor capture, and sign-out match the approved behavior.
- Public directory props cannot represent private contact/note fields; connected detail can render them only from connected projections.
- React source contains no Supabase query, storage access, `getUserMedia`, worker construction, or QR decoding.
- The scanner renders one video and no scanner image/canvas; My QR owns the sole allowed QR canvas.
- Mobile targets, safe areas, focus, labels, dialog behavior, reduced motion, and contrast meet the approved requirements.
- The built artifact contains no secret/service-role key, deterministic OTP, synthetic contact, or development QR payload.
- The React deployment is promoted only after live verification, and the legacy route/deployment remains immediately recoverable for one preview release.
