# DDX Connect Hardened Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Produce a separate interactive DDX Connect prototype that preserves the supplied design and demonstrates the missing cold-start, recovery, sponsor, offline, and permission states.

**Architecture:** Retain the self-contained HTML/CSS/JavaScript prototype so it remains easy to review and share. Add bounded screen components and state-transition helpers inside the prototype, with Node-based structural tests and browser-based interaction verification.

**Tech Stack:** HTML5, CSS, vanilla JavaScript, Node.js built-in test runner, Chrome responsive review.

## Global Constraints

- Preserve the supplied prototype at `/Users/gauravilinjara/Downloads/ddx-connect-site_2.zip` unchanged.
- Keep the DDX palette, typography, 20px margins, four-radius scale, and central scan navigation.
- Prototype only: no Supabase, Luma, Notion, Netlify, or production secrets.
- Mobile-first at 390×844; desktop review at 1440×1000.
- Every interactive control remains at least 44px and reduced-motion fallbacks remain intact.

---

### Task 1: Establish the hardened prototype and structural test harness

**Files:**
- Create: `design/ddx-connect-hardened.html`
- Create: `tests/hardened-prototype.test.mjs`
- Create: `package.json`

**Interfaces:**
- Consumes: supplied `index.html` prototype.
- Produces: self-contained hardened prototype and `npm test` verification command.

- [ ] Write failing structural tests for the new prototype filename and approved screen identifiers.
- [ ] Run `npm test` and confirm failure because the hardened file and screens do not exist.
- [ ] Copy the supplied prototype into `design/ddx-connect-hardened.html` without modifying the source ZIP.
- [ ] Run the baseline tests and confirm only new-state assertions remain failing.

### Task 2: Correct authentication and onboarding language

**Files:**
- Modify: `design/ddx-connect-hardened.html`
- Test: `tests/hardened-prototype.test.mjs`

**Interfaces:**
- Consumes: existing `signin`, `sent`, and `onboard` screens.
- Produces: code-first entry language and single-step onboarding.

- [ ] Add failing tests for “Email me a code”, link-fallback copy, and absence of onboarding progress dots.
- [ ] Run `npm test` and confirm the copy assertions fail.
- [ ] Update sign-in and verification copy and remove the onboarding progress indicator.
- [ ] Run `npm test` and confirm authentication/onboarding assertions pass.

### Task 3: Add cold-scan and recovery states

**Files:**
- Modify: `design/ddx-connect-hardened.html`
- Test: `tests/hardened-prototype.test.mjs`

**Interfaces:**
- Produces screen IDs `qrteaser`, `connecting`, `autherror`, `networkerror`, `qrerror`, and `camdenied` plus visible controls that navigate between them.

- [ ] Add failing tests for every screen ID and its primary recovery action.
- [ ] Run `npm test` and confirm missing-state failures.
- [ ] Implement cold QR teaser, authentication return, connecting, invalid/expired code, offline retry, invalid/self QR, and camera-denied screens.
- [ ] Add a visible “Review hardened states” entry from the sign-in screen so every state is reachable.
- [ ] Run `npm test` and confirm recovery-state assertions pass.

### Task 4: Add sponsor rapid capture and mobile action hardening

**Files:**
- Modify: `design/ddx-connect-hardened.html`
- Test: `tests/hardened-prototype.test.mjs`

**Interfaces:**
- Produces screen ID `sponsor`, sticky action class `actiondock`, and sponsor count/duplicate states.

- [ ] Add failing tests for sponsor mode, Scan next, capture count, duplicate feedback, stronger muted token, and fixed-nav clearance.
- [ ] Run `npm test` and confirm sponsor/responsive assertions fail.
- [ ] Implement the sponsor capture screen and sticky action treatment.
- [ ] Strengthen secondary text contrast, make partner attribution static, rename Message to Email Maya, and add safe bottom padding.
- [ ] Run `npm test` and confirm all assertions pass.

### Task 5: Verify the complete interactive design

**Files:**
- Verify: `design/ddx-connect-hardened.html`
- Verify: `tests/hardened-prototype.test.mjs`

**Interfaces:**
- Produces screenshots and an evidence-backed review summary.

- [ ] Run `npm test` and confirm zero failures.
- [ ] Serve the prototype locally and test every new control at 390×844.
- [ ] Capture sign-in, cold-scan teaser, recovery, sponsor, and connection-result screenshots.
- [ ] Review at 1440×1000 and confirm the centered desktop presentation remains intact.
- [ ] Verify keyboard focus, reduced-motion CSS, primary-action visibility, and no browser console errors.
