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
- stops current media tracks synchronously before package cleanup, retries a throwing track once, clears `video.srcObject` only after confirmed track shutdown, and safely retains a persistently failing stream reference without entering the package's rejecting asynchronous stop path;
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

## Fix round 3/5: pinned frame quiescence and contained async teardown

This current-state section supersedes the earlier round-one and round-two cleanup sequence descriptions retained below as historical TDD evidence.

### Pinned-package findings and implementation

The pinned `qr-scanner` 1.4.2 implementation was probed directly rather than represented only by adapter fakes. Its `_scanFrame()` schedules work through `video.requestVideoFrameCallback` when available (falling back to `requestAnimationFrame`), and the scheduled callback does not re-check `_active` before calling `scanImage`. Its `destroy()` invokes an unawaited `pause(false)` and posts an unawaited worker-close message, so a rejected engine promise or a track whose `stop()` always throws can otherwise surface as an unhandled rejection.

The adapter now owns one idempotent asynchronous `releaseAsync()` promise and establishes the terminal privacy boundary before package destruction:

- wraps the video's frame callback API before constructing the package, tracks request IDs, and guards callbacks with a release generation;
- marks the adapter destroyed, cancels every tracked frame request, pauses under adapter-controlled error containment, and marks the package inactive;
- waits a macrotask quiescence barrier, cancels again, and only then destroys and severs the package lifecycle;
- attaches a rejection handler to the original engine promise synchronously, observes a continuation replacement, substitutes a settled engine promise before pinned `destroy()`, and manually closes original, replacement, and later assigned engines exactly once;
- clears and zeros every observed package canvas after the quiescence barrier, detaches decode callbacks, restores the video's original frame callback methods, and clears the adapter's scanner closure;
- reduces successful decode results immediately to a payload string and invokes application payload/error callbacks only after privacy cleanup resolves;
- keeps terminal `start()` and repeated `destroy()` calls as safe no-ops.

When both bounded immediate `track.stop()` attempts throw, complete physical camera shutdown cannot be guaranteed by JavaScript. In that case the adapter pauses the video, preserves the stream reference for observability/recovery, marks the package inactive, and avoids its asynchronous pause branch; worker, canvas, and callback cleanup still completes without an unhandled rejection.

### Actual pinned regressions

The test harness subclasses the installed `qr-scanner` export and supplies controlled DOM, video-frame callback, `MediaStream`, worker, canvas, and static engine/scan probes. It proves:

- a real package `_onPlay()` scheduled frame is canceled and generation-guarded when public destroy wins the race, so `scanImage` is never reached and no canvas frame remains;
- a rejected real `_qrEnginePromise` is contained through package destruction with zero `unhandledRejection` events;
- a persistently throwing real media track receives exactly two immediate attempts, remains attached, and causes no immediate or delayed unhandled package rejection.

### Static CSS boundary

The scanner media assertion now derives all class and id tokens from the actual `#scan` markup and collects every stylesheet rule whose selector contains an exact derived token, `#scan`/`.scan-stage` ancestry, the camera data attribute, or an actual `video` type selector. A mutation adding a new `.camera-feed` descendant plus a remote background is rejected automatically. A separate mutation proves `.video-card` outside the scanner is not mistaken for the `video` type selector.

### Fix-round TDD evidence

The first focused RED produced three intended failures against the actual pinned class: post-destroy scheduled scanning, rejected-engine cleanup, and the persistent-track asynchronous rejection. After asynchronous quiescence and contained teardown, all three actual pinned probes passed.

The static mutation RED then failed both new cases: the hard-coded selector list missed `.camera-feed`, and the broad `video` expression incorrectly included `.video-card`. Token-derived exact selector matching passed both focused mutations.

### Fix-round verification

- Targeted QR/static suite: 83 passed, 0 failed.
- Full `npm test`: 142 passed, 0 failed.
- `npm run build`: passed with Vite 8.2.0.
- `git diff --check`: passed with no whitespace errors.
- Browser-source secret/service-role scan over `design/` and `src/`: no matches.
- Scanner-section media scan: exactly one video and zero remote URLs, CSS image references, data/base64 images, image/source elements, source/poster attributes, or portrait/photo/demo markers.
- Dynamic full-stylesheet media mutation tests passed for both newly derived scan classes and the unrelated `.video-card` boundary.
- Shared untracked `node_modules/` remained untouched and is not staged.

