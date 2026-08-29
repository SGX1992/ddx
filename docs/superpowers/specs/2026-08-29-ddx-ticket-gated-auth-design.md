# DDX Ticket-Gated Authentication Design

**Date:** 2026-08-29  
**Status:** Approved for implementation planning  
**Product:** DDX Connect

## Purpose

DDX Connect is available only to people registered for a DDX conference. A networking profile and networking QR code do not grant admission to the physical event; event admission remains a separate welcome-desk process.

The first production import is the San Diego volunteer list stored in the private Notion page supplied by DDX. Those records use the attendee type `volunteer`.

## Product Rules

1. Only an email attached to an active DDX event registration may request a magic link or six-digit code.
2. An unknown email cannot create a networking account and receives an actionable guest-list error.
3. Importing ticket records must not create Auth users or send email.
4. A Supabase Auth user is created only when an approved person first requests sign-in.
5. Successful verification claims the matching preloaded identity and event registration without creating duplicate profiles.
6. Emails and phone numbers remain private and are never searchable in People.
7. The networking QR identifies a person for networking. It is not an admission ticket.
8. Cancelling a registration removes that event's networking access while preserving administrative history and existing connection records.

## Recommended Architecture

### Private registration allowlist

Create `private.ticket_registrations` as the source of truth for login eligibility. It is not exposed through the browser API. Each row contains:

- event ID;
- normalized email;
- first and last name;
- optional LinkedIn URL;
- attendee type;
- registration status;
- optional source system and source record ID for future ticket API synchronization;
- the claimed Auth user and attendee profile IDs after first sign-in;
- created and updated timestamps.

The database enforces one active identity per event and normalized email. Imports upsert by stable source ID when available and otherwise by event plus normalized email. Supported attendee types expand to include `volunteer`.

No personal registration data is stored in repository fixtures, migrations, logs, or Git history. The volunteer import runs from an uncommitted, temporary local payload obtained from the approved Notion source.

### Protected login request

The browser no longer calls `supabase.auth.signInWithOtp` directly. It calls a `request-login` Supabase Edge Function with an email and approved redirect URL.

The function:

1. normalizes and validates the email;
2. checks for an active private registration;
3. returns `NOT_REGISTERED` when no eligible registration exists;
4. creates the Supabase Auth user through the Admin API when needed, without sending an invitation;
5. requests the OTP or magic link with `shouldCreateUser: false`;
6. returns only a small, stable success or error code.

Public Auth signups are disabled in Supabase. This prevents direct browser calls from creating an account outside the allowlist. The Edge Function keeps its service-role credential exclusively in Supabase secrets and never returns it to the browser.

### Claiming an approved registration

The Auth user creation trigger changes from automatic enrollment in the first active event to allowlist claiming:

1. find active private registrations matching the new user's normalized email;
2. create or update one attendee profile using the preloaded name;
3. create or update the private contact row with the verified email and optional LinkedIn URL;
4. create the matching event registration with the approved attendee type;
5. record the claimed Auth user and profile on the private registration row;
6. do nothing when no approved registration exists.

The flow is idempotent. Replayed imports, repeated OTP requests, and repeated Auth events cannot create duplicate profiles, contacts, event registrations, badge numbers, or QR tokens.

### Existing users and registrations

Before the strict gate is enabled, existing event attendees are backfilled into the private allowlist from their current event registration and private contact email. Existing Auth users and their profile IDs remain unchanged.

The cutover order is:

1. create and backfill the private allowlist;
2. deploy the claim-safe trigger and protected login function;
3. import the San Diego volunteers;
4. switch the app to the protected login function;
5. disable unrestricted Supabase signups;
6. verify registered and unregistered login behavior;
7. deploy the app to production.

This order prevents existing users from being locked out during deployment.

## User Experience

### Registered email

The attendee enters the email used for their ticket. The app confirms that a six-digit code and magic link were sent, preserving the existing OTP screen and newest-code behavior.

### Email not on the guest list

The app shows:

> We couldn't find this email on the DDX guest list.

Actions:

- **Try another email** returns to the sign-in field.
- Supporting copy directs the attendee to the welcome desk when the ticket information is incorrect.

There is no create-account option.

### Rate limit or delivery failure

The app preserves the newest already-issued code and link. It shows a specific retry message without clearing the registered email or trapping the attendee on the sign-in screen.

### Cancelled registration

The login function rejects new magic-link requests for the cancelled event. Event-scoped reads, directory access, QR connection creation, and badge rendering require an active event registration. Existing connection records remain intact for administration and audit.

## Security and Privacy

- The allowlist lives in the private schema with access limited to trusted database functions, the Auth hook/trigger role, and the Edge Function service role.
- The public client cannot list or query registration emails.
- The login endpoint accepts only bounded email input and an allowlisted redirect destination.
- Error responses contain no names, ticket metadata, Auth IDs, or database details.
- Supabase's email delivery limits remain in force; the endpoint also deduplicates concurrent requests for the same normalized email.
- Logs record request status and correlation identifiers, not raw email addresses.
- RLS and protected functions continue to require an active claimed event registration for event data and networking actions.
- Volunteer emails and LinkedIn URLs are transmitted from the authorized Notion source to the user's Supabase project only after action-time confirmation.

## Volunteer Import

The initial import contains the 13 records visible in the DDX San Diego Volunteers Notion table. For each record:

- attendee type is `volunteer`;
- event is DDX San Diego;
- first name, last name, email, and available LinkedIn URL are normalized and validated;
- no Auth account is created;
- no email is sent;
- repeated execution updates the same registration instead of inserting a duplicate.

The import reports aggregate counts only: inserted, updated, unchanged, and rejected. It does not print personal data to the terminal or commit it to the repository.

## Failure Handling

- A malformed import row is rejected without blocking valid rows, and the final report shows the rejected count.
- The import transaction prevents partial profile/registration state for any individual row.
- A duplicate email within one event resolves deterministically and is flagged for review.
- A failure between Auth user creation and OTP delivery leaves a claimable user; the next request retries delivery without creating another user.
- A failure during claim retries safely on the next Auth event or login request.
- An unavailable Supabase service returns the existing connection-interrupted state without presenting the email as unregistered.

## Verification

Automated tests cover:

- approved email requests a magic link;
- unknown email is rejected without creating an Auth user;
- volunteer import is idempotent;
- existing attendee backfill preserves identity;
- first login claims the preloaded profile and event registration;
- repeated login does not duplicate a profile or badge;
- `volunteer` appears as the badge attendee type;
- cancelled registration cannot access event data or networking functions;
- email and phone remain absent from public directory search;
- rate-limit and network errors preserve the newest issued code;
- direct unrestricted signup is disabled;
- service-role secrets never enter the client bundle.

Production verification uses one approved volunteer account to complete:

1. request magic link;
2. open the link or enter the newest code;
3. load the claimed profile;
4. load the San Diego volunteer badge;
5. display the networking QR;
6. confirm People access;
7. sign out and sign in again without duplication.

## Out of Scope

- Physical event admission and ticket scanning;
- public or non-attendee networking accounts;
- purchasing tickets inside DDX Connect;
- the future ticket-system API implementation beyond stable source fields;
- multi-conference switching, which remains a separate approved product initiative.

