import assert from 'node:assert/strict';
import test from 'node:test';
import { MessageChannel } from 'node:worker_threads';
import QrScanner from 'qr-scanner';
import {
  createDdxQrLink,
  connectQr,
  createOfflineScanQueue,
  createQrScanner,
  parseDdxQr,
  renderBadgeQr,
} from '../src/qr.js';

const VALID_PAYLOAD = 'ddx://connect/v1/abcdefghijklmnopqrstuvwxyz123456';
const VALID_LINK = 'https://ddx.global/#connect/v1/abcdefghijklmnopqrstuvwxyz123456';

test('parses strict legacy and secure HTTPS DDX v1 QR payloads', () => {
  assert.deepEqual(parseDdxQr(VALID_PAYLOAD), {
    version: 1,
    token: 'abcdefghijklmnopqrstuvwxyz123456',
  });
  assert.deepEqual(parseDdxQr(VALID_LINK), {
    version: 1,
    token: 'abcdefghijklmnopqrstuvwxyz123456',
  });
  for (const value of [
    'https://example.com/person/maya',
    'http://ddx.global/#connect/v1/abcdefghijklmnopqrstuvwxyz123456',
    'https://www.ddx.global/#connect/v1/abcdefghijklmnopqrstuvwxyz123456',
    'https://ddx.global/connect/v1/abcdefghijklmnopqrstuvwxyz123456',
    'https://ddx.global/#connect/v2/abcdefghijklmnopqrstuvwxyz123456',
    'https://ddx.global/#connect/v1/abcdefghijklmnopqrstuvwxyz123456?extra=1',
    'ddx://connect/v2/abcdefghijklmnopqrstuvwxyz123456',
    'ddx://connect/v1/short',
    'ddx://connect/v1/abcdefghijklmnopqrstuvwxyz12345!',
    `${VALID_PAYLOAD}/extra`,
    null,
  ]) assert.equal(parseDdxQr(value), null);
});

test('creates a camera-readable DDX HTTPS link from an opaque badge token', () => {
  assert.equal(
    createDdxQrLink('abcdefghijklmnopqrstuvwxyz123456'),
    VALID_LINK,
  );
  assert.throws(() => createDdxQrLink('short'), /Invalid DDX QR token/);
});

test('renders a validated badge payload to the supplied canvas', async () => {
  const calls = [];
  const canvas = {};
  await renderBadgeQr(canvas, VALID_PAYLOAD, {
    async toCanvas(...args) { calls.push(args); },
  });
  assert.deepEqual(calls, [[canvas, VALID_PAYLOAD, { errorCorrectionLevel: 'M', margin: 2 }]]);
  await renderBadgeQr(canvas, VALID_LINK, {
    async toCanvas(...args) { calls.push(args); },
  });
  assert.deepEqual(calls.at(-1), [canvas, VALID_LINK, { errorCorrectionLevel: 'M', margin: 2 }]);
  await assert.rejects(renderBadgeQr(canvas, 'https://example.com', { toCanvas() {} }), /Invalid DDX QR payload/);
});

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, reject, resolve };
}

async function flushScannerTasks() {
  for (let pass = 0; pass < 6; pass += 1) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  for (let pass = 0; pass < 6; pass += 1) await Promise.resolve();
}

async function captureUnhandledRejections(run) {
  const reasons = [];
  const listener = (reason) => reasons.push(reason);
  process.on('unhandledRejection', listener);
  try {
    await run();
    await flushScannerTasks();
    return reasons;
  } finally {
    process.removeListener('unhandledRejection', listener);
  }
}

