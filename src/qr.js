import QrScanner from 'qr-scanner';
import QRCode from 'qrcode';

const DDX_QR_PATTERN = /^ddx:\/\/connect\/v1\/([A-Za-z0-9_-]{32,128})$/;
const STORAGE_KEY = 'ddx.pendingScans.v1';
const TERMINAL_STATUSES = new Set(['connected', 'duplicate', 'self', 'invalid']);
const TERMINAL_SCAN = Object.freeze({ code: 'DDX_SCANNER_TERMINATED' });
const scannerClassBoundaries = new WeakMap();
const scannerVideoOwners = new WeakMap();

function weakReference(value) {
  return typeof WeakRef === 'function' ? new WeakRef(value) : { deref: () => value };
}

function weakSetHas(set, value) {
  return value && (typeof value === 'object' || typeof value === 'function') && set.has(value);
}

function weakSetAdd(set, value) {
  if (value && (typeof value === 'object' || typeof value === 'function')) set.add(value);
}

function eraseCanvas(canvas) {
  if (!canvas) return;
  let width = 0;
  let height = 0;
  try {
    width = Number.isFinite(canvas.width) ? canvas.width : 0;
    height = Number.isFinite(canvas.height) ? canvas.height : 0;
  } catch {
    // Zeroing below can still discard an inaccessible backing store.
  }
  try { canvas.getContext?.('2d')?.clearRect?.(0, 0, width, height); } catch {}
  try { canvas.width = 0; } catch {}
  try { canvas.height = 0; } catch {}
}

function closeQrEngine(engine, state) {
  if (!engine || weakSetHas(state.closedEngines, engine)) return;
  weakSetAdd(state.closedEngines, engine);
  try {
    if (typeof engine.terminate === 'function') engine.terminate();
    else if (typeof engine.close === 'function') engine.close();
    else if (typeof engine.postMessage === 'function') engine.postMessage({ type: 'close' });
  } catch {
    // The scanner is already inert; engine disposal remains best effort.
  }
}

function observeQrEngine(enginePromise, state) {
  if (!enginePromise || weakSetHas(state.observedEngines, enginePromise)) return;
  weakSetAdd(state.observedEngines, enginePromise);
  try {
    void Promise.resolve(enginePromise).then(
      (engine) => {
        if (engine && !state.terminal) state.resolvedEngineRefs.add(weakReference(engine));
        if (state.terminal) closeQrEngine(engine, state);
      },
      (error) => {
        if (!state.terminal) state.onEngineError?.(error);
      },
    );
  } catch {
    // A hostile thenable cannot block or reject terminal cleanup.
  }
}

function terminalScanRejection() {
  const rejection = Promise.reject(TERMINAL_SCAN);
  rejection.catch(() => {});
  return rejection;
}

function trackBoundaryCanvas(state, canvas) {
  if (!canvas || weakSetHas(state.canvases, canvas)) return;
  weakSetAdd(state.canvases, canvas);
  state.canvasRefs.add(weakReference(canvas));
}