## Files

- `design/ddx-connect-hardened.html`
- `src/qr.js`
- `tests/qr.test.mjs`
- `tests/hardened-prototype.test.mjs`
- `.superpowers/sdd/2026-08-12-ddx-connect-supabase-live-prototype/task-7-report.md`

## Fix round 1/5: package frame disposal and hardened QR-only boundary

### Review verification and implementation

The review finding was verified against pinned `qr-scanner` 1.4.2 source and types. The package constructs and reuses an internal `$canvas` for decoded video frames. Its `destroy()` removes listeners, stops the scanner, and posts `close` to `_qrEnginePromise`, but it does not erase or detach the canvas, worker promise, or decode callbacks.

Every adapter release path now performs cleanup in this order:

1. synchronously stop current video tracks with the existing bounded immediate retry;
2. invoke package `destroy()` so its worker close and delayed stream cleanup are scheduled;
3. best-effort clear the package canvas over its actual width and height, then zero both dimensions to discard its backing store;
4. null the package canvas, worker-promise, and decode-callback fields accessible at runtime;
5. null the adapter closure's package-scanner reference.

The decoded package result is reduced immediately to the payload string and the callback's result parameter is cleared before validation or application callbacks. Valid, invalid, decoder-error, start-error, and public-destroy paths all use the same release boundary. Repeated `destroy()` and `start()` calls after a terminal release are explicit no-ops and cannot reconstruct or call the released package scanner.

The package `$video` reference is intentionally not severed. Pinned `destroy()` calls `pause(false)`, whose 300 ms cleanup closure reads `$video`; when a media track throws on both immediate stop attempts, leaving the original stream on `video.srcObject` and leaving `$video` intact allows that package cleanup to retry. The existing persistent-failure regression continues to enforce this privacy fallback.

The static QR-only test now parses video attributes independent of source order, requires exactly one opening and closing video tag, and checks `data-camera-view`, `autoplay`, `playsinline`, `muted`, and the exact accessible label individually. Scanner markup and the isolated scanner CSS block are scanned together for remote/protocol-relative URLs, CSS `url(...)`, image data/base64, image/source elements and attributes, portrait/photo/image markers, demo QR data, and camera/sample/scan-badge class variants. The stage is scoped as `.scan-stage`; the reticle, instruction pill, QR label, and review tray remain unchanged.

### Fix-round TDD evidence

The targeted RED produced six intended failures:

```text
node --test tests/qr.test.mjs tests/hardened-prototype.test.mjs
tests 73
pass 67
fail 6
```

Five failures showed no package-canvas clearing on valid, invalid, decoder-error, start-error, or public-destroy release. The static failure showed the scan surface was not yet isolated under `.scan-stage`. After the shared release cleanup and CSS/markup scoping, the targeted suite passed 73/73.

### Fix-round verification

- Targeted Task 7/static suite: 73 passed, 0 failed.
- Full `npm test`: 132 passed, 0 failed.
- `npm run build`: passed with Vite 8.2.0.
- `git diff --check`: passed with no whitespace errors.
- Browser-source secret/service-role scan over `design/` and `src/`: no matches.
- Independent scanner markup/CSS media scan: exactly one video and zero forbidden media hits.
- Shared untracked `node_modules/` remained untouched and is not staged.

## Fix round 2/5: continuation-safe engine disposal and mutation-proof media checks

### Pinned continuation behavior

The pinned `qr-scanner` 1.4.2 source was re-read before changing cleanup. Its active `_scanFrame()` catches a decode error, calls `onDecodeError`, then resumes by awaiting the instance's `_qrEnginePromise`; when the BarcodeDetector fallback is disabled it can replace that property with a newly created engine. A successful scan that was already in flight can likewise resume after public `destroy()` and create an engine before its now-detached decode callback is reached.