function scannerHarness(options = {}) {
  const calls = {
    camera: 0,
    canvas: 0,
    canceledFrames: 0,
    construct: 0,
    decodeTimeoutClears: 0,
    decodeTimeouts: [],
    frameRequests: 0,
    maxInFlight: 0,
    pause: 0,
    play: 0,
    packageScan: 0,
    scan: 0,
    staticWrites: [],
    trackStops: 0,
    worker: 0,
    workerMessages: [],
    workerStops: 0,
  };
  const events = [];
  let activeScans = 0;
  let nextFrameId = 1;
  let nextDecodeTimerId = 1;
  const frames = new Map();
  const decodeTimers = new Map();
  const canceledCallbacks = [];
  const scans = [...(options.scans ?? [])];

  const track = options.track ?? {
    kind: 'video',
    enabled: true,
    muted: false,
    readyState: 'live',
    stop() {
      calls.trackStops += 1;
      events.push('track-stop');
      this.readyState = 'ended';
    },
  };
  const stream = options.stream ?? {
    active: true,
    id: 'owned-camera-stream',
    getTracks() { return [track]; },
    getVideoTracks() { return [track]; },
  };
  const worker = options.worker ?? {
    terminated: false,
    listeners: {
      error: new Set(),
      message: new Set(),
      messageerror: new Set(),
    },
    addEventListener(type, listener) { this.listeners[type]?.add(listener); },
    removeEventListener(type, listener) { this.listeners[type]?.delete(listener); },
    postMessage(message, transfer = []) {
      calls.workerMessages.push({ message, transfer });
      if (message.type !== 'decode') return;
      calls.scan += 1;
      activeScans += 1;
      calls.maxInFlight = Math.max(calls.maxInFlight, activeScans);
      events.push('scan');
      let decode;
      try {
        const next = scans.length ? scans.shift() : () => { throw QrScanner.NO_QR_CODE_FOUND; };
        decode = typeof next === 'function' ? next(message.data) : next;
      } catch (error) {
        decode = Promise.reject(error);
      }
      void Promise.resolve(decode).then(
        (result) => {
          const data = typeof result === 'string' ? result : result?.data;
          const cornerPoints = typeof result === 'object' ? result?.cornerPoints ?? [] : [];
          for (const listener of this.listeners.message) {
            listener({ data: { id: message.id, type: 'qrResult', data, cornerPoints } });
          }
        },
        (error) => {
          if (error === QrScanner.NO_QR_CODE_FOUND) {
            for (const listener of this.listeners.message) {
              listener({ data: { id: message.id, type: 'qrResult', data: null } });
            }
            return;
          }
          for (const listener of this.listeners.error) listener(error);
        },
      ).finally(() => {
        activeScans -= 1;
      });
    },
    terminate() {
      calls.workerStops += 1;
      events.push('worker-terminate');
      this.terminated = true;
    },
  };
  const clearCalls = [];
  const canvas = options.canvas ?? {
    width: 320,
    height: 240,
    getContext(kind) {
      assert.equal(kind, '2d');
      return {
        clearRect(...args) {
          clearCalls.push(args);
          events.push('canvas-clear');
        },
        drawImage() { events.push('canvas-draw'); },
        getImageData() {
          events.push('image-data');
          return {
            data: new Uint8ClampedArray(16),
            width: 2,
            height: 2,
          };
        },
      };
    },
  };
  const playSource = Object.hasOwn(options, 'play') ? options.play : undefined;
  const video = options.video ?? {
    srcObject: null,
    playsInline: false,
    muted: false,
    paused: true,
    ended: false,
    readyState: 4,
    videoWidth: 2,
    videoHeight: 2,
    async play() {
      calls.play += 1;
      events.push('play');
      this.paused = false;
      if (typeof playSource === 'function') return playSource();
      return playSource;
    },
    pause() {
      calls.pause += 1;
      events.push('pause');
      this.paused = true;
    },
    requestVideoFrameCallback(callback) {
      const id = nextFrameId++;
      calls.frameRequests += 1;
      frames.set(id, callback);
      return id;
    },
    cancelVideoFrameCallback(id) {
      const callback = frames.get(id);
      if (callback) canceledCallbacks.push(callback);
      if (frames.delete(id)) calls.canceledFrames += 1;
    },
  };

  class Scanner {
    static NO_QR_CODE_FOUND = QrScanner.NO_QR_CODE_FOUND;

    static async scanImage() {
      calls.packageScan += 1;
      assert.fail('adapter must not enter the pinned scanImage pre-draw await');
    }

    constructor() {
      calls.construct += 1;
    }
  }
  Object.defineProperty(Scanner, '_disableBarcodeDetector', {
    configurable: true,
    get() { return false; },
    set(value) { calls.staticWrites.push(value); },
  });

  const cameraSource = Object.hasOwn(options, 'camera') ? options.camera : stream;
  const workerSource = Object.hasOwn(options, 'workerResult') ? options.workerResult : worker;
  const dependencies = {
    getUserMedia(constraints) {
      calls.camera += 1;
      events.push('camera-request');
      return typeof cameraSource === 'function' ? cameraSource(constraints) : cameraSource;
    },
    createWorker() {
      calls.worker += 1;
      events.push('worker-create');
      return typeof workerSource === 'function' ? workerSource() : workerSource;
    },
    createCanvas() {
      calls.canvas += 1;
      events.push('canvas-create');
      return canvas;
    },
    requestAnimationFrame(callback) {
      const id = nextFrameId++;
      calls.frameRequests += 1;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame(id) {
      const callback = frames.get(id);
      if (callback) canceledCallbacks.push(callback);
      if (frames.delete(id)) calls.canceledFrames += 1;
    },
    setDecodeTimeout(callback, delay) {
      const id = nextDecodeTimerId++;
      calls.decodeTimeouts.push(delay);
      decodeTimers.set(id, callback);
      return id;
    },
    clearDecodeTimeout(id) {
      calls.decodeTimeoutClears += 1;
      decodeTimers.delete(id);
    },
  };

  return {
    Scanner,
    calls,
    canceledCallbacks,
    canvas,
    clearCalls,
    dependencies,
    decodeTimers,
    events,
    frameCallbacks: frames,
    stream,
    track,
    video,
    worker,
    fireNextFrame() {
      const entry = frames.entries().next().value;
      assert.ok(entry, 'a frame callback should be scheduled');
      const [id, callback] = entry;
      frames.delete(id);
      callback(0, { presentedFrames: id });
      return callback;
    },
  };
}

test('scanner does not construct the continuous package scanner or mutate package and frame APIs', async () => {
  const camera = deferred();
  const harness = scannerHarness({ camera: camera.promise });
  const originalScanImage = harness.Scanner.scanImage;
  const originalRequestFrame = harness.video.requestVideoFrameCallback;
  const originalCancelFrame = harness.video.cancelVideoFrameCallback;
  const adapter = createQrScanner(
    harness.video,
    () => assert.fail('must not emit'),
    () => {},
    harness.Scanner,
    harness.dependencies,
  );
  const start = adapter.start();

  try {
    assert.equal(harness.calls.camera, 1);
    assert.equal(harness.calls.construct, 0);
    assert.deepEqual(harness.calls.staticWrites, []);
    assert.equal(harness.Scanner.scanImage, originalScanImage);
    assert.equal(harness.video.requestVideoFrameCallback, originalRequestFrame);
    assert.equal(harness.video.cancelVideoFrameCallback, originalCancelFrame);
  } finally {
    adapter.destroy();
    camera.resolve(harness.stream);
    await start;
    await flushScannerTasks();
  }
});

test('scanner requests one environment camera, one worker, one canvas, and keeps decoding single-flight', async () => {
  const firstScan = deferred();
  const secondScan = deferred();
  const constraints = [];
  const harness = scannerHarness({
    camera(value) {
      constraints.push(value);
      return harness.stream;
    },
    scans: [firstScan.promise, secondScan.promise],
  });
  const payloads = [];
  const errors = [];
  const adapter = createQrScanner(
    harness.video,
    (payload) => payloads.push(payload),
    (error) => errors.push(error),
    harness.Scanner,
    harness.dependencies,
  );

  await Promise.all([adapter.start(), adapter.start()]);
  assert.deepEqual(constraints, [{
    audio: false,
    video: { facingMode: { ideal: 'environment' } },
  }]);
  assert.equal(harness.calls.camera, 1);
  assert.equal(harness.calls.worker, 1);
  assert.equal(harness.calls.canvas, 1);
  assert.equal(harness.calls.play, 1);
  assert.equal(harness.video.srcObject, harness.stream);
  assert.equal(harness.video.playsInline, true);
  assert.equal(harness.video.muted, true);
  assert.equal(harness.frameCallbacks.size, 1);

  const enteredFrame = harness.fireNextFrame();
  await flushScannerTasks();
  enteredFrame();
  await flushScannerTasks();
  assert.equal(harness.calls.scan, 1);
  assert.equal(harness.calls.maxInFlight, 1);
  assert.equal(harness.calls.packageScan, 0);
  assert.equal(harness.calls.workerMessages[0].message.type, 'decode');
  assert.equal(harness.calls.workerMessages[0].message.data.width, 2);
  assert.equal(harness.calls.workerMessages[0].message.data.height, 2);
  assert.equal(
    harness.calls.workerMessages[0].transfer[0],
    harness.calls.workerMessages[0].message.data.data.buffer,
  );

  firstScan.reject(QrScanner.NO_QR_CODE_FOUND);
  await flushScannerTasks();
  assert.equal(harness.frameCallbacks.size, 1, 'no-code should schedule exactly one retry after settlement');
  harness.fireNextFrame();
  await flushScannerTasks();
  assert.equal(harness.calls.scan, 2);
  assert.equal(harness.calls.maxInFlight, 1);

  secondScan.resolve({ data: VALID_PAYLOAD, cornerPoints: [] });
  await flushScannerTasks();
  assert.deepEqual(payloads, [VALID_PAYLOAD]);
  assert.deepEqual(errors, []);
  assert.equal(harness.frameCallbacks.size, 0);
  assert.equal(harness.calls.trackStops, 1);
  assert.equal(harness.calls.workerStops, 1);
  assert.equal(harness.canvas.width, 0);
  assert.equal(harness.canvas.height, 0);
});

test('snapshot canvas backing store is erased immediately after direct worker handoff', async () => {
  const decode = deferred();
  const harness = scannerHarness({ scans: [decode.promise] });
  const adapter = createQrScanner(
    harness.video,
    () => assert.fail('pending decode must not emit'),
    () => assert.fail('pending decode must not error'),
    harness.Scanner,
    harness.dependencies,
  );

  await adapter.start();
  harness.fireNextFrame();

  assert.equal(harness.calls.workerMessages.length, 1);
  assert.equal(harness.canvas.width, 0);
  assert.equal(harness.canvas.height, 0);

  adapter.destroy();
  decode.resolve(null);
  await flushScannerTasks();
});

test('destroy before camera resolution prevents later worker, canvas, play, and scan allocation', async () => {
  const camera = deferred();
  const harness = scannerHarness({ camera: camera.promise });
  const adapter = createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies);
  const start = adapter.start();

  adapter.destroy();
  assert.equal(harness.calls.worker, 0);
  assert.equal(harness.calls.canvas, 0);
  camera.resolve(harness.stream);
  await start;
  await flushScannerTasks();

  assert.equal(harness.calls.trackStops, 1);
  assert.equal(harness.calls.worker, 0);
  assert.equal(harness.calls.canvas, 0);
  assert.equal(harness.calls.play, 0);
  assert.equal(harness.calls.scan, 0);
  assert.equal(harness.video.srcObject, null);
});

