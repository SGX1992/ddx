# DDX Connect React and shadcn Migration Design

**Date:** 2026-08-20

**Status:** Approved for implementation planning

**Scope:** Migrate the complete DDX Connect view layer from imperative HTML and JavaScript to React, TypeScript, Tailwind CSS, and shadcn/ui while preserving the approved visual design, routes, Supabase behavior, privacy boundaries, and mobile flows.

## Objective

Replace the current DOM-rendered interface with a maintainable React component system without redesigning the product or destabilizing the working public prototype. shadcn/ui supplies accessible interaction primitives; the DDX design system remains the visible product language.

The migration runs in parallel with the existing prototype. The current Vercel preview remains the attendee-facing version until the React implementation reaches functional, visual, accessibility, mobile, and live-data parity.

## Success Criteria

1. All 20 existing screen IDs and their hash deep links continue to work: `signin`, `sent`, `notfound`, `qrteaser`, `connecting`, `autherror`, `networkerror`, `qrerror`, `camdenied`, `onboard`, `camperm`, `home`, `agenda`, `event`, `scan`, `connected`, `sponsor`, `list`, `detail`, and `settings`.
2. Authentication, OTP verification, onboarding, profile editing, event utilities, agenda, attendee discovery, connection requests, QR scanning, saved connections, private notes, sponsor capture, sign-out, offline recovery, and safe error states behave as they do in the approved prototype.
3. Existing Supabase tables, functions, Edge Functions, grants, RLS policies, publishable-key configuration, and browser service contracts remain unchanged unless a separately approved defect requires a change.
4. The DDX visual identity remains recognizable: black event surfaces, warm-paper utility surfaces, DDX yellow actions and editorial emphasis, heavy system typography, and Playfair Display italic moments.
5. React screens remain usable on current mobile Safari and Chrome, clear device safe areas, preserve 44-pixel minimum touch targets, and maintain keyboard and screen-reader behavior.
6. OTPs, raw QR payloads, private notes, contact data, Supabase sessions, and sponsor consent never enter route hashes, analytics, logs, fixtures, or persisted UI state outside their existing approved storage boundaries.
7. The current Node test suite remains green; React component, accessibility, responsive, and end-to-end coverage is added before cutover.
8. The production browser bundle contains a Supabase publishable key only. It contains no Supabase secret key, service-role key, deterministic OTP, test QR payload, or synthetic contact fixture.

## Non-Goals

- Redesigning approved screens or changing information architecture.
- Adding new product features during migration.
- Replacing Supabase, changing the database schema, weakening RLS, or broadening browser grants.
- Rewriting the hardened QR decoder or camera lifecycle.
- Introducing React Router, Next.js, server rendering, a new API layer, or a global state library.
- Publishing the React implementation to the primary preview before parity verification.

## Migration Strategy

Use a parallel React entry point rather than replacing the working HTML in place.

- The legacy entry remains `/design/ddx-connect-hardened.html` during development.
- The React entry is `/design/ddx-connect-react.html` until cutover.
- Both entries consume the same framework-neutral configuration, Supabase, auth, data, QR, error, and state modules.
- The React implementation is promoted to the existing public path only after the release gate passes.
- The previous interface remains temporarily available as `/design/ddx-connect-legacy.html` for rollback during the first React preview release.

This avoids mixing React-managed nodes with imperative DOM rendering and prevents incomplete screens from affecting the live attendee experience.

## Technology Choices

- Vite 8 remains the build tool.
- React and React DOM provide the view runtime.
- TypeScript is used for all new React code.
- Tailwind CSS 4 supplies utility generation and semantic token mapping.
- shadcn/ui uses the Radix primitive base and CSS-variable theming.
- Radix is selected instead of Base UI to follow the default shadcn interaction contracts and reduce migration variance.
- Lucide supplies non-brand interface icons.
- LinkedIn uses a reviewed custom brand SVG inside the same icon-frame contract.
- Existing `node:test` suites remain responsible for framework-neutral modules.
- Vitest, Testing Library, and jsdom cover React behavior.
- Playwright covers critical mobile and route-level browser journeys.

Every dependency is pinned to an exact reviewed version and recorded in the lockfile. No floating version ranges are introduced.

## DDX Theme Tokens

shadcn semantic tokens map to the approved DDX palette instead of a stock preset.

