import assert from 'node:assert/strict';
import test from 'node:test';
import QrScanner from 'qr-scanner';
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

function frameBackedScannerHarness({ startError, destroyError } = {}) {
  const events = [];
  const clearCalls = [];
  const canvas = {
    width: 17,
    height: 11,
    getContext(kind) {
      assert.equal(kind, '2d');
      return {
        clearRect(...args) {
          events.push('clear-frame');
          clearCalls.push(args);
        },
      };
    },
  };
  const engine = {
    terminate() { events.push('terminate-engine'); },
  };
  let decode;
  let decodeError;
  let instance;

  class FakeScanner {
    constructor(_video, onDecode, options) {
      decode = onDecode;
      decodeError = options.onDecodeError;
      instance = this;
      this.$canvas = canvas;
      this._qrEnginePromise = Promise.resolve(engine);
      this._onDecode = onDecode;
      this._onDecodeError = options.onDecodeError;
    }
    async start() {
      events.push('start');
      if (startError) throw startError;
    }
    pause(stopStreamImmediately) { events.push(['pause', stopStreamImmediately]); }
    destroy() {
      events.push('destroy');
      if (destroyError) throw destroyError;
    }
  }

  return {
    FakeScanner,
    canvas,
    clearCalls,
    events,
    engine,
    decode(result) { decode(result); },
    decodeError(error) { decodeError(error); },
    instance() { return instance; },
  };
}

