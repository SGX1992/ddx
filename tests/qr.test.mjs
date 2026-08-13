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

test('scanner reports a malformed payload once and releases the lifecycle', async () => {
  const errors = [];
  let decode;
  class FakeScanner {
    constructor(_video, callback) { decode = callback; }
    async start() { throw Object.assign(new Error('camera detail'), { name: 'NotAllowedError' }); }
    destroy() { errors.push({ lifecycle: 'destroy' }); }
  }
  const video = { srcObject: { active: true } };
  const scanner = createQrScanner(video, () => assert.fail('must not emit'), (error) => errors.push(error), FakeScanner);
  decode({ data: 'https://example.com/person/maya' });
  await scanner.start();
  assert.deepEqual(errors, [{ lifecycle: 'destroy' }, { code: 'INVALID_QR' }]);
  assert.equal(video.srcObject, null);
});

test('scanner maps camera permission denial as one terminal error and releases lifecycle', async () => {
  const events = [];
  class FakeScanner {
    constructor() {}
    async start() { throw Object.assign(new Error('private camera detail'), { name: 'NotAllowedError' }); }
    destroy() { events.push('destroy'); }
  }
  const video = { srcObject: { active: true } };
  const scanner = createQrScanner(video, () => assert.fail('must not emit'), (error) => events.push(error), FakeScanner);
  await scanner.start();
  assert.deepEqual(events, ['destroy', { code: 'CAMERA_DENIED' }]);
  assert.equal(video.srcObject, null);
});

test('scanner emits one terminal payload and never reports a later pause failure', async () => {
  const payloads = [];
  const errors = [];
  const lifecycle = [];
  let decode;
  class FakeScanner {
    constructor(_video, callback) { decode = callback; }
    async start() {}
    pause() { lifecycle.push('pause'); return Promise.reject(new Error('private pause detail')); }
    destroy() { lifecycle.push('destroy'); }
  }
  const video = { srcObject: { active: true } };
  createQrScanner(video, (payload) => payloads.push(payload), (error) => errors.push(error), FakeScanner);
  decode({ data: VALID_PAYLOAD });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(payloads, [VALID_PAYLOAD]);
  assert.deepEqual(errors, []);
  assert.deepEqual(lifecycle, ['pause', 'destroy']);
  assert.equal(video.srcObject, null);
});

test('scanner bounds repeated malformed frames to one terminal error and releases lifecycle', () => {
  const errors = [];
  const lifecycle = [];
  let decode;
  class FakeScanner {
    constructor(_video, callback) { decode = callback; }
    pause() { lifecycle.push('pause'); }
    destroy() { lifecycle.push('destroy'); }
  }
  const video = { srcObject: { active: true } };
  createQrScanner(video, () => assert.fail('must not emit'), (error) => errors.push(error), FakeScanner);
  decode({ data: 'not-ddx' });
  decode({ data: 'still-not-ddx' });
  assert.deepEqual(errors, [{ code: 'INVALID_QR' }]);
  assert.deepEqual(lifecycle, ['destroy']);
  assert.equal(video.srcObject, null);
});

function memoryStorage(initial = null) {
  let value = initial;
  const writes = [];
  return {
    writes,
    storedValue() { return value; },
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
  assert.deepEqual(JSON.parse(storage.storedValue()), [
    { payload: VALID_PAYLOAD, eventId: 'event-1', queuedAt: 1 },
  ]);
  assert.doesNotMatch(storage.storedValue(), /private@example\.com|attendeeEmail/);
});

test('offline queue clears malformed persisted JSON immediately', () => {
  const storage = memoryStorage('{"payload":"private token"');
  assert.deepEqual(createOfflineScanQueue(storage).list(), []);
  assert.equal(storage.storedValue(), null);
});

test('connectQr invokes only the protected function and returns its normalized response', async () => {
  const calls = [];
  const response = {
    status: 'duplicate',
    person: {
      connectionId: 'connection-1', attendeeId: 'attendee-1', displayName: 'Maya Patel',
      jobTitle: 'Researcher', company: 'DDX', avatarUrl: null,
      conversationPrompt: 'Ask about field work.', email: 'maya@example.com', phone: null,
      linkedinUrl: 'https://linkedin.com/in/maya', connectedAt: '2026-08-13T12:00:00Z',
      note: null, tags: ['research'],
    },
  };
  const client = { functions: { async invoke(...args) { calls.push(args); return { data: response, error: null }; } } };
  assert.deepEqual(await connectQr(client, VALID_PAYLOAD, 'event-1'), response);
  assert.deepEqual(calls, [['connect-qr', { body: { payload: VALID_PAYLOAD, eventId: 'event-1' } }]]);
});

test('connectQr accepts only terminal no-person relationships for self and invalid', async () => {
  for (const response of [
    { status: 'self', person: null },
    { status: 'invalid' },
  ]) {
    const client = { functions: { async invoke() { return { data: response, error: null }; } } };
    assert.deepEqual(await connectQr(client, VALID_PAYLOAD, 'event-1'), response);
  }
});

test('connectQr rejects malformed or leaky success responses with one safe error', async () => {
  const validPerson = {
    connectionId: 'connection-1', attendeeId: 'attendee-1', displayName: 'Maya Patel',
    jobTitle: null, company: null, avatarUrl: null, conversationPrompt: null,
    email: null, phone: null, linkedinUrl: null, connectedAt: '2026-08-13T12:00:00Z',
    note: null, tags: [],
  };
  const invalidResponses = [
    { status: 'admin', person: null },
    { status: 'connected', person: null },
    { status: 'duplicate', person: { ...validPerson, serviceRole: 'private' } },
    { status: 'connected', person: { ...validPerson, tags: ['safe', 7] } },
    { status: 'connected', person: { ...validPerson, displayName: null } },
    { status: 'self', person: validPerson },
    { status: 'invalid', person: null, debug: 'private' },
  ];
  for (const response of invalidResponses) {
    const client = { functions: { async invoke() { return { data: response, error: null }; } } };
    await assert.rejects(
      connectQr(client, VALID_PAYLOAD, 'event-1'),
      (error) => error?.code === 'INVALID_QR_RESPONSE'
        && error.message === 'Invalid QR connection response',
    );
  }
});

test('connectQr throws the original function error', async () => {
  const original = new Error('Function unavailable');
  const client = { functions: { async invoke() { return { data: null, error: original }; } } };
  await assert.rejects(connectQr(client, VALID_PAYLOAD, 'event-1'), (error) => error === original);
});
