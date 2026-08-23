import QrScanner from 'qr-scanner';
import { createWorker as createQrWorker } from 'qr-scanner/qr-scanner-worker.min.js';
import QRCode from 'qrcode';

const DDX_QR_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
const DDX_QR_PATTERN = /^ddx:\/\/connect\/v1\/([A-Za-z0-9_-]{32,128})$/;
const DDX_QR_LINK_PATTERN = /^https:\/\/ddx\.global\/#connect\/v1\/([A-Za-z0-9_-]{32,128})$/;
const STORAGE_KEY = 'ddx.pendingScans.v1';
const TERMINAL_STATUSES = new Set(['connected', 'duplicate', 'self', 'invalid']);
const MAX_TRACK_STOP_ATTEMPTS = 3;
const MAX_WORKER_DISPOSAL_ATTEMPTS = 3;
const WORKER_DECODE_TIMEOUT_MS = 10_000;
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
    if (track?.readyState === 'ended') continue;
    let stopReturned = false;
    try {
      track.stop();
      stopReturned = true;
    } catch {
      allStopped = false;
    }
    if (track?.readyState === 'live') allStopped = false;
    if (track?.readyState == null && !stopReturned) allStopped = false;
  }
  return allStopped;
}

function attemptWorkerDisposal(worker) {
  if (!worker) return true;
  try {
    if (typeof worker.terminate === 'function') {
      worker.terminate();
      return true;
    }
  } catch {}

  // Neither fallback acknowledges that the dedicated worker is inert. They
  // are disposal requests only; ownership remains held until terminate works.
  try {
    if (typeof worker.close === 'function') worker.close();
    else worker.postMessage?.({ type: 'close' });
  } catch {}
  return false;
}

export function parseDdxQr(payload) {
  if (typeof payload !== 'string') return null;
  const match = payload.match(DDX_QR_PATTERN) ?? payload.match(DDX_QR_LINK_PATTERN);
  return match ? { version: 1, token: match[1] } : null;
}

