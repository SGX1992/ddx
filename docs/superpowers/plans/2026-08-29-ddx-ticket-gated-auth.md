# DDX Ticket-Gated Authentication Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restrict DDX Connect sign-in and networking to registered event attendees—including volunteers—while preserving existing accounts, connections, event history, and the separate networking QR flow.

**Architecture:** A private Supabase ticket-registration allowlist becomes the source of truth for event access. An unauthenticated, origin-restricted `request-login` Edge Function validates registration before creating or locating an Auth user and requests an OTP with `shouldCreateUser: false`. Database helpers claim preloaded attendee records atomically, active-registration checks protect event/networking reads and writes, and cancellation removes future access without deleting history.

**Tech Stack:** Vite, React 19, TypeScript, Supabase Auth/Postgres/Edge Functions, Node test runner, Vitest, Playwright, SQL contract tests, Vercel.

**Spec:** `docs/superpowers/specs/2026-08-29-ddx-ticket-gated-auth-design.md`

## Global Constraints

- Never commit volunteer names, emails, LinkedIn URLs, service-role keys, or exported Notion files.
- Obtain action-time confirmation before sending the volunteer roster from Notion to Supabase project `wjoapjwxfxzoelnaubom`.
- Do not send sign-in emails during roster import and do not create Auth users until an eligible person requests sign-in.
- Networking QR codes remain DDX profile-connection links; they are not conference-admission tickets.
- Preserve existing connections, notes, sponsor history, and inactive/cancelled registrations.
- Keep the personal GitHub repository as a backup remote while making `SGX1992/ddx` the collaboration remote.
- Use stable machine-readable error codes; UI copy remains friendly and contains no account-enumeration detail beyond the approved guest-list response.

---

## Task 1: Add ticket-registration schema and active-access primitives

**Files:**
- Create: `supabase/migrations/20260829100000_add_ticket_gated_auth.sql`
- Modify: `supabase/tests/database-contract.sql`

- [ ] **Step 1: Write failing SQL contract assertions**

Append assertions that require:

```sql
select to_regclass('private.ticket_registrations') is not null;
select to_regprocedure('private.has_active_ticket_registration(uuid,uuid)') is not null;
select to_regprocedure('public.prepare_ticket_login(text,uuid)') is not null;
```

Also assert that:

- `private.ticket_registrations` has no privileges for `public`, `anon`, or `authenticated`.
- `public.prepare_ticket_login(text,uuid)` is executable only by `service_role`.
- `event_attendees.attendee_type` accepts `volunteer`.
- an active claimed registration authorizes event access; a cancelled registration does not.
- existing event attendees are backfilled into the allowlist.

- [ ] **Step 2: Run the database contract and confirm it fails**

Run:

```bash
npx supabase db test supabase/tests/database-contract.sql
```

Expected: failure because the private table and helper functions do not exist.

- [ ] **Step 3: Create the allowlist and status model**

In the migration, create:

```sql
create table private.ticket_registrations (
  id uuid primary key default extensions.gen_random_uuid(),
  event_id uuid not null references public.events(id),
  email_normalized text not null,
  first_name text not null,
  last_name text not null,
  linkedin_url text,
  attendee_type text not null default 'attendee',
  status text not null default 'active',
  source_system text,
  source_record_id text,
  claimed_auth_user_id uuid references auth.users(id),
  claimed_attendee_id uuid references public.attendee_profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, email_normalized),
  check (email_normalized = lower(btrim(email_normalized))),
  check (status in ('active', 'cancelled')),
  check (attendee_type in ('attendee', 'speaker', 'sponsor', 'staff', 'volunteer'))
);
```

Replace the existing `event_attendees_attendee_type_check` constraint to include `volunteer`, and add `registration_status text not null default 'active'` with an `active/cancelled` check to `public.event_attendees`.

- [ ] **Step 4: Add private active-registration helpers**

Implement `private.has_active_ticket_registration(event_id, attendee_id)` and an auth-user variant. Both must be `security definer`, use `set search_path = ''`, and require both:

