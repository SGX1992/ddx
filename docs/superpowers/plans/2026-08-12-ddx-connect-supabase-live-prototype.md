# DDX Connect Supabase Live Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert the approved fixture-only DDX Connect design into a localhost prototype that uses real Supabase authentication and durable synthetic event data end to end.

**Architecture:** Keep `design/ddx-connect-hardened.html` as the stable Vite entry point and preserve its approved markup and visual system. Move behavior into small browser modules, expose only RLS-protected reads and owner writes, and route badge scans through a JWT-protected Edge Function that performs one atomic connection operation.

**Tech Stack:** Node.js 24, Vite 8.2.0, vanilla ES modules, `@supabase/supabase-js` 2.112.3, `qr-scanner` 1.4.2, `qrcode` 1.5.4, Node test runner, Supabase CLI 2.110.0, Supabase Postgres/Auth/Edge Functions.

**Spec:** `docs/superpowers/specs/2026-08-12-ddx-connect-supabase-live-prototype-design.md`

## Global Constraints

- Use synthetic attendee and sponsor data only; do not import real conference attendee information.
- Keep the review URL `http://localhost:4173/design/ddx-connect-hardened.html` and existing hash routes.
- Preserve the approved Apple-inspired DDX visual system, readable light-surface colors, QR-only scanner, and aligned four-place navigation.
- Store only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the browser environment; never expose a secret or `service_role` key.
- Enable RLS on every table in the exposed `public` schema before granting browser access.
- Use database ownership and membership records for authorization; never authorize from user-editable metadata.
- Keep the scanner review controls available only when `?review=1` is present.
- Make badge scans, sponsor leads, seeds, and offline retries idempotent.
- Do not log OTPs, QR tokens, attendee contact values, session tokens, or API keys.
- Run the Supabase security advisor after schema, policy, view, function, or Edge Function changes.

---

## File Structure

- `package.json`: pinned runtime/dev dependencies and Vite/test scripts.
- `package-lock.json`: committed npm resolution lockfile.
- `.env.example`: non-secret public environment variable names.
- `.gitignore`: excludes `.env.local`, Vite output, and local Supabase state.
- `vite.config.js`: fixed localhost port, nested HTML entry, and deterministic test server settings.
- `design/ddx-connect-hardened.html`: approved visual markup with module entry point and data binding targets.
- `src/config.js`: validates and returns public browser configuration.
- `src/supabase-client.js`: constructs the single browser Supabase client.
- `src/auth.js`: OTP request/verification/session functions.
- `src/qr.js`: DDX payload parsing, QR rendering/scanning, and safe offline queue.
- `src/data.js`: event/profile/agenda/connection/note/sponsor data access.
- `src/errors.js`: maps Supabase/network/camera errors to stable UI codes.
- `src/state.js`: application state and hash-route rules.
- `src/views.js`: DOM bindings that render live entities into approved markup.
- `src/app.js`: application bootstrap and UI event orchestration.
- `tests/*.test.mjs`: module, static UI, security-contract, and data-adapter tests.
- `supabase/config.toml`: local/linked project configuration including localhost Auth URL.
- `supabase/migrations/20260812000000_ddx_connect_live_prototype.sql`: schema, indexes, triggers, grants, RLS, views, and internal scan function.
- `supabase/seed.sql`: idempotent synthetic DDX event, agenda, attendees, badge tokens, sponsor, and membership data.
- `supabase/functions/connect-qr/index.ts`: JWT-authenticated QR connection endpoint.
- `supabase/functions/connect-qr/deno.json`: pinned Edge Function dependencies.
- `supabase/functions/_shared/cors.ts`: allow-list-based CORS helper configured by `DDX_ALLOWED_ORIGINS` and defaulting to the two localhost review origins.
- `supabase/tests/database-contract.sql`: executable schema/RLS/seed assertions.
- `scripts/verify-live.mjs`: authenticated live smoke checks driven by temporary environment values.

Shared UI shapes used by Tasks 5-9:

```js
// AgendaSession
{ id, title, description, startsAt, endsAt, location, track, speakerNames }

// ConnectedPerson
{
  connectionId, attendeeId, displayName, jobTitle, company, avatarUrl,
  conversationPrompt, email, phone, linkedinUrl, connectedAt, note, tags,
}

// ScanResponse
{ status: 'connected' | 'duplicate' | 'self' | 'invalid', person: ConnectedPerson | null }
```

---

### Task 1: Vite Foundation and Public Configuration

**Files:**
- Modify: `package.json`
- Create: `package-lock.json`
- Create: `.gitignore`
- Create: `.env.example`
- Create: `vite.config.js`
- Create: `src/config.js`
- Create: `src/app.js`
- Create: `tests/config.test.mjs`
- Modify: `tests/hardened-prototype.test.mjs`

**Interfaces:**
- Produces: `readPublicConfig(env): { supabaseUrl: string, publishableKey: string, isDevelopment: boolean }`.
- Produces: npm commands `dev`, `build`, `preview`, and `test`.
- Consumes: no earlier task interfaces.

- [ ] **Step 1: Replace the fixture-only configuration assertion with failing public-config tests**

