import QrScanner from 'qr-scanner';
import { createWorker as createQrWorker } from 'qr-scanner/qr-scanner-worker.min.js';
import QRCode from 'qrcode';

const DDX_QR_PATTERN = /^ddx:\/\/connect\/v1\/([A-Za-z0-9_-]{32,128})$/;
const STORAGE_KEY = 'ddx.pendingScans.v1';
const TERMINAL_STATUSES = new Set(['connected', 'duplicate', 'self', 'invalid']);
const scannerVideoOwners = new WeakMap();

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

function stopStreamTracks(stream) {
  if (!stream) return true;
  let tracks;
  try {
    tracks = stream.getTracks();
  } catch {
    return false;
  }
  if (!Array.isArray(tracks)) return false;

  let allStopped = true;
  for (const track of tracks) {
    try {
      track.stop();
    } catch {
      allStopped = false;
    }
  }
  return allStopped;
}

function terminateWorker(worker) {
  if (!worker) return;
  try {
    if (typeof worker.terminate === 'function') worker.terminate();
    else if (typeof worker.close === 'function') worker.close();
    else worker.postMessage?.({ type: 'close' });
  } catch {
    // The adapter is already terminal; disposal remains best effort.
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

export function createQrScanner(
  video,
  onPayload,
  onError,
  Scanner = QrScanner,
  dependencies = {},
) {
  if (scannerVideoOwners.has(video)) throw new TypeError('Camera view already has a scanner');

  const runtime = dependencies ?? {};
  const ownershipToken = {};
  const getUserMedia = runtime.getUserMedia ?? ((constraints) => {
    const mediaDevices = globalThis.navigator?.mediaDevices;
    if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') {
      throw new Error('Camera not found.');
    }
    return mediaDevices.getUserMedia(constraints);
  });
  const makeWorker = runtime.createWorker ?? createQrWorker;
  const makeCanvas = runtime.createCanvas ?? (() => {
    const documentObject = globalThis.document;
    if (!documentObject || typeof documentObject.createElement !== 'function') {
      throw new Error('Canvas is not available.');
    }
    return documentObject.createElement('canvas');
  });
  const hasInjectedFramePair = typeof runtime.requestAnimationFrame === 'function'
    && typeof runtime.cancelAnimationFrame === 'function';
  const hasGlobalFramePair = typeof globalThis.requestAnimationFrame === 'function'
    && typeof globalThis.cancelAnimationFrame === 'function';
  const fallbackRequestFrame = hasInjectedFramePair
    ? runtime.requestAnimationFrame
    : hasGlobalFramePair
      ? globalThis.requestAnimationFrame.bind(globalThis)
      : (callback) => setTimeout(() => callback(Date.now()), 16);
  const fallbackCancelFrame = hasInjectedFramePair
    ? runtime.cancelAnimationFrame
    : hasGlobalFramePair
      ? globalThis.cancelAnimationFrame.bind(globalThis)
      : clearTimeout;

  scannerVideoOwners.set(video, ownershipToken);

  const pendingOperations = new Set();
  let cleanupInitiated = false;
  let terminal = false;
  let startPromise = null;
  let ownedStream = null;
  let ownedWorker = null;
  let ownedCanvas = null;
  let scheduledFrame = null;
  let scanPromise = null;

  function releaseOwnershipIfComplete() {
    if (!cleanupInitiated || pendingOperations.size > 0) return;
    if (scannerVideoOwners.get(video) === ownershipToken) scannerVideoOwners.delete(video);
  }

  function settleOperation(operation) {
    pendingOperations.delete(operation);
    releaseOwnershipIfComplete();
  }

  function trackOperation(operation) {
    pendingOperations.add(operation);
    void operation.then(
      () => settleOperation(operation),
      () => settleOperation(operation),
    );
    return operation;
  }

  function cancelScheduledFrame() {
    const frame = scheduledFrame;
    scheduledFrame = null;
    if (!frame || frame.id == null) return;
    try {
      if (frame.type === 'video') video.cancelVideoFrameCallback(frame.id);
      else fallbackCancelFrame(frame.id);
    } catch {
      // The terminal generation guard still makes a stale callback inert.
    }
  }

  function detachStoppedStream(stream) {
    const allStopped = stopStreamTracks(stream);
    if (allStopped && video.srcObject === stream) {
      try { video.srcObject = null; } catch {}
    }
  }

  function beginTeardown() {
    terminal = true;
    if (cleanupInitiated) {
      releaseOwnershipIfComplete();
      return;
    }
    cleanupInitiated = true;
    cancelScheduledFrame();

    const stream = ownedStream;
    ownedStream = null;
    detachStoppedStream(stream);

    try { video.pause?.(); } catch {}

    const worker = ownedWorker;
    ownedWorker = null;
    terminateWorker(worker);

    const canvas = ownedCanvas;
    ownedCanvas = null;
    eraseCanvas(canvas);

    releaseOwnershipIfComplete();
  }

  function notifyError(error) {
    if (terminal) return;
    beginTeardown();
    try { onError(error); } catch {}
  }

  function notifyPayload(payload) {
    if (terminal) return;
    beginTeardown();
    try { onPayload(payload); } catch {}
  }

  function isNoCodeError(error) {
    return error === Scanner.NO_QR_CODE_FOUND || error === QrScanner.NO_QR_CODE_FOUND;
  }

  function isCameraDenied(error) {
    return error?.name === 'NotAllowedError'
      || error?.name === 'PermissionDeniedError'
      || error?.name === 'SecurityError';
  }

  async function decodeFrame() {
    try {
      let result = await Scanner.scanImage(video, {
        qrEngine: ownedWorker,
        canvas: ownedCanvas,
        returnDetailedScanResult: true,
      });
      if (terminal) {
        result = null;
        return false;
      }

      const payload = typeof result === 'string' ? result : result?.data;
      result = null;
      if (!parseDdxQr(payload)) {
        notifyError({ code: 'INVALID_QR' });
        return false;
      }
      notifyPayload(payload);
      return false;
    } catch (error) {
      if (terminal) return false;
      if (isNoCodeError(error)) return true;
      notifyError(error);
      return false;
    }
  }

  function scheduleNextFrame() {
    if (terminal || scheduledFrame || scanPromise) return;

    const frame = { id: null, type: null };
    scheduledFrame = frame;
    const onFrame = () => {
      if (terminal || scheduledFrame !== frame) return;
      scheduledFrame = null;
      if (scanPromise) return;

      const operation = decodeFrame();
      scanPromise = operation;
      trackOperation(operation);
      void operation.then(
        (retry) => {
          if (scanPromise === operation) scanPromise = null;
          if (retry && !terminal) scheduleNextFrame();
        },
        (error) => {
          if (scanPromise === operation) scanPromise = null;
          if (!terminal) notifyError(error);
        },
      );
    };

    try {
      if (
        typeof video.requestVideoFrameCallback === 'function'
        && typeof video.cancelVideoFrameCallback === 'function'
      ) {
        frame.type = 'video';
        frame.id = video.requestVideoFrameCallback(onFrame);
      } else {
        frame.type = 'fallback';
        frame.id = fallbackRequestFrame(onFrame);
      }
    } catch (error) {
      if (scheduledFrame === frame) scheduledFrame = null;
      notifyError(error);
    }
  }

  async function initialize() {
    try {
      const stream = await getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      });
      if (terminal) {
        detachStoppedStream(stream);
        return;
      }

      ownedStream = stream;
      video.playsInline = true;
      video.muted = true;
      video.srcObject = stream;

      const worker = await makeWorker();
      if (terminal) {
        terminateWorker(worker);
        return;
      }
      if (!worker) throw new Error('QR worker is not available.');
      ownedWorker = worker;

      const canvas = await makeCanvas();
      if (terminal) {
        eraseCanvas(canvas);
        return;
      }
      if (!canvas) throw new Error('Scanner canvas is not available.');
      ownedCanvas = canvas;

      await video.play();
      if (!terminal) scheduleNextFrame();
    } catch (error) {
      if (terminal) return;
      notifyError(isCameraDenied(error) ? { code: 'CAMERA_DENIED' } : error);
    }
  }

  return {
    async start() {
      if (terminal) return;
      if (!startPromise) {
        startPromise = initialize();
        trackOperation(startPromise);
      }
      await startPromise;
    },

    destroy() {
      beginTeardown();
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
