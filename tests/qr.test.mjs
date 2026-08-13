import assert from 'node:assert/strict';
import test from 'node:test';
import {
  connectQr,
  createOfflineScanQueue,
  createQrScanner,
  parseDdxQr,
  renderBadgeQr,
} from '../src/qr.js';

const VALID_PAYLOAD = 'ddx://connect/v1/abcdefghijklmnopqrstuvwxyz123456';

test('parses only strict DDX v1 QR payloads', () => {
  assert.deepEqual(parseDdxQr(VALID_PAYLOAD), {
    version: 1,
    token: 'abcdefghijklmnopqrstuvwxyz123456',
  });
  for (const value of [
    'https://example.com/person/maya',
    'ddx://connect/v2/abcdefghijklmnopqrstuvwxyz123456',
    'ddx://connect/v1/short',
    'ddx://connect/v1/abcdefghijklmnopqrstuvwxyz12345!',
    `${VALID_PAYLOAD}/extra`,
    null,
  ]) assert.equal(parseDdxQr(value), null);
});

test('renders a validated badge payload to the supplied canvas', async () => {
  const calls = [];
  const canvas = {};
  await renderBadgeQr(canvas, VALID_PAYLOAD, {
    async toCanvas(...args) { calls.push(args); },
  });
  assert.deepEqual(calls, [[canvas, VALID_PAYLOAD, { errorCorrectionLevel: 'M', margin: 2 }]]);
  await assert.rejects(renderBadgeQr(canvas, 'https://example.com', { toCanvas() {} }), /Invalid DDX QR payload/);
});

test('scanner requests the environment camera, emits one valid payload, and releases video state', async () => {
  const events = [];
  let decode;
  class FakeScanner {
    constructor(video, callback, options) {
      events.push(['construct', video, options]);
      decode = callback;
    }
    async start() { events.push('start'); }
    pause(stopStreamImmediately) { events.push(['pause', stopStreamImmediately]); }
    destroy() { events.push('destroy'); }
  }
  const video = { srcObject: { privateFrameStream: true } };
  const payloads = [];
  const errors = [];
  const scanner = createQrScanner(video, (payload) => payloads.push(payload), (error) => errors.push(error), FakeScanner);

  assert.deepEqual(events[0], ['construct', video, {
    preferredCamera: 'environment',
    returnDetailedScanResult: true,
    highlightScanRegion: false,
    highlightCodeOutline: false,
  }]);
  await scanner.start();
  decode({ data: VALID_PAYLOAD });
  decode({ data: VALID_PAYLOAD });
  scanner.destroy();

  assert.deepEqual(payloads, [VALID_PAYLOAD]);
  assert.deepEqual(errors, []);
  assert.deepEqual(events.slice(1), ['start', ['pause', true], 'destroy']);
  assert.equal(video.srcObject, null);
});

test('scanner reports malformed payloads and maps camera permission denial', async () => {
  const errors = [];
  let decode;
  class FakeScanner {
    constructor(_video, callback) { decode = callback; }
    async start() { throw Object.assign(new Error('camera detail'), { name: 'NotAllowedError' }); }
    destroy() {}
  }
  const scanner = createQrScanner({ srcObject: null }, () => assert.fail('must not emit'), (error) => errors.push(error), FakeScanner);
  decode({ data: 'https://example.com/person/maya' });
  await scanner.start();
  assert.deepEqual(errors, [{ code: 'INVALID_QR' }, { code: 'CAMERA_DENIED' }]);
});

function memoryStorage(initial = null) {
  let value = initial;
  const writes = [];
  return {
    writes,
    getItem(key) { assert.equal(key, 'ddx.pendingScans.v1'); return value; },
    setItem(key, next) { assert.equal(key, 'ddx.pendingScans.v1'); value = next; writes.push(JSON.parse(next)); },
    removeItem(key) { assert.equal(key, 'ddx.pendingScans.v1'); value = null; },
  };
}

test('offline queue stores only safe fields, deduplicates, and removes terminal results', () => {
  const storage = memoryStorage();
  const queue = createOfflineScanQueue(storage);
  assert.deepEqual(queue.enqueue(VALID_PAYLOAD, 'event-1', 100), {
    payload: VALID_PAYLOAD, eventId: 'event-1', queuedAt: 100,
  });
  queue.enqueue(VALID_PAYLOAD, 'event-1', 200);
  assert.deepEqual(queue.list(), [{ payload: VALID_PAYLOAD, eventId: 'event-1', queuedAt: 100 }]);
  assert.equal(queue.removeTerminal(VALID_PAYLOAD, 'event-1', { status: 'connected', secret: 'discard' }), true);
  assert.deepEqual(queue.list(), []);
  assert.deepEqual(storage.writes[0], [{ payload: VALID_PAYLOAD, eventId: 'event-1', queuedAt: 100 }]);
});

test('offline queue rejects persisted entries with extra keys or invalid types', () => {
  const storage = memoryStorage(JSON.stringify([
    { payload: VALID_PAYLOAD, eventId: 'event-1', queuedAt: 1 },
    { payload: VALID_PAYLOAD, eventId: 'event-2', queuedAt: 2, attendeeEmail: 'private@example.com' },
    { payload: VALID_PAYLOAD, eventId: 'event-3', queuedAt: 'soon' },
  ]));
  assert.deepEqual(createOfflineScanQueue(storage).list(), [
    { payload: VALID_PAYLOAD, eventId: 'event-1', queuedAt: 1 },
  ]);
});

test('connectQr invokes only the protected function and returns its normalized response', async () => {
  const calls = [];
  const response = { status: 'duplicate', person: { connectionId: 'connection-1' } };
  const client = { functions: { async invoke(...args) { calls.push(args); return { data: response, error: null }; } } };
  assert.equal(await connectQr(client, VALID_PAYLOAD, 'event-1'), response);
  assert.deepEqual(calls, [['connect-qr', { body: { payload: VALID_PAYLOAD, eventId: 'event-1' } }]]);
});

test('connectQr throws the original function error', async () => {
  const original = new Error('Function unavailable');
  const client = { functions: { async invoke() { return { data: null, error: original }; } } };
  await assert.rejects(connectQr(client, VALID_PAYLOAD, 'event-1'), (error) => error === original);
});
