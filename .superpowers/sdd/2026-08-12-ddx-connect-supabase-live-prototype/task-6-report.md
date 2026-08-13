# Task 6 Report: Application State and Hash Routing

Date: 2026-08-13
Scope: Task 6 only
Parent commit: `f88242e`

## Outcome

Implemented the explicit application state and hash-routing boundary without changing UI, service, SQL, Edge Function, or network behavior.

- `createAppState(initial?)` exposes only `getState()`, `setState(patch)`, `subscribe(callback)`, and `route(screen)`.
- State has the exact required keys: `screen`, `session`, `currentUser`, `event`, `agenda`, `connections`, `selectedPerson`, `cameraDecision`, `pendingScan`, `syncState`, `sponsorContext`, `loading`, and `error`.
- The store owns cloned, deeply frozen plain data. Caller-owned initial values and patches cannot mutate stored data after validation, and returned/subscriber snapshots cannot bypass the invariants.
- `SCREEN_IDS` is the exact 20-screen hardened-prototype inventory and is cross-checked against the HTML inventory test.
- `resolveInitialScreen` implements the required four-case matrix, resumes a pending cold scan at the pre-auth teaser or post-auth connecting state, gates incomplete profiles at onboarding, and converts transient/post-auth deep links such as `#connected` to a safe destination.
- `route` rejects unknown screens, prevents signed-out navigation to authenticated screens, writes hashes only for stable review-safe screens, and leaves transient outcome screens out of browser history.
- Signing out resets all authenticated/event/person/sponsor/pending state and sanitizes the hash to `#signin`.

## State transitions covered

- Pending cold scan: teaser → sign-in → OTP sent → authenticated connecting state.
- Camera: primer → granted scanner or denied recovery.
- QR outcomes: connecting → connected, duplicate, invalid, self-scan, or pending-network recovery.
- Sponsor: authenticated sponsor context → sponsor capture screen.
- Sign-out: authenticated state → complete safe signed-out baseline.
- Subscriptions: receive current and previous immutable snapshots and stop after unsubscribe.

## Security and serialization boundary

The state boundary is an identity/status index, not a general JSON store. Every slot has an exact positive schema composed only from canonical UUIDs, booleans, non-negative safe integers, controlled enum/error codes, canonical RFC3339 timestamps, and bounded dense arrays/plain objects of those values. It rejects unknown fields, cycles, accessors, symbols, functions, `bigint`, `undefined`, non-finite numbers, class instances, sparse arrays, and non-plain runtime objects.

Display/user text and sensitive runtime values are outside the state boundary, including:

- Supabase clients and publishable/secret keys;
- DOM/window/document/node objects;
- OTPs, access/refresh/provider/JWT values, and QR tokens/payloads;
- email, phone, LinkedIn, address, and other contact-detail fields;
- camera/media streams, tracks, and `srcObject` references.

The session slot therefore holds only `{ authenticated: true, userId }`; the live Supabase session remains owned by the authentication service. There are no URL or arbitrary-text fields anywhere in state.

## Fix round 1/5: positive schemas, ordered notifications, and safe hashes

### Exact Task 8 state projections

Every state slot now has a positive schema. Unknown keys, alternate aliases, accessors, symbols, sparse arrays, extra array properties, non-plain objects, and wrong types are rejected before any value is read through an accessor.