function registerScannerBoundary(Scanner, video, sharedState) {
  const state = sharedState ?? {
    terminal: false,
    canvasRefs: new Set(),
    canvases: new WeakSet(),
    scans: new Set(),
    observedEngines: new WeakSet(),
    resolvedEngineRefs: new Set(),
    closedEngines: new WeakSet(),
    retireCallbacks: new Set(),
    knownEnginePromise: null,
    onEngineError: null,
  };
  if (!Scanner || (typeof Scanner !== 'function' && typeof Scanner !== 'object')) {
    return { state, release() {} };
  }

  let boundary = scannerClassBoundaries.get(Scanner);
  if (!boundary || Scanner.scanImage !== boundary.wrapper) {
    const originalScanImage = Scanner.scanImage;
    if (typeof originalScanImage !== 'function') return { state, release() {} };
    boundary = { originalScanImage, refCount: 0, videos: new WeakMap(), wrapper: null };
    boundary.wrapper = function guardedScanImage(source, ...args) {
      const options = args[0];
      const usesOptions = options && typeof options === 'object' && (
        'scanRegion' in options || 'qrEngine' in options || 'canvas' in options
        || 'disallowCanvasResizing' in options || 'alsoTryWithoutScanRegion' in options
        || 'returnDetailedScanResult' in options
      );
      const canvas = usesOptions ? options.canvas : args[2];
      const videoRecord = boundary.videos.get(source);
      if (!videoRecord) return originalScanImage.call(this, source, ...args);
      if (
        (canvas && videoRecord.retiredCanvases.has(canvas))
        || (!canvas && videoRecord.rejectCanvasless)
      ) return terminalScanRejection();
      const videoState = videoRecord.activeState;
      if (!videoState) return originalScanImage.call(this, source, ...args);
      if (videoState.terminal) return terminalScanRejection();
      const enginePromise = videoState.knownEnginePromise;
      if (!enginePromise) return terminalScanRejection();

      if (usesOptions) args[0] = { ...options, qrEngine: enginePromise };
      else args[1] = enginePromise;

      trackBoundaryCanvas(videoState, canvas);
      observeQrEngine(enginePromise, videoState);

      let scanPromise;
      try {
        scanPromise = Promise.resolve(originalScanImage.call(this, source, ...args));
      } catch (error) {
        if (videoState.terminal) eraseCanvas(canvas);
        throw error;
      }
      const scan = { canvasRef: canvas ? weakReference(canvas) : null };
      videoState.scans.add(scan);
      const settle = () => {
        videoState.scans.delete(scan);
        if (!videoState.terminal) return;
        eraseCanvas(scan.canvasRef?.deref());
      };
      scanPromise.then(settle, settle);
      return scanPromise;
    };
    try {
      Scanner.scanImage = boundary.wrapper;
      scannerClassBoundaries.set(Scanner, boundary);
    } catch {
      return { state, release() {} };
    }
  }
  let videoRecord = boundary.videos.get(video);
  if (!videoRecord) {
    videoRecord = { activeState: null, rejectCanvasless: false, retiredCanvases: new WeakSet() };
    boundary.videos.set(video, videoRecord);
  }
  videoRecord.activeState = state;
  boundary.refCount += 1;
  const retire = () => {
    for (const canvasRef of state.canvasRefs) {
      const canvas = canvasRef.deref();
      if (canvas) videoRecord.retiredCanvases.add(canvas);
    }
    videoRecord.rejectCanvasless = true;
    if (videoRecord.activeState === state) videoRecord.activeState = null;
  };
  state.retireCallbacks.add(retire);
  let released = false;
  return {
    state,
    release() {
      if (released) return;
      released = true;
      state.retireCallbacks.delete(retire);
      if (videoRecord.activeState === state) videoRecord.activeState = null;
      boundary.refCount -= 1;
      if (boundary.refCount === 0) {
        try {
          if (Scanner.scanImage === boundary.wrapper) Scanner.scanImage = boundary.originalScanImage;
        } catch {}
        scannerClassBoundaries.delete(Scanner);
      }
    },
  };
}

function terminateScannerBoundary(state) {
  state.terminal = true;
  for (const retire of state.retireCallbacks) retire();
  for (const canvasRef of state.canvasRefs) eraseCanvas(canvasRef.deref());
  for (const engineRef of state.resolvedEngineRefs) closeQrEngine(engineRef.deref(), state);
  for (const scan of state.scans) {
    eraseCanvas(scan.canvasRef?.deref());
  }
  state.knownEnginePromise = null;
  state.onEngineError = null;
  state.canvasRefs.clear();
  state.resolvedEngineRefs.clear();
  state.scans.clear();
  state.retireCallbacks.clear();
}