| DDX token | Value | shadcn use |
| --- | --- | --- |
| DDX Night | `#060606` | Dark event background and dark popovers |
| DDX Yellow | `#FFF200` | Primary actions, focus, active states, editorial emphasis |
| Warm Paper | `#F3F2ED` | Utility background and sheet surface |
| Surface White | `#FFFEFA` | Cards, fields, dialogs, and elevated paper surfaces |
| Ink | `#11110F` | Text and icons on light surfaces; foreground on yellow |
| Muted | `#72726D` | Secondary text and inactive controls on light surfaces |

LinkedIn blue `#0A66C2` is a reserved external-brand color, not a general DDX accent. Success green remains an operational status color and does not replace DDX yellow.

The radius scale remains `12px`, `16px`, and `22px`, with full pills used only for actions and compact status controls. shadcn radius tokens derive from this scale rather than its default preset.

Typography remains:

- the current system/SF Pro stack for body text, controls, navigation, and data;
- heavy system typography with tight tracking for primary headings;
- Playfair Display italic for selected editorial phrases only.

## Visual Composition Rules

The interface has two intentional environments:

1. **Event Lens:** black, immersive, high-contrast screens for sign-in, QR, scanning, agenda emphasis, and event identity.
2. **Utility Sheet:** warm-paper screens for forms, profile management, people, contact details, and information utilities.

shadcn components must not introduce generic dashboard cards, default gray themes, decorative gradients, or a new typography system. The memorable signature remains the DDX triple-chevron language and the contrast between event-black and warm-paper surfaces.

Yellow is not used as body text on warm paper. On yellow surfaces, foreground text and icons are Ink. Focus is visible on both environments using a high-contrast ring plus spacing, never color alone.

## Component Architecture

### shadcn primitives

Use owned shadcn source for behavior-heavy primitives:

- Button and Toggle
- Input and Textarea
- Dialog and Alert Dialog
- Sheet or Drawer where the approved mobile pattern requires it
- Tabs
- Checkbox and Switch
- Alert
- Toast/Sonner
- Scroll Area
- Visually Hidden support

Do not add the full shadcn catalog. Each primitive is added only when an approved screen consumes it.

### DDX components

Build DDX-specific composition components above the primitives:

- `DdxWordmark`
- `EventHeader`
- `EventLens`
- `UtilitySheet`
- `DdxButton`
- `DdxField`
- `ProfileField`
- `IconFrame`
- `LinkedInIcon`
- `QrBadge`
- `BottomNavigation`
- `PersonRow`
- `DirectoryCard`
- `ConnectionCard`
- `StatusPanel`
- `EventUtilityRow`
- `SafeAreaPage`

These components own DDX spacing, typography, icon framing, surface selection, and responsive behavior. Screens compose them; screens do not restyle raw shadcn primitives independently.

### Screen components

Place one focused component per existing screen ID under `src/react/screens/`. Group only tiny recovery variants that share the same data and actions. Each screen receives validated view data and explicit actions; it does not query Supabase directly.

## Proposed File Structure

```text
design/
  ddx-connect-hardened.html        existing live entry during migration
  ddx-connect-react.html           parallel React entry
src/
  auth.js                          existing framework-neutral service
  config.js                        existing framework-neutral configuration
  data.js                          existing framework-neutral data service
  errors.js                        existing safe error classifier
  qr.js                            existing hardened QR and camera service
  state.js                         existing validated route/state model
  react/
    main.tsx                       React bootstrap and teardown
    app.tsx                        app shell and screen selection
    controller-bridge.ts           explicit controller/view adapter
    view-store.ts                  immutable React-facing view snapshot
    actions.ts                     typed UI command surface
    styles/globals.css             Tailwind imports and DDX semantic tokens
    components/ui/                 owned shadcn primitives
    components/ddx/                DDX compositions
    screens/                       existing screen-ID components
    test/                          React test utilities and safe fixtures
tests/
  react/                           component and integration suites
e2e/
  ddx-mobile.spec.ts               critical mobile flows
```

The exact implementation plan may split files further when a component gains more than one responsibility. It must not collapse the migration into one large React file.

## Controller and View Boundary

The current application controller remains responsible for authentication sequencing, route authorization, private in-memory maps, asynchronous attempt isolation, offline scan recovery, sponsor consent consumption, camera lifecycle coordination, and safe error projection.

The migration introduces a React-facing adapter with two interfaces:

```ts
type AgendaFilter = 'all' | 'mine' | 'main-stage' | 'foyer' | 'workshop' | 'networking'

type PersonTag =
  | 'Follow up'
  | 'Hiring'
  | 'Qualified lead'
  | 'Same industry'
  | 'Send demo'
  | 'Wants intro'

type ReviewScenario =
  | 'camera-denied'
  | 'cold-scan'
  | 'duplicate-scan'
  | 'expired-code'
  | 'guest-not-found'
  | 'invalid-qr'
  | 'offline-save'
  | 'people-empty'
  | 'self-scan'
  | 'sponsor'

type ProfileInput = {
  firstName: string
  lastName: string
  jobTitle: string
  company: string
  location: string
  linkedinUrl: string
  profileTags: string[]
  conversationPrompt: string
}

type ViewStore = {
  getSnapshot(): Readonly<DdxViewSnapshot>
  subscribe(listener: () => void): () => void
  clearPrivate(): void
}

type DdxActions = {
  route(screen: ScreenId): Promise<void> | void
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
  copyContact(connectionId: string, kind: 'email' | 'phone'): Promise<void>
  emailPerson(connectionId: string): void
  requestConnection(attendeeId: string): Promise<void>
  respondToConnection(requestId: string, decision: 'accepted' | 'declined'): Promise<void>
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

`useSyncExternalStore` subscribes React to immutable view snapshots. The React view store contains only values needed to render the current screen. It does not become a second authorization source and does not persist private data.

Actions currently reachable only through delegated DOM events are extracted into explicit controller commands. The legacy event handler calls the same commands during the parallel period, so behavior is implemented once and protected by existing tests.

React components never call Supabase, local storage, the camera, or the QR worker directly. They call `DdxActions` and render snapshots.

## Data and Privacy Flow

```text
React component
  -> explicit DdxActions command
  -> existing DDX controller
  -> existing auth/data/QR service
  -> validated controller state and private view maps
  -> immutable React view snapshot
  -> React render