Create `tests/config.test.mjs`:

```js
import assert from 'node:assert/strict';
import test from 'node:test';
import { readPublicConfig } from '../src/config.js';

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
```

Change the existing `does not include production integrations` assertion in `tests/hardened-prototype.test.mjs` to assert that the HTML contains `/src/app.js` but does not match `/service_role|sb_secret_/i`.

- [ ] **Step 2: Run the configuration tests to verify they fail**

Run:

```bash
node --test tests/config.test.mjs tests/hardened-prototype.test.mjs
```

Expected: FAIL because `src/config.js` does not exist and the HTML has no module entry point.

- [ ] **Step 3: Add pinned Vite/Supabase dependencies and scripts**

Set `package.json` to include:

```json
{
  "name": "ddx-connect-live-prototype",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite --host 127.0.0.1 --port 4173",
    "build": "vite build",
    "preview": "vite preview --host 127.0.0.1 --port 4173",
    "test": "node --test tests/*.test.mjs"
  },
  "dependencies": {
    "@supabase/supabase-js": "2.112.3",
    "qr-scanner": "1.4.2",
    "qrcode": "1.5.4"
  },
  "devDependencies": {
    "supabase": "2.110.0",
    "vite": "8.2.0"
  }
}
```

Run `npm install --save-exact` to create `package-lock.json`. Add `.env.local`, `dist/`, `.supabase/`, and `supabase/.temp/` to `.gitignore`. Add only these names to `.env.example`:

```text
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
```

- [ ] **Step 4: Implement Vite and public configuration validation**

Create `vite.config.js` with `server.host = '127.0.0.1'`, `server.port = 4173`, `server.strictPort = true`, and `build.rollupOptions.input` pointing to `design/ddx-connect-hardened.html`.

Create `src/config.js`:

```js
export function readPublicConfig(env = import.meta.env ?? {}) {
  const supabaseUrl = env.VITE_SUPABASE_URL?.trim();
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!supabaseUrl || !publishableKey) {
    throw new Error('Supabase configuration is missing');
  }
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(supabaseUrl)) {
    throw new Error('Supabase URL is invalid');
  }
  if (!publishableKey.startsWith('sb_publishable_')) {
    throw new Error('Use a Supabase publishable key in the browser');
  }
  return {
    supabaseUrl,
    publishableKey,
    isDevelopment: env.DEV === true,
  };
}
```

Create `src/app.js` with `export { readPublicConfig } from './config.js';` as the initial resolvable module entry. Add `<script type="module" src="/src/app.js"></script>` before `</body>` in the HTML, without removing the existing script until Task 8 moves its behavior.

- [ ] **Step 5: Run tests and build**

Run:

```bash
npm test
npm run build
```

Expected: all tests pass and Vite builds `design/ddx-connect-hardened.html` with exit code 0.

- [ ] **Step 6: Commit the foundation**

```bash
git add package.json package-lock.json .gitignore .env.example vite.config.js src/config.js src/app.js tests/config.test.mjs tests/hardened-prototype.test.mjs design/ddx-connect-hardened.html
git commit -m "build: add Vite Supabase foundation"
```

---

### Task 2: Database Schema, Constraints, and Synthetic Seed

**Files:**
- Create: `supabase/config.toml`
- Create: `supabase/migrations/20260812000000_ddx_connect_live_prototype.sql`
- Create: `supabase/seed.sql`
- Create: `supabase/tests/database-contract.sql`

**Interfaces:**
- Produces: tables `events`, `agenda_sessions`, `attendee_profiles`, `attendee_contacts`, `event_attendees`, `connections`, `connection_notes`, `sponsors`, `sponsor_memberships`, and `sponsor_leads`.
- Produces: trigger `private.handle_new_auth_user()`, internal function `private.connect_badge(uuid,text,uuid)`, and service-only RPC `public.connect_badge_service(uuid,text,uuid)`.
- Produces: one active `ddx-san-diego-2026` event, four synthetic badge profiles, agenda rows, and one sponsor.
- Consumes: Supabase project ref `wjoapjwxfxzoelnaubom`; no browser client yet.

- [ ] **Step 1: Write executable failing database-contract assertions**

Create `supabase/tests/database-contract.sql` using a transaction and `DO` blocks that raise exceptions unless:

```sql
select to_regclass('public.events') is not null;
select to_regclass('public.connections') is not null;
select count(*) = 1 from public.events where slug = 'ddx-san-diego-2026';
select count(*) = 4 from public.event_attendees ea
join public.events e on e.id = ea.event_id
where e.slug = 'ddx-san-diego-2026';
select count(*) > 0 from pg_indexes where tablename = 'connections' and indexdef like '%event_id%';
```

Also assert that the `attendee_a_id < attendee_b_id` check constraint and unique event/pair constraint exist.

- [ ] **Step 2: Run the contract before creating the schema**

Run the file against the linked project with the Supabase SQL execution mechanism.

Expected: FAIL at `public.events` because no application schema exists yet.

- [ ] **Step 3: Create schema, constraints, indexes, timestamps, and Auth trigger**