The round-one synchronous `_qrEnginePromise = null` changed that continuation and could trigger a replacement worker that the adapter never observed. Cleanup now:

- captures the original engine promise before package `destroy()`;
- clears canvas pixels/backing storage and detaches package callbacks immediately, but leaves `_qrEnginePromise` unchanged while the package callback returns;
- observes and closes the original engine and engines visible over two bounded macrotask turns, handling resolved, pending, rejected, and nonstandard thenables without creating cleanup rejection leaks;
- closes workers with `terminate()` when available, with safe `close()`/`postMessage({ type: 'close' })` fallbacks;
- replaces the engine slot after the bounded turns with a null-reading, close-on-assignment accessor, so a longer-running in-flight continuation cannot retain a late replacement worker;
- clears the adapter scanner closure immediately and clears the bounded observer's local scanner reference after the second pass. The close-on-assignment accessor is a self-owned property and does not root the package instance.

Package `$video` and the original `video.srcObject` still remain available to pinned delayed stream cleanup only when both immediate track-stop attempts throw. Terminal `start()`/`destroy()` calls remain no-ops and cannot construct another package scanner.

### Static boundary hardening

- Video attributes are parsed case-insensitively and duplicate names are rejected before values are accepted. Mutation coverage includes a wrong-first duplicate `aria-label` and a duplicated boolean `autoplay`.
- The exact `.scan-stage` slice rejects every class token containing `badge` and all SVG markup, preventing decorative/sample badge reintroduction while leaving instruction and label text intact.
- The complete stylesheet is parsed into rules. Every selector targeting `#scan`, `.scan-stage`, scanner video/data attributes, reticle, beam, instruction label, or review tray is collected regardless of comment-block location; the combined rules and scanner markup are then scanned for remote/protocol-relative sources, `url(...)`, image-set/image markers, data/base64 images, image/source elements, and source/poster attributes.
- A mutation that injects a remote background rule immediately before `</style>`, outside the isolated scanner comment block, now fails.

### Fix-round TDD evidence

The first targeted RED produced ten intended failures:

```text
node --test tests/qr.test.mjs tests/hardened-prototype.test.mjs
tests 78
pass 68
fail 10
```

Five existing release cases showed synchronous engine nulling, two package-continuation cases showed original/replacement engines left open, and three static mutations bypassed duplicate-attribute, stage badge/SVG, and out-of-block CSS checks.

After the bounded observer initially passed 78/78, a stricter in-flight RED delayed successful scan completion until after both observer turns. The focused test failed 0/1 because that late replacement remained open. Installing the detached close-on-assignment engine slot passed the focused test 1/1 and restored the targeted suite to 78/78.

### Fix-round verification

- Targeted Task 7/static suite: 78 passed, 0 failed.
- Full `npm test`: 137 passed, 0 failed.
- `npm run build`: passed with Vite 8.2.0.
- `git diff --check`: passed with no whitespace errors.
- Browser-source secret/service-role scan over `design/` and `src/`: no matches.
- Independent full-stylesheet scanner media scan: exactly one video, 22 relevant CSS rules, and zero forbidden media hits.
- Shared untracked `node_modules/` remained untouched and is not staged.

## Fix round 4/5: guarded package boundary and non-blocking terminal cleanup

This current-state section supersedes the cleanup sequencing described in the earlier fix rounds. Direct probes against installed `qr-scanner` 1.4.2 showed two remaining races: a scheduled `_scanFrame()` that had already entered its scan-rate delay could reach the static `scanImage()` after terminal teardown, and awaiting an unresolved engine promise could indefinitely postpone frame erasure and consumer notification.

### Adapter/package boundary redesign

The scanner adapter now installs a module-level, once-per-scanner-class wrapper around static `scanImage()`. Each source video is registered in a weak boundary record. The wrapper checks terminal state immediately before delegating to the pinned package, which is the last safe point before the package can allocate/draw a canvas or use an engine.