test('destroy before worker resolution disposes the late worker without allocating a canvas or scan', async () => {
  const worker = deferred();
  const harness = scannerHarness({ workerResult: worker.promise });
  const adapter = createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies);
  const start = adapter.start();
  await flushScannerTasks();
  assert.equal(harness.calls.worker, 1);

  adapter.destroy();
  assert.equal(harness.calls.trackStops, 1);
  worker.resolve(harness.worker);
  await start;
  await flushScannerTasks();

  assert.equal(harness.calls.workerStops, 1);
  assert.equal(harness.calls.canvas, 0);
  assert.equal(harness.calls.play, 0);
  assert.equal(harness.calls.scan, 0);
});

test('destroy during video play synchronously makes camera, worker, and canvas inert', async () => {
  const play = deferred();
  const harness = scannerHarness({ play: play.promise });
  const adapter = createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies);
  const start = adapter.start();
  await flushScannerTasks();
  assert.equal(harness.calls.play, 1);

  adapter.destroy();
  assert.equal(harness.calls.trackStops, 1);
  assert.equal(harness.calls.workerStops, 1);
  assert.deepEqual(harness.clearCalls[0], [0, 0, 320, 240]);
  assert.equal(harness.canvas.width, 0);
  assert.equal(harness.canvas.height, 0);
  assert.equal(harness.video.srcObject, null);
  assert.equal(harness.frameCallbacks.size, 0);

  play.resolve();
  await start;
  await flushScannerTasks();
  assert.equal(harness.calls.scan, 0);
});

test('destroy during decode prevents late settlement, consumers, and another frame', async () => {
  const scan = deferred();
  const harness = scannerHarness({ scans: [scan.promise] });
  const payloads = [];
  const errors = [];
  const adapter = createQrScanner(
    harness.video,
    (payload) => payloads.push(payload),
    (error) => errors.push(error),
    harness.Scanner,
    harness.dependencies,
  );
  await adapter.start();
  harness.fireNextFrame();
  await flushScannerTasks();
  assert.equal(harness.calls.scan, 1);

  adapter.destroy();
  assert.equal(harness.calls.trackStops, 1);
  assert.equal(harness.calls.workerStops, 1);
  assert.equal(harness.canvas.width, 0);
  scan.resolve({ data: VALID_PAYLOAD, cornerPoints: [] });
  await flushScannerTasks();

  assert.deepEqual(payloads, []);
  assert.deepEqual(errors, []);
  assert.equal(harness.calls.scan, 1);
  assert.equal(harness.frameCallbacks.size, 0);
});

test('destroy cancels a scheduled retry and a stale callback cannot restart decoding', async () => {
  const harness = scannerHarness({
    scans: [() => { throw QrScanner.NO_QR_CODE_FOUND; }],
  });
  delete harness.video.requestVideoFrameCallback;
  delete harness.video.cancelVideoFrameCallback;
  const adapter = createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies);
  await adapter.start();
  harness.fireNextFrame();
  await flushScannerTasks();
  assert.equal(harness.frameCallbacks.size, 1);
  const staleFrame = [...harness.frameCallbacks.values()][0];

  adapter.destroy();
  assert.equal(harness.frameCallbacks.size, 0);
  staleFrame();
  await flushScannerTasks();

  assert.equal(harness.calls.scan, 1);
  assert.equal(harness.calls.canceledFrames, 1);
});

test('camera permission rejection reports one safe terminal error without allocating decoder resources', async () => {
  const denial = Object.assign(new Error('private browser detail'), { name: 'NotAllowedError' });
  const harness = scannerHarness({ camera: () => Promise.reject(denial) });
  const errors = [];
  const adapter = createQrScanner(
    harness.video,
    () => assert.fail('must not emit'),
    (error) => errors.push(error),
    harness.Scanner,
    harness.dependencies,
  );

  await adapter.start();
  await flushScannerTasks();
  assert.deepEqual(errors, [{ code: 'CAMERA_DENIED' }]);
  assert.equal(harness.calls.worker, 0);
  assert.equal(harness.calls.canvas, 0);
  assert.equal(harness.video.srcObject, null);
});

test('worker creation rejection stops the acquired camera and reports the original error once', async () => {
  const original = new Error('worker initialization failed');
  const harness = scannerHarness({ workerResult: () => Promise.reject(original) });
  const errors = [];
  const adapter = createQrScanner(
    harness.video,
    () => assert.fail('must not emit'),
    (error) => errors.push(error),
    harness.Scanner,
    harness.dependencies,
  );

  await adapter.start();
  await flushScannerTasks();
  assert.deepEqual(errors, [original]);
  assert.equal(harness.calls.trackStops, 1);
  assert.equal(harness.calls.canvas, 0);
});

test('invalid payload and decoder rejection notify only after privacy cleanup', async () => {
  const decoderError = new Error('decoder failed');
  for (const [scan, expected] of [
    [{ data: 'https://example.com/person/maya', cornerPoints: [] }, { code: 'INVALID_QR' }],
    [() => { throw decoderError; }, decoderError],
  ]) {
    const harness = scannerHarness({ scans: [scan] });
    const errors = [];
    const adapter = createQrScanner(
      harness.video,
      () => assert.fail('must not emit'),
      (error) => {
        errors.push(error);
        assert.equal(harness.track.readyState, 'ended');
        assert.equal(harness.worker.terminated, true);
        assert.equal(harness.canvas.width, 0);
        assert.equal(harness.video.srcObject, null);
      },
      harness.Scanner,
      harness.dependencies,
    );
    await adapter.start();
    harness.fireNextFrame();
    await flushScannerTasks();
    assert.deepEqual(errors, [expected]);
  }
});

test('throwing success and error consumers are contained without unhandled rejections', async () => {
  let payloadCalls = 0;
  let errorCalls = 0;
  const unhandled = await captureUnhandledRejections(async () => {
    const validHarness = scannerHarness({
      scans: [{ data: VALID_PAYLOAD, cornerPoints: [{ x: 1, y: 2 }] }],
    });
    const valid = createQrScanner(
      validHarness.video,
      () => {
        payloadCalls += 1;
        assert.equal(validHarness.track.readyState, 'ended');
        assert.equal(validHarness.worker.terminated, true);
        throw new Error('payload consumer failed');
      },
      () => assert.fail('must not error'),
      validHarness.Scanner,
      validHarness.dependencies,
    );
    await valid.start();
    validHarness.fireNextFrame();

    const errorHarness = scannerHarness({ scans: [() => { throw new Error('decode failed'); }] });
    const invalid = createQrScanner(
      errorHarness.video,
      () => assert.fail('must not emit'),
      () => {
        errorCalls += 1;
        assert.equal(errorHarness.track.readyState, 'ended');
        assert.equal(errorHarness.worker.terminated, true);
        throw new Error('error consumer failed');
      },
      errorHarness.Scanner,
      errorHarness.dependencies,
    );
    await invalid.start();
    errorHarness.fireNextFrame();
  });

  assert.equal(payloadCalls, 1);
  assert.equal(errorCalls, 1);
  assert.deepEqual(unhandled, []);
});