Create the migration with `gen_random_uuid()` UUID primary keys, `timestamptz`, explicit foreign keys, and these invariants:

```sql
constraint connections_distinct_people check (attendee_a_id < attendee_b_id),
constraint connections_event_pair_key unique (event_id, attendee_a_id, attendee_b_id),
constraint event_attendees_event_attendee_key unique (event_id, attendee_id),
constraint event_attendees_qr_token_key unique (qr_token),
constraint connection_notes_owner_key unique (connection_id, owner_attendee_id),
constraint sponsor_leads_unique_person unique (sponsor_id, attendee_id)
```

Index every foreign key and RLS lookup column: `auth_user_id`, `event_id`, both connection attendee IDs, `owner_attendee_id`, `sponsor_id`, and `member_attendee_id`.

Create `private.handle_new_auth_user()` with `security definer set search_path = ''`. It inserts an idempotent `attendee_profiles` row, an owner `attendee_contacts` row, an event registration for the active event, and a membership in the seeded synthetic sponsor so sponsor mode is testable. Fully qualify every relation, revoke execute from `public`, `anon`, and `authenticated`, and attach the trigger to `auth.users`.

- [ ] **Step 4: Add idempotent synthetic seed data**

Use stable UUID literals for event, agenda, Maya, Jordan, Amara, Dev, sponsor, and sponsor membership rows. Use these reserved example contacts:

```text
maya.chen@example.com
jordan.reyes@example.com
amara.okafor@example.com
dev.patel@example.com
https://www.linkedin.com/in/ddx-demo-maya
```

Use random-looking fixed development badge tokens at least 32 characters long, but do not reuse them outside this synthetic project. Seed with `insert ... on conflict ... do update` so re-running the file produces the same counts.

- [ ] **Step 5: Apply schema and seed, then run the database contract**

Use Supabase `execute_sql` to iterate on the schema and seed against project `wjoapjwxfxzoelnaubom`. After verification, save the final SQL in the migration and seed files.

Run `supabase/tests/database-contract.sql` again.

Expected: every `DO` assertion completes and the transaction rolls back without exception.

- [ ] **Step 6: Commit the schema and seed**

```bash
git add supabase/config.toml supabase/migrations/20260812000000_ddx_connect_live_prototype.sql supabase/seed.sql supabase/tests/database-contract.sql
git commit -m "feat: add DDX live prototype schema"
```

---

### Task 3: RLS Policies and Browser-Safe Views

**Files:**
- Modify: `supabase/migrations/20260812000000_ddx_connect_live_prototype.sql`
- Modify: `supabase/tests/database-contract.sql`

**Interfaces:**
- Produces: views `my_event_context`, `my_connections`, and `my_sponsor_context` with `security_invoker = true`.
- Produces: authenticated RLS contracts for event reads, profile/contact reads, registration reads, connection reads, note ownership, and sponsor membership.
- Consumes: tables and indexes from Task 2.

- [ ] **Step 1: Extend the database contract with failing RLS/grant checks**

Add assertions that every public table has `relrowsecurity = true`, every exposed view has `reloptions @> ARRAY['security_invoker=true']`, `anon` has no privileges, and `authenticated` has only the intended `SELECT` or note mutation privileges.

Add authenticated-role behavior checks. Inside the test transaction, insert two minimal `auth.users` rows using stable IDs, `aud = 'authenticated'`, `role = 'authenticated'`, reserved `@example.com` addresses, empty encrypted passwords, confirmed timestamps, empty JSON metadata, and current create/update timestamps. Let the Task 2 trigger create their profiles/registrations, then set transaction-local claims:

```sql
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
set local role authenticated;
-- user A can see their own registration and own notes
-- user A cannot select user B's unconnected contact record or note
reset role;
```

Use `22222222-2222-4222-8222-222222222222` for User B. Because the file wraps all fixtures in `BEGIN ... ROLLBACK`, these temporary Auth and application rows never persist.

Expected initial result: FAIL because no RLS policies or invoker views exist.

- [ ] **Step 2: Enable RLS and add explicit grants**

For every public table, execute `alter table ... enable row level security`. Revoke all privileges from `anon`. Grant authenticated users only:

- `SELECT` on events, agenda, profiles, contacts, registrations, connections, sponsors, and memberships;
- `SELECT, INSERT, UPDATE, DELETE` on `connection_notes` with owner policies;
- no direct `INSERT` on `connections` or badge-token lookup tables;
- sponsor-lead reads/inserts only through the protected sponsor operation or owner-bound policy.

Every policy must use `to authenticated` and an ownership, same-event registration, connection participation, or sponsor membership predicate. Note updates require both `USING` and `WITH CHECK`.

- [ ] **Step 3: Create security-invoker browser views**

Create narrow views that return only the columns used by the UI. Do not expose `qr_token` from another attendee or any unrestricted directory contact values. Use:

```sql
create view public.my_connections
with (security_invoker = true)
as ...;
```

Grant `SELECT` on each view to `authenticated` only.

- [ ] **Step 4: Run authenticated authorization tests**

Run the full `supabase/tests/database-contract.sql` against the linked project.