- `screen`: one of the 20 exact current screen IDs.
- `session`: `null` or `{ authenticated: true, userId }`. The full Supabase session and its tokens stay in controller/auth-service scope.
- `currentUser`: `null` or `{ id, displayName, jobTitle?, company?, avatarUrl?, conversationPrompt? }` with nullable optional profile fields.
- `event`: `null` or `{ id, name, slug?, startsAt?, endsAt?, timezone?, venue?, city?, status? }`.
- `agenda`: redacted items with `{ id, eventId, title, description?, startsAt?, endsAt?, location?, track?, speakerNames? }`.
- `connections` and `selectedPerson`: redacted summaries with `{ connectionId, eventId, attendeeId, displayName, connectedAt?, jobTitle?, company?, avatarUrl?, conversationPrompt?, noteId?, note?, tags?, noteUpdatedAt? }`. Task 5 `email`, `phone`, and `linkedinUrl` fields are not accepted; selected contact details remain in controller/view scope.
- `cameraDecision`: `prompt`, `granted`, or `denied`.
- `pendingScan`: `null` or exactly payload-free `{ queued: true, eventId, queuedAt }`, where `queuedAt` is the finite non-negative numeric millisecond value from the Task 5 queue. QR payload/token data remains in controller scope or the Task 5 offline queue.
- `syncState`: `idle`, `loading`, `synced`, `pending`, or `error`.
- `sponsorContext`: `null` or `{ sponsorId, eventId, name, memberRole, count }`.
- `loading`: boolean.
- `error`: `null` or normalized `{ code, title?, message?, retryable? }`; raw errors and causes are rejected.

All accepted strings are inspected after trimming. Embedded email addresses, phone-like values, LinkedIn/contact URLs, DDX QR values, Supabase keys, and JWT-like values are rejected even under an otherwise permitted key. Credential-free HTTP(S) values are accepted only in the explicit avatar image URL fields.

### Reentrant transition semantics

Each state commit captures the subscriber set and enqueues an immutable `{ next, previous }` transition. The queue drains in commit order. Nested `setState`, nested `route`, and unsubscribe operations therefore cannot cause a later transition to overtake an earlier one or make a subscriber receive a committed transition twice. An unsubscribe during notification affects later commits, while subscribers captured for the current commit still receive that commit exactly once.

Hash writes happen in the same order as screen commits, before subscriber notification. `createAppState(initial, { writeHash })` supports an injected writer; both injected and global browser hash failures are contained so the state commit and subscriber queue remain authoritative and the public route/sign-out APIs do not throw because browser history is unavailable.

### Exact screen inventory ruling

Task 6 does not modify the HTML to add future `data-screen` attributes. The static test parses every current `<section>` whose class list contains `screen`, independent of class ordering or additional classes, extracts its `id`, and requires exact DOM-order, uniqueness, and one-to-one equality with `SCREEN_IDS`. This detects missing, extra, and duplicate screen sections. Task 8 may add `data-screen` or binding attributes later but must preserve these exact IDs and inventory.

### Fix-round TDD evidence

The initial fix-round targeted RED had six failures: the exported inventory did not match DOM order; generic serialization accepted unknown aliases/raw service results and embedded sensitive strings; array accessors/extra properties were not rejected; and nested routing recursively notified out of order. After the positive-schema and transition-queue implementation, a separate reentrant-hash RED showed `#event` being overwritten by the older outer `#home` write. Moving hash writes into commit order resolved it.

Fix-round GREEN and verification:

- Targeted Task 6/static suite: 56 passed, 0 failed.
- Full `npm test`: 121 passed, 0 failed.
- `npm run build`: passed with Vite 8.2.0.
- Owned-file `git diff --check`: passed with no whitespace errors.
- Browser-source scan found no `sb_secret_`, service-role, or service-role environment material.
- The root-owned Task 8 plan amendment and shared untracked `node_modules/` were not staged.

## Fix round 2/5: reentrant writers, bounded arrays, and field-aware privacy

### Task 8 integration contract

The amended integration projection is covered directly:

- every connected-person summary has its current `eventId` added by the controller before entering state;
- sponsor context remains the flattened `{ sponsorId, eventId, name, memberRole, count }` summary;
- the unredacted contact map remains external to state, and a `contactMap` state key is rejected;
- pending state is only `{ queued: true, eventId, queuedAt }`, with the Task 5 queue's numeric timestamp. A false, partial, negative, non-finite, or string-timestamp marker is rejected, and initial routing recognizes only literal `queued: true`.

### Commit and subscriber ordering

A commit now freezes and assigns its snapshot, captures its subscribers, and enqueues its transition before calling the external hash writer. A commit-depth gate prevents notification draining while an outer commit's hash side effects are still running. If `writeHash('#home')` reenters through `route('event')` and then `setState`, subscribers still observe `signin → home`, `home → event`, and the nested patch in exact commit order; hash writes remain `#home`, then `#event`. Hash-writer failures remain contained.