test('different videos scan concurrently without shared scanner static mutation', async () => {
  const secondPayload = VALID_PAYLOAD.replace('123456', '654321');
  const first = scannerHarness({ scans: [{ data: VALID_PAYLOAD, cornerPoints: [] }] });
  const second = scannerHarness({ scans: [{ data: secondPayload, cornerPoints: [] }] });
  class SharedScanner {
    static NO_QR_CODE_FOUND = QrScanner.NO_QR_CODE_FOUND;
    static async scanImage() { assert.fail('adapter must not call package scanImage'); }
    constructor() { assert.fail('continuous scanner must not be constructed'); }
  }
  Object.defineProperty(SharedScanner, '_disableBarcodeDetector', {
    configurable: true,
    writable: true,
    value: 'unchanged',
  });
  const originalScanImage = SharedScanner.scanImage;
  const payloads = [];
  const firstAdapter = createQrScanner(
    first.video,
    (payload) => payloads.push(payload),
    () => {},
    SharedScanner,
    first.dependencies,
  );
  const secondAdapter = createQrScanner(
    second.video,
    (payload) => payloads.push(payload),
    () => {},
    SharedScanner,
    second.dependencies,
  );

  await Promise.all([firstAdapter.start(), secondAdapter.start()]);
  first.fireNextFrame();
  second.fireNextFrame();
  await flushScannerTasks();

  assert.deepEqual(payloads.sort(), [VALID_PAYLOAD, secondPayload].sort());
  assert.equal(SharedScanner.scanImage, originalScanImage);
  assert.equal(SharedScanner._disableBarcodeDetector, 'unchanged');
  assert.equal(first.calls.workerStops, 1);
  assert.equal(second.calls.workerStops, 1);
});

test('same video remains exclusively owned through late cleanup and is reusable afterward', async () => {
  const camera = deferred();
  const harness = scannerHarness({ camera: camera.promise });
  const first = createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies);
  const start = first.start();
  first.destroy();

  assert.throws(
    () => createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies),
    /Camera view already has a scanner/,
  );

  camera.resolve(harness.stream);
  await start;
  await flushScannerTasks();
  const replacementHarness = scannerHarness({ video: harness.video });
  const replacement = createQrScanner(
    harness.video,
    () => {},
    () => {},
    replacementHarness.Scanner,
    replacementHarness.dependencies,
  );
  replacement.destroy();
  await flushScannerTasks();
});

test('actual pinned scanImage cannot redraw, allocate, or post after destroy wins its initial await gap', async () => {
  const globalNames = ['Worker', 'Image', 'HTMLVideoElement', 'HTMLCanvasElement', 'SVGImageElement'];
  const descriptors = new Map(globalNames.map(
    (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)],
  ));
  const events = [];

  class WorkerDouble {
    constructor() {
      this.listeners = new Map();
      this.terminated = false;
    }
    addEventListener(type, listener) { this.listeners.set(type, listener); }
    removeEventListener(type, listener) {
      if (this.listeners.get(type) === listener) this.listeners.delete(type);
    }
    postMessage(message) {
      if (message.type !== 'decode') return;
      events.push(this.terminated ? 'post-after-terminate' : 'post-before-terminate');
      queueMicrotask(() => this.listeners.get('message')?.({
        data: {
          id: message.id,
          type: 'qrResult',
          data: VALID_PAYLOAD,
          cornerPoints: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
        },
      }));
    }
    terminate() {
      this.terminated = true;
      events.push('worker-terminate');
    }
  }
  class ImageDouble {}
  class VideoDouble {
    constructor() {
      this.srcObject = null;
      this.playsInline = false;
      this.muted = false;
      this.paused = true;
      this.videoWidth = 2;
      this.videoHeight = 2;
      this.frames = new Map();
      this.nextFrameId = 1;
    }
    async play() { this.paused = false; }
    pause() { this.paused = true; }
    requestVideoFrameCallback(callback) {
      const id = this.nextFrameId++;
      this.frames.set(id, callback);
      return id;
    }
    cancelVideoFrameCallback(id) { this.frames.delete(id); }
    fireFrame() {
      const [id, callback] = this.frames.entries().next().value;
      this.frames.delete(id);
      callback();
    }
  }
  class CanvasDouble {
    constructor() {
      this.width = 2;
      this.height = 2;
      this.context = {
        imageSmoothingEnabled: true,
        clearRect() { events.push('canvas-clear'); },
        drawImage() { events.push('draw'); },
        getImageData() {
          events.push('image-data');
          return { data: new Uint8ClampedArray(16), width: 2, height: 2 };
        },
      };
    }
    getContext() { return this.context; }
  }
  class SvgDouble {}

  Object.defineProperties(globalThis, {
    Worker: { configurable: true, writable: true, value: WorkerDouble },
    Image: { configurable: true, writable: true, value: ImageDouble },
    HTMLVideoElement: { configurable: true, writable: true, value: VideoDouble },
    HTMLCanvasElement: { configurable: true, writable: true, value: CanvasDouble },
    SVGImageElement: { configurable: true, writable: true, value: SvgDouble },
  });

  try {
    const track = {
      readyState: 'live',
      stop() { this.readyState = 'ended'; },
    };
    const stream = { getTracks: () => [track] };
    const canvas = new CanvasDouble();
    const video = new VideoDouble();
    const adapter = createQrScanner(
      video,
      () => assert.fail('destroyed scan must not emit'),
      () => assert.fail('destroyed scan must not error'),
      QrScanner,
      {
        getUserMedia: () => stream,
        createCanvas: () => canvas,
      },
    );

    await adapter.start();
    video.fireFrame();
    adapter.destroy();
    await flushScannerTasks();

    const terminateIndex = events.indexOf('worker-terminate');
    assert.ok(terminateIndex >= 0);
    assert.equal(events.slice(terminateIndex + 1).includes('draw'), false);
    assert.equal(events.slice(terminateIndex + 1).includes('image-data'), false);
    assert.equal(events.includes('post-after-terminate'), false);
    assert.equal(canvas.width, 0);
    assert.equal(canvas.height, 0);
  } finally {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});

test('synchronous getUserMedia re-entry sees the installed start latch and creates one resource set', async () => {
  let adapter;
  let nestedStart;
  let reentered = false;
  const harness = scannerHarness({
    camera() {
      if (!reentered) {
        reentered = true;
        nestedStart = adapter.start();
      }
      return harness.stream;
    },
  });
  adapter = createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies);

  const outerStart = adapter.start();
  await Promise.all([outerStart, nestedStart]);
  assert.equal(harness.calls.camera, 1);
  assert.equal(harness.calls.worker, 1);
  assert.equal(harness.calls.canvas, 1);
  assert.equal(harness.calls.play, 1);
  adapter.destroy();
});

test('throwing track stop defers notification and ownership release until retry makes camera inert', async () => {
  let attempts = 0;
  const track = {
    readyState: 'live',
    stop() {
      attempts += 1;
      if (attempts === 1) throw new Error('transient stop failure');
      this.readyState = 'ended';
    },
  };
  const retries = [];
  const harness = scannerHarness({
    track,
    scans: [{ data: 'not-ddx', cornerPoints: [] }],
  });
  harness.dependencies.scheduleTeardownRetry = (callback) => {
    retries.push(callback);
    return retries.length;
  };
  harness.dependencies.cancelTeardownRetry = () => {};
  const errors = [];
  const adapter = createQrScanner(
    harness.video,
    () => assert.fail('must not emit'),
    (error) => errors.push(error),
    harness.Scanner,
    harness.dependencies,
  );

  await adapter.start();
  harness.fireNextFrame();
  await flushScannerTasks();
  assert.deepEqual(errors, []);
  assert.equal(harness.video.srcObject, harness.stream);
  assert.throws(
    () => createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies),
    /Camera view already has a scanner/,
  );
  assert.equal(retries.length, 1);

  retries.shift()();
  await flushScannerTasks();
  assert.deepEqual(errors, [{ code: 'INVALID_QR' }]);
  assert.equal(harness.video.srcObject, null);
  const replacement = createQrScanner(
    harness.video,
    () => {},
    () => {},
    harness.Scanner,
    harness.dependencies,
  );
  replacement.destroy();
  adapter.destroy();
});