Expected: User A can select/update their own note; User B receives zero rows for that note; unconnected contacts are absent; connected profiles are visible; direct connection insert is denied.

- [ ] **Step 5: Run the Supabase security advisor and remediate application findings**

Run the security advisor for `wjoapjwxfxzoelnaubom`. Fix missing RLS, mutable function search paths, public execute grants, security-definer views, and overly broad policies. Record the already-known platform Postgres upgrade warning separately; do not claim that application code resolves it.

- [ ] **Step 6: Commit RLS and views**

```bash
git add supabase/migrations/20260812000000_ddx_connect_live_prototype.sql supabase/tests/database-contract.sql
git commit -m "feat: secure DDX data with RLS"
```

---

### Task 4: Protected QR Connection Function

**Files:**
- Create: `supabase/functions/_shared/cors.ts`
- Create: `supabase/functions/connect-qr/deno.json`
- Create: `supabase/functions/connect-qr/index.ts`
- Create: `tests/connect-qr-contract.test.mjs`
- Modify: `supabase/migrations/20260812000000_ddx_connect_live_prototype.sql`
- Modify: `supabase/tests/database-contract.sql`

**Interfaces:**
- Produces: `POST /functions/v1/connect-qr` body `{ payload: string, eventId: string }`.
- Produces: response union `{ status: 'connected'|'duplicate'|'self'|'invalid', person?: ConnectedPerson }`.
- Produces: `private.connect_badge(scanner_user_id uuid, badge_token text, event_id uuid)` and `public.connect_badge_service(scanner_user_id uuid, badge_token text, event_id uuid)`, both callable only by service role.
- Consumes: the request's Supabase access token from its `Authorization: Bearer` header and Task 2/3 database structures.

- [ ] **Step 1: Write failing Edge Function contract tests**

Create `tests/connect-qr-contract.test.mjs` that reads the function source and asserts:

```js
assert.match(source, /auth\.getUser\(token\)/);
assert.match(source, /ddx:\/\/connect\/v1\//);
assert.match(source, /connect_badge_service/);
assert.match(source, /Access-Control-Allow-Origin/);
assert.doesNotMatch(source, /console\.log\([^)]*(token|payload|email)/i);
assert.doesNotMatch(source, /verify_jwt\s*=\s*false/i);
```

Extend the SQL contract to assert the internal function is not executable by `public`, `anon`, or `authenticated` and duplicate invocation returns one connection row.

- [ ] **Step 2: Run the new tests to verify they fail**

Run:

```bash
node --test tests/connect-qr-contract.test.mjs
```

Expected: FAIL because the Edge Function files do not exist.

- [ ] **Step 3: Implement the private atomic database operation**

Add `private.connect_badge(scanner_user_id uuid, badge_token text, event_id uuid)` as a security-definer function with fixed empty search path. Validate the scanner registration, resolve only the supplied event's target, reject self, canonicalize the pair with `least/greatest`, and insert with `on conflict do nothing`.

Return a stable status plus only target fields permitted after the connection. Create `public.connect_badge_service(scanner_user_id uuid, badge_token text, event_id uuid)` as the single exposed RPC wrapper that delegates to the private function. Give it a fixed empty search path, revoke its default `PUBLIC` execute grant plus `anon` and `authenticated`, and grant execute only to `service_role`.

- [ ] **Step 4: Implement JWT validation, strict payload parsing, and CORS**

Use `@supabase/supabase-js@2.112.3` through `npm:` imports pinned in `deno.json`. In the Edge Function:

1. allow `OPTIONS` and `POST` only;
2. read `DDX_ALLOWED_ORIGINS` as a comma-separated list, default it to `http://localhost:4173,http://127.0.0.1:4173`, and echo an origin only when it is in that allow-list;
3. extract the bearer token and call a publishable client `auth.getUser(token)`;
4. accept only payloads matching `/^ddx:\/\/connect\/v1\/[A-Za-z0-9_-]{32,128}$/`;
5. use the server-side secret client only after auth succeeds;
6. invoke `public.connect_badge_service` through the service-role client;
7. return 400 for malformed payload, 401 for invalid session, 405 for other methods, and 500 with a generic safe message for unexpected failures.

Deploy with `verify_jwt: true`.

- [ ] **Step 5: Verify source contracts and live connected/duplicate/self/invalid results**

Run:

```bash
node --test tests/connect-qr-contract.test.mjs
```

Invoke the deployed function using a temporary authenticated test session and the four synthetic cases. Query `connections` afterward.

Expected: statuses are deterministic and repeated valid calls leave exactly one canonical row.

- [ ] **Step 6: Run advisors and commit the QR operation**

Run the Supabase security advisor, fix application findings, then:

```bash
git add supabase/functions supabase/migrations/20260812000000_ddx_connect_live_prototype.sql supabase/tests/database-contract.sql tests/connect-qr-contract.test.mjs
git commit -m "feat: add protected QR connection flow"
```

---

### Task 5: Browser Auth, Data, QR, and Error Services

