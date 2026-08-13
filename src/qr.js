import QrScanner from 'qr-scanner';
import QRCode from 'qrcode';

const DDX_QR_PATTERN = /^ddx:\/\/connect\/v1\/([A-Za-z0-9_-]{32,128})$/;
const STORAGE_KEY = 'ddx.pendingScans.v1';
const TERMINAL_STATUSES = new Set(['connected', 'duplicate', 'self', 'invalid']);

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
  let terminal = false;
  let destroyed = false;
  let scanner;
  let cleanupPromise;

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
      return callback(...args);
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

    if (canvas) {
      let width = 0;
      let height = 0;
      try {
        width = Number.isFinite(canvas.width) ? canvas.width : 0;
        height = Number.isFinite(canvas.height) ? canvas.height : 0;
      } catch {
        // Continue with backing-store disposal even if dimensions are inaccessible.
      }
      try {
        canvas.getContext?.('2d')?.clearRect?.(0, 0, width, height);
      } catch {
        // Pixel erasure is best effort; zeroing below can still discard the store.
      }
      try { canvas.width = 0; } catch {}
      try { canvas.height = 0; } catch {}
    }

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

  function containedEnginePromise(enginePromise) {
    try {
      return Promise.resolve(enginePromise).then((engine) => engine, () => null);
    } catch {
      return Promise.resolve(null);
    }
  }

  function closeEngine(engine, closedEngines) {
    if (!engine || closedEngines.has(engine)) return;
    closedEngines.add(engine);
    try {
      if (typeof engine.terminate === 'function') engine.terminate();
      else if (typeof engine.close === 'function') engine.close();
      else if (typeof engine.postMessage === 'function') engine.postMessage({ type: 'close' });
    } catch {
      // Engine closure is best effort after the package has been made inactive.
    }
  }

  function installLateEngineTrap(packageScanner, closeEnginePromise) {
    let descriptor;
    try { descriptor = Object.getOwnPropertyDescriptor(packageScanner, '_qrEnginePromise'); } catch {}
    try {
      Object.defineProperty(packageScanner, '_qrEnginePromise', {
        configurable: true,
        enumerable: descriptor?.enumerable ?? true,
        get() { return null; },
        set(enginePromise) { closeEnginePromise(enginePromise); },
      });
    } catch {
      try { packageScanner._qrEnginePromise = null; } catch {}
    }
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
          // Retry once immediately, then leave the stream for package cleanup.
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
    destroyed = true;
    cancelPendingFrames();
    const packageScanner = scanner;
    const originalEnginePromise = readPackageEngine(packageScanner);
    const containedOriginalEngine = containedEnginePromise(originalEnginePromise);

    cleanupPromise = (async () => {
      const closedEngines = new Set();
      const canvasCandidates = new Set();
      if (packageScanner?.$canvas) canvasCandidates.add(packageScanner.$canvas);
      const allTracksStopped = stopCurrentVideoTracks();

      if (packageScanner) {
        if (allTracksStopped) {
          try { await packageScanner.pause?.(true); } catch {}
        } else {
          try { video.pause?.(); } catch {}
          try { packageScanner._paused = true; } catch {}
        }
        try { packageScanner._active = false; } catch {}
      }

      await new Promise((resolve) => setTimeout(resolve, 0));
      cancelPendingFrames();
      if (packageScanner?.$canvas) canvasCandidates.add(packageScanner.$canvas);

      const originalEngine = await containedOriginalEngine;
      const continuationEnginePromise = readPackageEngine(packageScanner);
      const continuationEngine = continuationEnginePromise === originalEnginePromise
        ? originalEngine
        : await containedEnginePromise(continuationEnginePromise);

      if (packageScanner) {
        try { packageScanner._qrEnginePromise = Promise.resolve(null); } catch {}
        try { packageScanner._active = false; } catch {}
        try {
          packageScanner.destroy?.();
        } catch {
          // Manual pause, listener/callback detachment, and engine closure continue below.
        }
        await Promise.resolve();
      }

      closeEngine(originalEngine, closedEngines);
      closeEngine(continuationEngine, closedEngines);

      const lateEnginePromises = new Set();
      const closeEnginePromise = (enginePromise) => {
        if (!enginePromise || lateEnginePromises.has(enginePromise)) return;
        lateEnginePromises.add(enginePromise);
        void containedEnginePromise(enginePromise).then((engine) => closeEngine(engine, closedEngines));
      };
      closeEnginePromise(readPackageEngine(packageScanner));
      if (packageScanner) installLateEngineTrap(packageScanner, closeEnginePromise);

      for (const canvas of canvasCandidates) {
        discardPackageFrame({ $canvas: canvas });
      }
      try { packageScanner.$canvas = null; } catch {}
      discardPackageFrame(packageScanner);
      restoreVideoFrameApi();
      scanner = null;
    })().catch(() => {
      restoreVideoFrameApi();
      scanner = null;
    });

    return cleanupPromise;
  }

  function finishWithError(error) {
    if (terminal || destroyed) return cleanupPromise;
    terminal = true;
    const notification = releaseAsync().then(() => onError(error));
    notification.catch(() => {});
    return notification;
  }

  scanner = new Scanner(video, (result) => {
    if (destroyed || terminal) return;
    const payload = typeof result === 'string' ? result : result?.data;
    result = null;
    if (!parseDdxQr(payload)) {
      finishWithError({ code: 'INVALID_QR' });
      return;
    }
    terminal = true;
    const notification = releaseAsync().then(() => onPayload(payload));
    notification.catch(() => {});
  }, {
    onDecodeError(error) {
      if (error === Scanner.NO_QR_CODE_FOUND || error === QrScanner.NO_QR_CODE_FOUND) return;
      finishWithError(error);
    },
    preferredCamera: 'environment',
    returnDetailedScanResult: true,
    highlightScanRegion: false,
    highlightCodeOutline: false,
  });

  return {
    async start() {
      if (destroyed || terminal) return;
      try {
        await scanner.start();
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