test('non-throwing stop with live readyState retries before detach and notification', async () => {
  let attempts = 0;
  const track = {
    readyState: 'live',
    stop() {
      attempts += 1;
      if (attempts === 2) this.readyState = 'ended';
    },
  };
  const retries = [];
  const harness = scannerHarness({
    track,
    scans: [{ data: 'not-ddx', cornerPoints: [] }],
  });
  harness.dependencies.scheduleTeardownRetry = (callback) => {
    retries.push(callback);
    return retries.length;
  };
  harness.dependencies.cancelTeardownRetry = () => {};
  const errors = [];
  const adapter = createQrScanner(
    harness.video,
    () => assert.fail('must not emit'),
    (error) => errors.push(error),
    harness.Scanner,
    harness.dependencies,
  );

  await adapter.start();
  harness.fireNextFrame();
  await flushScannerTasks();
  assert.deepEqual(errors, []);
  assert.equal(harness.video.srcObject, harness.stream);
  assert.equal(retries.length, 1);

  retries.shift()();
  await flushScannerTasks();
  assert.deepEqual(errors, [{ code: 'INVALID_QR' }]);
  assert.equal(harness.video.srcObject, null);
  adapter.destroy();
});

test('reentrant destroy from track.stop cannot release video ownership before outer cleanup is inert', async () => {
  let adapter;
  let harness;
  let replacement = null;
  let replacementError = null;
  let reentered = false;
  const track = {
    readyState: 'live',
    stop() {
      if (!reentered) {
        reentered = true;
        adapter.destroy();
        try {
          replacement = createQrScanner(
            harness.video,
            () => {},
            () => {},
            harness.Scanner,
            harness.dependencies,
          );
        } catch (error) {
          replacementError = error;
        }
      }
      this.readyState = 'ended';
    },
  };
  harness = scannerHarness({ track });
  adapter = createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies);
  await adapter.start();
  await flushScannerTasks();

  adapter.destroy();
  assert.match(replacementError?.message ?? '', /Camera view already has a scanner/);
  assert.equal(replacement, null);
  assert.equal(harness.worker.terminated, true);
  assert.equal(harness.canvas.width, 0);
});

test('async payload and error consumer rejections are contained', async () => {
  const unhandled = await captureUnhandledRejections(async () => {
    const validHarness = scannerHarness({
      scans: [{ data: VALID_PAYLOAD, cornerPoints: [] }],
    });
    const valid = createQrScanner(
      validHarness.video,
      async () => { throw new Error('async payload consumer failed'); },
      () => assert.fail('must not error'),
      validHarness.Scanner,
      validHarness.dependencies,
    );
    await valid.start();
    validHarness.fireNextFrame();

    const errorHarness = scannerHarness({
      scans: [{ data: 'not-ddx', cornerPoints: [] }],
    });
    const invalid = createQrScanner(
      errorHarness.video,
      () => assert.fail('must not emit'),
      async () => { throw new Error('async error consumer failed'); },
      errorHarness.Scanner,
      errorHarness.dependencies,
    );
    await invalid.start();
    errorHarness.fireNextFrame();
  });
  assert.deepEqual(unhandled, []);
});

test('worker, canvas, and play SecurityError values are not remapped as camera denial', async () => {
  for (const phase of ['worker', 'canvas', 'play']) {
    const original = Object.assign(new Error(phase + ' security failure'), { name: 'SecurityError' });
    const harness = scannerHarness({
      ...(phase === 'worker' ? { workerResult: () => Promise.reject(original) } : {}),
      ...(phase === 'play' ? { play: () => Promise.reject(original) } : {}),
    });
    if (phase === 'canvas') {
      harness.dependencies.createCanvas = () => { throw original; };
    }
    const errors = [];
    const adapter = createQrScanner(
      harness.video,
      () => assert.fail('must not emit'),
      (error) => errors.push(error),
      harness.Scanner,
      harness.dependencies,
    );
    await adapter.start();
    await flushScannerTasks();
    assert.equal(errors[0], original, phase + ' error identity should be preserved');
  }
});

test('late play settlement re-pauses terminal video before ownership release', async () => {
  const play = deferred();
  let harness;
  harness = scannerHarness({
    play: () => play.promise.then(() => {
      harness.video.paused = false;
    }),
  });
  const adapter = createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies);
  const start = adapter.start();
  await flushScannerTasks();
  adapter.destroy();
  assert.equal(harness.video.paused, true);
  assert.throws(
    () => createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies),
    /Camera view already has a scanner/,
  );

  play.resolve();
  await start;
  await flushScannerTasks();
  assert.equal(harness.video.paused, true);
  assert.equal(harness.calls.pause, 2);
  const replacement = createQrScanner(
    harness.video,
    () => {},
    () => {},
    harness.Scanner,
    harness.dependencies,
  );
  replacement.destroy();
});

test('throwing worker terminate retains notification and ownership until a later terminate proves inertness', async () => {
  const retries = [];
  const pendingDecode = deferred();
  const original = new Error('worker failed with transferred frame pending');
  let terminateAttempts = 0;
  let closeAttempts = 0;
  const harness = scannerHarness({ scans: [pendingDecode.promise] });
  harness.worker.terminate = function terminate() {
    terminateAttempts += 1;
    if (terminateAttempts === 1) throw new Error('transient terminate failure');
    this.terminated = true;
  };
  harness.worker.close = () => { closeAttempts += 1; };
  harness.dependencies.scheduleTeardownRetry = (callback) => {
    retries.push(callback);
    return retries.length;
  };
  harness.dependencies.cancelTeardownRetry = () => {};
  const errors = [];
  const adapter = createQrScanner(
    harness.video,
    () => assert.fail('must not emit'),
    (error) => errors.push(error),
    harness.Scanner,
    harness.dependencies,
  );

  await adapter.start();
  harness.fireNextFrame();
  for (const listener of harness.worker.listeners.error) listener(original);
  await flushScannerTasks();

  assert.equal(harness.calls.workerMessages.length, 1);
  assert.equal(terminateAttempts, 1);
  assert.equal(closeAttempts, 1, 'close may be attempted but cannot prove a Worker inert');
  assert.equal(harness.worker.terminated, false);
  assert.deepEqual(errors, []);
  assert.throws(
    () => createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies),
    /Camera view already has a scanner/,
  );
  assert.equal(retries.length, 1);

  retries.shift()();
  await flushScannerTasks();
  assert.equal(terminateAttempts, 2);
  assert.equal(harness.worker.terminated, true);
  assert.deepEqual(errors, [original]);
  const replacement = createQrScanner(
    harness.video,
    () => {},
    () => {},
    harness.Scanner,
    harness.dependencies,
  );
  replacement.destroy();
  pendingDecode.resolve(null);
  await flushScannerTasks();
});

test('worker close fallback is bounded and never treated as proof of inertness', async () => {
  const retries = [];
  let closeAttempts = 0;
  const harness = scannerHarness();
  delete harness.worker.terminate;
  harness.worker.close = () => { closeAttempts += 1; };
  harness.dependencies.scheduleTeardownRetry = (callback) => {
    retries.push(callback);
    return retries.length;
  };
  harness.dependencies.cancelTeardownRetry = () => {};
  const adapter = createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies);

  await adapter.start();
  adapter.destroy();
  assert.equal(closeAttempts, 1);
  assert.equal(retries.length, 1);
  retries.shift()();
  assert.equal(retries.length, 1);
  retries.shift()();

  assert.equal(closeAttempts, 3);
  assert.equal(retries.length, 0, 'failed disposal must stop active polling after the bounded policy');
  assert.throws(
    () => createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies),
    /Camera view already has a scanner/,
  );
});