**Files:**
- Create: `src/supabase-client.js`
- Create: `src/auth.js`
- Create: `src/data.js`
- Create: `src/qr.js`
- Create: `src/errors.js`
- Create: `tests/auth.test.mjs`
- Create: `tests/data.test.mjs`
- Create: `tests/qr.test.mjs`
- Create: `tests/errors.test.mjs`

**Interfaces:**
- Produces: `createSupabaseClient(config)`.
- Produces: `createAuthService(client)` with `requestOtp(email)`, `verifyEmailOtp(email, token)`, `getSession()`, `onAuthStateChange(callback)`, and `signOut()`.
- Produces: `createDataService(client)` with `loadEventContext()`, `loadAgenda(eventId)`, `loadConnections()`, `updateProfile(patch)`, `upsertConnectionNote(connectionId, note, tags)`, `loadSponsorContext()`, and `recordSponsorLead(attendeeId, consentState)`.
- Produces: `parseDdxQr(payload)`, `renderBadgeQr(element,payload)`, `createQrScanner(video,onPayload,onError)`, `createOfflineScanQueue(storage)`, and `connectQr(client,payload,eventId)`.
- Produces: `toUiError(error): { code, title, message, retryable }`.
- Consumes: `readPublicConfig` from Task 1 and database/Edge Function interfaces from Tasks 2-4.

- [ ] **Step 1: Write mock-client tests for all service contracts**

Use dependency-injected fake clients rather than the network. Test exact calls:

```js
await auth.requestOtp('tester@example.com');
assert.deepEqual(calls[0], ['signInWithOtp', {
  email: 'tester@example.com',
  options: { shouldCreateUser: true },
}]);

assert.deepEqual(parseDdxQr('ddx://connect/v1/abcdefghijklmnopqrstuvwxyz123456'), {
  version: 1,
  token: 'abcdefghijklmnopqrstuvwxyz123456',
});
assert.equal(parseDdxQr('https://example.com/person/maya'), null);
```

Test that the offline queue stores only `{ payload, eventId, queuedAt }`, deduplicates by payload/event, and removes terminal results. Test that `toUiError` maps invalid OTP, expired session, network failure, camera denial, RLS denial, and missing configuration to stable codes.

- [ ] **Step 2: Run the module tests to verify they fail**

Run:

```bash
node --test tests/auth.test.mjs tests/data.test.mjs tests/qr.test.mjs tests/errors.test.mjs
```

Expected: FAIL because the service modules do not exist.

- [ ] **Step 3: Implement the Supabase client and Auth service**

Create one client with `persistSession: true`, `autoRefreshToken: true`, and `detectSessionInUrl: true`. Implement OTP request with `shouldCreateUser: true` for this phase, OTP verification with `type: 'email'`, session restoration, auth subscription cleanup, and sign-out. Throw original Supabase errors for `toUiError` to normalize.

- [ ] **Step 4: Implement data reads and owner writes**

Read only from the narrow views/tables authorized in Task 3. Use `.single()` only when exactly one row is guaranteed and `.maybeSingle()` for optional sponsor context. Normalize database snake_case into UI objects at the adapter boundary. `loadEventContext()` returns `{ event, attendee, registration }`; `loadAgenda(eventId)` returns `AgendaSession[]`; `loadConnections()` returns `ConnectedPerson[]` including `connectionId`, owner-visible `note`, and `tags`; `loadSponsorContext()` returns `{ sponsor, member, count } | null`. Debounced UI code must call `upsertConnectionNote`; the adapter performs:

```js
client.from('connection_notes').upsert({
  connection_id: connectionId,
  owner_attendee_id: ownerAttendeeId,
  note,
  tags,
}, { onConflict: 'connection_id,owner_attendee_id' });
```

- [ ] **Step 5: Implement QR helpers, camera adapter, and offline queue**

Parse only the strict DDX v1 format. Render the current attendee token with `QRCode.toCanvas`. Wrap `qr-scanner` so its lifecycle exposes `start()` and `destroy()`, requests the environment camera, emits a payload once, and never captures or stores images. Call `client.functions.invoke('connect-qr', { body: { payload, eventId } })`.

Use the storage key `ddx.pendingScans.v1`. Reject queue entries containing keys other than `payload`, `eventId`, and `queuedAt`.

- [ ] **Step 6: Implement safe error normalization**

Return these UI codes: `CONFIG_MISSING`, `OTP_INVALID`, `OTP_EXPIRED`, `SESSION_EXPIRED`, `NETWORK`, `CAMERA_DENIED`, `FORBIDDEN`, and `UNKNOWN`. Keep raw errors only in memory during development and never interpolate sensitive request values into user-facing text.

- [ ] **Step 7: Run service tests and commit**

Run:

```bash
npm test
```

Expected: all existing and new tests pass.

```bash
git add src/supabase-client.js src/auth.js src/data.js src/qr.js src/errors.js tests/auth.test.mjs tests/data.test.mjs tests/qr.test.mjs tests/errors.test.mjs
git commit -m "feat: add Supabase browser services"
```

---

### Task 6: Application State and Hash Routing

**Files:**
- Create: `src/state.js`
- Create: `tests/state.test.mjs`
- Modify: `tests/hardened-prototype.test.mjs`