- Queued video-frame callbacks are still ID-tracked, canceled, and generation-guarded.
- A frame already inside the pinned scan-rate delay reaches the guarded static boundary and receives a private, internally contained terminal sentinel before the original `scanImage()` runs.
- Delegated calls record their supplied canvas and engine promise. Terminal cleanup zeros those canvases immediately and again when the scan settles; resolved, pending, replacement, and later assigned engines are observed and closed without awaiting them.
- Retired package canvases remain tombstoned per video. Reusing the same video for a new scanner permits the new canvas while permanently rejecting late calls carrying a retired canvas or no canvas.
- Terminal release stores its single cleanup promise and marks the static boundary terminal synchronously, cancels callbacks, severs the adapter scanner reference, performs the bounded two-attempt track stop, pauses the video, and manually detaches the pinned package's video/document/window listeners and callback fields.
- The adapter does not call pinned `destroy()` or `pause()` during terminal cleanup. This avoids their ignored asynchronous rejection paths for rejected engines and persistently throwing tracks while still setting the package destroyed/inactive/paused flags and closing all observable resources.
- Canvas erasure, frame-API restoration, scanner-reference severing, and consumer notification never await engine settlement. A never-settling engine therefore cannot retain a package frame or block terminal UI state.
- Constructor execution temporarily tracks listener registrations. If pinned engine creation throws synchronously after the constructor registers listeners, those registrations, video frame methods, and boundary registration are rolled back before the original constructor error is rethrown.
- Payload and error consumers are invoked from internally caught notification promises. A throwing consumer cannot reject `start()` or produce an unhandled rejection even when `start()` itself is fire-and-forget.

When a media track throws on both immediate stop attempts, browser-level physical shutdown still cannot be guaranteed. The stream remains attached for observability, the video is paused, the package is inactive, and package asynchronous cleanup is deliberately not entered. The actual pinned delayed-rejection probe remains clean.

### Actual pinned regression coverage

Controlled probes subclass the installed package while preserving its real constructor, `_onPlay()`, `_scanFrame()`, and teardown-sensitive fields. Coverage now proves:

- queued frame cancellation before entry;
- an already-entered delayed frame cannot reach original static scanning;
- an already-delegated scan has its package canvas cleared synchronously and again at settlement, and its worker closes once;
- a never-settling pinned engine does not delay canvas clearing, callback detachment, video API restoration, notification, or terminal `start()` behavior;
- rejected pinned engines and persistently throwing tracks emit zero `unhandledRejection` events;
- a pinned constructor whose engine factory throws rolls back all registered video, document, and window listeners plus video wrappers;
- reused video elements reject late retired-canvas calls without blocking the current scanner;
- throwing error consumers remain contained when public `start()` is not awaited.

### Static media boundary

Within `.scan-stage`, the static assertion now rejects `badge` case-insensitively in every class value, id value, data-attribute name, and data-attribute value, in addition to rejecting SVG decoration. Scanner-targeting CSS rules are still derived from exact live markup tokens. Every `var(--name)` used by those rules is now resolved recursively against all custom-property definitions in the complete stylesheet, and the collected dependency values are scanned for remote/protocol-relative URLs, `url()`, `image-set`, data/base64 images, and image markers. A two-level custom-property mutation containing a remote `image-set(url(...))` fails as intended.

### Fix-round TDD evidence

The first focused RED produced seven intended failures:

```text
tests 7
pass 0
fail 7
```

They demonstrated the already-entered static race, delayed erasure for a delegated scan, cleanup blocked by a never-settling engine, incomplete constructor rollback, an escaping consumer callback, unrecognized badge attributes, and unresolved nested CSS media variables. After the boundary redesign all seven passed. A subsequent actual pinned constructor test failed because 1.4.2 had registered two video listeners plus document/window listeners before its engine factory threw; listener-transaction rollback made that probe pass.

### Fix-round verification

- Targeted Task 7/static suite: 92 passed, 0 failed.
- Actual pinned/privacy focused probes: 9 passed, 0 failed.
- Full `npm test`: 151 passed, 0 failed.
- `npm run build`: passed with Vite 8.2.0.
- `git diff --check`: passed with no whitespace errors.
- Browser-source secret/service-role scan over `design/` and `src/`: no matches.
- Scanner markup scan: exactly one video and zero remote URLs, CSS media functions, data/base64 images, image/source elements, source/poster attributes, portrait/photo markers, or demo QR data.
- Dynamic scanner CSS/media suite, including recursive custom-property indirection, passed 5/5.
- Shared untracked `node_modules/` remained untouched and is not staged.