function constructWithListenerRollback(targets, construct) {
  const registrations = [];
  const restorers = [];
  const frameRequests = new Set();
  const originalRequestAnimationFrame = globalThis.requestAnimationFrame;
  const originalCancelAnimationFrame = globalThis.cancelAnimationFrame;
  for (const target of targets) {
    if (!target || typeof target.addEventListener !== 'function') continue;
    const hadOwnAdd = Object.prototype.hasOwnProperty.call(target, 'addEventListener');
    const originalAdd = target.addEventListener;
    try {
      target.addEventListener = function trackedAddEventListener(type, listener, options) {
        const result = originalAdd.call(this, type, listener, options);
        registrations.push({ target: this, type, listener, options });
        return result;
      };
      restorers.push(() => {
        try {
          if (hadOwnAdd) target.addEventListener = originalAdd;
          else delete target.addEventListener;
        } catch {}
      });
    } catch {
      // Listener tracking is best effort for non-writable host objects.
    }
  }

  if (typeof originalRequestAnimationFrame === 'function') {
    try {
      globalThis.requestAnimationFrame = (callback) => {
        let requestId;
        requestId = originalRequestAnimationFrame((...args) => {
          frameRequests.delete(requestId);
          return callback(...args);
        });
        frameRequests.add(requestId);
        return requestId;
      };
      restorers.push(() => {
        try { globalThis.requestAnimationFrame = originalRequestAnimationFrame; } catch {}
      });
    } catch {
      // Non-writable globals cannot be transactionally observed.
    }
  }

  const cancelFrames = () => {
    for (const requestId of frameRequests) {
      try { originalCancelAnimationFrame?.(requestId); } catch {}
    }
    frameRequests.clear();
  };

  try {
    const value = construct();
    for (const restore of restorers.reverse()) restore();
    return { cancelFrames, value };
  } catch (error) {
    for (const restore of restorers.reverse()) restore();
    cancelFrames();
    for (const registration of registrations.reverse()) {
      try {
        registration.target.removeEventListener?.(
          registration.type,
          registration.listener,
          registration.options,
        );
      } catch {}
    }
    throw error;
  }
}

export function parseDdxQr(payload) {
  if (typeof payload !== 'string') return null;
  const match = payload.match(DDX_QR_PATTERN);
  return match ? { version: 1, token: match[1] } : null;
}

export async function renderBadgeQr(element, payload, qrCode = QRCode) {
  if (!parseDdxQr(payload)) throw new TypeError('Invalid DDX QR payload');
  return qrCode.toCanvas(element, payload, {
    errorCorrectionLevel: 'M',
    margin: 2,
  });
}