1. an active `event_attendees` row; and
2. a matching active claimed `ticket_registrations` row.

Revoke execution from `public`, `anon`, and `authenticated` unless a later public wrapper explicitly requires it.

- [ ] **Step 5: Backfill existing attendees safely**

Insert allowlist rows from `event_attendees`, `attendee_profiles`, and `attendee_contacts`, normalizing emails and marking each row claimed by the current Auth/profile identity. Do not overwrite a pre-existing source record. Set current event registrations to `active`.

- [ ] **Step 6: Run SQL contracts**

Run:

```bash
npx supabase db test supabase/tests/database-contract.sql
```

Expected: all database contract assertions pass.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20260829100000_add_ticket_gated_auth.sql supabase/tests/database-contract.sql
git commit -m "Add ticket registration allowlist"
```

## Task 2: Replace unconditional Auth provisioning with allowlist claiming

**Files:**
- Modify: `supabase/migrations/20260829100000_add_ticket_gated_auth.sql`
- Modify: `supabase/tests/database-contract.sql`

- [ ] **Step 1: Add failing trigger tests**

Cover these cases in a transaction that rolls back:

- an Auth user matching an active unclaimed registration receives the preloaded name, LinkedIn URL, attendee type, and event registration;
- an Auth user without an allowlist row receives no attendee profile or event registration;
- a cancelled registration is not claimed;
- repeated trigger execution does not duplicate profiles or registrations.

- [ ] **Step 2: Confirm the current trigger violates the tests**

Run:

```bash
npx supabase db test supabase/tests/database-contract.sql
```

Expected: the current `private.handle_new_auth_user()` auto-enrolls an unknown user.

- [ ] **Step 3: Rewrite `private.handle_new_auth_user()`**

The trigger must:

1. normalize `new.email`;
2. lock the active unclaimed ticket row with `for update`;
3. return `new` without provisioning when no eligible row exists;
4. create/update the profile and contacts from allowlist data;
5. create the event attendee with the allowlisted attendee type and a networking QR token;
6. set both claim IDs and `updated_at` on the ticket row;
7. never auto-assign a demo sponsor membership.

Use a deterministic `AUTH-...` badge identifier only as an internal networking badge number; document in SQL comments that it is not an admission credential.

- [ ] **Step 4: Add the service-only preparation RPC**

Create `public.prepare_ticket_login(email_input text, event_input uuid)` as a `security definer` function that:

- normalizes the email;
- returns `NOT_REGISTERED` when no active ticket row exists;
- returns a claimed Auth ID when available;
- can identify a pre-existing `auth.users` row with the same normalized email and atomically claim it;
- returns only registration ID, Auth user ID, and stable status—never the roster profile fields.

Revoke all privileges and grant execution only to `service_role`.

- [ ] **Step 5: Rerun SQL contracts and commit**

```bash
npx supabase db test supabase/tests/database-contract.sql
git add supabase/migrations/20260829100000_add_ticket_gated_auth.sql supabase/tests/database-contract.sql
git commit -m "Gate Auth provisioning by ticket registration"
```

## Task 3: Build the protected login-request Edge Function

**Files:**
- Create: `supabase/functions/request-login/index.ts`
- Create: `supabase/functions/request-login/deno.json`
- Modify: `supabase/config.toml`
- Create: `tests/request-login-contract.test.mjs`

- [ ] **Step 1: Write failing source-contract tests**

Test that the function source:

- accepts only `POST` and `OPTIONS`;
- validates an exact `{ email, eventId, redirectTo }` body;
- rejects redirect targets outside `DDX_ALLOWED_REDIRECTS`;
- invokes `prepare_ticket_login` using the service-role client;
- creates an Auth user only for `ELIGIBLE_UNCLAIMED`;
- calls `signInWithOtp` with `shouldCreateUser: false`;
- emits stable codes: `NOT_REGISTERED`, `RATE_LIMITED`, `LOGIN_UNAVAILABLE`;
- never returns roster/profile data.

Run:

```bash
node --test tests/request-login-contract.test.mjs
```

Expected: failure because the function does not exist.

- [ ] **Step 2: Configure an unauthenticated Edge endpoint**

Add:

```toml
[functions.request-login]
verify_jwt = false
```

The function itself must enforce request shape, origin, redirect allowlist, and rate-limit-safe responses.

- [ ] **Step 3: Implement the Edge Function**

Use two Supabase clients:

- service-role client for `prepare_ticket_login` and `auth.admin.createUser`;
- publishable-key client for `signInWithOtp`.

Core flow:

```ts
const prepared = await serviceClient.rpc('prepare_ticket_login', {
  email_input: email.toLowerCase().trim(),
  event_input: eventId,
})