Subscriber exception handling now tracks presence separately from value. `throw null`, `throw false`, `throw 0`, and `throw ''` are rethrown exactly after every subscriber and every nested queued transition has drained.

### Bounded descriptors and field-aware validation

Array validation reads the non-accessor `length` descriptor and enforces a cap before any length-proportional loop or allocation. Top-level agenda/connections arrays allow at most 2,000 items; nested speaker/tag arrays allow at most 100. Within those bounds, every own descriptor is inspected, only canonical dense indices plus `length` are accepted, and accessors/symbols/extra properties remain forbidden. The `new Array(4_000_000_000)` regression probe is rejected immediately instead of spending seconds allocating an expected-index set.

Required IDs and labels are nonblank. Event, agenda, connection, and note timestamps accept real RFC3339 calendar values only; the pending queue timestamp is the documented numeric exception. Human-facing text receives embedded email/phone/DDX/token/JWT/key checks, while opaque identifiers avoid phone-pattern false positives. Error titles/messages additionally reject forward or reversed OTP/code-number phrases. Avatar URLs require credential-free HTTP(S), reject LinkedIn/contact paths and sensitive normalized query/hash parameter names, and inspect parameter values without rejecting benign names such as `monkey`.

### Fix-round TDD evidence

The first round-2 RED had nine failures and measured roughly 9 seconds for the 4-billion-length sparse array. It also showed writer-reentrant transitions observed in reverse order, numeric pending timestamps rejected while false/incomplete markers passed, invalid timestamps/blank labels passing, and falsy subscriber throws disappearing. The descriptor cap, commit-depth queue, exact pending schema, field-specific validators, and explicit `didThrow` flag resolved those failures.

Three follow-up mutation RED cycles covered reversed OTP phrases/seven-digit phones/credential phrases/impossible dates, UUID and numeric image-path false positives, and normalized `verification_code`/`session` URL parameters.

Fix-round GREEN and verification:

- Targeted Task 6/static suite: 62 passed, 0 failed.
- Full `npm test`: 127 passed, 0 failed.
- `npm run build`: passed with Vite 8.2.0.
- Standalone performance probe rejected `new Array(4_000_000_000)` in 24.315 ms, below the 250 ms bound; the targeted regression measured below 1 ms.
- Owned-file `git diff --check`: passed with no whitespace errors.
- Browser-source scan found no `sb_secret_`, service-role, or service-role environment material.
- The root-owned Task 8 plan amendment and shared untracked `node_modules/` were not staged.

## Fix round 3/5: identity/status-only state

This architectural ruling supersedes the broader display projections described in the historical fix-round sections above. State is now deliberately incapable of holding arbitrary display or user-authored text.

### Exact accepted projections

- `screen`: one of the 20 fixed screen IDs.
- `session`: `null` or exactly `{ authenticated: true, userId }`.
- `currentUser`: `null` or exactly `{ id, profileComplete }`.
- `event`: `null` or exactly `{ id, status, startsAt, endsAt }`, where status is `draft`, `active`, `completed`, or `cancelled`.
- `agenda`: at most 2,000 exact `{ id, eventId, startsAt, endsAt, status, saved }` entries, where status is `upcoming`, `live`, or `past` and `saved` is boolean.
- `connections`: at most 2,000 exact `{ connectionId, eventId, attendeeId, connectedAt, status, hasNote }` entries, where status is `synced`, `pending`, or `error` and `hasNote` is boolean.
- `selectedPerson`: `null` or exactly `{ connectionId, eventId, attendeeId }`.
- `cameraDecision`: `prompt`, `granted`, or `denied`.
- `pendingScan`: `null` or exactly `{ queued: true, eventId, queuedAt }`; `queuedAt` is a non-negative safe-integer millisecond timestamp matching the Task 5 queue contract.
- `syncState`: `idle`, `loading`, `synced`, `pending`, or `error`.
- `sponsorContext`: `null` or exactly `{ sponsorId, eventId, memberId, memberRole, count }`; role is `collector` or `manager`, and count is a non-negative safe integer.
- `loading`: boolean.
- `error`: `null` or exactly `{ code, retryable }`, with a fixed code allowlist covering Task 5 UI errors and QR outcomes. Error title/message copy is derived outside state.

