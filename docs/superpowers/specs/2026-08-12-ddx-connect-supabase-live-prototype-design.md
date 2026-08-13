# DDX Connect Supabase Live Prototype Design

**Date:** 2026-08-12

**Status:** Architecture approved; written specification pending review

**Scope:** Replace the approved prototype's local fixtures with a working Supabase-backed test experience using synthetic attendee data only.

## Objective

Keep the approved DDX Connect interface and its existing hash-based journeys, while making the important product behavior real:

- email one-time-password authentication;
- event and attendee data loaded from Supabase;
- opaque QR badge resolution;
- durable connections, private notes, tags, and sponsor leads;
- duplicate, self-scan, invalid-code, permission, network, and offline states;
- a repeatable localhost demo at `/design/ddx-connect-hardened.html`.

No real conference attendee data is used in this phase. All seeded names, contact details, badge tokens, companies, and sponsor records are synthetic.

## Success Criteria

1. A tester can enter an email, receive a six-digit Supabase OTP, verify it, and obtain a real authenticated session.
2. First-time test users receive a profile and DDX San Diego event registration, then can complete the existing onboarding UI.
3. The home, agenda, people, profile, QR, scanner, saved-contact, and sponsor screens render database-backed content.
4. Scanning a valid synthetic badge creates exactly one durable connection.
5. Invalid, own-badge, duplicate, offline, and camera-denied paths display the existing hardened states.
6. Notes and tags are private to their author.
7. No secret key or service-role key appears in browser code, committed files, logs, or screenshots.
8. Row Level Security prevents one attendee from reading another attendee's private notes or unrelated contact details.

## Recommended Architecture

Use a small Vite application with `@supabase/supabase-js`. Retain the current nested HTML entry point so the review link does not change:

`http://localhost:4173/design/ddx-connect-hardened.html`

The HTML keeps the approved visual structure and imports focused JavaScript modules:

- `src/supabase-client.js`: browser client initialized with the project URL and publishable key;
- `src/auth.js`: OTP request, verification, session restoration, and sign-out;
- `src/data.js`: typed reads and writes for events, profiles, connections, notes, and sponsor leads;
- `src/qr.js`: camera decoding, QR payload validation, live scan submission, and offline retry;
- `src/app.js`: routing and UI state coordination;
- `src/fixtures.js`: synthetic presentation fallbacks used only by unit tests, never as runtime persistence.

Vite environment variables are stored in an uncommitted `.env.local`:

```text
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Only the publishable key is used in the browser. `.env.example` documents the variable names without credentials.

## Authentication

The existing six-box verification interface maps directly to Supabase email OTP:

1. Call `signInWithOtp({ email, options: { shouldCreateUser: true } })` for this synthetic prototype.
2. Configure the Supabase Magic Link email template to include `{{ .Token }}` so the email contains a six-digit code.
3. Call `verifyOtp({ email, token, type: 'email' })` and persist the returned browser session.
4. Restore sessions on reload and route authenticated users to their last valid prototype destination.

For the real event, `shouldCreateUser` changes to `false` after attendee accounts are imported or invited. Open self-registration is explicitly limited to the synthetic prototype.

A database trigger on `auth.users` creates the user's attendee profile and DDX San Diego registration on first sign-in. It uses the email prefix as an initial display name; the onboarding screen immediately lets the tester replace it. The trigger is idempotent and never stores authorization roles in user-editable metadata.

## Data Model

All identifiers are UUIDs. All timestamps are `timestamptz`. Foreign-key columns and all columns used in RLS or frequent filters are indexed.

### `events`

- `id`, `slug`, `name`, `starts_at`, `ends_at`, `timezone`, `venue`, `city`, `status`
- One seeded active event: DDX San Diego.

### `agenda_sessions`

- `id`, `event_id`, `title`, `description`, `starts_at`, `ends_at`, `location`, `track`, `speaker_names`
- Readable by authenticated registrants of the associated event and ordered by `starts_at`.

### `attendee_profiles`

- `id`, `auth_user_id`, `display_name`, `job_title`, `company`, `avatar_url`, `conversation_prompt`, `created_at`, `updated_at`
- `auth_user_id` is unique and nullable so synthetic badge-only attendees need no login.
- Contains event-directory information, not private contact information.

### `attendee_contacts`

- `attendee_id`, `email`, `phone`, `linkedin_url`, `updated_at`
- Readable only by the owner or an attendee connected to the owner at the same event.

### `event_attendees`

- `id`, `event_id`, `attendee_id`, `badge_number`, `qr_token`, `attendee_type`, `checked_in_at`, `created_at`
- Unique on `(event_id, attendee_id)`, `badge_number`, and `qr_token`.
- `qr_token` is random and opaque. QR codes contain a versioned URL/payload such as `ddx://connect/v1/<token>` and never contain a name, email, phone number, or database row ID.