## Fix round 5/5: single-worker ownership and reversible package boundary

This final current-state section supersedes the package-engine and static-boundary details in the earlier fix-round narratives, which remain above as historical TDD evidence.

### Pinned engine architecture

The adapter now forces the installed `qr-scanner` 1.4.2 class to disable its native `BarcodeDetector` path before construction. The pinned constructor therefore creates one worker-engine promise immediately. The adapter captures and observes that exact promise in the same synchronous turn as construction, before it can reject unhandled, and the static `scanImage()` guard injects that promise into every package scan. A missing engine is rejected at the guard instead of allowing the package to allocate a local fallback engine.

An actual pinned-class probe supplies browser-native `BarcodeDetector` support and the real pinned `createQrEngine()` path. It proves that native detection is never constructed, exactly one worker is created, every decode is sent to the tracked worker, and terminal release terminates that worker. A separate pending-promise rejection probe proves that engine initialization failure triggers contained terminal cleanup and produces zero `unhandledRejection` events.

### Ownership, retention, and patch hygiene

- A module-level weak owner map permits one scanner adapter per video. A concurrent second adapter fails synchronously with `TypeError('Camera view already has a scanner')` without changing the first adapter. Ownership is released only when cleanup completes, after which the video can be reused.
- The once-per-class static scan guard now has a reference count. Multiple videos share the wrapper; releasing one leaves the other protected, and releasing the final owner restores the exact original static method. Constructor rollback restores the same identity.
- Boundary canvases and engines are deduplicated with weak sets and retained only through weak references where settlement cleanup requires observation. Terminal cleanup clears all strong canvas, engine, scan, callback, and registration collections, severs the scanner and boundary references, and does not strongly retain a never-settling engine promise.
- Raw global `requestAnimationFrame` calls made during pinned construction are captured transactionally. Constructor failure and every terminal path cancel outstanding IDs, while the original global methods are restored in `finally`-equivalent cleanup.
- Constructor failure also releases video ownership, restores video frame methods, rolls back listeners, and restores the static scan method. Consumer callback exceptions remain contained.

### Static media boundary

The `.scan-stage` assertion now rejects `badge` case-insensitively in every attribute name and every attribute value. Scanner CSS is decoded through bounded repeated CSS escape resolution before selectors, declarations, and recursively referenced custom-property values are inspected. Mutations using escaped `.scan-stage`, `url`, and `https:` spellings are rejected, as are badge markers hidden in accessibility, title, or custom attributes.

### Final-round TDD evidence

The first focused RED ran eight new ownership, worker, rAF, patch-restoration, badge-attribute, and escaped-CSS tests; all eight failed against the round-four implementation. A separate actual engine-initialization rejection RED failed 0/1 because the rejection was unhandled. After the single-worker boundary redesign, one intermediate GREEN attempt passed seven of nine QR-focused cases and exposed an inconsistent no-op registration interface; normalizing registrations to the same idempotent `release()` contract produced the final green suite.

### Final verification

- Targeted QR/static suite: 101 passed, 0 failed.
- Full `npm test`: 160 passed, 0 failed.
- `npm run build`: passed with Vite 8.2.0.
- `node --check src/qr.js`: passed.
- `git diff --check`: passed with no whitespace errors.
- Browser-source secret/service-role scan over `design/` and `src/`: no matches.
- Scanner-section media scan: exactly one video and zero remote/protocol-relative URLs, CSS media functions, data/base64 images, image/source/canvas elements, source/poster attributes, or portrait/photo/demo markers.
- Dynamic scanner markup/CSS mutation coverage includes arbitrary badge attributes, escaped selector/media syntax, recursive custom-property dependencies, duplicate video attributes, and classes introduced outside the isolated scanner block.
- Shared untracked `node_modules/` remained untouched and is not staged.