Every identifier field is a canonical RFC UUID with a valid version and variant. UUID input is trimmed and lowercased. Enum/code input is trimmed. RFC3339 input is checked for a real calendar value and normalized with `toISOString()` to a stable UTC representation. Unknown fields are rejected, so OTP/code aliases, emails, phones, LinkedIn/contact URLs, DDX QR payloads, JWTs, Supabase keys/clients, DOM nodes, media streams, raw errors, and full Task 5 service results cannot enter state even under otherwise safe-looking text.

### Task 8 external view-map design

Task 8 should retain full normalized service results in controller-owned, non-store view maps keyed by the canonical IDs above: current-user and event view models by ID; agenda view models by agenda ID; connection/person and contact view models by connection/attendee ID; and sponsor display context by sponsor ID. State holds only the selection, routing, completion, timing, and sync indexes needed to choose those view models. Profile names/titles/company/prompts/avatar URLs, event/session copy, notes/tags, contact details, sponsor copy, registration/QR values, and error copy never pass to `setState`. On sign-out, Task 8 must clear those controller maps alongside the store reset.

The mapping step is explicit: Task 5 event context becomes the event identity/status/time projection; agenda rows gain controller-derived status/saved booleans; connection rows gain current `eventId`, controller-derived sync status, and `hasNote`; selected person is reduced to its three IDs; sponsor context is flattened to sponsor/event/membership IDs, role, and count; and `toUiError` contributes only its fixed code/retryable marker while its title/message remain in controller view data.

### Round-3 TDD and verification

The round-3 RED produced 14 targeted failures because the old schemas rejected the new completion/index shapes while still accepting display fields, loose aliases, non-safe queue numbers, and arbitrary error codes. A follow-up UUID RED demonstrated that shape-only matching accepted nil/invalid-version UUIDs; version/variant enforcement closed that gap.

- Targeted Task 6/static suite: 61 passed, 0 failed.
- Full `npm test`: 126 passed, 0 failed.
- `npm run build`: passed with Vite 8.2.0.
- The 4-billion-length sparse-array targeted probe remained below 1 ms, within the 250 ms bound.
- Owned-file `git diff --check`: passed with no whitespace errors.
- Browser-source security scans found no server-side Supabase key material and no URL/display/contact fields in the accepted state schemas.
- The root-owned Task 8 plan amendment and shared untracked `node_modules/` were not staged.

## TDD evidence

### Initial RED

Before `src/state.js` existed:

```text
node --test tests/state.test.mjs
```

failed with the intended `ERR_MODULE_NOT_FOUND` for `src/state.js`.

### Initial GREEN

After the minimal store implementation, the state suite passed 11/11.

### Hash sanitization RED/GREEN

Two follow-up security assertions initially failed:

- a bare signed-out `#qrteaser` deep link resolved to `qrteaser` without a pending scan instead of `signin`;
- sign-out left the prior `#scan` hash in place instead of replacing it with `#signin`.

After separating public hash routes from pending-scan routes and updating the hash during the sign-out reset, the combined state/static suite passed 49/49.

## Verification

- Targeted Task 6/static suite: 49 passed, 0 failed.
- Full `npm test`: 114 passed, 0 failed.
- `npm run build`: passed with Vite 8.2.0.
- `git diff --check`: passed with no whitespace errors.
- Browser-source scan found no `sb_secret_`, service-role, or service-role environment material.
- Shared untracked `node_modules/` remained untouched and is not staged.

## Files

- `src/state.js`
- `tests/state.test.mjs`
- `tests/hardened-prototype.test.mjs` (Task 6 inventory assertion only)
- `.superpowers/sdd/2026-08-12-ddx-connect-supabase-live-prototype/task-6-report.md`