if (prepared.status === 'NOT_REGISTERED') {
  return json({ code: 'NOT_REGISTERED' }, 403)
}

if (!prepared.auth_user_id) {
  const created = await serviceClient.auth.admin.createUser({
    email,
    email_confirm: false,
  })
  // On duplicate-user races, call prepare_ticket_login again.
}

await publicClient.auth.signInWithOtp({
  email,
  options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
})
```

Map Supabase email rate limiting to HTTP 429 with `RATE_LIMITED`. Return a generic `LOGIN_UNAVAILABLE` for unexpected failures. Log request IDs and status only—never raw email addresses.

- [ ] **Step 4: Pass tests and commit**

```bash
node --test tests/request-login-contract.test.mjs
npm test
git add supabase/config.toml supabase/functions/request-login tests/request-login-contract.test.mjs
git commit -m "Add ticket-gated login function"
```

## Task 4: Route browser sign-in through the protected function

**Files:**
- Modify: `src/auth.js`
- Modify: `src/errors.js`
- Modify: `src/app.js`
- Modify: `src/react/screens/signin-screen.tsx`
- Modify: `tests/auth.test.mjs`
- Modify: `tests/errors.test.mjs`
- Modify: `tests/react/identity-flow.test.tsx`

- [ ] **Step 1: Write failing auth adapter tests**

Replace expectations for direct `client.auth.signInWithOtp` with:

```js
client.functions.invoke('request-login', {
  body: { email, eventId, redirectTo },
})
```

Assert that `requestOtp` rejects structured function errors without falling back to public signup.

- [ ] **Step 2: Write failing error and route tests**

Add error classifications:

```js
NOT_REGISTERED -> guest-list UI, not retryable
LOGIN_UNAVAILABLE -> generic sign-in failure, retryable
RATE_LIMITED -> existing OTP rate-limit UI
```

Assert that `NOT_REGISTERED` automatically routes to `notfound`; the secondary sign-in button no longer pretends to perform a guest-list lookup.

- [ ] **Step 3: Update the auth adapter interface**

Change `requestOtp` to accept the active event ID and invoke the Edge Function. Keep `verifyEmailOtp`, session restoration, and auth lifecycle behavior unchanged.

Parse `FunctionsHttpError.context` JSON once and throw an error containing the stable server code and HTTP status so `toUiError` can classify it.

- [ ] **Step 4: Update controller routing**

In `src/app.js`, pass the current event ID to `auth.requestOtp`. On `NOT_REGISTERED`, retain the submitted email only long enough to support “Try another email,” clear any sensitive cached failure, and route to `notfound`. Keep the current sent-screen behavior for `OTP_RATE_LIMITED`.

- [ ] **Step 5: Refine sign-in copy and control**

Keep the approved “Not on the guest list yet” screen. Change the secondary sign-in action from a direct route to neutral help copy or remove it so the server result is the only source of eligibility truth.

- [ ] **Step 6: Run focused and full tests**

```bash
node --test tests/auth.test.mjs tests/errors.test.mjs
npx vitest run tests/react/identity-flow.test.tsx
npm run test:all
```

- [ ] **Step 7: Commit**

```bash
git add src/auth.js src/errors.js src/app.js src/react/screens/signin-screen.tsx tests/auth.test.mjs tests/errors.test.mjs tests/react/identity-flow.test.tsx
git commit -m "Use ticket-gated sign-in flow"
```

## Task 5: Enforce active registration across directory and networking operations

**Files:**
- Create: `supabase/migrations/20260829110000_enforce_active_event_registration.sql`
- Modify: `supabase/tests/database-contract.sql`
- Modify: `tests/connect-qr-contract.test.mjs`
- Modify: `supabase/functions/connect-qr/index.ts`

- [ ] **Step 1: Add failing access tests**

For an active, cancelled, and unrelated-event attendee, cover:

- event directory search;
- public attendee profile lookup;
- connect-request create/accept/decline;
- QR connection;
- connection details and notes;
- sponsor lead capture.

Expected rule: both participants need active registration for new event networking actions. Existing historical rows remain readable where already permitted, but cancelled users cannot initiate new actions.

- [ ] **Step 2: Update SQL policies/functions through one helper**

Modify the latest definitions of `search_event_directory`, public-profile RPCs, connect-request RPCs, `connect_badge_service`, and sponsor-lead functions to call `private.has_active_ticket_registration(...)` instead of merely checking for an `event_attendees` row.

Do not edit old migrations; add replacement `create or replace function`/policy statements in the new migration.

- [ ] **Step 3: Return a stable inactive-registration QR status**

Extend the Edge Function contract only if necessary so the app receives a non-sensitive `forbidden`/`inactive` result, never `invalid QR`. Map it to the existing access error UI.

- [ ] **Step 4: Run tests and commit**

```bash
npx supabase db test supabase/tests/database-contract.sql
node --test tests/connect-qr-contract.test.mjs
npm test
git add supabase/migrations/20260829110000_enforce_active_event_registration.sql supabase/tests/database-contract.sql supabase/functions/connect-qr/index.ts tests/connect-qr-contract.test.mjs
git commit -m "Enforce active registration for networking"
```

## Task 6: Add a PII-safe roster importer

**Files:**
- Create: `scripts/import-ticket-registrations.mjs`
- Create: `tests/import-ticket-registrations.test.mjs`
- Modify: `package.json`
- Modify: `.gitignore`

- [ ] **Step 1: Write failing importer tests**

Test a pure normalization/validation layer with synthetic people only:

- lowercase and trim email;
- require event ID, first name, last name, and valid email;
- accept attendee type `volunteer`;
- normalize LinkedIn URLs to `https://www.linkedin.com/...`;
- deduplicate by event/email;
- redact emails from logs and thrown summaries;
- support dry-run mode with counts only.