```

Privacy requirements:

- Raw OTPs stay in controlled input elements only and are cleared on success, resend, sign-out, and principal change.
- Raw QR payloads stay in the hardened QR/controller boundary and never enter React snapshots or route hashes.
- Supabase sessions stay in the existing client/controller boundary; React receives the existing redacted session projection.
- Connection notes may render for their owner but are never placed in global route state, logs, analytics, or development fixtures.
- Sponsor consent is consumed once per attendee attempt and cleared on exit, error, success, and principal change.
- Sign-out and principal replacement synchronously clear both the controller's private maps and the React view store before any asynchronous reload can render.

## Routing

Keep the existing hash-state model and route authorization. React Router is unnecessary and would create a second routing authority.

- Public routes remain constrained to the current approved set.
- Authenticated routes continue to reject direct signed-out access.
- Cold-scanned QR intent remains memory-only through authentication.
- Back behavior and profile return destinations preserve the current controller rules.
- All screen IDs remain stable for QA and review links.

## QR and Camera Integration

The scanner screen renders exactly one scanner `<video>` element. It renders no scanner image or scanner canvas. The existing QR module continues to own camera acquisition, worker creation, detached frame transfer, decoding, cleanup, track termination, timeout behavior, and same-video exclusivity.

React owns only the video ref and visible scanner state. Mount starts no camera automatically. The user must complete the existing permission primer and explicitly start scanning. Unmount, route exit, sign-out, principal replacement, and browser unload all invoke the existing quiescent cleanup contract.

The separate My QR canvas remains allowed because it renders the attendee's own badge and is not part of the scanner stage.

## Errors, Loading, and Recovery

The existing `toUiError` classifier remains the only source of attendee-facing error codes and safe copy. React renders those results through DDX-styled shadcn Alert, Dialog, or Toast primitives according to severity and recovery context.

Required states include:

- missing configuration;
- invalid and expired OTP;
- Supabase email rate limit with guidance to use the newest email or retry later;
- session expiry;
- network interruption and pending offline scan;
- camera denial;
- invalid, self, and duplicate QR outcomes;
- forbidden data operation;
- safe unknown failure.

Raw Supabase messages, response bodies, contact values, request IDs, tokens, and keys never render. Loading controls disable duplicate mutations while preserving readable progress. Async results remain generation-guarded so stale work cannot repopulate a new principal's UI.

## Accessibility and Mobile Requirements

- All interactive targets are at least 44 by 44 CSS pixels.
- Every input has a persistent accessible label; placeholders are examples only.
- Dialog and sheet focus is trapped, restored, and dismissible according to the chosen Radix primitive.
- Route transitions focus the new screen heading once.
- Bottom navigation exposes one current item with `aria-current="page"`.
- Icon-only controls have visible or screen-reader labels.
- Status changes use appropriate live regions without announcing private values.
- Color contrast passes on both DDX surfaces; yellow on warm paper is never used for essential text.
- iOS top and bottom safe-area insets are included in page and action-dock spacing.
- The layout works at 320, 375, 390, 430, and 768 CSS-pixel widths.
- Reduced motion and reduced transparency preferences remain supported.

## Test Strategy

### Existing framework-neutral tests

The current approval baseline contains 252 passing `node:test` cases. They remain mandatory and continue to cover Supabase clients, auth, data contracts, RLS-adjacent browser behavior, state validation, QR parsing, camera cleanup, offline recovery, error normalization, and legacy parity during migration.

### React tests

Vitest and Testing Library cover:

- DDX token and variant mapping;
- Button, field, icon, dialog, sheet, alert, and navigation behavior;
- screen selection for every route ID;
- visible focus and focus restoration;
- OTP and profile field clearing;
- loading and duplicate-action prevention;
- People search and public/private field boundaries;
- connection-request actions and response states;
- QR start/stop adapter calls without reimplementing camera internals;
- immediate private-view clearing on sign-out and principal replacement;
- safe error presentation, including email rate limits.

Tests assert behavior and accessibility roles rather than shadcn implementation details or class-string snapshots.

### Browser and mobile tests

Playwright covers these journeys at mobile dimensions:

1. Sign-in, OTP, session restoration, and sign-out.
2. First-time onboarding and Profile save.
3. Event utilities, agenda filters, and external links.
4. People search across approved fields only.
5. Connection request, accept/decline, and connected detail visibility.
6. Camera primer, permission denial, valid scan, invalid scan, self scan, and duplicate scan.
7. Offline scan recovery.
8. Sponsor consent isolation and repeated capture.
9. Deep links to all 20 states with signed-in and signed-out guards.
10. Safe-area, keyboard, dialog focus, and bottom-navigation behavior.

External Supabase calls are controlled in repeatable browser suites. A separate final live verification uses temporary authorized test attendees and performs only approved cleanup.

## Migration Phases

### Phase 1: Foundation

Add the parallel entry, React/TypeScript/Tailwind toolchain, shadcn Radix base, DDX tokens, test runner, and exact dependency pins. Prove the existing build and live entry remain unchanged.

### Phase 2: Core shell

Implement the controller bridge, view store, safe-area page, error surface, loading state, dialog layer, route selection, and four-place navigation. Prove every screen ID can render a controlled placeholder without changing route authorization.

### Phase 3: Entry and identity

Migrate sign-in, sent-code, auth recovery, cold-scan teaser, onboarding, and Profile. Prove OTP isolation, principal replacement, sign-out clearing, rate-limit recovery, and profile field parity.

### Phase 4: Event and People

Migrate home, event utilities, agenda, People, attendee directory, connection requests, connected detail, and private notes. Prove public/unconnected and full/connected visibility rules.

### Phase 5: QR and event operations

Migrate My QR, camera permission, scanner, connecting, result recovery, offline state, and sponsor mode while retaining the hardened QR and camera implementation.

### Phase 6: Parity and cutover

Run automated, visual, accessibility, responsive, security, and live Supabase verification. Promote React to the existing public path only after every release criterion passes. Preserve the previous entry for one preview release and record the Vercel deployment ID for rollback.

## Release Gate

The React version may replace the current public preview only when all of the following are true:

- existing Node tests pass;
- React component and integration tests pass;
- Playwright mobile journeys pass;
- Vite production build passes with no unexpected warnings;
- all 20 screen IDs and deep links are verified;
- a mobile visual comparison shows no unapproved information-architecture or brand drift;
- live Supabase login, profile, People, connection request, QR, note, and sign-out flows pass;
- no temporary test row remains after live verification;
- source and built-artifact scans find no secret/service-role key, hard-coded OTP, private email fixture, or development QR payload;
- the production browser contains one scanner video and no scanner image/canvas;
- security and performance advisors show no new migration-caused finding;
- the old Vercel deployment remains available for immediate rollback.

## Rollback

The migration makes no required database change, so rollback is a frontend deployment operation:

1. Reassign the production alias to the recorded legacy deployment or redeploy the legacy entry.
2. Keep the React preview path available for diagnosis without exposing it as the primary attendee route.
3. Preserve Supabase configuration, schema, RLS, Auth URLs, and attendee data unchanged.

No browser data migration is required because both interfaces use the same approved Supabase session and service boundaries.

## Open Decisions Resolved

- The first React release preserves the approved visuals rather than redesigning screens.
- The migration is parallel rather than an in-place replacement.
- shadcn uses Radix and CSS-variable theming.
- The existing hash router remains authoritative.
- The existing controller and services remain authoritative.
- The public preview switches only after full parity verification.
- The legacy frontend remains available temporarily for rollback.
