# Task 7 Report: Real Camera Scanner and QR-Only Viewport

Date: 2026-08-13
Scope: Task 7 only
Parent commit: `83a8f7d` (`docs: define private UI view-model lifecycle`)

## Outcome

Replaced the scanner's decorative camera treatment and sample attendee badge with the real camera surface required by the `qr-scanner` adapter.

- The scan viewport now contains `<video data-camera-view autoplay playsinline muted>` with the accessible label `Camera view for scanning DDX QR codes`.
- The existing yellow reticle, animated scan beam, `QR scanner` label, instruction pill, and review tray remain in place.
- The scan screen no longer contains the decorative `.cam` layer, ambient blobs, sample attendee badge, portrait/photo markup, image elements, or remote image URLs.
- The camera primer continues to state that no images are saved and nothing is stored or uploaded.
- Simulated outcome controls remain only in the existing review tray. Task 8 still owns their `?review=1` gating and all live bindings.

## Scanner lifecycle contract

Task 5 had already implemented and hardened `createQrScanner` against pinned `qr-scanner` 1.4.2. Task 7 preserved that implementation rather than weakening its privacy behavior. The expanded lifecycle assertion proves package construction happens at adapter creation while package `start()` is not called until the adapter's public `start()` is invoked.

Existing focused coverage also proves that the adapter:

- passes the video element, environment-camera preference, detailed-result option, disabled package highlights, and decode-error handler to the package constructor;
- validates decoded data through `parseDdxQr`, pauses immediately after one accepted payload, and destroys the package lifecycle;
- maps malformed payloads to `INVALID_QR`, permission denial to `CAMERA_DENIED`, and forwards other start/decode failures once;
- stops current media tracks synchronously before package cleanup, retries a throwing track once, clears `video.srcObject` only after confirmed track shutdown, and leaves a persistently failing stream attached for the package's delayed cleanup retry;
- retains no blob, canvas, image, or frame data.

## TDD evidence

### RED

After adding the Task 7 package-start timing and QR-only viewport assertions, before changing the prototype:

```text
node --test tests/qr.test.mjs tests/hardened-prototype.test.mjs
tests 68
pass 67
fail 1
```

The intended static test failed because `#scan` still contained `.cam`, ambient blobs, and the sample Maya badge, and did not contain the camera video.

### GREEN

After replacing only the scanner media surface:

```text
node --test tests/qr.test.mjs tests/hardened-prototype.test.mjs
tests 68
pass 68
fail 0
```

## Verification

- Targeted Task 7 suite: 68 passed, 0 failed.
- Full `npm test`: 127 passed, 0 failed.
- `npm run build`: passed with Vite 8.2.0.
- `git diff --check`: passed with no whitespace errors.
- Browser-source secret/service-role scan over `design/` and `src/`: no matches.
- Scanner-section image scan: no `squarespace-cdn.com`, `<img>`, external CSS image URL, `portrait`, or `photo` matches.
- Existing remote event/connection imagery outside `#scan` was left unchanged because Task 7 prohibits redesigning other screens.
- Shared untracked `node_modules/` remained untouched and is not staged.

## Files

- `design/ddx-connect-hardened.html`
- `tests/qr.test.mjs`
- `tests/hardened-prototype.test.mjs`
- `.superpowers/sdd/2026-08-12-ddx-connect-supabase-live-prototype/task-7-report.md`
