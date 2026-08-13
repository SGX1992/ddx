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

  function release() {
    if (destroyed) return;
    destroyed = true;
    try {
      scanner.destroy();
    } catch {
      // Cleanup failures must not create a second terminal callback.
    } finally {
      video.srcObject = null;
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
  function list() {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw === null) return [];
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      storage.removeItem(STORAGE_KEY);
      return [];
    }
    if (!Array.isArray(parsed)) {
      storage.removeItem(STORAGE_KEY);
      return [];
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
    if (safeEntries.length !== parsed.length) save(safeEntries);
    return safeEntries;
  }

  function save(entries) {
    storage.setItem(STORAGE_KEY, JSON.stringify(entries));
  }

  function remove(payload, eventId) {
    const entries = list();
    const next = entries.filter((entry) => entry.payload !== payload || entry.eventId !== eventId);
    if (next.length === entries.length) return false;
    save(next);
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
      save(entries);
      return entry;
    },

    remove,

    removeTerminal(payload, eventId, result) {
      if (!TERMINAL_STATUSES.has(result?.status)) return false;
      return remove(payload, eventId);
    },

    clear() {
      storage.removeItem(STORAGE_KEY);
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
  return isRecord(value)
    && Object.keys(value).sort().join('\u0000') === keys.join('\u0000');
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
    const keys = Object.keys(data).sort();
    if (keys.length === 1 && keys[0] === 'status') return { status: data.status };
    if (keys.length === 2 && keys[0] === 'person' && keys[1] === 'status' && data.person === null) {
      return { status: data.status, person: null };
    }
  }
  throw invalidScanResponse();
}