async function settleScannerRelease() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function withPinnedScannerProbe({
  barcodeDetector,
  createEngineImplementation,
  enginePromise,
  scanImplementation,
  track,
  usePinnedCreateQrEngine = false,
}, run) {
  const globalNames = [
    'document', 'window', 'navigator', 'Worker', 'MediaStream',
    'requestAnimationFrame', 'cancelAnimationFrame', 'BarcodeDetector',
  ];
  const globals = new Map(globalNames.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const originalCreateQrEngine = QrScanner.createQrEngine;
  const originalScanImage = QrScanner.scanImage;
  const originalDisableBarcodeDetector = QrScanner._disableBarcodeDetector;
  const events = [];
  const canvases = [];
  const frameCallbacks = new Map();
  let nextFrameId = 1;
  let instance;

  class ProbeWorker {
    postMessage(message) { events.push(['worker-message', message.type]); }
    terminate() { events.push('worker-terminate'); }
  }

  class ProbeMediaStream {
    constructor(mediaTrack) { this.mediaTrack = mediaTrack; }
    getTracks() { return [this.mediaTrack]; }
    getVideoTracks() { return [this.mediaTrack]; }
    removeTrack() { events.push('remove-track'); }
  }

  const canvas = {
    width: 23,
    height: 19,
    getContext() {
      return { clearRect(...args) { events.push(['clear-frame', ...args]); } };
    },
  };
  canvases.push(canvas);

  const documentListeners = new Map();
  const windowListeners = new Map();
  const videoListeners = new Map();
  const video = {
    disablePictureInPicture: false,
    playsInline: false,
    muted: false,
    hidden: false,
    paused: false,
    ended: false,
    readyState: 2,
    videoWidth: 640,
    videoHeight: 480,
    offsetWidth: 320,
    offsetHeight: 240,
    offsetLeft: 0,
    offsetTop: 0,
    srcObject: new ProbeMediaStream(track),
    parentElement: { insertBefore() {} },
    style: { transform: '', setProperty() {} },
    addEventListener(name, callback) { videoListeners.set(name, callback); },
    removeEventListener(name) { videoListeners.delete(name); },
    async play() { this.paused = false; },
    pause() { this.paused = true; },
    requestVideoFrameCallback(callback) {
      const id = nextFrameId++;
      frameCallbacks.set(id, callback);
      return id;
    },
    cancelVideoFrameCallback(id) { frameCallbacks.delete(id); },
  };

  Object.defineProperties(globalThis, {
    Worker: { configurable: true, writable: true, value: ProbeWorker },
    MediaStream: { configurable: true, writable: true, value: ProbeMediaStream },
    navigator: { configurable: true, writable: true, value: {} },
    document: {
      configurable: true,
      writable: true,
      value: {
        hidden: false,
        body: { contains: () => true, appendChild() {} },
        createElement(name) { assert.equal(name, 'canvas'); return canvas; },
        addEventListener(name, callback) { documentListeners.set(name, callback); },
        removeEventListener(name) { documentListeners.delete(name); },
      },
    },
    window: {
      configurable: true,
      writable: true,
      value: {
        location: { protocol: 'https:' },
        getComputedStyle: () => ({ display: 'block', visibility: 'visible', objectFit: 'cover' }),
        addEventListener(name, callback) { windowListeners.set(name, callback); },
        removeEventListener(name) { windowListeners.delete(name); },
      },
    },
    requestAnimationFrame: {
      configurable: true,
      writable: true,
      value(callback) {
        const id = nextFrameId++;
        frameCallbacks.set(id, callback);
        return id;
      },
    },
    cancelAnimationFrame: {
      configurable: true,
      writable: true,
      value(id) { frameCallbacks.delete(id); },
    },
    ...(barcodeDetector ? {
      BarcodeDetector: { configurable: true, writable: true, value: barcodeDetector },
    } : {}),
  });

  let createEngineCalls = 0;
  const createEngine = createEngineImplementation
    ?? (usePinnedCreateQrEngine ? originalCreateQrEngine.bind(QrScanner) : () => enginePromise);
  QrScanner.createQrEngine = (...args) => {
    createEngineCalls += 1;
    return createEngine(...args);
  };
  const scanCalls = [];
  QrScanner.scanImage = async (...args) => {
    scanCalls.push(args);
    if (scanImplementation) return scanImplementation(...args);
    return { data: VALID_PAYLOAD, cornerPoints: [] };
  };

  class ProbeScanner extends QrScanner {
    constructor(...args) {
      super(...args);
      instance = this;
    }
  }

  try {
    await run({
      ProbeScanner,
      ProbeWorker,
      canvas,
      createEngineCallCount: () => createEngineCalls,
      documentListeners,
      events,
      frameCallbacks,
      instance: () => instance,
      scanCalls,
      video,
      videoListeners,
      windowListeners,
    });
  } finally {
    QrScanner.createQrEngine = originalCreateQrEngine;
    QrScanner.scanImage = originalScanImage;
    QrScanner._disableBarcodeDetector = originalDisableBarcodeDetector;
    for (const [name, descriptor] of globals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
}

async function captureUnhandledRejections(run) {
  const reasons = [];
  const listener = (reason) => reasons.push(reason);
  process.on('unhandledRejection', listener);
  try {
    await run();
    await new Promise((resolve) => setTimeout(resolve, 20));
    return reasons;
  } finally {
    process.removeListener('unhandledRejection', listener);
  }
}

async function assertFrameRelease(trigger, harnessOptions) {
  const harness = frameBackedScannerHarness(harnessOptions);
  const video = { srcObject: { getTracks: () => [] } };
  const payloads = [];
  const errors = [];
  const adapter = createQrScanner(
    video,
    (payload) => payloads.push(payload),
    (error) => errors.push(error),
    harness.FakeScanner,
  );

  await trigger({ adapter, harness });

  const packageScanner = harness.instance();
  await settleScannerRelease();
  assert.deepEqual(harness.clearCalls[0], [0, 0, 17, 11]);
  for (const repeatedClear of harness.clearCalls.slice(1)) assert.deepEqual(repeatedClear, [0, 0, 0, 0]);
  assert.equal(harness.canvas.width, 0);
  assert.equal(harness.canvas.height, 0);
  assert.doesNotMatch(harness.events.join(','), /destroy/);
  assert.equal(packageScanner.$canvas, null);
  assert.equal(packageScanner._onDecode, null);
  assert.equal(packageScanner._onDecodeError, null);
  assert.equal(video.srcObject, null);
  assert.equal(packageScanner._qrEnginePromise, null);
  assert.equal(harness.events.filter((event) => event === 'terminate-engine').length, 1);

  const lifecycleBeforeRepeat = [...harness.events];
  adapter.destroy();
  await adapter.start();
  assert.deepEqual(harness.events, lifecycleBeforeRepeat);
  return { errors, packageScanner, payloads };
}

test('scanner erases its package frame after a valid decode', async () => {
  const result = await assertFrameRelease(async ({ harness }) => {
    harness.decode({ data: VALID_PAYLOAD, cornerPoints: [{ x: 1, y: 2 }] });
  });
  assert.deepEqual(result.payloads, [VALID_PAYLOAD]);
  assert.deepEqual(result.errors, []);
});

test('scanner erases its package frame after an invalid decode', async () => {
  const result = await assertFrameRelease(async ({ harness }) => {
    harness.decode({ data: 'not-ddx', cornerPoints: [{ x: 3, y: 4 }] });
  });
  assert.deepEqual(result.payloads, []);
  assert.deepEqual(result.errors, [{ code: 'INVALID_QR' }]);
});

test('scanner erases its package frame after a decoder failure', async () => {
  const original = new Error('decoder failed');
  const result = await assertFrameRelease(async ({ harness }) => {
    harness.decodeError(original);
  });
  assert.deepEqual(result.payloads, []);
  assert.deepEqual(result.errors, [original]);
});

test('scanner erases its package frame after a start failure', async () => {
  const original = new Error('start failed');
  const result = await assertFrameRelease(
    async ({ adapter }) => adapter.start(),
    { startError: original },
  );
  assert.deepEqual(result.payloads, []);
  assert.deepEqual(result.errors, [original]);
});

test('public destroy erases its package frame without invoking unsafe package destroy', async () => {
  const result = await assertFrameRelease(
    async ({ adapter }) => adapter.destroy(),
    { destroyError: new Error('destroy failed') },
  );
  assert.deepEqual(result.payloads, []);
  assert.deepEqual(result.errors, []);
});

test('decoder continuation closes original and replacement engines after the callback returns', async () => {
  const events = [];
  const originalEngine = { terminate() { events.push('terminate-original'); } };
  const replacementEngine = { terminate() { events.push('terminate-replacement'); } };
  const originalPromise = Promise.resolve(originalEngine);
  let instance;

  class ContinuationScanner {
    constructor(_video, _onDecode, options) {
      instance = this;
      this.$canvas = { width: 1, height: 1, getContext: () => ({ clearRect() {} }) };
      this._qrEnginePromise = originalPromise;
      this._onDecodeError = options.onDecodeError;
    }
    destroy() { events.push('destroy'); }
    async continueDecodeError(error) {
      this._onDecodeError(error);
      events.push(this._qrEnginePromise === originalPromise ? 'engine-preserved' : 'engine-changed');
      await Promise.resolve();
      this._qrEnginePromise = Promise.resolve(replacementEngine);
      events.push('replacement-created');
    }
  }

  const errors = [];
  const adapter = createQrScanner(
    { srcObject: { getTracks: () => [] } },
    () => assert.fail('must not emit'),
    (error) => errors.push(error),
    ContinuationScanner,
  );
  const original = new Error('decoder failed');
  await instance.continueDecodeError(original);
  await settleScannerRelease();

  assert.deepEqual(errors, [original]);
  assert.deepEqual(events, [
    'engine-changed',
    'terminate-original',
    'replacement-created',
    'terminate-replacement',
  ]);
  assert.equal(instance._qrEnginePromise, null);
  adapter.destroy();
  await adapter.start();
  assert.equal(events.filter((event) => event === 'replacement-created').length, 1);
});

test('public destroy closes a replacement created by an in-flight success continuation', async () => {
  const events = [];
  const originalEngine = { terminate() { events.push('terminate-original'); } };
  const replacementEngine = { terminate() { events.push('terminate-replacement'); } };
  let finishScan;
  const scanFinished = new Promise((resolve) => { finishScan = resolve; });
  let instance;

  class InFlightScanner {
    constructor(_video, onDecode, options) {
      instance = this;
      this.$canvas = { width: 2, height: 2, getContext: () => ({ clearRect() {} }) };
      this._qrEnginePromise = Promise.resolve(originalEngine);
      this._onDecode = onDecode;
      this._onDecodeError = options.onDecodeError;
    }
    destroy() { events.push('destroy'); }
    async continueSuccessfulScan() {
      await scanFinished;
      this._qrEnginePromise = Promise.resolve(replacementEngine);
      events.push('replacement-created');
      this._onDecode?.({ data: VALID_PAYLOAD, cornerPoints: [] });
    }
  }

  const payloads = [];
  const errors = [];
  const adapter = createQrScanner(
    { srcObject: { getTracks: () => [] } },
    (payload) => payloads.push(payload),
    (error) => errors.push(error),
    InFlightScanner,
  );
  const continuation = instance.continueSuccessfulScan();
  adapter.destroy();
  await settleScannerRelease();
  finishScan();
  await continuation;
  await Promise.resolve();

  assert.deepEqual(payloads, []);
  assert.deepEqual(errors, []);
  assert.deepEqual(events, [
    'terminate-original',
    'replacement-created',
    'terminate-replacement',
  ]);
  assert.equal(instance.$canvas, null);
  assert.equal(instance._onDecode, null);
  assert.equal(instance._qrEnginePromise, null);
});

test('actual pinned scanner cancels an already-scheduled frame before it can scan after destroy', async () => {
  const worker = { postMessage() {}, terminate() {} };
  const track = { stop() {} };
  await withPinnedScannerProbe({ enginePromise: Promise.resolve(worker), track }, async (probe) => {
    const payloads = [];
    const adapter = createQrScanner(
      probe.video,
      (payload) => payloads.push(payload),
      () => assert.fail('must not error'),
      probe.ProbeScanner,
    );
    const packageScanner = probe.instance();
    packageScanner._active = true;
    packageScanner._onPlay();
    const alreadyQueued = [...probe.frameCallbacks.values()];
    assert.ok(alreadyQueued.length > 0);

    adapter.destroy();
    for (const callback of alreadyQueued) await callback();
    await settleScannerRelease();

    assert.deepEqual(probe.scanCalls, []);
    assert.deepEqual(payloads, []);
    assert.equal(probe.canvas.width, 0);
    assert.equal(probe.canvas.height, 0);
    assert.equal(packageScanner.$canvas, null);
    assert.equal(probe.videoListeners.size, 0);
    assert.equal(probe.documentListeners.size, 0);
    assert.equal(probe.windowListeners.size, 0);
  });
});

test('actual pinned scanner blocks an already-entered delayed frame at the static scan boundary', async () => {
  const worker = { postMessage() {}, terminate() {} };
  const track = { stop() {} };
  await withPinnedScannerProbe({ enginePromise: Promise.resolve(worker), track }, async (probe) => {
    const adapter = createQrScanner(probe.video, () => assert.fail('must not emit'), () => {}, probe.ProbeScanner);
    const packageScanner = probe.instance();
    packageScanner._active = true;
    packageScanner._lastScanTimestamp = Date.now();
    packageScanner._maxScansPerSecond = 25;
    packageScanner._onPlay();
    const frame = [...probe.frameCallbacks.values()].at(-1);
    assert.ok(frame);

    const enteredFrame = frame();
    await Promise.resolve();
    adapter.destroy();
    await enteredFrame;
    await new Promise((resolve) => setTimeout(resolve, 50));

    assert.deepEqual(probe.scanCalls, []);
    assert.equal(probe.canvas.width, 0);
    assert.equal(packageScanner.$canvas, null);
  });
});

test('actual pinned scanner immediately clears resources for an already-delegated scan', async () => {
  let finishScan;
  const scanResult = new Promise((resolve) => { finishScan = resolve; });
  let workerStops = 0;
  const worker = { postMessage() {}, terminate() { workerStops += 1; } };
  const track = { stop() {} };
  await withPinnedScannerProbe({
    enginePromise: Promise.resolve(worker),
    scanImplementation: () => scanResult,
    track,
  }, async (probe) => {
    const adapter = createQrScanner(probe.video, () => assert.fail('must not emit'), () => {}, probe.ProbeScanner);
    const packageScanner = probe.instance();
    packageScanner._active = true;
    packageScanner._lastScanTimestamp = 0;
    packageScanner._onPlay();
    const frame = [...probe.frameCallbacks.values()].at(-1);
    const delegatedFrame = frame();
    await Promise.resolve();
    assert.equal(probe.scanCalls.length, 1);

    adapter.destroy();
    assert.equal(probe.canvas.width, 0, 'terminal cleanup must erase the delegated canvas synchronously');
    assert.equal(packageScanner.$canvas, null);

    finishScan({ data: VALID_PAYLOAD, cornerPoints: [] });
    await delegatedFrame;
    await settleScannerRelease();
    assert.equal(probe.canvas.width, 0);
    assert.ok(probe.events.filter(([event]) => event === 'clear-frame').length >= 2);
    assert.equal(workerStops, 1);
  });
});

test('actual pinned never-settling engine cannot block terminal frame cleanup or notification', async () => {
  const enginePromise = new Promise(() => {});
  await withPinnedScannerProbe({ enginePromise, track: { stop() {} } }, async (probe) => {
    const originalRequest = probe.video.requestVideoFrameCallback;
    const originalCancel = probe.video.cancelVideoFrameCallback;
    const errors = [];
    const adapter = createQrScanner(probe.video, () => {}, (error) => errors.push(error), probe.ProbeScanner);
    const packageScanner = probe.instance();
    packageScanner._onDecode({ data: 'invalid' });
    await settleScannerRelease();

    assert.deepEqual(errors, [{ code: 'INVALID_QR' }]);
    assert.equal(probe.canvas.width, 0);
    assert.equal(packageScanner.$canvas, null);
    assert.equal(packageScanner._onDecode, null);
    assert.equal(probe.video.requestVideoFrameCallback, originalRequest);
    assert.equal(probe.video.cancelVideoFrameCallback, originalCancel);
    await adapter.start();
  });
});

test('throwing scanner constructor restores video frame methods', () => {
  const originalRequest = () => 51;
  const originalCancel = () => {};
  const video = {
    requestVideoFrameCallback: originalRequest,
    cancelVideoFrameCallback: originalCancel,
  };
  class ThrowingScanner {
    static scanCalls = 0;
    static scanImage() { this.scanCalls += 1; }
    constructor() { throw new Error('constructor failed'); }
  }
  assert.throws(() => createQrScanner(video, () => {}, () => {}, ThrowingScanner), /constructor failed/);
  assert.equal(video.requestVideoFrameCallback, originalRequest);
  assert.equal(video.cancelVideoFrameCallback, originalCancel);
  ThrowingScanner.scanImage(video);
  assert.equal(ThrowingScanner.scanCalls, 1, 'constructor rollback should remove the terminal video guard');
});

test('actual pinned constructor failure rolls back registered listeners', async () => {
  const original = new Error('engine construction failed');
  await withPinnedScannerProbe({
    createEngineImplementation() { throw original; },
    track: { stop() {} },
  }, async (probe) => {
    const originalRequest = probe.video.requestVideoFrameCallback;
    const originalCancel = probe.video.cancelVideoFrameCallback;
    assert.throws(
      () => createQrScanner(probe.video, () => {}, () => {}, probe.ProbeScanner),
      (error) => error === original,
    );
    assert.equal(probe.video.requestVideoFrameCallback, originalRequest);
    assert.equal(probe.video.cancelVideoFrameCallback, originalCancel);
    assert.equal(probe.videoListeners.size, 0);
    assert.equal(probe.documentListeners.size, 0);
    assert.equal(probe.windowListeners.size, 0);
  });
});

test('throwing terminal error callback is contained when public start is fire-and-forget', async () => {
  let callbackCalls = 0;
  class StartFailureScanner {
    async start() { throw new Error('start failed'); }
  }
  const unhandled = await captureUnhandledRejections(async () => {
    const adapter = createQrScanner(
      { srcObject: { getTracks: () => [] } },
      () => {},
      () => { callbackCalls += 1; throw new Error('consumer callback failed'); },
      StartFailureScanner,
    );
    void adapter.start();
    await settleScannerRelease();
  });
  assert.equal(callbackCalls, 1);
  assert.deepEqual(unhandled, []);
});

test('reusing a video after cleanup gives the new package its own engine boundary', async () => {
  const packageInstances = [];
  class ReusableScanner {
    static delegatedCanvases = [];
    static async scanImage(_source, options) {
      this.delegatedCanvases.push(options.canvas);
      return { data: VALID_PAYLOAD };
    }
    constructor() {
      this.$canvas = { width: 4, height: 4, getContext: () => ({ clearRect() {} }) };
      this._qrEnginePromise = Promise.resolve({ terminate() {} });
      packageInstances.push(this);
    }
  }
  const video = { srcObject: { getTracks: () => [] } };
  const first = createQrScanner(video, () => {}, () => {}, ReusableScanner);
  const retiredCanvas = packageInstances[0].$canvas;
  await ReusableScanner.scanImage(video, { canvas: retiredCanvas });
  first.destroy();
  await settleScannerRelease();

  const second = createQrScanner(video, () => {}, () => {}, ReusableScanner);
  const currentCanvas = packageInstances[1].$canvas;
  await ReusableScanner.scanImage(video, { canvas: currentCanvas });
  assert.deepEqual(ReusableScanner.delegatedCanvases, [retiredCanvas, currentCanvas]);
  second.destroy();
});

test('actual pinned scanner contains a rejected engine without unhandled cleanup rejection', async () => {
  let rejectEngine;
  const enginePromise = new Promise((_, reject) => { rejectEngine = reject; });
  const track = { stop() {} };
  const unhandled = await captureUnhandledRejections(async () => {
    await withPinnedScannerProbe({ enginePromise, track }, async (probe) => {
      const adapter = createQrScanner(probe.video, () => {}, () => {}, probe.ProbeScanner);
      adapter.destroy();
      rejectEngine(new Error('engine setup failed'));
      await settleScannerRelease();
    });
  });
  assert.deepEqual(unhandled, []);
});

test('actual pinned scanner contains persistent track-stop failures without async rejection', async () => {
  const worker = new (class { postMessage() {}; terminate() {} })();
  let stopAttempts = 0;
  const track = {
    stop() {
      stopAttempts += 1;
      throw new Error('track refuses to stop');
    },
  };
  let retainedStream;
  const unhandled = await captureUnhandledRejections(async () => {
    await withPinnedScannerProbe({ enginePromise: Promise.resolve(worker), track }, async (probe) => {
      retainedStream = probe.video.srcObject;
      const adapter = createQrScanner(probe.video, () => {}, () => {}, probe.ProbeScanner);
      probe.instance()._active = true;
      adapter.destroy();
      await settleScannerRelease();
      await new Promise((resolve) => setTimeout(resolve, 330));
      assert.equal(probe.video.srcObject, retainedStream);
      assert.equal(probe.canvas.width, 0);
    });
  });
  assert.equal(stopAttempts, 2);
  assert.deepEqual(unhandled, []);
});

test('actual pinned scanner forces one known worker despite native detector support', async () => {
  let nativeDetectorCalls = 0;
  class FailingBarcodeDetector {
    static async getSupportedFormats() { return ['qr_code']; }
    constructor() {
      nativeDetectorCalls += 1;
      throw new Error('native detector unavailable');
    }
  }
  await withPinnedScannerProbe({
    barcodeDetector: FailingBarcodeDetector,
    scanImplementation: async (_video, options) => {
      const worker = await options.qrEngine;
      worker.postMessage({ type: 'decode' });
      return { data: VALID_PAYLOAD, cornerPoints: [] };
    },
    track: { stop() {} },
    usePinnedCreateQrEngine: true,
  }, async (probe) => {
    QrScanner._disableBarcodeDetector = false;
    const payloads = [];
    const adapter = createQrScanner(probe.video, (payload) => payloads.push(payload), () => {}, probe.ProbeScanner);
    const packageScanner = probe.instance();
    const knownEnginePromise = packageScanner._qrEnginePromise;
    const worker = await knownEnginePromise;
    assert.ok(worker instanceof probe.ProbeWorker);
    assert.equal(QrScanner._disableBarcodeDetector, true);
    assert.equal(probe.createEngineCallCount(), 1);

    packageScanner._active = true;
    packageScanner._lastScanTimestamp = 0;
    packageScanner._onPlay();
    const frame = [...probe.frameCallbacks.values()].at(-1);
    await frame();
    await settleScannerRelease();

    assert.equal(probe.createEngineCallCount(), 1);
    assert.equal(nativeDetectorCalls, 0);
    assert.equal(probe.scanCalls.length, 1);
    assert.equal(probe.scanCalls[0][1].qrEngine, knownEnginePromise);
    assert.deepEqual(probe.events.filter(([event]) => event === 'worker-message'), [['worker-message', 'decode']]);
    assert.deepEqual(payloads, [VALID_PAYLOAD]);
    assert.equal(probe.events.filter((event) => event === 'worker-terminate').length, 1);
    adapter.destroy();
  });
});

test('engine rejection before public destroy is contained and terminal', async () => {
  const original = new Error('worker initialization failed');
  const unhandled = await captureUnhandledRejections(async () => {
    const errors = [];
    let instance;
    class RejectingEngineScanner {
      constructor() {
        instance = this;
        this.$canvas = { width: 8, height: 6, getContext: () => ({ clearRect() {} }) };
        this._qrEnginePromise = Promise.reject(original);
      }
    }
    const adapter = createQrScanner(
      { srcObject: { getTracks: () => [] } },
      () => assert.fail('must not emit'),
      (error) => errors.push(error),
      RejectingEngineScanner,
    );
    await settleScannerRelease();
    assert.deepEqual(errors, [original]);
    assert.equal(instance.$canvas, null);
    await adapter.start();
  });
  assert.deepEqual(unhandled, []);
});

test('static scan boundary injects the package known engine when callers omit it', async () => {
  const knownEnginePromise = Promise.resolve({ terminate() {} });
  const receivedEngines = [];
  let instance;
  class KnownEngineScanner {
    static async scanImage(_video, options) {
      receivedEngines.push(options.qrEngine);
      return { data: VALID_PAYLOAD };
    }
    constructor() {
      instance = this;
      this.$canvas = { width: 3, height: 3, getContext: () => ({ clearRect() {} }) };
      this._qrEnginePromise = knownEnginePromise;
    }
  }
  const video = { srcObject: { getTracks: () => [] } };
  const adapter = createQrScanner(video, () => {}, () => {}, KnownEngineScanner);
  await KnownEngineScanner.scanImage(video, { canvas: instance.$canvas });
  assert.deepEqual(receivedEngines, [knownEnginePromise]);
  adapter.destroy();
});

test('a camera video has one exclusive scanner owner until cleanup completes', async () => {
  const originalRequest = () => 77;
  const originalCancel = () => {};
  let decode;
  class ExclusiveScanner {
    constructor(_video, callback) { decode = callback; }
  }
  const video = {
    srcObject: { getTracks: () => [] },
    requestVideoFrameCallback: originalRequest,
    cancelVideoFrameCallback: originalCancel,
  };
  const payloads = [];
  const first = createQrScanner(video, (payload) => payloads.push(payload), () => {}, ExclusiveScanner);
  const firstRequestWrapper = video.requestVideoFrameCallback;
  assert.throws(
    () => createQrScanner(video, () => {}, () => {}, ExclusiveScanner),
    (error) => error instanceof TypeError && error.message === 'Camera view already has a scanner',
  );
  assert.equal(video.requestVideoFrameCallback, firstRequestWrapper);
  decode({ data: VALID_PAYLOAD });
  await settleScannerRelease();
  assert.deepEqual(payloads, [VALID_PAYLOAD]);
  assert.equal(video.requestVideoFrameCallback, originalRequest);

  const next = createQrScanner(video, () => {}, () => {}, ExclusiveScanner);
  next.destroy();
  await settleScannerRelease();
  assert.equal(video.requestVideoFrameCallback, originalRequest);
  first.destroy();
});

test('global scan patch remains through multiple owners and restores after the last cleanup', async () => {
  const originalScanImage = async () => ({ data: VALID_PAYLOAD });
  class SharedScanner {
    static scanImage = originalScanImage;
    constructor() {
      this.$canvas = { width: 2, height: 2, getContext: () => ({ clearRect() {} }) };
      this._qrEnginePromise = Promise.resolve({ terminate() {} });
    }
  }
  const first = createQrScanner({ srcObject: { getTracks: () => [] } }, () => {}, () => {}, SharedScanner);
  const patchedScanImage = SharedScanner.scanImage;
  const second = createQrScanner({ srcObject: { getTracks: () => [] } }, () => {}, () => {}, SharedScanner);
  assert.notEqual(patchedScanImage, originalScanImage);
  first.destroy();
  await settleScannerRelease();
  assert.equal(SharedScanner.scanImage, patchedScanImage);
  second.destroy();
  await settleScannerRelease();
  assert.equal(SharedScanner.scanImage, originalScanImage);
});

test('constructor failure restores the original static scan function and cancels raw animation frames', async () => {
  const original = new Error('constructor engine failed');
  await withPinnedScannerProbe({
    createEngineImplementation() { throw original; },
    track: { stop() {} },
  }, async (probe) => {
    const originalScanImage = probe.ProbeScanner.scanImage;
    assert.throws(() => createQrScanner(probe.video, () => {}, () => {}, probe.ProbeScanner), (error) => error === original);
    assert.equal(probe.ProbeScanner.scanImage, originalScanImage);
    assert.equal(probe.frameCallbacks.size, 0);
  });
});

test('terminal cleanup cancels raw constructor animation frames', async () => {
  await withPinnedScannerProbe({
    enginePromise: Promise.resolve({ terminate() {} }),
    track: { stop() {} },
  }, async (probe) => {
    const originalRequestAnimationFrame = globalThis.requestAnimationFrame;
    const adapter = createQrScanner(probe.video, () => {}, () => {}, probe.ProbeScanner);
    assert.equal(globalThis.requestAnimationFrame, originalRequestAnimationFrame);
    assert.ok(probe.frameCallbacks.size > 0);
    adapter.destroy();
    await settleScannerRelease();
    assert.equal(probe.frameCallbacks.size, 0);
  });
});

test('terminal cleanup severs package resources and restores the class boundary', async () => {
  const originalScanImage = async () => ({ data: VALID_PAYLOAD });
  let instance;
  let canvasReference;
  let engineReference;
  class RetentionScanner {
    static scanImage = originalScanImage;
    constructor() {
      const canvas = { width: 5, height: 5, getContext: () => ({ clearRect() {} }) };
      const engine = { terminate() {} };
      canvasReference = new WeakRef(canvas);
      engineReference = new WeakRef(engine);
      this.$canvas = canvas;
      this._qrEnginePromise = Promise.resolve(engine);
      this._onDecode = () => {};
      instance = this;
    }
  }
  const adapter = createQrScanner(
    { srcObject: { getTracks: () => [] } },
    () => {},
    () => {},
    RetentionScanner,
  );
  adapter.destroy();
  await settleScannerRelease();

  assert.equal(instance.$canvas, null);
  assert.equal(instance._qrEnginePromise, null);
  assert.equal(instance._onDecode, null);
  assert.equal(RetentionScanner.scanImage, originalScanImage);
  if (typeof globalThis.gc === 'function') {
    for (let attempt = 0; attempt < 4 && (canvasReference.deref() || engineReference.deref()); attempt += 1) {
      globalThis.gc();
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(canvasReference.deref(), undefined);
    assert.equal(engineReference.deref(), undefined);
  }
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

  assert.deepEqual(events.map((event) => Array.isArray(event) ? event[0] : event), ['construct']);
  const [, constructedVideo, options] = events[0];
  assert.equal(constructedVideo, video);
  assert.equal(typeof options.onDecodeError, 'function');
  assert.deepEqual({ ...options, onDecodeError: undefined }, {
    onDecodeError: undefined,
    preferredCamera: 'environment',
    returnDetailedScanResult: true,
    highlightScanRegion: false,
    highlightCodeOutline: false,
  });
  await scanner.start();
  assert.deepEqual(events.map((event) => Array.isArray(event) ? event[0] : event), ['construct', 'start']);
  decode({ data: VALID_PAYLOAD });
  decode({ data: VALID_PAYLOAD });
  scanner.destroy();
  await settleScannerRelease();

  assert.deepEqual(payloads, [VALID_PAYLOAD]);
  assert.deepEqual(errors, []);
  assert.deepEqual(events.slice(1), ['start']);
  assert.equal(video.srcObject, null);
});

test('scanner reports a malformed payload once and releases the lifecycle', async () => {
  const events = [];
  let decode;
  const track = { stop() { events.push('track-stop'); } };
  class FakeScanner {
    constructor(_video, callback) { decode = callback; }
    async start() { throw Object.assign(new Error('camera detail'), { name: 'NotAllowedError' }); }
    destroy() { events.push('package-destroy-delayed'); }
  }
  const video = { srcObject: { getTracks: () => [track] } };
  const scanner = createQrScanner(video, () => assert.fail('must not emit'), (error) => events.push(error), FakeScanner);
  decode({ data: 'https://example.com/person/maya' });
  await settleScannerRelease();
  await scanner.start();
  assert.deepEqual(events, ['track-stop', { code: 'INVALID_QR' }]);
  assert.equal(video.srcObject, null);
});

test('scanner maps camera permission denial as one terminal error and releases lifecycle', async () => {
  const events = [];
  const track = { stop() { events.push('track-stop'); } };
  class FakeScanner {
    constructor() {}
    async start() { throw Object.assign(new Error('private camera detail'), { name: 'NotAllowedError' }); }
    destroy() { events.push('package-destroy-delayed'); }
  }
  const video = { srcObject: { getTracks: () => [track] } };
  const scanner = createQrScanner(video, () => assert.fail('must not emit'), (error) => events.push(error), FakeScanner);
  await scanner.start();
  assert.deepEqual(events, ['track-stop', { code: 'CAMERA_DENIED' }]);
  assert.equal(video.srcObject, null);
});

test('scanner forwards one decoder error after synchronously stopping tracks', async () => {
  const events = [];
  let decodeError;
  const original = new Error('decoder worker failed');
  const track = { stop() { events.push('track-stop'); } };
  class FakeScanner {
    constructor(_video, _callback, options) { decodeError = options.onDecodeError; }
    destroy() { events.push('package-destroy-delayed'); }
  }
  const video = { srcObject: { getTracks: () => [track] } };
  createQrScanner(video, () => assert.fail('must not emit'), (error) => events.push(error), FakeScanner);
  decodeError(original);
  decodeError(new Error('second error'));
  await settleScannerRelease();
  assert.deepEqual(events, ['track-stop', original]);
  assert.equal(video.srcObject, null);
});

test('scanner ignores the pinned no-code frame error without terminating the scan', () => {
  const events = [];
  let decodeError;
  class FakeScanner {
    static NO_QR_CODE_FOUND = 'No QR code found';
    constructor(_video, _callback, options) { decodeError = options.onDecodeError; }
    destroy() { events.push('destroy'); }
  }
  const video = { srcObject: { getTracks: () => [] } };
  const scanner = createQrScanner(video, () => {}, (error) => events.push(error), FakeScanner);
  decodeError(FakeScanner.NO_QR_CODE_FOUND);
  assert.deepEqual(events, []);
  scanner.destroy();
});

test('generic start errors stop a stream acquired before start rejects', async () => {
  const events = [];
  const original = new Error('start failed');
  const track = { stop() { events.push('track-stop'); } };
  const video = { srcObject: null };
  class FakeScanner {
    constructor() {}
    async start() {
      video.srcObject = { getTracks: () => [track] };
      throw original;
    }
    destroy() { events.push('package-destroy-delayed'); }
  }
  const scanner = createQrScanner(video, () => assert.fail('must not emit'), (error) => events.push(error), FakeScanner);
  await scanner.start();
  assert.deepEqual(events, ['track-stop', original]);
  assert.equal(video.srcObject, null);
});

test('public destroy synchronously stops all tracks exactly once before package cleanup', async () => {
  const events = [];
  const tracks = [1, 2].map((id) => ({ stop() { events.push(`track-${id}-stop`); } }));
  class FakeScanner {
    constructor() {}
    destroy() { events.push('package-destroy-delayed'); }
  }
  const video = { srcObject: { getTracks: () => tracks } };
  const scanner = createQrScanner(video, () => {}, () => {}, FakeScanner);
  scanner.destroy();
  scanner.destroy();
  await settleScannerRelease();
  assert.deepEqual(events, ['track-1-stop', 'track-2-stop']);
  assert.equal(video.srcObject, null);
});

test('scanner retries a throwing track immediately and clears only after confirmed stop', async () => {
  const events = [];
  let decode;
  let attempts = 0;
  const stream = {
    getTracks() {
      return [{
        stop() {
          attempts += 1;
          events.push(`track-stop-${attempts}`);
          if (attempts === 1) throw new Error('transient stop failure');
        },
      }];
    },
  };
  const video = { srcObject: stream };
  class FakeScanner {
    constructor(_video, callback) { decode = callback; }
    destroy() { events.push(['package-destroy', video.srcObject]); }
  }
  const errors = [];
  createQrScanner(video, () => assert.fail('must not emit'), (error) => errors.push(error), FakeScanner);
  decode({ data: 'invalid' });
  await settleScannerRelease();
  assert.deepEqual(events, [
    'track-stop-1',
    'track-stop-2',
  ]);
  assert.deepEqual(errors, [{ code: 'INVALID_QR' }]);
  assert.equal(video.srcObject, null);
});

test('scanner retains the stream reference when a track never stops', async () => {
  const events = [];
  let decode;
  const track = {
    stop() {
      events.push('track-stop-failed');
      throw new Error('persistent stop failure');
    },
  };
  const stream = { getTracks: () => [track] };
  const video = { srcObject: stream };
  class FakeScanner {
    constructor(_video, callback) { decode = callback; }
    destroy() { events.push(['package-destroy-sees', video.srcObject]); }
  }
  const errors = [];
  const scanner = createQrScanner(video, () => assert.fail('must not emit'), (error) => errors.push(error), FakeScanner);
  decode({ data: 'invalid' });
  scanner.destroy();
  await settleScannerRelease();
  assert.deepEqual(events, [
    'track-stop-failed',
    'track-stop-failed',
  ]);
  assert.deepEqual(errors, [{ code: 'INVALID_QR' }]);
  assert.equal(video.srcObject, stream);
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
  await settleScannerRelease();
  assert.deepEqual(payloads, [VALID_PAYLOAD]);
  assert.deepEqual(errors, []);
  assert.deepEqual(lifecycle, []);
  assert.equal(video.srcObject, null);
});

test('scanner bounds repeated malformed frames to one terminal error and releases lifecycle', async () => {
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
  await settleScannerRelease();
  assert.deepEqual(errors, [{ code: 'INVALID_QR' }]);
  assert.deepEqual(lifecycle, []);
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
