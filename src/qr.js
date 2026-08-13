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

  function release() {
    if (destroyed) return;
    destroyed = true;
    stopCurrentVideoTracks();
    try {
      scanner.destroy();
    } catch {
      // Cleanup failures must not create a second terminal callback.
    }
  }

  function finishWithError(error) {
    if (terminal || destroyed) return;
    terminal = true;
    release();
    onError(error);
  }

  scanner = new Scanner(video, (result) => {
    if (destroyed || terminal) return;
    const payload = typeof result === 'string' ? result : result?.data;
    if (!parseDdxQr(payload)) {
      finishWithError({ code: 'INVALID_QR' });
      return;
    }
    terminal = true;
    try {
      Promise.resolve(scanner.pause(true)).catch(() => {});
    } catch {
      // Destroy below still releases the stream; payload remains terminal.
    }
    release();
    onPayload(payload);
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
        if (error?.name === 'NotAllowedError') finishWithError({ code: 'CAMERA_DENIED' });
        else finishWithError(error);
      }
    },

    destroy() {
      terminal = true;
      release();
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
  let pendingPersistence = null;

  function cloneEntries(entries) {
    return entries.map(({ payload, eventId, queuedAt }) => ({
      payload,
      eventId,
      queuedAt,
    }));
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
    if (pendingPersistence === null) return true;
    const succeeded = pendingPersistence === 'clear'
      ? removePersistedValue()
      : writePersistedValue();
    if (succeeded) {
      pendingPersistence = null;
      hydrated = true;
    }
    return succeeded;
  }

  function replaceMemory(entries, persistence = null) {
    memoryEntries = cloneEntries(entries);
    if (persistence !== null) {
      pendingPersistence = persistence;
      flushPendingPersistence();
    }
  }

  function synchronize() {
    if (pendingPersistence !== null) {
      flushPendingPersistence();
      return;
    }
    if (hydrated || typeof storage?.getItem !== 'function') return;

    let raw;
    try {
      raw = storage.getItem(STORAGE_KEY) ?? null;
    } catch {
      return;
    }
    if (raw === null) {
      hydrated = true;
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      hydrated = true;
      replaceMemory([], 'clear');
      return;
    }
    if (!Array.isArray(parsed)) {
      hydrated = true;
      replaceMemory([], 'clear');
      return;
    }

    const seen = new Set();
    const safeEntries = [];
    for (const value of parsed) {
      if (!isSafeQueueEntry(value)) continue;
      const dedupeKey = `${value.payload}\u0000${value.eventId}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      safeEntries.push({
        payload: value.payload,
        eventId: value.eventId,
        queuedAt: value.queuedAt,
      });
    }
    hydrated = true;
    replaceMemory(safeEntries, safeEntries.length === parsed.length ? null : 'write');
  }

  function list() {
    synchronize();
    return cloneEntries(memoryEntries);
  }

  function remove(payload, eventId) {
    const entries = list();
    const next = entries.filter((entry) => entry.payload !== payload || entry.eventId !== eventId);
    if (next.length === entries.length) return false;
    replaceMemory(next, 'write');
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
      entries.push(entry);
      replaceMemory(entries, 'write');
      return entry;
    },

    remove,

    removeTerminal(payload, eventId, result) {
      if (!TERMINAL_STATUSES.has(result?.status)) return false;
      return remove(payload, eventId);
    },

    clear() {
      hydrated = true;
      replaceMemory([], 'clear');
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
