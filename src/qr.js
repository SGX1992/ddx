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
  let emitted = false;
  let destroyed = false;

  const scanner = new Scanner(video, (result) => {
    if (destroyed || emitted) return;
    const payload = typeof result === 'string' ? result : result?.data;
    if (!parseDdxQr(payload)) {
      onError({ code: 'INVALID_QR' });
      return;
    }
    emitted = true;
    try {
      Promise.resolve(scanner.pause(true)).catch(onError);
    } catch (error) {
      onError(error);
      return;
    }
    onPayload(payload);
  }, {
    preferredCamera: 'environment',
    returnDetailedScanResult: true,
    highlightScanRegion: false,
    highlightCodeOutline: false,
  });

  return {
    async start() {
      if (destroyed) return;
      try {
        await scanner.start();
      } catch (error) {
        if (error?.name === 'NotAllowedError') onError({ code: 'CAMERA_DENIED' });
        else onError(error);
      }
    },

    destroy() {
      if (destroyed) return;
      destroyed = true;
      try {
        scanner.destroy();
      } finally {
        video.srcObject = null;
      }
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
    let parsed;
    try {
      parsed = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]');
    } catch {
      return [];
    }
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isSafeQueueEntry).map(({ payload, eventId, queuedAt }) => ({
      payload,
      eventId,
      queuedAt,
    }));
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
  return data;
}
