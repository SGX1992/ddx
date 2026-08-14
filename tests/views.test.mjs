import assert from 'node:assert/strict';
import test from 'node:test';

const viewsModule = await import('../src/views.js').catch(() => ({}));
const appModule = await import('../src/app.js');

class FakeClassList {
  #values = new Set();

  add(...values) {
    values.forEach((value) => this.#values.add(value));
  }

  remove(...values) {
    values.forEach((value) => this.#values.delete(value));
  }

  toggle(value, force) {
    const enabled = force ?? !this.#values.has(value);
    if (enabled) this.#values.add(value);
    else this.#values.delete(value);
    return enabled;
  }

  contains(value) {
    return this.#values.has(value);
  }
}

class FakeElement {
  constructor(tagName = 'div', ownerDocument = null) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.attributes = new Map();
    this.classList = new FakeClassList();
    this.dataset = {};
    this.hidden = false;
    this.value = '';
    this.disabled = false;
    this._textContent = '';
  }

  set textContent(value) {
    this._textContent = String(value ?? '');
    if (this._textContent) this.children = [];
  }

  get textContent() {
    return this._textContent || this.children.map((child) => child.textContent ?? '').join('');
  }

  set innerHTML(value) {
    this.ownerDocument?.innerHtmlWrites.push(String(value));
    this.children = [];
  }

  get innerHTML() {
    return '';
  }

  append(...children) {
    this.children.push(...children);
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  replaceChildren(...children) {
    this.children = [...children];
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  querySelector() {
    return null;
  }

  querySelectorAll() {
    return [];
  }

  closest(selector) {
    if (selector === '[data-action]' && this.dataset.action) return this;
    if (selector === '.screen') return this.parentScreen ?? null;
    return null;
  }

  focus() {}
  addEventListener() {}
}

class FakeDocument {
  constructor() {
    this.selectors = new Map();
    this.ids = new Map();
    this.listeners = new Map();
    this.innerHtmlWrites = [];
    this.documentElement = new FakeElement('html', this);
  }

  register(selector, ...elements) {
    this.selectors.set(selector, elements);
    return elements;
  }

  registerId(id, element) {
    this.ids.set(id, element);
    return element;
  }

  querySelectorAll(selector) {
    return this.selectors.get(selector) ?? [];
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  getElementById(id) {
    return this.ids.get(id) ?? null;
  }

  createElement(tagName) {
    return new FakeElement(tagName, this);
  }

  createElementNS(_namespace, tagName) {
    return this.createElement(tagName);
  }

  addEventListener(type, callback) {
    const listeners = this.listeners.get(type) ?? new Set();
    listeners.add(callback);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type, callback) {
    this.listeners.get(type)?.delete(callback);
  }

  async emit(type, event) {
    for (const callback of this.listeners.get(type) ?? []) await callback(event);
  }
}

const USER_ID = '11111111-1111-4111-8111-111111111111';
const SECOND_USER_ID = '22222222-2222-4222-8222-222222222222';
const ATTENDEE_ID = '33333333-3333-4333-8333-333333333333';
const EVENT_ID = '44444444-4444-4444-8444-444444444444';
const AGENDA_ID = '55555555-5555-4555-8555-555555555555';
const CONNECTION_ID = '66666666-6666-4666-8666-666666666666';
const PERSON_ID = '77777777-7777-4777-8777-777777777777';
const SPONSOR_ID = '88888888-8888-4888-8888-888888888888';
const MEMBER_ID = '99999999-9999-4999-8999-999999999999';

function completeServices(overrides = {}) {
  const eventContext = {
    event: {
      id: EVENT_ID,
      slug: 'event-slug',
      name: 'Live <Event>',
      startsAt: '2026-09-17T16:00:00.000Z',
      endsAt: '2026-09-18T03:00:00.000Z',
      timezone: 'America/Los_Angeles',
      venue: 'Live Venue',
      city: 'San Diego',
      status: 'active',
    },
    attendee: {
      id: ATTENDEE_ID,
      displayName: 'Ari <script>alert(1)</script>',
      jobTitle: 'Product Designer',
      company: 'Live Company',
      avatarUrl: null,
      conversationPrompt: 'Ask about safe rendering.',
    },
    registration: {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      badgeNumber: 'DDX-1',
      qrToken: 'abcdefghijklmnopqrstuvwxyz123456',
      attendeeType: 'attendee',
      checkedInAt: null,
    },
  };
  return {
    async loadEventContext() { return eventContext; },
    async loadAgenda() {
      return [{
        id: AGENDA_ID,
        eventId: EVENT_ID,
        title: 'Live <Session>',
        description: null,
        startsAt: '2026-09-17T17:00:00.000Z',
        endsAt: '2026-09-17T17:30:00.000Z',
        location: 'Main Stage',
        track: 'Design',
        speakerNames: ['Speaker <Name>'],
      }];
    },
    async loadConnections() {
      return [{
        connectionId: CONNECTION_ID,
        eventId: EVENT_ID,
        attendeeId: PERSON_ID,
        connectedAt: '2026-09-17T17:31:00.000Z',
        displayName: 'Maya <img src=x onerror=alert(1)>',
        jobTitle: 'Researcher',
        company: 'Live Company',
        avatarUrl: null,
        conversationPrompt: 'Ask about field work.',
        email: 'maya@example.com',
        phone: null,
        linkedinUrl: 'https://www.linkedin.com/in/maya',
        noteId: null,
        note: 'Follow up <today>',
        tags: ['Research <lead>'],
        noteUpdatedAt: null,
      }];
    },
    async loadSponsorContext() {
      return {
        sponsor: {
          id: SPONSOR_ID,
          eventId: EVENT_ID,
          eventName: 'Live <Event>',
          slug: 'partner',
          name: 'Live Sponsor',
          description: null,
          logoUrl: null,
        },
        member: { id: MEMBER_ID, role: 'collector' },
        count: 4,
      };
    },
    async updateProfile(patch) { return { ...eventContext.attendee, ...patch }; },
    async upsertConnectionNote() {},
    async recordSponsorLead() {},
    ...overrides,
  };
}

function viewSpy() {
  const calls = [];
  const record = (name) => (...args) => calls.push([name, ...args]);
  return {
    calls,
    showScreen: record('showScreen'),
    renderAuth: record('renderAuth'),
    renderEvent: record('renderEvent'),
    renderAgenda: record('renderAgenda'),
    renderConnections: record('renderConnections'),
    renderPerson: record('renderPerson'),
    renderMyQr: record('renderMyQr'),
    renderSponsor: record('renderSponsor'),
    setLoading: record('setLoading'),
    showError: record('showError'),
    renderTabs: record('renderTabs'),
    setReviewMode: record('setReviewMode'),
    setNoteStatus: record('setNoteStatus'),
    showToast: record('showToast'),
    burst: record('burst'),
    openDialog: record('openDialog'),
    closeDialog: record('closeDialog'),
    focusScreenDestination: record('focusScreenDestination'),
  };
}

test('createViews exposes the complete live view contract', () => {
  assert.equal(typeof viewsModule.createViews, 'function');
  const views = viewsModule.createViews(new FakeDocument());
  for (const method of [
    'showScreen', 'renderAuth', 'renderEvent', 'renderAgenda',
    'renderConnections', 'renderPerson', 'renderMyQr', 'renderSponsor',
    'setLoading', 'showError',
  ]) {
    assert.equal(typeof views[method], 'function', `${method} should be a view function`);
  }
});

test('views assign attendee-authored values with textContent and DOM nodes', () => {
  assert.equal(typeof viewsModule.createViews, 'function');
  const document = new FakeDocument();
  const userName = new FakeElement('b', document);
  const connectionList = new FakeElement('div', document);
  document.register('[data-bind="current-user-name"]', userName);
  document.register('[data-list="connections"]', connectionList);
  document.register('[data-bind="people-count"]', new FakeElement('span', document));
  document.register('[data-bind="people-list-wrap"]', new FakeElement('div', document));
  document.register('[data-bind="people-empty"]', new FakeElement('div', document));
  document.register('[data-bind="people-search"]', new FakeElement('div', document));
  document.register('[data-bind="scan-first-cta"]', new FakeElement('div', document));

  const views = viewsModule.createViews(document);
  const unsafeName = 'Ari <img src=x onerror=alert(1)>';
  views.renderAuth({ currentUser: { displayName: unsafeName } });
  views.renderConnections([{
    connectionId: CONNECTION_ID,
    displayName: unsafeName,
    jobTitle: 'Lead <script>',
    company: 'Studio & Co',
    context: 'Session <One>',
    connectedAt: '2026-09-17T17:31:00.000Z',
    note: 'Remember <this>',
    tags: ['Follow <up>'],
  }]);

  assert.equal(userName.textContent, unsafeName);
  assert.equal(connectionList.children.length, 1);
  assert.match(connectionList.children[0].textContent, /Ari <img src=x onerror=alert\(1\)>/);
  assert.ok(
    document.innerHtmlWrites.every((value) => !value.includes(unsafeName)),
    'attendee-authored text must never be interpolated into innerHTML',
  );
});

test('review mode reveals review controls without opening the review dialog', () => {
  const document = new FakeDocument();
  const control = new FakeElement('button', document);
  const dialog = new FakeElement('div', document);
  control.hidden = true;
  dialog.hidden = true;
  dialog.dataset.reviewDialog = '';
  document.register('[data-review-only]', control, dialog);

  viewsModule.createViews(document).setReviewMode(true);

  assert.equal(control.hidden, false);
  assert.equal(dialog.hidden, true);
});

test('clearing My QR erases the previously rendered registration surface', async () => {
  const document = new FakeDocument();
  const qr = new FakeElement('canvas', document);
  const clears = [];
  qr.width = 240;
  qr.height = 240;
  qr.getContext = () => ({ clearRect: (...values) => clears.push(values) });
  document.register('[data-bind="registration-qr"]', qr);

  await viewsModule.createViews(document).renderMyQr({ profile: null, payload: null });

  assert.deepEqual(clears, [[0, 0, 240, 240]]);
  assert.equal(qr.getAttribute('aria-label'), 'Connection QR unavailable');
});

test('a stale QR render is erased if it settles after the principal is cleared', async () => {
  const document = new FakeDocument();
  const qr = new FakeElement('canvas', document);
  const clears = [];
  qr.width = 240;
  qr.height = 240;
  qr.getContext = () => ({ clearRect: (...values) => clears.push(values) });
  document.register('[data-bind="registration-qr"]', qr);
  let releaseDraw;
  let markDrawStarted;
  const drawPending = new Promise((resolve) => { releaseDraw = resolve; });
  const drawStarted = new Promise((resolve) => { markDrawStarted = resolve; });
  const views = viewsModule.createViews(document);

  const rendering = views.renderMyQr({
    profile: { displayName: 'First Principal' },
    payload: 'ddx://connect/v1/abcdefghijklmnopqrstuvwxyz123456',
    drawQr: async () => {
      markDrawStarted();
      return drawPending;
    },
  });
  await drawStarted;
  await views.renderMyQr({ profile: null, payload: null });
  releaseDraw();
  await rendering;

  assert.equal(clears.length, 2);
  assert.equal(qr.getAttribute('aria-label'), 'Connection QR unavailable');
});

test('controller hydrates only identity and status projections into state', async () => {
  assert.equal(typeof appModule.createAppController, 'function');
  const views = viewSpy();
  const session = { user: { id: USER_ID, email: 'ari@example.com' }, access_token: 'private-token' };
  const auth = {
    async getSession() { return session; },
    onAuthStateChange() { return () => {}; },
    async requestOtp() {},
    async verifyEmailOtp() {},
    async signOut() {},
  };
  const controller = appModule.createAppController({
    document: new FakeDocument(),
    location: { hash: '#event', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false },
    client: {},
    auth,
    data: completeServices(),
    views,
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });

  await controller.start();
  const state = controller.getState();
  assert.deepEqual(state.session, { authenticated: true, userId: USER_ID });
  assert.deepEqual(state.currentUser, { id: ATTENDEE_ID, profileComplete: true });
  assert.deepEqual(state.event, {
    id: EVENT_ID,
    status: 'active',
    startsAt: '2026-09-17T16:00:00.000Z',
    endsAt: '2026-09-18T03:00:00.000Z',
  });
  assert.deepEqual(state.agenda, [{
    id: AGENDA_ID,
    eventId: EVENT_ID,
    startsAt: '2026-09-17T17:00:00.000Z',
    endsAt: '2026-09-17T17:30:00.000Z',
    status: 'upcoming',
    saved: false,
  }]);
  assert.deepEqual(state.connections, [{
    connectionId: CONNECTION_ID,
    eventId: EVENT_ID,
    attendeeId: PERSON_ID,
    connectedAt: '2026-09-17T17:31:00.000Z',
    status: 'synced',
    hasNote: true,
  }]);
  assert.deepEqual(state.sponsorContext, {
    sponsorId: SPONSOR_ID,
    eventId: EVENT_ID,
    memberId: MEMBER_ID,
    memberRole: 'collector',
    count: 4,
  });
  const serialized = JSON.stringify(state);
  for (const privateValue of ['Live <Event>', 'private-token', 'maya@example.com', 'Follow up <today>']) {
    assert.ok(!serialized.includes(privateValue), `${privateValue} must remain outside state`);
  }
  assert.ok(
    views.calls.some(([name, rows]) => name === 'renderConnections'
      && rows.some((row) => row.email === 'maya@example.com')),
    'full view data should remain available to the renderer',
  );
});

test('principal changes clear rendered private data synchronously before reloading', async () => {
  assert.equal(typeof appModule.createAppController, 'function');
  const views = viewSpy();
  let releaseSecond;
  const secondLoad = new Promise((resolve) => { releaseSecond = resolve; });
  let useSecond = false;
  const data = completeServices({
    async loadEventContext() {
      if (useSecond) await secondLoad;
      return completeServices().loadEventContext();
    },
  });
  const firstSession = { user: { id: USER_ID, email: 'ari@example.com' } };
  const auth = {
    async getSession() { return firstSession; },
    onAuthStateChange() { return () => {}; },
    async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
  };
  const controller = appModule.createAppController({
    document: new FakeDocument(),
    location: { hash: '#list', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {}, auth, data, views,
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  views.calls.length = 0;
  useSecond = true;

  const switching = controller.handleAuthStateChange('SIGNED_IN', {
    user: { id: SECOND_USER_ID, email: 'bea@example.com' },
  });
  assert.ok(
    views.calls.some(([name, rows]) => name === 'renderConnections'
      && Array.isArray(rows) && rows.length === 0),
    'the previous principal must disappear before the next load settles',
  );
  assert.equal(controller.getState().session, null);
  releaseSecond();
  await switching;
  assert.equal(controller.getState().session.userId, SECOND_USER_ID);
});

test('an in-flight scan cannot repopulate private data after sign-out', async () => {
  const views = viewSpy();
  let releaseConnect;
  const connectResult = new Promise((resolve) => { releaseConnect = resolve; });
  const session = { user: { id: USER_ID, email: 'ari@example.com' } };
  const controller = appModule.createAppController({
    document: new FakeDocument(),
    location: { hash: '#scan', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false },
    client: {},
    auth: {
      async getSession() { return session; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices(),
    views,
    scannerFactory: () => ({ async start() {}, destroy() {} }),
    connect: async () => connectResult,
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  const scan = controller.handleScanPayload('ddx://connect/v1/abcdefghijklmnopqrstuvwxyz123456');
  await controller.handleAuthStateChange('SIGNED_OUT', null);
  const [person] = await completeServices().loadConnections();
  releaseConnect({ status: 'connected', person });
  await scan;

  assert.equal(controller.getState().session, null);
  assert.deepEqual(controller.getState().connections, []);
  const connectionRenders = views.calls.filter(([name]) => name === 'renderConnections');
  assert.deepEqual(connectionRenders.at(-1)?.[1], []);
});

test('OTP and profile actions use the real adapters without writing LinkedIn', async () => {
  assert.equal(typeof appModule.createAppController, 'function');
  const calls = [];
  const auth = {
    async getSession() { return null; },
    onAuthStateChange() { return () => {}; },
    async requestOtp(email) { calls.push(['requestOtp', email]); },
    async verifyEmailOtp(email, code) { calls.push(['verifyEmailOtp', email, code]); return null; },
    async signOut() {},
  };
  const data = completeServices({
    async updateProfile(patch) { calls.push(['updateProfile', patch]); return { id: ATTENDEE_ID, ...patch }; },
  });
  const controller = appModule.createAppController({
    document: new FakeDocument(),
    location: { hash: '', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {}, auth, data, views: viewSpy(),
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
  });

  await controller.requestOtp('tester@example.com');
  await controller.verifyOtp('tester@example.com', '123456');
  await controller.saveProfile({
    displayName: 'Tester', jobTitle: 'Designer', company: 'DDX', avatarUrl: '',
    conversationPrompt: 'Ask about testing.', linkedinUrl: 'https://linkedin.com/in/tester',
  });
  assert.deepEqual(calls, [
    ['requestOtp', 'tester@example.com'],
    ['verifyEmailOtp', 'tester@example.com', '123456'],
    ['updateProfile', {
      displayName: 'Tester', jobTitle: 'Designer', company: 'DDX', avatarUrl: null,
      conversationPrompt: 'Ask about testing.',
    }],
  ]);
});

test('profile submit reads only the fields in the form that triggered the action', async () => {
  const document = new FakeDocument();
  const submitted = [];
  const values = {
    displayName: 'Onboarding Name',
    jobTitle: 'Onboarding Title',
    company: 'Onboarding Company',
    avatarUrl: 'https://example.com/onboarding.png',
    conversationPrompt: 'Onboarding prompt',
  };
  const onboardingFields = Object.entries(values).map(([field, value]) => {
    const input = new FakeElement('input', document);
    input.dataset.profileField = field;
    input.value = value;
    return input;
  });
  const staleSettingsFields = Object.keys(values).map((field) => {
    const input = new FakeElement('input', document);
    input.dataset.profileField = field;
    input.value = `stale-${field}`;
    return input;
  });
  document.register('[data-profile-field]', ...onboardingFields, ...staleSettingsFields);
  const onboardingScreen = new FakeElement('section', document);
  onboardingScreen.querySelectorAll = (selector) => selector === '[data-profile-field]'
    ? onboardingFields
    : [];
  const submit = new FakeElement('button', document);
  submit.dataset.action = 'finish-onboarding';
  submit.parentScreen = onboardingScreen;

  const controller = appModule.createAppController({
    document,
    location: { hash: '', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false },
    client: {},
    auth: {
      async getSession() { return null; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices({
      async updateProfile(patch) {
        submitted.push(patch);
        return { id: ATTENDEE_ID, ...patch };
      },
    }),
    views: viewSpy(),
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  await document.emit('click', { target: submit });

  assert.deepEqual(submitted, [values]);
});

test('a persisted offline scan is restored and retried through the live adapter', async () => {
  const payload = 'ddx://connect/v1/abcdefghijklmnopqrstuvwxyz123456';
  const calls = [];
  const session = { user: { id: USER_ID, email: 'ari@example.com' } };
  const controller = appModule.createAppController({
    document: new FakeDocument(),
    location: { hash: '#home', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false },
    client: {},
    auth: {
      async getSession() { return session; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices(),
    views: viewSpy(),
    async connect(_client, scannedPayload, eventId) {
      calls.push(['connect', scannedPayload, eventId]);
      return { status: 'invalid', person: null };
    },
    offlineQueue: {
      list: () => [{ payload, eventId: EVENT_ID, queuedAt: 1_797_000_000_000 }],
      enqueue() {},
      removeTerminal(scannedPayload, eventId, result) {
        calls.push(['removeTerminal', scannedPayload, eventId, result.status]);
      },
      clear() {},
    },
    renderQr: async () => {},
  });

  await controller.start();

  assert.deepEqual(calls, [
    ['connect', payload, EVENT_ID],
    ['removeTerminal', payload, EVENT_ID, 'invalid'],
  ]);
  assert.equal(controller.getState().screen, 'qrerror');
  assert.equal(controller.getState().pendingScan, null);
});

test('a failed debounced note save leaves the visible note status in error', async () => {
  const document = new FakeDocument();
  const noteStatus = new FakeElement('span', document);
  document.register('[data-note-status]', noteStatus);
  let scheduled;
  const session = { user: { id: USER_ID, email: 'ari@example.com' } };
  const controller = appModule.createAppController({
    document,
    location: { hash: '#list', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false },
    client: {},
    auth: {
      async getSession() { return session; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices({
      async upsertConnectionNote() {
        throw Object.assign(new Error('Failed to fetch'), { code: 'network_error' });
      },
    }),
    views: viewsModule.createViews(document),
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
    setTimeout(callback, delay) {
      scheduled = { callback, delay };
      return 1;
    },
    clearTimeout() {},
  });
  await controller.start();
  const note = new FakeElement('textarea', document);
  note.dataset.action = 'edit-note';
  note.dataset.connectionId = CONNECTION_ID;
  note.value = 'Follow up next week';

  await document.emit('input', { target: note });
  assert.equal(scheduled.delay, 400);
  await scheduled.callback();

  assert.equal(noteStatus.textContent, 'Couldn’t save yet');
});

test('review mode requires DEV and review=1, calls the live QR adapter, and preserves camera lifecycle', async () => {
  assert.equal(typeof appModule.isReviewMode, 'function');
  assert.equal(appModule.isReviewMode({ isDevelopment: true }, { search: '?review=1' }), true);
  assert.equal(appModule.isReviewMode({ isDevelopment: false }, { search: '?review=1' }), false);
  assert.equal(appModule.isReviewMode({ isDevelopment: true }, { search: '' }), false);

  const calls = [];
  const scanner = {
    async start() { calls.push('scanner.start'); },
    destroy() { calls.push('scanner.destroy'); },
  };
  const session = { user: { id: USER_ID, email: 'ari@example.com' } };
  const auth = {
    async getSession() { return session; },
    onAuthStateChange() { return () => {}; },
    async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
  };
  const document = new FakeDocument();
  document.register('[data-camera-view]', new FakeElement('video', document));
  const controller = appModule.createAppController({
    document,
    location: { hash: '#home', search: '?review=1' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: true }, client: {}, auth, data: completeServices(), views: viewSpy(),
    scannerFactory() { return scanner; },
    async connect(_client, payload, eventId) {
      calls.push(['connect', payload, eventId]);
      return { status: 'invalid', person: null };
    },
    reviewPayloads: { maya: 'ddx://connect/v1/abcdefghijklmnopqrstuvwxyz123456' },
    offlineQueue: { list: () => [], enqueue() { calls.push('offline.enqueue'); }, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  await controller.route('scan');
  await controller.simulateReview('maya');
  await controller.route('home');

  assert.deepEqual(calls.filter((call) => Array.isArray(call)), [[
    'connect', 'ddx://connect/v1/abcdefghijklmnopqrstuvwxyz123456', EVENT_ID,
  ]]);
  assert.equal(calls.filter((call) => call === 'scanner.start').length, 1);
  assert.equal(calls.filter((call) => call === 'scanner.destroy').length, 1);
  assert.ok(!calls.includes('offline.enqueue'));
});
