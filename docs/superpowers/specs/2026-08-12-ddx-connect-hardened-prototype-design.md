# DDX Connect Hardened Prototype Design

## Goal

Preserve the supplied DDX Connect visual system and successful interaction patterns while adding the missing production-critical states needed for event-day use.

## Governing direction

The approved direction is **preserve and harden**. The black, white, and `#FFF204` palette, Archivo/Playfair typography, ticket-style badge, central scan action, five-column navigation, connection card, copy tone, spacing scale, and motion language remain intact.

This deliverable is an interactive design prototype, not the production Next.js/Supabase application. It demonstrates states and transitions without making backend calls.

## Changes from the supplied prototype

1. Change the sign-in action from magic-link-first language to code-first language. The email still explains that a link is included as fallback.
2. Remove the three-segment progress indicator from the one-field onboarding screen.
3. Add the signed-out `/c/<token>` cold-start experience: resolve, public teaser, sign-in handoff, connecting, and successful connection.
4. Add visible invalid-code, expired-code, offline/network failure, retry, invalid-QR, self-scan, already-connected, and camera-denied states.
5. Add a sponsor rapid-capture variant using the same connection model, with a sticky Scan next action, collected count, duplicate feedback, and collapsed notes.
6. Increase small secondary-text contrast while retaining hierarchy.
7. Keep important actions above the fixed tab bar and mobile safe area.
8. Rename ambiguous actions such as Message to Email Maya.
9. Keep Event and Agenda as prototype references for MVP2 without expanding their scope.

## Visual principles

- Spend visual emphasis on the QR badge and connection result.
- Keep error states direct and instructional; do not introduce red-dominant alarm styling.
- Use yellow for the next recoverable action, green only for confirmed success, and restrained amber for warnings.
- Preserve 20px screen margins, four radii, 44px minimum touch targets, and reduced-motion fallbacks.
- Avoid motion around the QR itself. Partner attribution is static on the badge screen.

## Prototype state map

- Entry: sign in → verify → onboarding → My QR
- Cold scan: teaser → verify → connecting → connected
- Scanner: camera priming → scanner → connected
- Recovery: invalid code / expired code / offline / invalid QR / self scan / camera denied
- Sponsor: rapid scanner → saved confirmation → scan next
- Connections: empty → populated → detail

## Acceptance criteria

- The original prototype remains unchanged.
- All new states are reachable from visible prototype controls.
- Code-first authentication language is consistent across entry and verification screens.
- The signed-out scan path visibly preserves the intended connection through authentication.
- Sponsor scanning can repeat without scrolling through notes.
- Primary actions remain visible at 390×844 and do not sit behind the tab bar.
- Small informational text has stronger contrast than the original `--mut2` treatment.
- Reduced-motion behavior remains present.

## Deferred launch inputs

The badge print deadline and final production domain remain unresolved. They block final QR generation, not this hardened prototype.