- [ ] **Step 2: Implement the importer**

The script reads a local JSON file outside the repository and upserts through a service-role-only RPC or a service-role REST request. Required environment variables:

```text
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
DDX_EVENT_ID
```

CLI:

```bash
node scripts/import-ticket-registrations.mjs --file /absolute/private/volunteers.json --dry-run
node scripts/import-ticket-registrations.mjs --file /absolute/private/volunteers.json --apply
```

Output only `{read, valid, inserted, updated, rejected}` counts. Never output row contents.

- [ ] **Step 3: Protect local roster files**

Add ignore rules for `*.private.json`, `*.private.csv`, and a dedicated `.private-imports/` directory. Do not stage any roster export.

- [ ] **Step 4: Run tests and commit**

```bash
node --test tests/import-ticket-registrations.test.mjs
npm test
git add scripts/import-ticket-registrations.mjs tests/import-ticket-registrations.test.mjs package.json .gitignore
git commit -m "Add secure ticket roster importer"
```

## Task 7: Apply and verify in a safe production sequence

**Files:**
- Modify if required: `.env.example`
- No roster or secret files committed.

- [ ] **Step 1: Link the Supabase CLI explicitly**

```bash
npx supabase link --project-ref wjoapjwxfxzoelnaubom
npx supabase migration list
```