export function createQrScanner(video, onPayload, onError, Scanner = QrScanner) {
  if (scannerVideoOwners.has(video)) throw new TypeError('Camera view already has a scanner');
  const ownershipToken = {};
  scannerVideoOwners.set(video, ownershipToken);
  let terminal = false;
  let destroyed = false;
  let scanner;
  let cleanupPromise;
  let scannerBoundaryState;
  let scannerBoundaryRegistrations = [];
  let cancelConstructorFrames = () => {};
  const activeFrameCallbacks = new Set();

  const hadOwnRequestFrame = Object.prototype.hasOwnProperty.call(video, 'requestVideoFrameCallback');
  const hadOwnCancelFrame = Object.prototype.hasOwnProperty.call(video, 'cancelVideoFrameCallback');
  const originalRequestFrame = video.requestVideoFrameCallback;
  const originalCancelFrame = video.cancelVideoFrameCallback;
  const pendingFrameRequests = new Set();
  let frameGeneration = 0;

  const requestFrame = typeof originalRequestFrame === 'function'
    ? (callback) => originalRequestFrame.call(video, callback)
    : typeof globalThis.requestAnimationFrame === 'function'
      ? (callback) => globalThis.requestAnimationFrame(callback)
      : (callback) => setTimeout(callback, 0);
  const cancelFrame = typeof originalCancelFrame === 'function'
    ? (id) => originalCancelFrame.call(video, id)
    : typeof globalThis.cancelAnimationFrame === 'function'
      ? (id) => globalThis.cancelAnimationFrame(id)
      : (id) => clearTimeout(id);

  video.requestVideoFrameCallback = (callback) => {
    const generation = frameGeneration;
    let requestId;
    requestId = requestFrame((...args) => {
      pendingFrameRequests.delete(requestId);
      if (destroyed || terminal || generation !== frameGeneration) return;
      let callbackPromise;
      try {
        callbackPromise = Promise.resolve(callback(...args));
      } catch (error) {
        callbackPromise = Promise.reject(error);
      }
      activeFrameCallbacks.add(callbackPromise);
      callbackPromise.then(
        () => activeFrameCallbacks.delete(callbackPromise),
        () => activeFrameCallbacks.delete(callbackPromise),
      );
      return callbackPromise;
    });
    pendingFrameRequests.add(requestId);
    return requestId;
  };
  video.cancelVideoFrameCallback = (requestId) => {
    pendingFrameRequests.delete(requestId);
    cancelFrame(requestId);
  };

  function cancelPendingFrames() {
    frameGeneration += 1;
    for (const requestId of pendingFrameRequests) {
      try { cancelFrame(requestId); } catch {}
    }
    pendingFrameRequests.clear();
  }

  function restoreVideoFrameApi() {
    try {
      if (hadOwnRequestFrame) video.requestVideoFrameCallback = originalRequestFrame;
      else delete video.requestVideoFrameCallback;
    } catch {}
    try {
      if (hadOwnCancelFrame) video.cancelVideoFrameCallback = originalCancelFrame;
      else delete video.cancelVideoFrameCallback;
    } catch {}
  }

  function discardPackageFrame(packageScanner) {
    let canvas;
    try {
      canvas = packageScanner?.$canvas;
    } catch {
      canvas = null;
    }

    eraseCanvas(canvas);

    for (const property of ['$canvas', '_onDecode', '_legacyOnDecode', '_onDecodeError']) {
      try { packageScanner[property] = null; } catch {}
    }
  }

  function readPackageEngine(packageScanner) {
    try {
      return packageScanner?._qrEnginePromise;
    } catch {
      return null;
    }
  }

  function installLateEngineTrap(packageScanner, state) {
    let descriptor;
    try { descriptor = Object.getOwnPropertyDescriptor(packageScanner, '_qrEnginePromise'); } catch {}
    try {
      Object.defineProperty(packageScanner, '_qrEnginePromise', {
        configurable: true,
        enumerable: descriptor?.enumerable ?? true,
        get() { return null; },
        set(enginePromise) { observeQrEngine(enginePromise, state); },
      });
    } catch {
      try { packageScanner._qrEnginePromise = null; } catch {}
    }
  }

  function detachPackageLifecycle(packageScanner) {
    if (!packageScanner) return;
    try { packageScanner.$video?.removeEventListener?.('loadedmetadata', packageScanner._onLoadedMetaData); } catch {}
    try { packageScanner.$video?.removeEventListener?.('play', packageScanner._onPlay); } catch {}
    try { globalThis.document?.removeEventListener?.('visibilitychange', packageScanner._onVisibilityChange); } catch {}
    try { globalThis.window?.removeEventListener?.('resize', packageScanner._updateOverlay); } catch {}
    try { clearTimeout(packageScanner._codeOutlineHighlightRemovalTimeout); } catch {}
    try { packageScanner.$overlay?.remove?.(); } catch {}
    try { packageScanner.$codeOutlineHighlight?.remove?.(); } catch {}
    try { packageScanner._active = false; } catch {}
    try { packageScanner._paused = true; } catch {}
    try { packageScanner._destroyed = true; } catch {}
    try { packageScanner._flashOn = false; } catch {}
  }

  function stopCurrentVideoTracks() {
    const stream = video.srcObject;
    if (!stream) return true;
    let tracks;
    try {
      tracks = typeof stream.getTracks === 'function' ? stream.getTracks() : [];
      if (!Array.isArray(tracks)) return false;
    } catch {
      return false;
    }

    let allStopped = true;
    for (const track of tracks) {
      let stopped = false;
      for (let attempt = 0; attempt < 2 && !stopped; attempt += 1) {
        try {
          track.stop();
          stopped = true;
        } catch {
          // Retry once immediately, then retain the stream for observability and recovery.
        }
      }
      if (!stopped) allStopped = false;
    }

    if (allStopped && video.srcObject === stream) {
      video.srcObject = null;
    }
    return allStopped;
  }

  function releaseAsync() {
    if (cleanupPromise) return cleanupPromise;
    let resolveCleanup;
    cleanupPromise = new Promise((resolve) => { resolveCleanup = resolve; });
    destroyed = true;
    const shouldWaitForEnteredFrame = scannerBoundaryState?.scans.size === 0;
    const enteredFrames = shouldWaitForEnteredFrame ? [...activeFrameCallbacks] : [];
    if (scannerBoundaryState) terminateScannerBoundary(scannerBoundaryState);
    cancelPendingFrames();
    cancelConstructorFrames();
    const packageScanner = scanner;
    scanner = null;
    const originalEnginePromise = readPackageEngine(packageScanner);
    if (scannerBoundaryState) {
      try {
        trackBoundaryCanvas(scannerBoundaryState, packageScanner?.$canvas);
      } catch {}
      observeQrEngine(originalEnginePromise, scannerBoundaryState);
      terminateScannerBoundary(scannerBoundaryState);
    }
    stopCurrentVideoTracks();
    try { video.pause?.(); } catch {}
    detachPackageLifecycle(packageScanner);
    if (packageScanner && scannerBoundaryState) installLateEngineTrap(packageScanner, scannerBoundaryState);
    discardPackageFrame(packageScanner);
    restoreVideoFrameApi();
    void (async () => {
      if (enteredFrames.length) await Promise.allSettled(enteredFrames);
      for (const registration of scannerBoundaryRegistrations) registration.release();
      scannerBoundaryRegistrations = [];
      scannerBoundaryState = null;
      activeFrameCallbacks.clear();
      if (scannerVideoOwners.get(video) === ownershipToken) scannerVideoOwners.delete(video);
      resolveCleanup();
    })();
    return cleanupPromise;
  }

  function finishWithError(error) {
    if (terminal || destroyed) return cleanupPromise;
    terminal = true;
    const notification = releaseAsync().then(() => {
      try { onError(error); } catch {}
    });
    notification.catch(() => {});
    return notification;
  }

  const scannerClasses = [Scanner];
  if (Scanner !== QrScanner && Scanner?.prototype instanceof QrScanner) scannerClasses.push(QrScanner);
  for (const ScannerClass of scannerClasses) {
    try { ScannerClass._disableBarcodeDetector = true; } catch {}
  }
  for (const ScannerClass of scannerClasses) {
    const registration = registerScannerBoundary(ScannerClass, video, scannerBoundaryState);
    scannerBoundaryState = registration.state;
    scannerBoundaryRegistrations.push(registration);
  }
  try {
    const construction = constructWithListenerRollback(
      [video, globalThis.document, globalThis.window],
      () => new Scanner(video, (result) => {
        if (destroyed || terminal) return;
        const payload = typeof result === 'string' ? result : result?.data;
        result = null;
        if (!parseDdxQr(payload)) {
          finishWithError({ code: 'INVALID_QR' });
          return;
        }
        terminal = true;
        const notification = releaseAsync().then(() => {
          try { onPayload(payload); } catch {}
        });
        notification.catch(() => {});
      }, {
        onDecodeError(error) {
          if (error === TERMINAL_SCAN || error === Scanner.NO_QR_CODE_FOUND || error === QrScanner.NO_QR_CODE_FOUND) return;
          finishWithError(error);
        },
        preferredCamera: 'environment',
        returnDetailedScanResult: true,
        highlightScanRegion: false,
        highlightCodeOutline: false,
      }),
    );
    scanner = construction.value;
    cancelConstructorFrames = construction.cancelFrames;
    const knownEnginePromise = readPackageEngine(scanner);
    scannerBoundaryState.knownEnginePromise = knownEnginePromise;
    scannerBoundaryState.onEngineError = (error) => { finishWithError(error); };
    observeQrEngine(knownEnginePromise, scannerBoundaryState);
  } catch (error) {
    for (const registration of scannerBoundaryRegistrations) registration.release();
    scannerBoundaryRegistrations = [];
    scannerBoundaryState = null;
    restoreVideoFrameApi();
    if (scannerVideoOwners.get(video) === ownershipToken) scannerVideoOwners.delete(video);
    throw error;
  }

  return {
    async start() {
      if (destroyed || terminal) return;
      try {
        await scanner?.start();
      } catch (error) {
        if (error?.name === 'NotAllowedError') await finishWithError({ code: 'CAMERA_DENIED' });
        else await finishWithError(error);
      }
    },

    destroy() {
      terminal = true;
      void releaseAsync();
    },
  };
}