### `connections`

- `id`, `event_id`, `attendee_a_id`, `attendee_b_id`, `created_by_attendee_id`, `connected_at`
- The two attendee IDs are stored in canonical UUID order.
- A check constraint prevents self-connections.
- A unique constraint on `(event_id, attendee_a_id, attendee_b_id)` makes duplicate scans idempotent.

### `connection_notes`

- `id`, `connection_id`, `owner_attendee_id`, `note`, `tags`, `updated_at`
- Unique on `(connection_id, owner_attendee_id)`.
- Only the owner can select, insert, update, or delete the row.

### Sponsor tables

- `sponsors`: event-scoped synthetic sponsor organizations.
- `sponsor_memberships`: which authenticated attendees can collect for a sponsor.
- `sponsor_leads`: sponsor, scanned attendee, capturing member, consent state, and timestamp.
- A unique sponsor/attendee constraint makes repeat collection idempotent.

## QR Connection Transaction

The browser never receives broad access to badge-token mappings. It sends the opaque payload to a JWT-protected `connect-qr` Supabase Edge Function.

The Edge Function accepts requests only from the configured localhost review origin during this phase and returns explicit CORS headers for that origin.

The function:

1. derives the scanner's user ID from the verified JWT rather than request data;
2. validates the payload version and token shape;
3. calls a database function executable only by the service role;
4. verifies the scanner has an event registration;
5. resolves the target token within that event;
6. returns `invalid`, `self`, `duplicate`, or `connected` deterministically;
7. inserts the canonical connection in one database transaction;
8. returns only the target card fields permitted for the resulting relationship.

The internal database function uses a fixed empty `search_path`, fully-qualified relations, explicit grants, and an authentication input supplied only by the verified Edge Function. `PUBLIC`, `anon`, and `authenticated` receive no execute permission on that internal operation.

## Access Control

Row Level Security is enabled on every exposed table before browser grants are added.

- Events: authenticated event registrants may read their event.
- Profiles: a user may read themself, a connected attendee, or the limited directory fields needed for the same-event agenda experience.
- Contacts: a user may read their own contact record or the contact record of a connected attendee only.
- Registrations: a user may read their own registration and QR badge; arbitrary QR-token lookup is not allowed from the browser.
- Connections: either participant may read the row; creation happens only through the protected QR operation.
- Notes: ownership predicate required for every operation, using both `USING` and `WITH CHECK` for updates.
- Sponsor data: only active sponsor members for that sponsor and event may access its leads.

Policies explicitly check that `auth.uid()` is non-null. Authorization uses database ownership and membership records, not `user_metadata`. Any view exposed to the browser uses `security_invoker = true`.

## Live UI Data Flow