Expected: local and remote migration history is visible. Stop if histories diverge unexpectedly.

- [ ] **Step 2: Back up and apply database migrations**

Create a current database backup through the Supabase dashboard or approved CLI workflow, then run:

```bash
npx supabase db push
npx supabase db test supabase/tests/database-contract.sql
```

- [ ] **Step 3: Configure and deploy the Edge Function**

Set `DDX_ALLOWED_REDIRECTS` to the exact live and approved local callback URLs. Confirm `SUPABASE_SERVICE_ROLE_KEY` is present as a Function secret but never printed.

```bash
npx supabase functions deploy request-login --no-verify-jwt
```

- [ ] **Step 4: Confirm action-time PII transfer with the user**

Before importing, ask:

> “Ready to transmit the 13 volunteer names, emails, and available LinkedIn URLs from the private Notion roster to Supabase project `wjoapjwxfxzoelnaubom` as San Diego volunteer registrations. Proceed?”

Do not continue without an explicit confirmation at this point.

- [ ] **Step 5: Run dry-run and apply import**

Transform the roster into a temporary ignored file, verify file permissions, then run dry-run and apply commands. Confirm only aggregate counts appear. Delete the temporary local export after verifying the database counts.

- [ ] **Step 6: Disable unrestricted public signup**

In Supabase Dashboard → Authentication → Providers → Email, disable new user signups while leaving email OTP/magic-link sign-in enabled. Do this only after migrations, roster import, and `request-login` deployment are verified so attendees are not locked out.

- [ ] **Step 7: Run production smoke tests**

Verify:

1. known existing attendee receives OTP;
2. one approved volunteer receives OTP and claims the preloaded volunteer profile;
3. unknown email routes to guest-list help and creates no Auth/profile row;
4. cancelled test registration cannot sign in or create new networking actions;
5. existing connections and notes remain visible;
6. QR connection remains a networking action, not an admission check.

Use the latest email only and respect Supabase email rate limits. The volunteer OTP test requires the volunteer/user to complete the email step.

## Task 8: Full verification, collaboration push, and deployment

**Files:**
- Modify only if verification reveals defects.

- [ ] **Step 1: Run the complete local verification suite**

```bash
npm test
npm run test:react
npm run build
npx supabase db test supabase/tests/database-contract.sql
git status --short
```

Expected: all tests/build pass; no secrets, roster files, or `node_modules/` are staged.

- [ ] **Step 2: Preserve personal remote and configure collaboration remote**

```bash
git remote rename origin personal
git remote add origin https://github.com/SGX1992/ddx.git
git remote -v
git ls-remote origin
```

Expected: `personal` points to `gauravilinjara-oss/DDX-app`; `origin` points to `SGX1992/ddx`.

- [ ] **Step 3: Push current history to the empty collaboration repository**

```bash
git push -u origin HEAD:main
git push origin codex/ddx-hardened-design
```

If `main` is no longer empty, fetch and stop to reconcile—do not force-push.

- [ ] **Step 4: Push the backup branch**

```bash
git push personal codex/ddx-hardened-design
```

- [ ] **Step 5: Deploy the verified production build**

Deploy through the existing Vercel project and confirm `https://ddx.global` resolves to the new production deployment. Ensure the exact live URL remains in Supabase Auth Redirect URLs.

- [ ] **Step 6: Verify live behavior**

```bash
npm run verify:live -- https://ddx.global
```

Then manually verify iPhone magic-link return, OTP entry, People search, networking QR connection, and sign-out/sign-in restoration.

- [ ] **Step 7: Final commit only if verification required changes**

```bash
git status --short
git add src supabase tests scripts package.json package-lock.json .gitignore
git commit -m "Finalize ticket-gated attendee access"
git push origin main
git push personal codex/ddx-hardened-design
```

Before committing, inspect `git diff --cached --name-only` and unstage anything unrelated, any private roster export, any secret-bearing file, and `node_modules/`.