test('worker close message fallback is bounded and never treated as proof of inertness', async () => {
  const retries = [];
  const closeMessages = [];
  const harness = scannerHarness();
  delete harness.worker.terminate;
  const originalPostMessage = harness.worker.postMessage.bind(harness.worker);
  harness.worker.postMessage = (message, transfer) => {
    if (message?.type === 'close') closeMessages.push(message);
    else originalPostMessage(message, transfer);
  };
  harness.dependencies.scheduleTeardownRetry = (callback) => {
    retries.push(callback);
    return retries.length;
  };
  harness.dependencies.cancelTeardownRetry = () => {};
  const adapter = createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies);

  await adapter.start();
  adapter.destroy();
  assert.equal(closeMessages.length, 1);
  assert.equal(retries.length, 1);
  retries.shift()();
  assert.equal(retries.length, 1);
  retries.shift()();

  assert.deepEqual(closeMessages, [{ type: 'close' }, { type: 'close' }, { type: 'close' }]);
  assert.equal(retries.length, 0, 'an unacknowledged close message must not poll forever');
  assert.throws(
    () => createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies),
    /Camera view already has a scanner/,
  );
});

test('silent worker decode times out at ten seconds and clears every listener and timer before error delivery', async () => {
  const silentDecode = deferred();
  const harness = scannerHarness({ scans: [silentDecode.promise] });
  const errors = [];
  const adapter = createQrScanner(
    harness.video,
    () => assert.fail('silent worker must not emit'),
    (error) => errors.push(error),
    harness.Scanner,
    harness.dependencies,
  );

  try {
    await adapter.start();
    harness.fireNextFrame();
    assert.deepEqual(harness.calls.decodeTimeouts, [10_000]);
    assert.equal(harness.decodeTimers.size, 1);

    const timeout = harness.decodeTimers.values().next().value;
    timeout();
    await flushScannerTasks();

    assert.equal(errors.length, 1);
    assert.equal(errors[0]?.message, 'Scanner error: timeout');
    assert.equal(harness.worker.terminated, true);
    assert.equal(harness.video.srcObject, null);
    assert.equal(harness.decodeTimers.size, 0);
    assert.equal(harness.calls.decodeTimeoutClears, 1);
    assert.equal(harness.worker.listeners.message.size, 0);
    assert.equal(harness.worker.listeners.error.size, 0);
    assert.equal(harness.worker.listeners.messageerror.size, 0);
  } finally {
    adapter.destroy();
    silentDecode.resolve(null);
    await flushScannerTasks();
  }
});

test('worker messageerror clears the decode timeout and listeners before preserving the original error', async () => {
  const silentDecode = deferred();
  const harness = scannerHarness({ scans: [silentDecode.promise] });
  const original = Object.assign(new Error('worker could not deserialize result'), { type: 'messageerror' });
  const errors = [];
  const adapter = createQrScanner(
    harness.video,
    () => assert.fail('messageerror worker must not emit'),
    (error) => errors.push(error),
    harness.Scanner,
    harness.dependencies,
  );

  try {
    await adapter.start();
    harness.fireNextFrame();
    for (const listener of harness.worker.listeners.messageerror) listener(original);
    await flushScannerTasks();

    assert.equal(errors[0], original);
    assert.equal(harness.decodeTimers.size, 0);
    assert.equal(harness.calls.decodeTimeoutClears, 1);
    assert.equal(harness.worker.listeners.message.size, 0);
    assert.equal(harness.worker.listeners.error.size, 0);
    assert.equal(harness.worker.listeners.messageerror.size, 0);
  } finally {
    adapter.destroy();
    silentDecode.resolve(null);
    await flushScannerTasks();
  }
});

test('permanently live track stops after bounded attempts without notification, detachment, or ownership release', async () => {
  const retries = [];
  let stopAttempts = 0;
  const track = {
    readyState: 'live',
    stop() { stopAttempts += 1; },
  };
  const harness = scannerHarness({
    track,
    scans: [{ data: 'not-ddx', cornerPoints: [] }],
  });
  harness.dependencies.scheduleTeardownRetry = (callback) => {
    retries.push(callback);
    return retries.length;
  };
  harness.dependencies.cancelTeardownRetry = () => {};
  const errors = [];
  const adapter = createQrScanner(
    harness.video,
    () => assert.fail('must not emit'),
    (error) => errors.push(error),
    harness.Scanner,
    harness.dependencies,
  );

  await adapter.start();
  harness.fireNextFrame();
  await flushScannerTasks();
  assert.equal(stopAttempts, 1);
  assert.equal(retries.length, 1);
  retries.shift()();
  assert.equal(stopAttempts, 2);
  assert.equal(retries.length, 1);
  retries.shift()();

  assert.equal(stopAttempts, 3);
  assert.equal(retries.length, 0, 'permanent live tracks must not maintain an active polling loop');
  assert.deepEqual(errors, []);
  assert.equal(harness.video.srcObject, harness.stream);
  assert.throws(
    () => createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies),
    /Camera view already has a scanner/,
  );
});

test('explicit destroy re-audits an exhausted stream and releases it when its track later ends', async () => {
  const retries = [];
  let stopAttempts = 0;
  const track = {
    readyState: 'live',
    stop() { stopAttempts += 1; },
  };
  const harness = scannerHarness({
    track,
    scans: [{ data: 'not-ddx', cornerPoints: [] }],
  });
  harness.dependencies.scheduleTeardownRetry = (callback) => {
    retries.push(callback);
    return retries.length;
  };
  harness.dependencies.cancelTeardownRetry = () => {};
  const errors = [];
  const adapter = createQrScanner(
    harness.video,
    () => assert.fail('must not emit'),
    (error) => errors.push(error),
    harness.Scanner,
    harness.dependencies,
  );

  await adapter.start();
  harness.fireNextFrame();
  await flushScannerTasks();
  retries.shift()();
  retries.shift()();
  assert.equal(stopAttempts, 3);
  assert.equal(retries.length, 0);
  assert.deepEqual(errors, []);
  assert.equal(harness.video.srcObject, harness.stream);

  track.readyState = 'ended';
  adapter.destroy();
  await flushScannerTasks();

  assert.equal(stopAttempts, 3, 'an already-ended track needs no additional stop call');
  assert.equal(retries.length, 0, 'an inert re-audit needs no polling timer');
  assert.equal(harness.video.srcObject, null);
  assert.deepEqual(errors, [{ code: 'INVALID_QR' }]);
  const replacement = createQrScanner(
    harness.video,
    () => {},
    () => {},
    harness.Scanner,
    harness.dependencies,
  );
  replacement.destroy();
});

test('explicit destroy re-audits an exhausted worker and releases it after terminate starts succeeding', async () => {
  const retries = [];
  let terminateAttempts = 0;
  let canTerminate = false;
  const harness = scannerHarness({ scans: [{ data: 'not-ddx', cornerPoints: [] }] });
  harness.worker.terminate = function terminate() {
    terminateAttempts += 1;
    if (!canTerminate) throw new Error('worker still busy');
    this.terminated = true;
  };
  harness.dependencies.scheduleTeardownRetry = (callback) => {
    retries.push(callback);
    return retries.length;
  };
  harness.dependencies.cancelTeardownRetry = () => {};
  const errors = [];
  const adapter = createQrScanner(
    harness.video,
    () => assert.fail('must not emit'),
    (error) => errors.push(error),
    harness.Scanner,
    harness.dependencies,
  );

  await adapter.start();
  harness.fireNextFrame();
  await flushScannerTasks();
  retries.shift()();
  retries.shift()();
  assert.equal(terminateAttempts, 3);
  assert.equal(retries.length, 0);
  assert.deepEqual(errors, []);

  canTerminate = true;
  adapter.destroy();
  await flushScannerTasks();

  assert.equal(terminateAttempts, 4);
  assert.equal(harness.worker.terminated, true);
  assert.equal(retries.length, 0);
  assert.deepEqual(errors, [{ code: 'INVALID_QR' }]);
  const replacement = createQrScanner(
    harness.video,
    () => {},
    () => {},
    harness.Scanner,
    harness.dependencies,
  );
  replacement.destroy();
});