function isSafeQueueEntry(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value).sort();
  return keys.length === 3 && keys[0] === 'eventId' && keys[1] === 'payload' && keys[2] === 'queuedAt'
    && typeof value.payload === 'string'
    && parseDdxQr(value.payload) !== null
    && typeof value.eventId === 'string'
    && value.eventId.length > 0
    && Number.isFinite(value.queuedAt);
}

export function createOfflineScanQueue(storage) {
  let hydrated = false;
  let memoryEntries = [];
  let pendingOperations = [];
  let pendingPersistence = null;

  function cloneEntries(entries) {
    return entries.map(({ payload, eventId, queuedAt }) => ({
      payload,
      eventId,
      queuedAt,
    }));
  }

  function entryKey(entry) {
    return `${entry.payload}\u0000${entry.eventId}`;
  }

  function removePersistedValue() {
    if (typeof storage?.removeItem !== 'function') return false;
    try {
      storage.removeItem(STORAGE_KEY);
      return true;
    } catch {
      return false;
    }
  }

  function writePersistedValue() {
    if (typeof storage?.setItem !== 'function') return false;
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(memoryEntries));
      return true;
    } catch {
      return false;
    }
  }

  function flushPendingPersistence() {
    if (!hydrated || pendingPersistence === null) return pendingPersistence === null;
    const succeeded = pendingPersistence === 'clear'
      ? removePersistedValue()
      : writePersistedValue();
    if (succeeded) {
      pendingPersistence = null;
      pendingOperations = [];
    }
    return succeeded;
  }

  function applyPendingOperations(entries) {
    let result = cloneEntries(entries);
    for (const operation of pendingOperations) {
      if (operation.type === 'clear') {
        result = [];
      } else if (operation.type === 'enqueue') {
        const key = entryKey(operation.entry);
        if (!result.some((entry) => entryKey(entry) === key)) {
          result.push({ ...operation.entry });
        }
      } else {
        result = result.filter((entry) => entryKey(entry) !== operation.key);
      }
    }
    return result;
  }

  function sanitizePersistedValue(raw) {
    if (raw === null) return { entries: [], repair: null };
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { entries: [], repair: 'clear' };
    }
    if (!Array.isArray(parsed)) return { entries: [], repair: 'clear' };

    const seen = new Set();
    const entries = [];
    for (const value of parsed) {
      if (!isSafeQueueEntry(value)) continue;
      const key = entryKey(value);
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push({
        payload: value.payload,
        eventId: value.eventId,
        queuedAt: value.queuedAt,
      });
    }
    return {
      entries,
      repair: entries.length === parsed.length ? null : 'write',
    };
  }

  function recordOperation(operation, persistence) {
    pendingOperations.push(operation);
    pendingPersistence = persistence;
    if (hydrated) flushPendingPersistence();
  }

  function synchronize() {
    if (hydrated) {
      flushPendingPersistence();
      return;
    }
    if (typeof storage?.getItem !== 'function') return;

    let raw;
    try {
      raw = storage.getItem(STORAGE_KEY) ?? null;
    } catch {
      return;
    }
    const { entries, repair } = sanitizePersistedValue(raw);
    memoryEntries = applyPendingOperations(entries);
    hydrated = true;
    if (pendingPersistence === null) pendingPersistence = repair;
    flushPendingPersistence();
  }

  function list() {
    synchronize();
    return cloneEntries(memoryEntries);
  }

  function remove(payload, eventId) {
    const entries = list();
    const wasHydrated = hydrated;
    const next = entries.filter((entry) => entry.payload !== payload || entry.eventId !== eventId);
    if (next.length === entries.length && wasHydrated) return false;
    memoryEntries = next;
    recordOperation({ type: 'remove', key: entryKey({ payload, eventId }) }, 'write');
    return true;
  }

  return {
    list,

    enqueue(payload, eventId, queuedAt = Date.now()) {
      const entry = { payload, eventId, queuedAt };
      if (!isSafeQueueEntry(entry)) throw new TypeError('Invalid offline scan entry');
      const entries = list();
      const existing = entries.find((item) => item.payload === payload && item.eventId === eventId);
      if (existing) return existing;
      memoryEntries = [...entries, entry];
      recordOperation({ type: 'enqueue', entry: { ...entry } }, 'write');
      return entry;
    },

    remove,

    removeTerminal(payload, eventId, result) {
      if (!TERMINAL_STATUSES.has(result?.status)) return false;
      return remove(payload, eventId);
    },

    clear() {
      memoryEntries = [];
      pendingOperations = [{ type: 'clear' }];
      pendingPersistence = 'clear';
      if (hydrated) flushPendingPersistence();
      else synchronize();
    },
  };
}