**Interfaces:**
- Produces: `createAppState(initial?)` with `getState()`, `setState(patch)`, `subscribe(callback)`, and `route(screen)`.
- Produces: `resolveInitialScreen({ hash, session, profileComplete, pendingScan }): ScreenId`.
- Consumes: UI codes from Task 5; emits existing screen IDs.

- [ ] **Step 1: Write failing route and state transition tests**

Test the exact routing matrix:

```js
assert.equal(resolveInitialScreen({ hash: '#scan', session: null, profileComplete: false, pendingScan: null }), 'signin');
assert.equal(resolveInitialScreen({ hash: '#home', session: {}, profileComplete: false, pendingScan: null }), 'onboard');
assert.equal(resolveInitialScreen({ hash: '#scan', session: {}, profileComplete: true, pendingScan: null }), 'scan');
assert.equal(resolveInitialScreen({ hash: '#connected', session: {}, profileComplete: true, pendingScan: null }), 'home');
```

Test transitions for pending cold scan through OTP, camera grant/denial, connected/duplicate/invalid/self scan, network pending, sponsor mode, and sign-out.

- [ ] **Step 2: Run state tests to verify they fail**

Run:

```bash
node --test tests/state.test.mjs
```

Expected: FAIL because `src/state.js` does not exist.

- [ ] **Step 3: Implement an explicit serializable state store**

Use a plain object containing `screen`, `session`, `currentUser`, `event`, `agenda`, `connections`, `selectedPerson`, `cameraDecision`, `pendingScan`, `syncState`, `sponsorContext`, `loading`, and `error`. Do not store a Supabase client, DOM element, OTP, access token, QR token, contact details, or camera stream in the state object.

Allow only valid screens from the existing screen inventory. Update `location.hash` only for review-safe destinations and sanitize deep links that would reveal post-auth state without a session.

- [ ] **Step 4: Run state and static tests, then commit**

Run:

```bash
node --test tests/state.test.mjs tests/hardened-prototype.test.mjs
```

Expected: all tests pass.

```bash
git add src/state.js tests/state.test.mjs tests/hardened-prototype.test.mjs
git commit -m "feat: add authenticated prototype state"
```

---

### Task 7: Real Camera Scanner and QR-Only Viewport

**Files:**
- Modify: `design/ddx-connect-hardened.html`
- Modify: `src/qr.js`
- Modify: `tests/qr.test.mjs`
- Modify: `tests/hardened-prototype.test.mjs`

**Interfaces:**
- Produces: `createQrScanner(video,onPayload,onError): { start(): Promise<void>, destroy(): void }` backed by the device camera.
- Consumes: `parseDdxQr(payload)` from Task 5.

- [ ] **Step 1: Add failing camera lifecycle tests**

Extend `tests/qr.test.mjs` with a fake `QrScanner` constructor and assert that `start()` is called only after the adapter's `start()`, one valid payload pauses/destroys the scanner, malformed payloads call `onError({ code: 'INVALID_QR' })`, and `destroy()` releases the scanner without retaining frame data.

Extend `tests/hardened-prototype.test.mjs`:

```js
const scanner = screen(html, 'scan');
assert.match(scanner, /<video[^>]+data-camera-view[^>]+playsinline[^>]+muted/);
assert.doesNotMatch(scanner, /squarespace-cdn\.com|<img[^>]+class="cam"/);
assert.match(screen(html, 'camperm'), /No images are saved/i);
```

- [ ] **Step 2: Run camera tests to verify they fail**

Run:

```bash
node --test tests/qr.test.mjs tests/hardened-prototype.test.mjs
```

Expected: FAIL because the scanner adapter and video surface are not implemented.

- [ ] **Step 3: Implement the camera adapter**

Import `QrScanner` from `qr-scanner`. Instantiate it with:

```js
new QrScanner(video, result => onDecoded(result.data), {
  preferredCamera: 'environment',
  returnDetailedScanResult: true,
  highlightScanRegion: false,
  highlightCodeOutline: false,
});
```

Validate every decoded string through `parseDdxQr`. Pause after the first accepted result to prevent repeat requests. Map `NotAllowedError` to `CAMERA_DENIED`; map all other start/decode failures through `onError`. `destroy()` must call the package lifecycle method, clear `video.srcObject`, and retain no blob, canvas, image, or frame.

- [ ] **Step 4: Replace the decorative scanner media with the video element**

Keep the current yellow frame, QR scanner label, and instruction pill, but place `<video data-camera-view playsinline muted aria-label="Camera view for scanning DDX QR codes"></video>` behind them. Do not display a portrait or event photograph in the scanner. Keep simulated badge controls in the existing review tray; Task 8 will gate them with `?review=1`.

- [ ] **Step 5: Run camera tests and commit**

Run:

```bash
node --test tests/qr.test.mjs tests/hardened-prototype.test.mjs
```

Expected: all camera and QR-only static tests pass.

```bash
git add design/ddx-connect-hardened.html src/qr.js tests/qr.test.mjs tests/hardened-prototype.test.mjs
git commit -m "feat: add real QR camera scanner"
```