export function createDdxQrLink(token) {
  if (typeof token !== 'string' || !DDX_QR_TOKEN_PATTERN.test(token)) {
    throw new TypeError('Invalid DDX QR token');
  }
  return `https://ddx.global/#connect/v1/${token}`;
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
  const scheduleTeardownRetry = runtime.scheduleTeardownRetry
    ?? ((callback) => setTimeout(callback, 50));
  const cancelTeardownRetry = runtime.cancelTeardownRetry ?? clearTimeout;
  const setDecodeTimeout = runtime.setDecodeTimeout ?? setTimeout;
  const clearDecodeTimeout = runtime.clearDecodeTimeout ?? clearTimeout;

  scannerVideoOwners.set(video, ownershipToken);

  const pendingOperations = new Set();
  let cleanupInitiated = false;
  let teardownComplete = false;
  let teardownInProgress = false;
  let teardownRetry = null;
  let pendingNotification = null;
  let terminal = false;
  let startPromise = null;
  let ownedStream = null;
  let trackStopAttempts = 0;
  let trackStopExhausted = false;
  let ownedWorker = null;
  let workerDisposalAttempts = 0;
  let workerDisposalExhausted = false;
  let ownedCanvas = null;
  let scheduledFrame = null;
  let scanPromise = null;
  let activeWorkerDecode = null;
  let workerMessageId = 0;

  function releaseOwnershipIfComplete() {
    if (
      !cleanupInitiated
      || !teardownComplete
      || teardownInProgress
      || pendingOperations.size > 0
    ) return;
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

  function cancelTeardownRetryIfScheduled() {
    const retry = teardownRetry;
    teardownRetry = null;
    if (!retry || retry.id == null) return;
    try { cancelTeardownRetry(retry.id); } catch {}
  }

  function deliverPendingNotification() {
    const notification = pendingNotification;
    pendingNotification = null;
    if (!notification) return;
    try {
      const result = notification.callback(notification.value);
      void Promise.resolve(result).catch(() => {});
    } catch {}
  }

  function finishTeardown() {
    cancelTeardownRetryIfScheduled();
    teardownComplete = true;
    deliverPendingNotification();
    releaseOwnershipIfComplete();
  }

  function scheduleTeardownAttempt() {
    if (teardownComplete || teardownRetry) return;
    const retry = { id: null };
    teardownRetry = retry;
    try {
      retry.id = scheduleTeardownRetry(() => {
        if (teardownRetry !== retry) return;
        teardownRetry = null;
        runTeardownAttempt();
      });
    } catch {
      teardownRetry = null;
    }
  }

  function disposeOwnedWorker() {
    const worker = ownedWorker;
    if (!worker) return { inert: true, retry: false };
    if (workerDisposalExhausted) return { inert: false, retry: false };

    workerDisposalAttempts += 1;
    if (attemptWorkerDisposal(worker)) {
      ownedWorker = null;
      return { inert: true, retry: false };
    }

    workerDisposalExhausted = workerDisposalAttempts >= MAX_WORKER_DISPOSAL_ATTEMPTS;
    return { inert: false, retry: !workerDisposalExhausted };
  }

  function adoptWorkerForTeardown(worker) {
    if (!worker) return;
    ownedWorker = worker;
    workerDisposalAttempts = 0;
    workerDisposalExhausted = false;
    teardownComplete = false;
    if (!teardownInProgress && !teardownRetry) runTeardownAttempt();
  }

  function disposeOwnedStream() {
    const stream = ownedStream;
    if (!stream) return { inert: true, retry: false };
    if (trackStopExhausted) return { inert: false, retry: false };

    trackStopAttempts += 1;
    if (stopStreamTracks(stream)) {
      ownedStream = null;
      if (video.srcObject === stream) {
        try { video.srcObject = null; } catch {}
      }
      return { inert: true, retry: false };
    }

    trackStopExhausted = trackStopAttempts >= MAX_TRACK_STOP_ATTEMPTS;
    return { inert: false, retry: !trackStopExhausted };
  }

  function runTeardownAttempt() {
    if (teardownComplete || teardownInProgress) return;
    teardownInProgress = true;
    cancelScheduledFrame();
    activeWorkerDecode?.cancel();

    try { video.pause?.(); } catch {}

    const workerDisposal = disposeOwnedWorker();

    const canvas = ownedCanvas;
    ownedCanvas = null;
    eraseCanvas(canvas);

    const streamDisposal = disposeOwnedStream();

    teardownInProgress = false;
    if (streamDisposal.inert && workerDisposal.inert) finishTeardown();
    else if (streamDisposal.retry || workerDisposal.retry) scheduleTeardownAttempt();
  }

  function beginTeardown(notification = null, allowExplicitReaudit = false) {
    terminal = true;
    if (notification && !pendingNotification) pendingNotification = notification;
    if (!cleanupInitiated) cleanupInitiated = true;
    if (teardownInProgress || teardownRetry) return;
    if (allowExplicitReaudit && !teardownComplete) {
      if (trackStopExhausted) {
        trackStopAttempts = 0;
        trackStopExhausted = false;
      }
      if (workerDisposalExhausted) {
        workerDisposalAttempts = 0;
        workerDisposalExhausted = false;
      }
    }
    runTeardownAttempt();
  }

  function notifyError(error) {
    if (terminal) return;
    beginTeardown({ callback: onError, value: error });
  }

  function notifyPayload(payload) {
    if (terminal) return;
    beginTeardown({ callback: onPayload, value: payload });
  }

  function isCameraDenied(error) {
    return error?.name === 'NotAllowedError'
      || error?.name === 'PermissionDeniedError'
      || error?.name === 'SecurityError';
  }

  function requestWorkerDecode(imageData) {
    const worker = ownedWorker;
    const id = workerMessageId++;
    let resolveDecode;
    let rejectDecode;
    const promise = new Promise((resolve, reject) => {
      resolveDecode = resolve;
      rejectDecode = reject;
    });
    const decode = {
      settled: false,
      cancel() { settle(null); },
    };
    activeWorkerDecode = decode;
    let timeoutId = null;
    let timeoutScheduled = false;

    const removeListeners = () => {
      try { worker.removeEventListener('message', onMessage); } catch {}
      try { worker.removeEventListener('error', onError); } catch {}
      try { worker.removeEventListener('messageerror', onMessageError); } catch {}
    };
    const clearTimeoutIfScheduled = () => {
      if (!timeoutScheduled) return;
      const id = timeoutId;
      timeoutId = null;
      timeoutScheduled = false;
      try { clearDecodeTimeout(id); } catch {}
    };
    const settle = (result, error) => {
      if (decode.settled) return;
      decode.settled = true;
      clearTimeoutIfScheduled();
      removeListeners();
      if (activeWorkerDecode === decode) activeWorkerDecode = null;
      if (error !== undefined) rejectDecode(error);
      else resolveDecode(result);
    };
    const onMessage = (event) => {
      if (event?.data?.id !== id) return;
      settle(event.data.data === null ? null : {
        data: event.data.data,
        cornerPoints: event.data.cornerPoints ?? [],
      });
    };
    const onError = (error) => {
      settle(null, error);
    };
    const onMessageError = (error) => {
      settle(null, error);
    };

    try {
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      worker.addEventListener('messageerror', onMessageError);
      const scheduledId = setDecodeTimeout(
        () => settle(null, new Error('Scanner error: timeout')),
        WORKER_DECODE_TIMEOUT_MS,
      );
      if (decode.settled) {
        try { clearDecodeTimeout(scheduledId); } catch {}
      } else {
        timeoutId = scheduledId;
        timeoutScheduled = true;
      }
      if (terminal) {
        settle(null);
      } else if (!decode.settled) {
        worker.postMessage(
          { id, type: 'decode', data: imageData },
          [imageData.data.buffer],
        );
      }
    } catch (error) {
      settle(null, error);
    }
    return promise;
  }

  async function decodeFrame() {
    const canvas = ownedCanvas;
    let imageData = null;
    try {
      const width = video.videoWidth || video.width || 0;
      const height = video.videoHeight || video.height || 0;
      if (!(width > 0 && height > 0)) throw new Error('Camera frame is not available.');

      canvas.width = width;
      canvas.height = height;
      if (terminal) return false;

      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('Scanner canvas context is not available.');
      context.imageSmoothingEnabled = false;
      context.drawImage(video, 0, 0, width, height);
      if (terminal) return false;

      imageData = context.getImageData(0, 0, width, height);
      if (terminal) return false;

      const decode = requestWorkerDecode(imageData);
      imageData = null;
      eraseCanvas(canvas);

      let result = await decode;
      if (terminal) {
        result = null;
        return false;
      }
      if (result === null) return true;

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
      notifyError(error);
      return false;
    } finally {
      imageData = null;
      eraseCanvas(canvas);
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
    let stream;
    try {
      stream = await getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      });
    } catch (error) {
      if (!terminal) notifyError(isCameraDenied(error) ? { code: 'CAMERA_DENIED' } : error);
      return;
    }

    try {
      if (terminal) {
        ownedStream = stream;
        trackStopAttempts = 0;
        trackStopExhausted = false;
        teardownComplete = false;
        runTeardownAttempt();
        return;
      }

      ownedStream = stream;
      trackStopAttempts = 0;
      trackStopExhausted = false;
      video.playsInline = true;
      video.muted = true;
      video.srcObject = stream;

      const worker = await makeWorker();
      if (terminal) {
        adoptWorkerForTeardown(worker);
        return;
      }
      if (!worker) throw new Error('QR worker is not available.');
      ownedWorker = worker;
      workerDisposalAttempts = 0;
      workerDisposalExhausted = false;

      const canvas = await makeCanvas();
      if (terminal) {
        eraseCanvas(canvas);
        return;
      }
      if (!canvas) throw new Error('Scanner canvas is not available.');
      ownedCanvas = canvas;

      try {
        await video.play();
      } finally {
        if (terminal) {
          try { video.pause?.(); } catch {}
        }
      }
      if (!terminal) scheduleNextFrame();
    } catch (error) {
      if (terminal) return;
      notifyError(error);
    }
  }

  return {
    async start() {
      if (terminal) return;
      if (!startPromise) {
        let resolveStart;
        startPromise = new Promise((resolve) => { resolveStart = resolve; });
        trackOperation(startPromise);
        let initialization;
        try {
          initialization = initialize();
        } catch (error) {
          if (!terminal) notifyError(error);
          resolveStart();
          return;
        }
        void Promise.resolve(initialization).then(
          () => resolveStart(),
          (error) => {
            if (!terminal) notifyError(error);
            resolveStart();
          },
        );
      }
      await startPromise;
    },

    destroy() {
      beginTeardown(null, true);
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
  const parsed = parseDdxQr(payload);
  const protectedPayload = parsed ? `ddx://connect/v1/${parsed.token}` : payload;
  const { data, error } = await client.functions.invoke('connect-qr', {
    body: { payload: protectedPayload, eventId },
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