export async function connectQr(client, payload, eventId) {
  const { data, error } = await client.functions.invoke('connect-qr', {
    body: { payload, eventId },
  });
  if (error) throw error;
  return normalizeScanResponse(data);
}

const PERSON_KEYS = [
  'attendeeId', 'avatarUrl', 'company', 'connectedAt', 'connectionId',
  'conversationPrompt', 'displayName', 'email', 'jobTitle', 'linkedinUrl',
  'note', 'phone', 'tags',
];
const NULLABLE_PERSON_STRINGS = [
  'avatarUrl', 'company', 'conversationPrompt', 'email', 'jobTitle',
  'linkedinUrl', 'note', 'phone',
];

function invalidScanResponse() {
  return Object.assign(new Error('Invalid QR connection response'), {
    code: 'INVALID_QR_RESPONSE',
  });
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasExactKeys(value, keys) {
  if (!isRecord(value)) return false;
  const ownKeys = Reflect.ownKeys(value);
  return ownKeys.length === keys.length
    && ownKeys.every((key) => typeof key === 'string')
    && ownKeys.sort().join('\u0000') === keys.join('\u0000');
}

function normalizePerson(person) {
  if (!hasExactKeys(person, PERSON_KEYS)) throw invalidScanResponse();
  if (typeof person.connectionId !== 'string' || !person.connectionId
    || typeof person.attendeeId !== 'string' || !person.attendeeId
    || typeof person.displayName !== 'string' || !person.displayName
    || typeof person.connectedAt !== 'string' || !person.connectedAt
    || !Array.isArray(person.tags)
    || person.tags.some((tag) => typeof tag !== 'string')
    || NULLABLE_PERSON_STRINGS.some((key) => person[key] !== null && typeof person[key] !== 'string')) {
    throw invalidScanResponse();
  }
  return {
    connectionId: person.connectionId,
    attendeeId: person.attendeeId,
    displayName: person.displayName,
    jobTitle: person.jobTitle,
    company: person.company,
    avatarUrl: person.avatarUrl,
    conversationPrompt: person.conversationPrompt,
    email: person.email,
    phone: person.phone,
    linkedinUrl: person.linkedinUrl,
    connectedAt: person.connectedAt,
    note: person.note,
    tags: [...person.tags],
  };
}

function normalizeScanResponse(data) {
  if (!isRecord(data) || typeof data.status !== 'string') throw invalidScanResponse();
  if (data.status === 'connected' || data.status === 'duplicate') {
    if (!hasExactKeys(data, ['person', 'status'])) throw invalidScanResponse();
    return { status: data.status, person: normalizePerson(data.person) };
  }
  if (data.status === 'self' || data.status === 'invalid') {
    if (hasExactKeys(data, ['person', 'status']) && data.person === null) {
      return { status: data.status, person: null };
    }
  }
  throw invalidScanResponse();
}