---

### Task 8: Wire Live Data into the Approved Interface

**Files:**
- Create: `src/views.js`
- Modify: `src/app.js`
- Create: `tests/views.test.mjs`
- Modify: `design/ddx-connect-hardened.html`
- Modify: `tests/hardened-prototype.test.mjs`

**Interfaces:**
- Produces: `createViews(document)` with `showScreen`, `renderAuth`, `renderEvent`, `renderAgenda`, `renderConnections`, `renderPerson`, `renderMyQr`, `renderSponsor`, `setLoading`, and `showError`.
- Produces: application bootstrap that connects view events to Tasks 5-6 services.
- Consumes: all browser interfaces from Tasks 1, 5, and 6.

- [ ] **Step 1: Write failing live-binding and accessibility tests**

Add tests that require stable data targets:

```js
assert.match(html, /data-bind="event-name"/);
assert.match(html, /data-bind="current-user-name"/);
assert.match(html, /data-list="agenda"/);
assert.match(html, /data-list="connections"/);
assert.match(html, /data-action="request-otp"/);
assert.match(html, /data-action="verify-otp"/);
assert.match(html, /data-action="start-camera"/);
assert.match(html, /data-action="simulate-maya"/);
assert.doesNotMatch(html, /const PEOPLE\s*=|const SESSIONS\s*=|PROTOTYPE_CODE/);
```

Test `views.js` with a minimal fake document and assert it escapes attendee-supplied text by assigning `textContent`, not by interpolating live profile data into `innerHTML`.

- [ ] **Step 2: Run the UI tests to verify they fail**

Run:

```bash
node --test tests/views.test.mjs tests/hardened-prototype.test.mjs
```

Expected: FAIL because fixtures and inline actions remain and live binding targets do not exist.

- [ ] **Step 3: Add stable binding/action attributes without redesigning screens**

Annotate existing elements with `data-bind`, `data-list`, and `data-action`. Replace inline `onclick` handlers with delegated events from `src/app.js`. Add a hidden configuration-error panel and loading skeleton hooks. Preserve the Task 7 video element, current CSS tokens, screen IDs, copy, nav geometry, and review menu appearance.

- [ ] **Step 4: Move render and interaction behavior into views/app modules**

Move tabs, route display, agenda cards, people rows, person detail, error copy, notes/tags, sponsor count, toast, confetti, and focus restoration out of the inline script. Keep only static markup and styles in the HTML.

Build live attendee rows with DOM APIs. For fixed icon markup, use trusted static templates. For all event/profile/contact/note/session values, assign `textContent`, `value`, `href` after URL validation, or `datetime` properties.

- [ ] **Step 5: Connect real Auth and initial data loading**

At bootstrap, derive review mode with `config.isDevelopment && new URLSearchParams(location.search).get('review') === '1'`, then:

1. validate config and show `CONFIG_MISSING` if absent;
2. create Supabase/Auth/Data services;
3. restore session;
4. load current event/profile/agenda/connections/sponsor context in parallel;
5. resolve the initial route;
6. subscribe to auth changes and clean up on page unload.

Project live data into the Task 6 positive state schemas before calling `setState`. State is an identity/status index only: use UUID identifiers, booleans, counts, enum codes, and RFC3339/numeric timestamps—never user- or organizer-authored display text. Use these exact projections: `session { authenticated:true,userId }`; `currentUser { id,profileComplete }`; `event { id,status,startsAt,endsAt }`; agenda rows `{ id,eventId,startsAt,endsAt,status,saved }`; connection rows `{ connectionId,eventId,attendeeId,connectedAt,status,hasNote }`; `selectedPerson { connectionId,eventId,attendeeId }`; sponsor context `{ sponsorId,eventId,memberId,memberRole,count }`; pending scan `{ queued:true,eventId,queuedAt }`; and errors `{ code,retryable }`. All IDs are canonical UUIDs, times are RFC3339 except numeric `queuedAt`, and enum/status values must match the Task 6 allowlists.

Keep the full Supabase session, registration QR value, pending payload, event/profile/session display copy, avatar URLs, private notes/tags, all contact details, sponsor copy, and error title/message in controller-owned view models/maps keyed by the canonical state IDs (the payload may also live in the Task 5 safe offline queue). Add the current `eventId` to the ID-only connected-person index because the Task 4 response does not repeat it. Normalize optional blank service values in those external view models without attempting to place them in state. Never pass raw Task 5 service results directly into state. Clear every controller-owned view model/map, the unredacted contact map, QR/registration value, pending payload, and cached error copy immediately on any authenticated principal change and on sign-out, then reset/reload the store for the new principal before rendering private data.

Bind the existing email and six-code inputs to real OTP request/verification. On onboarding completion, call `updateProfile` with the tester's display name, title, company, avatar URL, and conversation prompt before routing home. Show an existing LinkedIn URL as read-only and do not include `linkedinUrl` in any save call: Task 3 intentionally grants no browser UPDATE privilege on `attendee_contacts`, and Task 5 rejects that field. Bind the five authorized profile edits to the same adapter and bind sign-out to `auth.signOut()`. Remove `PROTOTYPE_CODE` and `fillCode` from normal mode. A review-only OTP helper may fill visual boxes but must never submit a real hard-coded code.

