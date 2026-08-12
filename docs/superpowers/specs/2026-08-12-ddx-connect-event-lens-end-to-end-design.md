# DDX Connect Event Lens End-to-End Prototype Design

## Goal

Build a locally hosted, end-to-end interactive prototype of DDX Connect using the approved **Event Lens** direction. The prototype must carry one coherent Apple-influenced interaction model through arrival, authentication, onboarding, the event hub, scanning, saved connections, sponsor capture, and recovery states.

This design replaces the visual treatment of the existing hardened prototype while preserving its successful state coverage and event-day resilience.

## Approved direction

The approved direction is **Event Lens**:

- Real DDX event photography provides place, energy, and a meaningful color break.
- Warm off-white content sheets provide calm, legible task surfaces.
- Translucent floating navigation appears over immersive event moments.
- Familiar grouped controls, strong hierarchy, and progressive disclosure borrow from Apple interface conventions without imitating an Apple product.
- DDX yellow is reserved for state, focus, and the single best next action. It is not used as page wallpaper.
- Bold sans-serif typography carries product hierarchy; restrained italic serif typography carries event voice and editorial moments.

## Deliverable

The deliverable is a single locally hosted interactive design prototype at:

`http://localhost:4173/design/ddx-connect-hardened.html`

It is a front-end prototype rather than the production Next.js/Supabase application. It uses deterministic sample data and browser-local state, makes no external data mutations, and demonstrates every required transition at mobile viewport sizes.

## Experience architecture

The product uses two coordinated visual modes.

### Event mode

Use event mode when place or emotional context materially improves the experience:

- cold-scan teaser;
- My QR;
- camera scanner;
- saved connection;
- sponsor capture context.

Event mode uses DDX photography, dark overlays, glass navigation, and a warm light sheet for the task itself.

### Utility mode

Use utility mode when clarity and density matter more than atmosphere:

- sign-in and verification;
- badge setup;
- event overview and agenda;
- people and profile;
- permission education;
- error and offline recovery;
- revisiting a person detail.

Utility mode uses a warm off-white canvas, white grouped surfaces, dark controls, and limited yellow accents.

## Navigation model

The persistent application navigation contains four places:

1. Event
2. My QR
3. Scan
4. People

Profile is entered from the Event or People header rather than occupying a fifth persistent tab. Scan is visually emphasized but remains a transient task: dismissing or completing it returns the attendee to a stable place.

Transient screens use floating glass navigation with a close or back action, centered title, and optional overflow action. Primary actions remain above the device safe area and are never obscured by the tab bar.

## Screen inventory

### Flow 1 — Arrival and identity

1. **Cold scan teaser** — shows the scanned attendee, explains that the pending connection is held, and offers Continue to save.
2. **Sign in** — email-only entry using the address from the DDX registration.
3. **Code verification** — four-digit code entry, resend timer, and email-change action.
4. **Guest not found** — explains which email to use, confirms the pending connection was retained, and offers a single primary recovery.
5. **Badge setup** — confirms identity, offers optional LinkedIn and conversation prompt fields, and creates the attendee badge.

### Flow 2 — Event home

6. **My QR** — large scannable code, attendee identity, one-scan explanation, and optional Apple Wallet action.
7. **Event overview** — date, venue, next session, weather, and venue map entry point.
8. **Agenda** — searchable chronological sessions with clear time, location, title, and speaker hierarchy.
9. **People** — populated and empty variants, search, context of meeting, and private follow-up tags.
10. **Profile and settings** — identity, LinkedIn, conversation prompt, and plain-language sharing/privacy controls.

### Flow 3 — Connect

11. **Camera permission education** — explains why access is needed and that photos are neither saved nor uploaded before invoking the browser permission prompt.
12. **Scanner** — full-screen camera treatment with a single target frame, help, close, and visible shutter/scan affordance.
13. **Connecting** — immediately reveals recognized identity while truthfully showing save progress.
14. **Connection saved** — combines the event memory with attendee identity, LinkedIn/email/contact actions, meeting context, prompt, tags, note, and Scan another code.
15. **Person detail** — revisitable utility treatment of the same connection, with editable notes and tags.
16. **Sponsor capture** — high-throughput success state with sponsor identity, last captured attendee, count, collapsed note option, and Scan next badge.

### Flow 4 — Recovery

17. **Camera denied** — gives platform-specific Settings guidance and offers My QR as an alternate path.
18. **Invalid QR** — states that the code is not a DDX badge and offers Scan again plus Show my QR.
19. **Expired verification** — explains the time limit, confirms that the pending scan is safe, and sends a new code.
20. **Offline save** — confirms that the connection is saved locally, shows pending-sync identity and timestamp, and lets the attendee continue.

## End-to-end transitions

### Standard entry

`Sign in → Code verification → Badge setup → My QR`

- A valid registered email moves to verification.
- Entering the prototype code completes verification.
- Completing badge setup opens My QR and reveals the full tab bar.

### Cold scan while signed out

`Cold scan teaser → Sign in → Code verification → Connecting → Connection saved`

- The pending person remains visible or explicitly acknowledged throughout authentication.
- Authentication errors never discard the pending connection.

### Standard attendee scan

`My QR / Event / People → Permission education → Scanner → Connecting → Connection saved → Person detail or Scan again`

- Permission education appears only until the attendee has made a choice.
- A successful scan opens the recognized identity before save completion.
- Completing the save inserts the person into People.