test('persistent explicit re-audit stays bounded and reentrant destroy cannot reset its budget', async () => {
  const retries = [];
  let adapter;
  let stopAttempts = 0;
  const track = {
    readyState: 'live',
    stop() {
      stopAttempts += 1;
      adapter.destroy();
    },
  };
  const harness = scannerHarness({
    track,
    scans: [{ data: 'not-ddx', cornerPoints: [] }],
  });
  harness.dependencies.scheduleTeardownRetry = (callback) => {
    retries.push(callback);
    return retries.length;
  };
  harness.dependencies.cancelTeardownRetry = () => {};
  const errors = [];
  adapter = createQrScanner(
    harness.video,
    () => assert.fail('must not emit'),
    (error) => errors.push(error),
    harness.Scanner,
    harness.dependencies,
  );

  await adapter.start();
  harness.fireNextFrame();
  await flushScannerTasks();
  retries.shift()();
  retries.shift()();
  assert.equal(stopAttempts, 3);
  assert.equal(retries.length, 0);

  adapter.destroy();
  assert.equal(stopAttempts, 4);
  assert.equal(retries.length, 1);
  adapter.destroy();
  assert.equal(stopAttempts, 4, 'an active retry blocks another explicit audit');
  assert.equal(retries.length, 1);
  retries.shift()();
  retries.shift()();

  assert.equal(stopAttempts, 6);
  assert.equal(retries.length, 0, 'the explicit re-audit has its own finite budget');
  assert.deepEqual(errors, []);
  assert.equal(harness.video.srcObject, harness.stream);
  assert.throws(
    () => createQrScanner(harness.video, () => {}, () => {}, harness.Scanner, harness.dependencies),
    /Camera view already has a scanner/,
  );
});