- [ ] **Step 6: Connect QR, connections, notes, tags, and sponsor flows**

Render My QR from the current registration. Start/destroy the camera with screen lifecycle. Submit scanned payloads through `connectQr`; map terminal statuses to the existing connected/error screens. Load connections again after a successful scan. Debounce notes/tags by 400 ms and show pending/saved status. Gate sponsor controls on `sponsorContext`, require the existing consent control, and call `recordSponsorLead(attendeeId, consentState)` for sponsor scans.

Show the simulated Maya, invalid, own, duplicate, offline, and sponsor controls only when the URL includes `?review=1` and `import.meta.env.DEV` is true. Simulated payloads still call the real Edge Function except the explicit offline case.

- [ ] **Step 7: Run all UI tests and build**

Run:

```bash
npm test
npm run build
```

Expected: all tests pass; build exits 0; the generated bundle contains no `service_role`, `sb_secret_`, hard-coded OTP, or synthetic contact data beyond public seed presentation fields.

- [ ] **Step 8: Commit the live UI integration**

```bash
git add design/ddx-connect-hardened.html src/views.js src/app.js tests/views.test.mjs tests/hardened-prototype.test.mjs
git commit -m "feat: connect approved UI to live data"
```

---

### Task 9: Live Verification, RLS Proof, and Prototype Handoff

**Files:**
- Create: `scripts/verify-live.mjs`
- Modify: `design/README.md`
- Modify: `tests/hardened-prototype.test.mjs`

**Interfaces:**
- Produces: repeatable `npm run verify:live` smoke command.
- Produces: documented tester setup and localhost workflow.
- Consumes: complete live system from Tasks 1-8 and temporary authenticated test credentials supplied at execution time.

- [ ] **Step 1: Write a failing live verifier contract test**

Add a static test requiring `scripts/verify-live.mjs`, `verify:live` in `package.json`, and README sections named `Local setup`, `Email OTP`, `Review mode`, `Synthetic QR test`, and `Security notes`.

The live verifier must exit non-zero unless temporary environment variables are present and must never print their values.

- [ ] **Step 2: Run the test to verify it fails**

Run:

```bash
npm test
```

Expected: FAIL because the verifier and handoff documentation do not exist.

- [ ] **Step 3: Implement the live smoke verifier**

Add `verify:live` to `package.json`. `scripts/verify-live.mjs` must accept temporary values `DDX_TEST_EMAIL`, `DDX_TEST_OTP`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY`; authenticate through the public client; load event context; invoke Maya's synthetic QR; repeat it; verify one connection; upsert a note; read it back; delete only that temporary note; and sign out.

Print only step labels and statuses such as `auth: pass`, never emails, OTPs, keys, JWTs, QR payloads, or contact values.

- [ ] **Step 4: Document the tester workflow**

Update `design/README.md` with:

1. copy `.env.example` to `.env.local` and use the project URL/publishable key;
2. start `npm run dev` and open the unchanged localhost link;
3. enter a reachable synthetic tester email;
4. retrieve the real six-digit OTP from email;
5. complete onboarding;
6. use `?review=1#scan` to exercise the synthetic Maya badge and hardened states;
7. use a second browser profile to prove durable data and note isolation;
8. never paste a secret key into `.env.local`.

- [ ] **Step 5: Run fresh automated and database verification**

Run:

```bash
npm test
npm run build
```

Execute `supabase/tests/database-contract.sql`, then run both Supabase security and performance advisors.

Expected: zero test failures, build exit 0, all database assertions pass, and no unresolved application-level security advisor finding.

- [ ] **Step 6: Run browser end-to-end verification**

Start `npm run dev`. In the browser:

1. sign in using a reachable test email and the real OTP;
2. complete onboarding;
3. verify event and agenda values come from Supabase;
4. confirm My QR renders;
5. open `?review=1#scan` and connect Maya;
6. reload and confirm Maya remains in People;
7. save a private note and tags, reload, and confirm persistence;
8. scan Maya again and confirm duplicate state with one database row;
9. test invalid, own, offline retry, camera-denied, and sponsor states;
10. sign in as a second tester and prove the first tester's private note is absent.

Capture screenshots of home, scanner QR viewport, connected card, durable People list, and one hardened error state. Ensure screenshots contain synthetic data only.

- [ ] **Step 7: Run the live verifier and commit the handoff**

Run `npm run verify:live` with temporary credentials, then:

```bash
git add package.json package-lock.json scripts/verify-live.mjs design/README.md tests/hardened-prototype.test.mjs
git commit -m "test: verify live Supabase prototype"
```

- [ ] **Step 8: Final completion evidence**

Before reporting completion, record fresh outputs for:

```bash
git status --short
npm test
npm run build
```

Also report database contract results, security/performance advisor results, Edge Function results for connected/duplicate/self/invalid, and the exact localhost URL. Do not claim the known Postgres platform patch warning is resolved unless the project upgrade was separately completed.