### Sponsor rapid loop

`Sponsor capture → Scanner → Saved confirmation → Scan next badge`

- Notes stay collapsed by default.
- Duplicate scans show already captured feedback without incrementing the count.
- Scan next badge is always visible without scrolling.

### Recovery routing

- Invalid QR returns to Scanner or My QR.
- Camera denied opens Settings guidance or My QR.
- Expired code returns to a fresh Code verification state.
- Offline save returns to the stable place while the connection remains marked Pending sync.
- Retry controls return to the state immediately before failure.

## Interaction behavior

- All prototype controls that appear actionable must work.
- Screen changes use restrained horizontal movement for navigation and vertical sheet movement for results.
- Success feedback is immediate but never blocks access to the saved contact.
- Notes and tags persist in browser-local state during the session.
- People search filters by name, role, organization, note, and tag.
- Agenda filters and search update the visible session list.
- The sponsor note disclosure updates `aria-expanded` and moves focus appropriately.
- Toasts use an ARIA live region and never contain the only confirmation of a successful action.
- Reduced-motion mode disables decorative transforms and shortens nonessential animation.

## Visual system

### Color

- DDX Yellow: `#FFF200` — primary action, active state, scan line, selective emphasis.
- Event Black: `#060606` — camera, immersive event surfaces, dark controls.
- Warm Paper: `#F3F2ED` — primary utility canvas and sheets.
- Surface White: `#FFFEFA` — grouped cards and input surfaces.
- Ink: `#11110F` — body and control text on light surfaces.
- Muted: minimum contrast equivalent to `#72726D` on warm paper; smaller text must not use lower contrast.
- Success green appears only for a confirmed saved/synced state.

### Typography

- Product typography uses the system sans stack beginning with `-apple-system` and `BlinkMacSystemFont`.
- Editorial moments use an italic display serif compatible with the DDX website voice.
- Large titles use tight tracking and short line lengths.
- Minimum supporting text is 12 CSS pixels in the 390-pixel prototype viewport; interactive labels are never below 12 pixels.

### Shape and material

- Primary sheet radius: 32–38 pixels.
- Group radius: 18–20 pixels.
- Control radius: 14–22 pixels depending on size.
- Floating navigation and tab bars use translucent dark material with a visible one-pixel boundary.
- Light surfaces use subtle tonal separation instead of heavy borders or shadows.

### Photography

- Use approved clean DDX event photography from the official DDX San Diego site.
- Never place critical text over a busy face or embedded event lettering.
- Apply a dark gradient sufficient to keep navigation and titles legible.
- Use photography to establish the room, not as decoration on every screen.

## Responsive and device behavior

- Primary design target: 390 × 844 CSS pixels.
- The prototype remains usable from 360-pixel mobile widths through desktop preview widths.
- On desktop, the mobile experience remains centered within a device frame; support/navigation panels may sit beside it if they do not change the mobile flow.
- Respect `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`.
- QR code rendering remains square and undistorted at every width.
- Fixed actions and tab bars never overlap scrollable content.

## Accessibility

- Minimum interactive target: 44 × 44 CSS pixels.
- Every icon-only control has an accessible name.
- Keyboard focus is visible on all controls.
- Dialog-like sheets manage focus when opened and restore focus when closed.
- Color is never the only indicator of success, warning, selected state, or pending sync.
- Camera, authentication, and network errors are announced through the live region.
- Reduced-motion preferences are honored.

## Data fixtures

The local prototype uses deterministic fixtures:

- signed-in attendee: Gauravi Linjara, Product Designer;
- primary connection: Maya Chen, Head of Design at Dscout;
- additional People entries: Ravi Shah and Lena Novak;
- event: DDX San Diego, September 17, 2026;
- meeting context: Table Talks at 11:42 am;
- sponsor sample: Workday;
- conversation prompt: diary studies with AI agents.

No fixture writes to Supabase. Production data integration is explicitly deferred to application implementation.

## Prototype controls

The prototype must include visible controls or a compact prototype menu for reaching every state without editing the URL or source code. It must also support the natural end-to-end transitions described above.

Required test triggers:

- valid email;
- guest-not-found email;
- correct code;
- expired code;
- valid attendee QR;
- sponsor QR;
- invalid QR;
- self scan;
- duplicate scan;
- camera denied;
- network/offline save;
- empty People state.

## Acceptance criteria

- All 20 states are implemented using the Event Lens system.
- Every state is reachable through a visible control and through its natural flow where applicable.
- The standard entry, cold-scan, standard scan, sponsor, and recovery flows work from beginning to end.
- The saved contact appears in People and opens as a revisitable detail screen.
- Notes, tags, search, agenda filters, disclosure controls, and toasts are interactive.
- Photography is limited to approved event contexts and never reduces text legibility.
- Utility and recovery screens use the warm light system rather than defaulting to black.
- Primary actions remain above the safe area at 390 × 844.
- The QR code remains large, square, and readable.
- The prototype works with keyboard navigation and reduced motion.
- The local server exposes the prototype at the documented URL.
- The previously committed hardened state coverage is retained.

## Non-goals

- Production Supabase authentication or database writes.
- Final attendee data import.
- Production camera/QR decoding.
- Apple Wallet pass generation.
- Final event-domain QR generation.
- Deployment to a public domain.

These are application-launch tasks rather than blockers for the approved interactive design prototype.