test('createQrScanner transfers one detached frame through the pinned worker protocol and wipes its canvas immediately', async () => {
  const channel = new MessageChannel();
  const messageSeen = deferred();
  const payloadSeen = deferred();
  let observedMessage = null;
  let senderBuffer = null;
  let workerTerminated = false;
  const worker = {
    addEventListener(type, listener) { channel.port1.addEventListener(type, listener); },
    removeEventListener(type, listener) { channel.port1.removeEventListener(type, listener); },
    postMessage(message, transfer) { channel.port1.postMessage(message, transfer); },
    terminate() {
      workerTerminated = true;
      channel.port1.close();
      channel.port2.close();
    },
  };
  const canvas = {
    width: 320,
    height: 240,
    getContext(kind) {
      assert.equal(kind, '2d');
      return {
        clearRect() {},
        drawImage() {},
        getImageData() {
          const data = new Uint8ClampedArray(16);
          senderBuffer = data.buffer;
          return { data, width: 2, height: 2 };
        },
      };
    },
  };
  channel.port1.start();
  channel.port2.addEventListener('message', (event) => {
    observedMessage = event.data;
    messageSeen.resolve();
    channel.port2.postMessage({
      id: event.data.id,
      type: 'qrResult',
      data: VALID_PAYLOAD,
      cornerPoints: [],
    });
  });
  channel.port2.start();

  const harness = scannerHarness({ canvas, worker });
  const payloads = [];
  const adapter = createQrScanner(
    harness.video,
    (payload) => {
      payloads.push(payload);
      payloadSeen.resolve();
    },
    () => assert.fail('valid transferred response must not error'),
    harness.Scanner,
    harness.dependencies,
  );

  try {
    await adapter.start();
    harness.fireNextFrame();

    assert.ok(senderBuffer instanceof ArrayBuffer);
    assert.equal(senderBuffer.byteLength, 0, 'structured-clone handoff must detach the sender buffer');
    assert.equal(canvas.width, 0);
    assert.equal(canvas.height, 0);

    await messageSeen.promise;
    assert.deepEqual(Object.keys(observedMessage).sort(), ['data', 'id', 'type']);
    assert.equal(observedMessage.id, 0);
    assert.equal(observedMessage.type, 'decode');
    assert.deepEqual(Object.keys(observedMessage.data).sort(), ['data', 'height', 'width']);
    assert.equal(observedMessage.data.width, 2);
    assert.equal(observedMessage.data.height, 2);
    assert.ok(observedMessage.data.data instanceof Uint8ClampedArray);
    assert.deepEqual([...observedMessage.data.data], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

    await payloadSeen.promise;
    assert.deepEqual(payloads, [VALID_PAYLOAD]);
    assert.equal(harness.calls.worker, 1);
    assert.equal(harness.calls.packageScan, 0);
    assert.equal(workerTerminated, true);
    assert.equal(harness.track.readyState, 'ended');
    assert.equal(harness.video.srcObject, null);
  } finally {
    adapter.destroy();
    channel.port1.close();
    channel.port2.close();
  }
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

function transientStorage(initial = null) {
  let value = initial;
  let available = true;
  let writes = 0;
  return {
    setAvailable(next) { available = next; },
    storedValue() { return value; },
    writeCount() { return writes; },
    getItem(key) {
      assert.equal(key, 'ddx.pendingScans.v1');
      if (!available) throw new DOMException('blocked', 'SecurityError');
      return value;
    },
    setItem(key, next) {
      assert.equal(key, 'ddx.pendingScans.v1');
      if (!available) throw new DOMException('quota', 'QuotaExceededError');
      value = next;
      writes += 1;
    },
    removeItem(key) {
      assert.equal(key, 'ddx.pendingScans.v1');
      if (!available) throw new DOMException('blocked', 'SecurityError');
      value = null;
    },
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

test('offline queue degrades to safe deduplicated memory when storage is disabled', () => {
  const disabledStorage = {
    getItem() { throw Object.assign(new Error('private security detail'), { name: 'SecurityError' }); },
    setItem() { throw Object.assign(new Error('private security detail'), { name: 'SecurityError' }); },
    removeItem() { throw Object.assign(new Error('private security detail'), { name: 'SecurityError' }); },
  };
  const queue = createOfflineScanQueue(disabledStorage);
  assert.deepEqual(queue.list(), []);
  assert.deepEqual(queue.enqueue(VALID_PAYLOAD, 'event-1', 10), {
    payload: VALID_PAYLOAD, eventId: 'event-1', queuedAt: 10,
  });
  queue.enqueue(VALID_PAYLOAD, 'event-1', 20);
  assert.deepEqual(queue.list(), [
    { payload: VALID_PAYLOAD, eventId: 'event-1', queuedAt: 10 },
  ]);
  assert.equal(queue.removeTerminal(VALID_PAYLOAD, 'event-1', { status: 'connected' }), true);
  assert.deepEqual(queue.list(), []);
  assert.doesNotThrow(() => queue.clear());
});

test('offline queue preserves sanitized memory state when persistence hits quota', () => {
  const initial = JSON.stringify([
    { payload: VALID_PAYLOAD, eventId: 'event-1', queuedAt: 1 },
    { payload: VALID_PAYLOAD, eventId: 'private-event', queuedAt: 2, email: 'private@example.com' },
  ]);
  const quotaStorage = {
    getItem() { return initial; },
    setItem() { throw Object.assign(new Error('private quota detail'), { name: 'QuotaExceededError' }); },
    removeItem() { throw Object.assign(new Error('private quota detail'), { name: 'QuotaExceededError' }); },
  };
  const queue = createOfflineScanQueue(quotaStorage);
  assert.deepEqual(queue.list(), [
    { payload: VALID_PAYLOAD, eventId: 'event-1', queuedAt: 1 },
  ]);
  queue.enqueue(VALID_PAYLOAD, 'event-2', 3);
  assert.deepEqual(queue.list(), [
    { payload: VALID_PAYLOAD, eventId: 'event-1', queuedAt: 1 },
    { payload: VALID_PAYLOAD, eventId: 'event-2', queuedAt: 3 },
  ]);
  assert.equal(queue.remove('missing', 'event'), false);
  assert.doesNotThrow(() => queue.clear());
  assert.deepEqual(queue.list(), []);
});

test('offline queue retries a failed removal and stale persisted data stays deleted after reload', () => {
  const initial = JSON.stringify([
    { payload: VALID_PAYLOAD, eventId: 'event-1', queuedAt: 1 },
  ]);
  const storage = transientStorage(initial);
  const queue = createOfflineScanQueue(storage);
  assert.deepEqual(queue.list(), [
    { payload: VALID_PAYLOAD, eventId: 'event-1', queuedAt: 1 },
  ]);

  storage.setAvailable(false);
  assert.equal(queue.removeTerminal(VALID_PAYLOAD, 'event-1', { status: 'connected' }), true);
  assert.equal(storage.storedValue(), initial);

  storage.setAvailable(true);
  assert.deepEqual(queue.list(), []);
  assert.deepEqual(JSON.parse(storage.storedValue()), []);
  assert.deepEqual(createOfflineScanQueue(storage).list(), []);
});

test('offline queue retries a failed enqueue and persists exact safe memory after recovery', () => {
  const storage = transientStorage();
  const queue = createOfflineScanQueue(storage);
  assert.deepEqual(queue.list(), []);
  storage.setAvailable(false);
  queue.enqueue(VALID_PAYLOAD, 'event-1', 10);
  assert.equal(storage.storedValue(), null);

  storage.setAvailable(true);
  const expected = [{ payload: VALID_PAYLOAD, eventId: 'event-1', queuedAt: 10 }];
  assert.deepEqual(queue.list(), expected);
  assert.deepEqual(JSON.parse(storage.storedValue()), expected);
  assert.deepEqual(createOfflineScanQueue(storage).list(), expected);
});

test('offline queue merges a safe enqueue with valid persisted entries after an initial read failure', () => {
  const storage = transientStorage(JSON.stringify([
    { payload: VALID_PAYLOAD, eventId: 'event-a', queuedAt: 1 },
    {
      payload: VALID_PAYLOAD,
      eventId: 'private-event',
      queuedAt: 2,
      attendeeEmail: 'private@example.com',
    },
  ]));
  storage.setAvailable(false);
  const queue = createOfflineScanQueue(storage);
  assert.deepEqual(queue.list(), []);
  queue.enqueue(VALID_PAYLOAD, 'new-event', 3);

  storage.setAvailable(true);
  const expected = [
    { payload: VALID_PAYLOAD, eventId: 'event-a', queuedAt: 1 },
    { payload: VALID_PAYLOAD, eventId: 'new-event', queuedAt: 3 },
  ];
  assert.deepEqual(queue.list(), expected);
  assert.deepEqual(JSON.parse(storage.storedValue()), expected);
  assert.doesNotMatch(storage.storedValue(), /private-event|attendeeEmail/);
  assert.deepEqual(createOfflineScanQueue(storage).list(), expected);
});

test('offline queue recovery deduplicates an enqueue already present in persisted data', () => {
  const storage = transientStorage(JSON.stringify([
    { payload: VALID_PAYLOAD, eventId: 'event-a', queuedAt: 1 },
    { payload: VALID_PAYLOAD, eventId: 'event-b', queuedAt: 2 },
  ]));
  storage.setAvailable(false);
  const queue = createOfflineScanQueue(storage);
  queue.enqueue(VALID_PAYLOAD, 'event-b', 99);

  storage.setAvailable(true);
  const expected = [
    { payload: VALID_PAYLOAD, eventId: 'event-a', queuedAt: 1 },
    { payload: VALID_PAYLOAD, eventId: 'event-b', queuedAt: 2 },
  ];
  assert.deepEqual(queue.list(), expected);
  assert.deepEqual(JSON.parse(storage.storedValue()), expected);
  assert.deepEqual(createOfflineScanQueue(storage).list(), expected);
});

test('offline queue records a tombstone when removal happens during an initial read failure', () => {
  const storage = transientStorage(JSON.stringify([
    { payload: VALID_PAYLOAD, eventId: 'event-a', queuedAt: 1 },
    { payload: VALID_PAYLOAD, eventId: 'event-b', queuedAt: 2 },
  ]));
  storage.setAvailable(false);
  const queue = createOfflineScanQueue(storage);
  assert.equal(queue.removeTerminal(VALID_PAYLOAD, 'event-a', { status: 'duplicate' }), true);

  storage.setAvailable(true);
  const expected = [
    { payload: VALID_PAYLOAD, eventId: 'event-b', queuedAt: 2 },
  ];
  assert.deepEqual(queue.list(), expected);
  assert.deepEqual(JSON.parse(storage.storedValue()), expected);
  assert.deepEqual(createOfflineScanQueue(storage).list(), expected);
});

test('offline queue clear remains authoritative after an initial read failure', () => {
  const storage = transientStorage(JSON.stringify([
    { payload: VALID_PAYLOAD, eventId: 'event-a', queuedAt: 1 },
  ]));
  storage.setAvailable(false);
  const queue = createOfflineScanQueue(storage);
  queue.clear();

  storage.setAvailable(true);
  assert.deepEqual(queue.list(), []);
  assert.equal(storage.storedValue(), null);
  assert.deepEqual(createOfflineScanQueue(storage).list(), []);
});

test('offline queue resets recovery operations only after persistence succeeds', () => {
  const storage = transientStorage(JSON.stringify([
    { payload: VALID_PAYLOAD, eventId: 'event-a', queuedAt: 1 },
  ]));
  storage.setAvailable(false);
  const queue = createOfflineScanQueue(storage);
  queue.enqueue(VALID_PAYLOAD, 'event-b', 2);

  storage.setAvailable(true);
  const expected = [
    { payload: VALID_PAYLOAD, eventId: 'event-a', queuedAt: 1 },
    { payload: VALID_PAYLOAD, eventId: 'event-b', queuedAt: 2 },
  ];
  assert.deepEqual(queue.list(), expected);
  assert.equal(storage.writeCount(), 1);
  assert.deepEqual(queue.list(), expected);
  assert.deepEqual(queue.list(), expected);
  assert.equal(storage.writeCount(), 1);
  assert.deepEqual(createOfflineScanQueue(storage).list(), expected);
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

  assert.deepEqual(await connectQr(client, VALID_LINK, 'event-1'), response);
  assert.deepEqual(calls.at(-1), ['connect-qr', {
    body: { payload: VALID_PAYLOAD, eventId: 'event-1' },
  }]);
});

test('connectQr accepts explicit terminal no-person relationships for self and invalid', async () => {
  for (const response of [
    { status: 'self', person: null },
    { status: 'invalid', person: null },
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
    { status: 'self' },
    { status: 'invalid' },
    { status: 'invalid', person: null, debug: 'private' },
    Object.defineProperty({ status: 'self', person: null }, 'debug', {
      value: 'private', enumerable: false,
    }),
    {
      status: 'connected',
      person: Object.defineProperty({ ...validPerson }, 'privateField', {
        value: 'private', enumerable: false,
      }),
    },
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