- Sign-in loads the current attendee and active event in parallel.
- Home and agenda query the event and sessions after authentication.
- My QR reads only the current registration's token and renders a QR code locally.
- People reads the current attendee's connections and joins permitted profile/contact data.
- Saved-contact changes appear immediately, then reconcile with the durable connection response.
- Notes and tags use a short debounce and an upsert keyed by connection and owner.
- Sponsor mode is enabled only when a sponsor membership exists in the session's database data.

Loading skeletons replace silent blank screens. Empty results use the approved cold-start state. Supabase errors are normalized into friendly product messages and retained in development diagnostics without logging OTPs, tokens, contact values, or keys.

## Camera and QR Decoding

The browser requests the rear-facing camera only after the existing explanatory permission screen. The decoder accepts only the DDX v1 payload format. The simulated review controls remain available behind a development-only query flag so deterministic demos and tests do not depend on a physical second screen.

Real camera mode and simulated mode both pass through the same payload parser and Supabase connection API. A portrait or decorative event image is never used as the scanner input.

## Offline Behavior

If the device loses connectivity after a syntactically valid DDX QR is recognized:

- save the opaque token, event ID, and client timestamp to a small local retry queue;
- show the existing pending-sync state;
- retry when the browser returns online or when the user taps retry;
- rely on the database uniqueness constraint to make retries safe;
- remove the queued token only after `connected`, `duplicate`, `self`, or `invalid` is confirmed.

Private notes may be kept locally while offline and synchronize after their connection exists. The queue never stores another attendee's email, phone number, or profile payload.

## Synthetic Seed Data

Seed one DDX San Diego event, its agenda, four attendee profiles including Maya Chen, four badge registrations with random QR tokens, and one synthetic sponsor with a sponsor-mode member. Use reserved example domains and clearly fictional phone numbers. Seed scripts are idempotent and contain no production exports.

The signed-in tester is created through real Supabase Auth with their own reachable email, then receives a synthetic profile through the trigger. No password or reusable OTP is committed.

## Error Handling

- Auth request failure: preserve the entered email and offer retry.
- Incorrect or expired OTP: keep the user on verification and clear only the code.
- Session expiry: preserve the intended destination and return to sign-in.
- Invalid QR: no database write; offer scan again.
- Own QR: no database write; explain that this is the user's badge.
- Duplicate QR: show the existing saved relationship, not an error dead-end.
- Database or Edge Function failure: show retry and retain safe pending state.
- Camera denial: retain manual permission instructions and simulated development control.
- Missing Supabase configuration: display a development setup message instead of silently falling back to fixtures.

## Verification Strategy

### Automated

- Unit tests for QR parsing, canonical connection ordering, error mapping, offline queue behavior, and state routing.
- DOM/static tests for required accessibility labels, readable color tokens, stable navigation, and absence of secret-key patterns.
- Database verification queries for tables, constraints, grants, RLS enablement, policies, seed counts, and idempotent duplicate scans.
- Security advisor checks after schema and policy changes.

### Browser end-to-end

1. Request an OTP with a reachable tester email.
2. Verify the OTP and complete onboarding.
3. Confirm the event and agenda are loaded from Supabase.
4. Open My QR and confirm it represents the current database registration.
5. Scan Maya's synthetic DDX payload in development simulation mode.
6. Confirm Maya appears in People and the connection persists after reload.
7. Add a note and tags, reload, and confirm persistence.
8. Repeat the scan and confirm the duplicate state without a second row.
9. Exercise invalid, own-badge, offline retry, camera-denied, and sponsor paths.
10. Verify a second authenticated tester cannot read the first tester's notes.

## Delivery and Operational Notes

- Keep the existing `codex/ddx-hardened-design` worktree and localhost port 4173.
- Pin dependency versions and commit the lockfile.
- Add SQL migration and seed files to the repository after the live schema is verified.
- The Supabase project currently reports a Postgres security update. Apply it before any real attendee data is introduced; it does not block synthetic prototype development.
- Production import, consent language, retention rules, event administration, analytics, and deployment are intentionally outside this prototype phase.
