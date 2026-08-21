# DDX Connect hardened prototype

This localhost prototype uses Supabase authentication and durable synthetic DDX event data while preserving the approved visual system. All seeded attendee, contact, badge, and sponsor records are fictional.

## Local setup

From the repository root, copy the public configuration template and install dependencies:

```sh
cp .env.example .env.local
npm install
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local` to the project's URL and publishable key. Start the fixed local server with `npm run dev`, then open the unchanged prototype URL:

`http://localhost:4173/design/ddx-connect-hardened.html`

The event hub reads its external destinations from `VITE_DDX_AGENDA_URL`, `VITE_DDX_MAPS_URL`, `VITE_DDX_VENUE_MAP_URL`, and `VITE_DDX_WHATSAPP_URL`. Set `VITE_DDX_WIFI_NAME` and `VITE_DDX_WIFI_PASSWORD` to enable the tap-to-copy Wi-Fi card. Missing optional destinations remain visibly unavailable rather than opening placeholder content.

## Parallel React preview

The migration candidate runs locally at `http://localhost:4173/design/ddx-connect-react.html`. The existing hardened page remains unchanged until the separately approved live cutover. Run `npm run test:react`, `npm run build`, `npm run audit:react`, and `npm run test:e2e` before comparing the React preview on a mobile device. The browser journeys use test-only synthetic projections and do not contact or write to Supabase.

## Email OTP

Enter a reachable tester email on the sign-in screen. Retrieve the real six-digit one-time code from that inbox, enter it in the prototype, and complete the single onboarding screen. The synthetic prototype may create a test account for a new email; do not reuse a production attendee identity.

For the command-line smoke test, request a fresh code but do not consume it in the browser. Load the public configuration, prompt for the temporary credentials without echoing the OTP, run the verifier, and then clear the temporary shell values:

```sh
set -a
source .env.local
set +a
read "DDX_TEST_EMAIL?Temporary tester email: "
read -s "DDX_TEST_OTP?Six-digit OTP: "
export DDX_TEST_EMAIL DDX_TEST_OTP
npm run verify:live
unset DDX_TEST_EMAIL DDX_TEST_OTP
```

The verifier authenticates with the publishable client, checks the live event, connects the synthetic Maya badge twice, proves one durable connection, round-trips one marked temporary note, removes only that note, and signs out. It prints status labels only.

## Review mode

After onboarding, open:

`http://localhost:4173/design/ddx-connect-hardened.html?review=1#scan`

Review mode is development-only. Use it to exercise the synthetic Maya badge plus invalid, own, duplicate, offline retry, camera-denied, and sponsor states. The Maya action still calls the protected live Edge Function; only the explicit offline scenario is simulated locally.

## Synthetic QR test

Use **Scan Maya's QR** from the review scanner and confirm the connected card appears. Reload, open People, and confirm Maya remains present. Save a private note and tags, reload again, and confirm they persist. Scan Maya once more and confirm the duplicate state still corresponds to one durable connection.

Open a second browser profile, sign in with a different reachable tester email and real OTP, and complete onboarding. Confirm the durable synthetic event is available there while the first tester's private note is absent. This proves owner isolation without using real attendee data.

## Security notes

- Put only the project URL and a `sb_publishable_...` key in `.env.local`; never paste a secret key, `service_role` key, JWT, OTP, QR payload, or attendee export there.
- Keep temporary email and OTP values out of source control and unset them after `npm run verify:live`.
- The verifier refuses to overwrite an existing private connection note and deletes only its exact temporary marker before signing out.
- Use synthetic data in screenshots and demonstrations. Do not introduce real conference attendee or sponsor data until the separate production security and platform-upgrade work is complete.
