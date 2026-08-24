import assert from 'node:assert/strict';
import test from 'node:test';

const viewsModule = await import('../src/views.js').catch(() => ({}));
const appModule = await import('../src/app.js');
const { createAuthService } = await import('../src/auth.js');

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
    this.checked = false;
    this.disabled = false;
    this.focusCount = 0;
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

  matches(selector) {
    if (selector === '[data-otp-digit]') return this.dataset.otpDigit !== undefined;
    return false;
  }

  focus() { this.focusCount += 1; }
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
    element.id = id;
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
const SECOND_CONNECTION_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab';
const SECOND_PERSON_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const REQUEST_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SCAN_PAYLOAD = 'ddx://connect/v1/abcdefghijklmnopqrstuvwxyz123456';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

function scanPerson({
  connectionId = SECOND_CONNECTION_ID,
  attendeeId = SECOND_PERSON_ID,
  displayName = 'New attendee',
} = {}) {
  return {
    connectionId,
    eventId: EVENT_ID,
    attendeeId,
    connectedAt: '2026-09-17T18:00:00.000Z',
    displayName,
    jobTitle: 'Designer',
    company: 'DDX',
    avatarUrl: null,
    conversationPrompt: null,
    email: null,
    phone: null,
    linkedinUrl: null,
    noteId: null,
    note: '',
    tags: [],
    noteUpdatedAt: null,
  };
}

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
    async loadDirectory() { return []; },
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
    async requestConnection() {},
    async respondToConnectionRequest() {},
    async upsertConnectionNote() {},
    async recordSponsorLead() {},
    ...overrides,
  };
}

test('event hub exposes only configured external links and an explicit Wi-Fi copy state', () => {
  assert.equal(typeof viewsModule.createViews, 'function');
  const documentObject = new FakeDocument();
  const agendaPrimary = new FakeElement('a', documentObject);
  const agendaSecondary = new FakeElement('a', documentObject);
  const maps = new FakeElement('a', documentObject);
  const venueMap = new FakeElement('a', documentObject);
  const whatsapp = new FakeElement('a', documentObject);
  const feedback = new FakeElement('a', documentObject);
  const wifiButton = new FakeElement('button', documentObject);
  const wifiName = new FakeElement('span', documentObject);
  const wifiHelp = new FakeElement('span', documentObject);
  documentObject.register('[data-event-link="agenda"]', agendaPrimary, agendaSecondary);
  documentObject.register('[data-event-link="maps"]', maps);
  documentObject.register('[data-event-link="venue-map"]', venueMap);
  documentObject.register('[data-event-link="whatsapp"]', whatsapp);
  documentObject.register('[data-event-link="feedback"]', feedback);
  documentObject.register('[data-action="copy-wifi"]', wifiButton);
  documentObject.register('[data-bind="wifi-name"]', wifiName);
  documentObject.register('[data-bind="wifi-help"]', wifiHelp);
  const views = viewsModule.createViews(documentObject);

  assert.equal(typeof views.renderEventHub, 'function');
  views.renderEventHub({
    agendaUrl: 'https://www.ddxconference.com/sandiego-agenda',
    mapsUrl: 'https://maps.google.com/?q=Park%20%26%20Market',
    venueMapUrl: null,
    whatsappUrl: 'https://chat.whatsapp.com/example',
    feedbackUrl: 'https://feedback.example.com/ddx',
    wifiName: 'Park & Market Guest',
    wifiPassword: 'DDX guest 2026!',
  });

  for (const agenda of [agendaPrimary, agendaSecondary]) {
    assert.equal(agenda.getAttribute('href'), 'https://www.ddxconference.com/sandiego-agenda');
    assert.equal(agenda.getAttribute('target'), '_blank');
    assert.equal(agenda.getAttribute('rel'), 'noopener noreferrer');
    assert.equal(agenda.getAttribute('aria-disabled'), 'false');
  }
  assert.equal(maps.getAttribute('href'), 'https://maps.google.com/?q=Park%20%26%20Market');
  assert.equal(whatsapp.getAttribute('href'), 'https://chat.whatsapp.com/example');
  assert.equal(feedback.getAttribute('href'), 'https://feedback.example.com/ddx');
  assert.equal(venueMap.getAttribute('href'), null);
  assert.equal(venueMap.getAttribute('aria-disabled'), 'true');
  assert.equal(venueMap.classList.contains('is-unavailable'), true);
  assert.equal(wifiButton.disabled, false);
  assert.equal(wifiName.textContent, 'Park & Market Guest');
  assert.equal(wifiHelp.textContent, 'Tap to copy password');

  views.renderEventHub({});
  assert.equal(agendaPrimary.getAttribute('href'), null);
  assert.equal(agendaPrimary.getAttribute('target'), null);
  assert.equal(agendaPrimary.getAttribute('rel'), null);
  assert.equal(agendaPrimary.getAttribute('aria-disabled'), 'true');
  assert.equal(wifiButton.disabled, true);
  assert.equal(wifiName.textContent, 'Venue Wi-Fi');
  assert.equal(wifiHelp.textContent, 'Password coming soon');
});

function viewSpy() {
  const calls = [];
  const record = (name) => (...args) => calls.push([name, ...args]);
  return {
    calls,
    showScreen: record('showScreen'),
    renderAuth: record('renderAuth'),
    renderEvent: record('renderEvent'),
    renderEventHub: record('renderEventHub'),
    renderAgenda: record('renderAgenda'),
    renderConnections: record('renderConnections'),
    renderDirectory: record('renderDirectory'),
    renderPerson: record('renderPerson'),
    renderMyQr: record('renderMyQr'),
    renderSponsor: record('renderSponsor'),
    setLoading: record('setLoading'),
    showError: record('showError'),
    renderTabs: record('renderTabs'),
    setReviewMode: record('setReviewMode'),
    setNoteStatus: record('setNoteStatus'),
    setSponsorNotesVisible: record('setSponsorNotesVisible'),
    showToast: record('showToast'),
    burst: record('burst'),
    openDialog: record('openDialog'),
    closeDialog: record('closeDialog'),
    focusScreenDestination: record('focusScreenDestination'),
  };
}

test('explicit controller actions expose the complete contract and match delegated routing', async () => {
  const createHarness = async () => {
    const document = new FakeDocument();
    const controller = appModule.createAppController({
      document,
      location: { hash: '', search: '' },
      window: { addEventListener() {}, removeEventListener() {} },
      config: { isDevelopment: false },
      auth: {
        async getSession() { return null; },
        onAuthStateChange() { return () => {}; },
        async requestOtp() {},
        async verifyEmailOtp() {},
        async signOut() {},
      },
      data: completeServices(),
      views: viewSpy(),
      offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    });
    await controller.start();
    return { controller, document };
  };

  const direct = await createHarness();
  const delegated = await createHarness();

  assert.deepEqual(Object.keys(direct.controller.actions).sort(), [
    'closeProfile', 'closeReviewMenu', 'copyContact', 'copyWifi', 'emailPerson',
    'exitSponsor', 'finishOnboarding', 'leaveScanner', 'openPerson', 'openProfile',
    'openReviewMenu', 'requestConnection', 'requestOtp', 'respondToConnection',
    'retryPendingScan', 'route', 'saveProfile', 'setAgendaFilter', 'setAgendaQuery',
    'setPeopleQuery', 'setReviewScenario', 'setSponsorConsent',
    'setSponsorNotesVisible', 'signOut', 'startCamera', 'startSponsorScan',
    'toggleAgenda', 'togglePersonTag', 'updateNote', 'verifyOtp',
  ].sort());

  await direct.controller.actions.route('event');
  const routeButton = new FakeElement('button', delegated.document);
  routeButton.dataset.action = 'route';
  routeButton.dataset.route = 'event';
  await delegated.document.emit('click', { target: routeButton });

  assert.equal(direct.controller.getState().screen, delegated.controller.getState().screen);
});

test('controller can disable delegated DOM handlers without disabling state or auth subscriptions', async () => {
  const document = new FakeDocument();
  const views = viewSpy();
  let authSubscribed = false;
  const controller = appModule.createAppController({
    document,
    location: { hash: '', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false },
    auth: {
      async getSession() { return null; },
      onAuthStateChange() {
        authSubscribed = true;
        return () => {};
      },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices(),
    views,
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    delegateDomEvents: false,
  });

  await controller.start();
  const callsBeforeRoute = views.calls.length;
  await controller.actions.route('event');

  assert.equal(authSubscribed, true);
  assert.ok(views.calls.length > callsBeforeRoute, 'state subscription should continue rendering');
  for (const type of ['click', 'input', 'keydown', 'paste']) {
    assert.equal(document.listeners.get(type)?.size ?? 0, 0, `${type} should not be delegated`);
  }
});

test('createViews exposes the complete live view contract', () => {
  assert.equal(typeof viewsModule.createViews, 'function');
  const views = viewsModule.createViews(new FakeDocument());
  for (const method of [
    'showScreen', 'renderAuth', 'renderEvent', 'renderAgenda',
    'renderConnections', 'renderDirectory', 'renderPerson', 'renderMyQr', 'renderSponsor',
    'setLoading', 'showError',
  ]) {
    assert.equal(typeof views[method], 'function', `${method} should be a view function`);
  }
});

test('sponsor note visibility projects the legacy panel and trigger state', () => {
  const document = new FakeDocument();
  const panel = new FakeElement('div', document);
  const trigger = new FakeElement('button', document);
  panel.hidden = true;
  document.register('[data-bind="sponsor-notes"]', panel);
  document.register('[data-action="toggle-sponsor-notes"]', trigger);
  const views = viewsModule.createViews(document);

  views.setSponsorNotesVisible(true);
  assert.equal(panel.hidden, false);
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  assert.equal(trigger.textContent, 'Hide private note');

  views.setSponsorNotesVisible(false);
  assert.equal(panel.hidden, true);
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(trigger.textContent, 'Add a private note');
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

test('People search matches public identity and discovery tags but never email', () => {
  const document = new FakeDocument();
  const connectionList = new FakeElement('div', document);
  document.register('[data-list="connections"]', connectionList);
  document.register('[data-bind="people-count"]', new FakeElement('span', document));
  document.register('[data-bind="people-list-wrap"]', new FakeElement('div', document));
  document.register('[data-bind="people-empty"]', new FakeElement('div', document));
  document.register('[data-bind="people-search"]', new FakeElement('div', document));
  document.register('[data-bind="scan-first-cta"]', new FakeElement('div', document));
  const views = viewsModule.createViews(document);
  const rows = [{
    connectionId: CONNECTION_ID,
    displayName: 'Maya Chen',
    firstName: 'Maya',
    lastName: 'Chen',
    jobTitle: 'Research lead',
    company: 'Dscout',
    location: 'San Diego',
    profileTags: ['diary studies', 'AI agents'],
    email: 'private-search@example.com',
    connectedAt: '2026-09-17T17:31:00.000Z',
    note: 'Private note should not drive discovery',
    tags: ['private follow-up'],
  }];

  for (const query of ['maya', 'research lead', 'dscout', 'AI agents']) {
    views.renderConnections(rows, { query });
    assert.equal(connectionList.children.length, 1, `${query} should match public discovery data`);
  }
  for (const query of ['private-search@example.com', 'Private note', 'private follow-up']) {
    views.renderConnections(rows, { query });
    assert.equal(connectionList.children.length, 0, `${query} must not be a discovery search field`);
  }
});

test('attendee directory renders only public fields with request and response actions', () => {
  const document = new FakeDocument();
  const list = new FakeElement('div', document);
  const section = new FakeElement('section', document);
  const empty = new FakeElement('p', document);
  const count = new FakeElement('span', document);
  document.register('[data-list="directory"]', list);
  document.register('[data-bind="directory-section"]', section);
  document.register('[data-bind="directory-empty"]', empty);
  document.register('[data-bind="directory-count"]', count);
  const views = viewsModule.createViews(document);
  const base = {
    firstName: 'Maya', lastName: 'Chen', displayName: 'Maya Chen',
    jobTitle: 'Research lead', company: 'Dscout', location: 'San Diego',
    linkedinUrl: 'https://www.linkedin.com/in/maya',
    profileTags: ['research', 'AI agents'], connectionId: null,
  };
  views.renderDirectory([
    { ...base, attendeeId: PERSON_ID, requestId: null, requestStatus: null, requestDirection: null },
    { ...base, attendeeId: SECOND_PERSON_ID, displayName: 'Jo Rivera', requestId: 'request-2', requestStatus: 'pending', requestDirection: 'incoming' },
  ], { query: 'AI agents' });

  assert.equal(section.hidden, false);
  assert.equal(empty.hidden, true);
  assert.equal(count.textContent, '2 attendees to discover');
  assert.equal(list.children.length, 2);
  assert.ok(!list.textContent.includes('email'));
  assert.ok(!list.textContent.includes('Research lead'), 'role is search-only before connection');
  assert.ok(!list.textContent.includes('AI agents'), 'interests are search-only before connection');
  const actions = list.children.flatMap((card) => card.children).flatMap((child) => child.children ?? [])
    .filter((element) => element.dataset?.action);
  assert.ok(actions.some((element) => element.dataset.action === 'request-connection' && element.dataset.attendeeId === PERSON_ID));
  assert.ok(actions.some((element) => element.dataset.action === 'respond-connection' && element.dataset.decision === 'accepted'));
  assert.ok(actions.some((element) => element.dataset.action === 'respond-connection' && element.dataset.decision === 'declined'));
  const linkedinLink = list.children[0].children[1].children[0];
  assert.equal(linkedinLink.tagName, 'A');
  assert.equal(linkedinLink.children[0].tagName, 'SVG');
  assert.equal(linkedinLink.children[0].getAttribute('aria-hidden'), 'true');
  assert.equal(linkedinLink.textContent, 'LinkedIn');

  views.renderDirectory([{ ...base, attendeeId: PERSON_ID, email: 'hidden@example.com' }], {
    query: 'hidden@example.com',
  });
  assert.equal(list.children.length, 1, 'the view trusts the protected server-side search result');
  assert.ok(!list.textContent.includes('hidden@example.com'), 'email must never render in the directory');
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

test('controller renders configured event utilities and copies only the configured Wi-Fi password', async () => {
  const documentObject = new FakeDocument();
  const views = viewSpy();
  const clipboardWrites = [];
  const session = { user: { id: USER_ID, email: 'ari@example.com' } };
  const eventHub = {
    agendaUrl: 'https://www.ddxconference.com/sandiego-agenda',
    mapsUrl: null,
    venueMapUrl: null,
    whatsappUrl: null,
    wifiName: 'Park & Market Guest',
    wifiPassword: 'DDX guest 2026!',
  };
  const controller = appModule.createAppController({
    document: documentObject,
    location: { hash: '#event', search: '' },
    window: {
      addEventListener() {},
      removeEventListener() {},
      navigator: { clipboard: { async writeText(value) { clipboardWrites.push(value); } } },
    },
    config: { isDevelopment: false },
    eventHub,
    client: {},
    auth: {
      async getSession() { return session; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices(),
    views,
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });

  await controller.start();
  assert.ok(views.calls.some(([name, value]) => name === 'renderEventHub' && value === eventHub));
  const copy = new FakeElement('button', documentObject);
  copy.dataset.action = 'copy-wifi';
  await documentObject.emit('click', { target: copy });
  await Promise.resolve();
  assert.deepEqual(clipboardWrites, ['DDX guest 2026!']);
  assert.ok(views.calls.some(([name, message]) => name === 'showToast' && message === 'Wi-Fi password copied ✓'));
});

test('controller copies the network name when venue Wi-Fi requires no password', async () => {
  const documentObject = new FakeDocument();
  const views = viewSpy();
  const clipboardWrites = [];
  const session = { user: { id: USER_ID, email: 'ari@example.com' } };
  const eventHub = {
    agendaUrl: null,
    mapsUrl: null,
    venueMapUrl: null,
    whatsappUrl: null,
    wifiName: 'UCSD-GUEST',
    wifiPassword: null,
  };
  const controller = appModule.createAppController({
    document: documentObject,
    location: { hash: '#event', search: '' },
    window: {
      addEventListener() {},
      removeEventListener() {},
      navigator: { clipboard: { async writeText(value) { clipboardWrites.push(value); } } },
    },
    config: { isDevelopment: false },
    eventHub,
    client: {},
    auth: {
      async getSession() { return session; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices(),
    views,
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });

  await controller.start();
  const copy = new FakeElement('button', documentObject);
  copy.dataset.action = 'copy-wifi';
  await documentObject.emit('click', { target: copy });
  await Promise.resolve();

  assert.deepEqual(clipboardWrites, ['UCSD-GUEST']);
  assert.ok(views.calls.some(([name, message]) => name === 'showToast' && message === 'Wi-Fi network copied ✓'));
});

test('controller loads attendee discovery and completes request and accept actions', async () => {
  const documentObject = new FakeDocument();
  const views = viewSpy();
  const calls = [];
  const directory = [{
    attendeeId: SECOND_PERSON_ID, displayName: 'Jo Rivera', company: 'Studio',
    location: 'San Diego', linkedinUrl: null, connectionId: null, requestId: null,
    requestStatus: null, requestDirection: null,
  }];
  const controller = appModule.createAppController({
    document: documentObject,
    location: { hash: '#list', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices({
      async loadDirectory(eventId, query = '') {
        calls.push(['loadDirectory', eventId, query]);
        return directory;
      },
      async requestConnection(eventId, attendeeId) {
        calls.push(['requestConnection', eventId, attendeeId]);
        return { requestId: REQUEST_ID, status: 'pending', connectionId: null };
      },
      async respondToConnectionRequest(requestId, decision) {
        calls.push(['respondToConnectionRequest', requestId, decision]);
        return { requestId, status: decision, connectionId: CONNECTION_ID };
      },
    }),
    views,
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  assert.ok(views.calls.some(([name, rows]) => name === 'renderDirectory'
    && rows.some((row) => row.attendeeId === SECOND_PERSON_ID)));

  const search = new FakeElement('input', documentObject);
  search.dataset.action = 'search-connections';
  search.value = 'service design';
  await documentObject.emit('input', { target: search });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(calls.some((call) => call[0] === 'loadDirectory'
    && call[1] === EVENT_ID && call[2] === 'service design'));

  const requestButton = new FakeElement('button', documentObject);
  requestButton.dataset.action = 'request-connection';
  requestButton.dataset.attendeeId = SECOND_PERSON_ID;
  await documentObject.emit('click', { target: requestButton });

  const acceptButton = new FakeElement('button', documentObject);
  acceptButton.dataset.action = 'respond-connection';
  acceptButton.dataset.requestId = REQUEST_ID;
  acceptButton.dataset.decision = 'accepted';
  await documentObject.emit('click', { target: acceptButton });

  assert.deepEqual(calls.filter(([name]) => name !== 'loadDirectory'), [
    ['requestConnection', EVENT_ID, SECOND_PERSON_ID],
    ['respondToConnectionRequest', REQUEST_ID, 'accepted'],
  ]);
  assert.ok(calls.filter(([name]) => name === 'loadDirectory').length >= 3);
  assert.ok(views.calls.some(([name, message]) => name === 'showToast' && message === 'Connection request sent ✓'));
  assert.ok(views.calls.some(([name, message]) => name === 'showToast' && message === 'Connection accepted ✓'));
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

test('a secure DDX camera link opens the signed-out connection teaser without retaining its token', async () => {
  const location = {
    hash: '#connect/v1/abcdefghijklmnopqrstuvwxyz123456',
    origin: 'https://ddx.global',
    pathname: '/',
    search: '',
  };
  const historyCalls = [];
  const controller = appModule.createAppController({
    document: new FakeDocument(),
    location,
    window: {
      addEventListener() {}, removeEventListener() {},
      history: {
        replaceState(...args) {
          historyCalls.push(args);
          location.hash = '';
        },
      },
    },
    config: { isDevelopment: false },
    client: {},
    auth: {
      async getSession() { return null; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices(),
    views: viewSpy(),
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
  });

  await controller.start();

  assert.equal(controller.getState().screen, 'qrteaser');
  assert.equal(location.hash, '#qrteaser');
  assert.deepEqual(historyCalls, [[null, '', '/']]);
});

test('a signed-in secure DDX camera link creates the connection automatically', async () => {
  const location = {
    hash: '#connect/v1/abcdefghijklmnopqrstuvwxyz123456',
    origin: 'https://ddx.global',
    pathname: '/',
    search: '',
  };
  const connectCalls = [];
  const session = { user: { id: USER_ID, email: 'ari@example.com' } };
  const [person] = await completeServices().loadConnections();
  const controller = appModule.createAppController({
    document: new FakeDocument(),
    location,
    window: {
      addEventListener() {}, removeEventListener() {},
      history: { replaceState() { location.hash = ''; } },
    },
    config: { isDevelopment: false },
    client: {},
    auth: {
      async getSession() { return session; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices(),
    views: viewSpy(),
    connect: async (client, payload, eventId) => {
      connectCalls.push([client, payload, eventId]);
      return { status: 'connected', person };
    },
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });

  await controller.start();

  assert.equal(controller.getState().screen, 'connected');
  assert.equal(connectCalls.length, 1);
  assert.equal(connectCalls[0][1], 'https://ddx.global/#connect/v1/abcdefghijklmnopqrstuvwxyz123456');
});

test('OTP and profile actions use the real adapters with approved discovery fields', async () => {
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
    async updateProfile(patch) {
      calls.push(['updateProfile', patch]);
      return { id: ATTENDEE_ID, displayName: 'Tester Example', avatarUrl: null, ...patch };
    },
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
    firstName: 'Tester', lastName: 'Example', jobTitle: 'Designer', company: 'DDX',
    location: 'San Diego', profileTags: 'product design, prototyping',
    conversationPrompt: 'Ask about testing.', linkedinUrl: 'https://linkedin.com/in/tester',
  });
  assert.deepEqual(calls, [
    ['requestOtp', 'tester@example.com'],
    ['verifyEmailOtp', 'tester@example.com', '123456'],
    ['updateProfile', {
      firstName: 'Tester', lastName: 'Example', jobTitle: 'Designer', company: 'DDX',
      location: 'San Diego', linkedinUrl: 'https://linkedin.com/in/tester',
      phone: null,
      profileTags: ['product design', 'prototyping'], conversationPrompt: 'Ask about testing.',
    }],
  ]);
});

test('profile submit reads only the fields in the form that triggered the action', async () => {
  const document = new FakeDocument();
  const submitted = [];
  const values = {
    firstName: 'Onboarding',
    lastName: 'Name',
    jobTitle: 'Onboarding Title',
    company: 'Onboarding Company',
    location: 'San Diego',
    linkedinUrl: 'https://linkedin.com/in/onboarding',
    profileTags: 'product design, UI strategy',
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

  assert.deepEqual(submitted, [{
    ...values,
    phone: null,
    profileTags: ['product design', 'UI strategy'],
  }]);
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
  const openPerson = new FakeElement('button', document);
  openPerson.dataset.action = 'open-person';
  openPerson.dataset.connectionId = CONNECTION_ID;
  await document.emit('click', { target: openPerson });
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

test('sign-out synchronously clears the actual auth email, all OTP digits, and sponsor consent', async () => {
  const document = new FakeDocument();
  const email = new FakeElement('input', document);
  const otp = Array.from({ length: 6 }, () => {
    const input = new FakeElement('input', document);
    input.dataset.otpDigit = '';
    return input;
  });
  const consent = new FakeElement('input', document);
  document.register('[data-value="auth-email"]', email);
  document.register('[data-otp-digit]', ...otp);
  document.register('[data-bind="sponsor-consent"]', consent);
  const signOutResult = deferred();
  const requested = [];
  const controller = appModule.createAppController({
    document,
    location: { hash: '#home', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false },
    client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp(value) { requested.push(value); },
      async verifyEmailOtp() {},
      async signOut() { return signOutResult.promise; },
    },
    data: completeServices(),
    views: viewsModule.createViews(document),
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  email.value = 'ari@example.com';
  otp.forEach((input, index) => {
    input.value = String(index + 1);
    input.classList.add('filled');
  });
  consent.checked = true;

  const signingOut = controller.signOut();

  assert.equal(email.value, '');
  assert.deepEqual(otp.map((input) => input.value), ['', '', '', '', '', '']);
  assert.ok(otp.every((input) => !input.classList.contains('filled')));
  assert.equal(consent.checked, false);

  const requestButton = new FakeElement('button', document);
  requestButton.dataset.action = 'request-otp';
  await document.emit('click', { target: requestButton });
  assert.deepEqual(requested, [], 'the cleared form must not reuse the prior principal email');

  signOutResult.resolve();
  await signingOut;
});

test('principal changes synchronously clear actual auth and consent DOM before the next load settles', async () => {
  const document = new FakeDocument();
  const email = new FakeElement('input', document);
  const otp = Array.from({ length: 6 }, () => {
    const input = new FakeElement('input', document);
    input.dataset.otpDigit = '';
    return input;
  });
  const consent = new FakeElement('input', document);
  document.register('[data-value="auth-email"]', email);
  document.register('[data-otp-digit]', ...otp);
  document.register('[data-bind="sponsor-consent"]', consent);
  const nextContext = deferred();
  let loadingNext = false;
  const controller = appModule.createAppController({
    document,
    location: { hash: '#home', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices({
      async loadEventContext() {
        if (loadingNext) return nextContext.promise;
        return completeServices().loadEventContext();
      },
    }),
    views: viewsModule.createViews(document),
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  email.value = 'ari@example.com';
  otp.forEach((input) => { input.value = '9'; input.classList.add('filled'); });
  consent.checked = true;
  loadingNext = true;

  const switching = controller.handleAuthStateChange('SIGNED_IN', {
    user: { id: SECOND_USER_ID, email: 'bea@example.com' },
  });

  assert.equal(email.value, '');
  assert.ok(otp.every((input) => input.value === '' && !input.classList.contains('filled')));
  assert.equal(consent.checked, false);
  nextContext.resolve(await completeServices().loadEventContext());
  await switching;
});

test('every sponsor lead requires a fresh controlled consent event', async () => {
  const document = new FakeDocument();
  const consent = new FakeElement('input', document);
  consent.dataset.action = 'sponsor-consent';
  document.register('[data-bind="sponsor-consent"]', consent);
  const recorded = [];
  const person = scanPerson();
  const controller = appModule.createAppController({
    document,
    location: { hash: '#sponsor', search: '?review=1' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: true }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices({
      async recordSponsorLead(attendeeId, status) { recorded.push([attendeeId, status]); },
    }),
    views: viewsModule.createViews(document),
    connect: async () => ({ status: 'connected', person }),
    reviewPayloads: { maya: SCAN_PAYLOAD },
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  consent.checked = true;
  await document.emit('input', { target: consent });

  await controller.simulateReview('sponsor');
  assert.equal(consent.checked, false, 'successful capture must visibly reset consent');
  await controller.simulateReview('sponsor');

  assert.deepEqual(recorded, [[SECOND_PERSON_ID, 'granted']]);
});

test('leaving sponsor mode resets consent before another attendee can be recorded', async () => {
  const document = new FakeDocument();
  const consent = new FakeElement('input', document);
  consent.dataset.action = 'sponsor-consent';
  document.register('[data-bind="sponsor-consent"]', consent);
  const recorded = [];
  const controller = appModule.createAppController({
    document,
    location: { hash: '#sponsor', search: '?review=1' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: true }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices({
      async recordSponsorLead(attendeeId) { recorded.push(attendeeId); },
    }),
    views: viewsModule.createViews(document),
    connect: async () => ({ status: 'connected', person: scanPerson() }),
    reviewPayloads: { maya: SCAN_PAYLOAD },
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  consent.checked = true;
  await document.emit('input', { target: consent });
  const exit = new FakeElement('button', document);
  exit.dataset.action = 'exit-sponsor';
  await document.emit('click', { target: exit });

  assert.equal(consent.checked, false);
  await controller.simulateReview('sponsor');
  assert.deepEqual(recorded, []);
});

test('a sponsor consent event is consumed by its attendee attempt even when connect fails', async () => {
  const document = new FakeDocument();
  const consent = new FakeElement('input', document);
  consent.dataset.action = 'sponsor-consent';
  document.register('[data-bind="sponsor-consent"]', consent);
  const recorded = [];
  let attempts = 0;
  const controller = appModule.createAppController({
    document,
    location: { hash: '#sponsor', search: '?review=1' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: true }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices({
      async recordSponsorLead(attendeeId) { recorded.push(attendeeId); },
    }),
    views: viewsModule.createViews(document),
    async connect() {
      attempts += 1;
      if (attempts === 1) throw new Error('first attendee rejected');
      return { status: 'connected', person: scanPerson() };
    },
    reviewPayloads: { maya: SCAN_PAYLOAD },
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  consent.checked = true;
  await document.emit('input', { target: consent });

  await controller.simulateReview('sponsor');
  assert.equal(consent.checked, false);
  await controller.simulateReview('sponsor');

  assert.deepEqual(recorded, []);
});

test('leaving sponsor recovery for My QR clears hidden sponsor mode and consent', async () => {
  const document = new FakeDocument();
  const consent = new FakeElement('input', document);
  consent.dataset.action = 'sponsor-consent';
  document.register('[data-bind="sponsor-consent"]', consent);
  const recorded = [];
  const controller = appModule.createAppController({
    document,
    location: { hash: '#sponsor', search: '?review=1' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: true }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices({
      async recordSponsorLead(attendeeId) { recorded.push(attendeeId); },
    }),
    views: viewsModule.createViews(document),
    connect: async () => ({ status: 'connected', person: scanPerson() }),
    reviewPayloads: { maya: SCAN_PAYLOAD },
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  consent.checked = true;
  await document.emit('input', { target: consent });
  const sponsorScan = new FakeElement('button', document);
  sponsorScan.dataset.action = 'start-sponsor-scan';
  await document.emit('click', { target: sponsorScan });
  await controller.simulateReview('denied');
  const myQr = new FakeElement('button', document);
  myQr.dataset.action = 'route';
  myQr.dataset.route = 'home';
  await document.emit('click', { target: myQr });

  assert.equal(consent.checked, false);
  await controller.simulateReview('maya');
  assert.deepEqual(recorded, []);
  assert.equal(controller.getState().screen, 'connected');
});

test('a signed-out cold scan keeps raw payload only in controller memory and resumes after event load', async () => {
  const connectStarted = deferred();
  const connectResult = deferred();
  const calls = [];
  const controller = appModule.createAppController({
    document: new FakeDocument(),
    location: { hash: '', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: {
      async getSession() { return null; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices(), views: viewSpy(),
    now: () => 1_797_000_000_000,
    async connect(_client, payload, eventId) {
      calls.push([payload, eventId]);
      connectStarted.resolve();
      return connectResult.promise;
    },
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  await controller.handleScanPayload(SCAN_PAYLOAD);

  assert.equal(controller.getState().screen, 'qrteaser');
  assert.equal(controller.getState().pendingScan, null);
  assert.ok(!JSON.stringify(controller.getState()).includes(SCAN_PAYLOAD));

  const resuming = controller.handleAuthStateChange('SIGNED_IN', {
    user: { id: USER_ID, email: 'ari@example.com' },
  });
  await connectStarted.promise;
  assert.deepEqual(controller.getState().pendingScan, {
    queued: true,
    eventId: EVENT_ID,
    queuedAt: 1_797_000_000_000,
  });
  assert.ok(!JSON.stringify(controller.getState()).includes(SCAN_PAYLOAD));
  connectResult.resolve({ status: 'invalid', person: null });
  await resuming;

  assert.deepEqual(calls, [[SCAN_PAYLOAD, EVENT_ID]]);
  assert.equal(controller.getState().screen, 'qrerror');
}, { timeout: 2_000 });

test('profile saves persist the exact editable LinkedIn value with discovery fields', async () => {
  const views = viewSpy();
  const patches = [];
  const linkedIn = 'https://www.linkedin.com/in/ari';
  const base = completeServices();
  const eventContext = await base.loadEventContext();
  eventContext.attendee.linkedinUrl = linkedIn;
  const controller = appModule.createAppController({
    document: new FakeDocument(),
    location: { hash: '#settings', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices({
      async loadEventContext() { return eventContext; },
      async updateProfile(patch) {
        patches.push(patch);
        return { id: ATTENDEE_ID, displayName: 'Ari Updated', avatarUrl: null, ...patch };
      },
    }),
    views,
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  await controller.saveProfile({
    firstName: 'Ari', lastName: 'Updated', jobTitle: 'Lead', company: 'DDX',
    location: 'San Diego', profileTags: 'systems, product design',
    conversationPrompt: 'Ask me about systems.', linkedinUrl: 'https://www.linkedin.com/in/ari-updated',
  });

  const latestProfile = views.calls.filter(([name]) => name === 'renderAuth').at(-1)?.[1]?.profile;
  assert.equal(latestProfile.linkedinUrl, 'https://www.linkedin.com/in/ari-updated');
  assert.deepEqual(patches[0].profileTags, ['systems', 'product design']);
  assert.equal(patches[0].linkedinUrl, 'https://www.linkedin.com/in/ari-updated');
});

test('profile photo saves upload before updating the profile', async () => {
  const calls = [];
  const base = completeServices();
  const eventContext = await base.loadEventContext();
  const controller = appModule.createAppController({
    document: new FakeDocument(),
    location: { hash: '#settings', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices({
      async loadEventContext() { return eventContext; },
      async uploadProfilePhoto(photo) {
        calls.push(['uploadProfilePhoto', photo]);
        return { path: 'user/avatar-new.webp', publicUrl: 'https://images.example/new.webp' };
      },
      async updateProfile(patch) {
        calls.push(['updateProfile', patch]);
        return { ...eventContext.attendee, ...patch };
      },
      async removeProfilePhoto(path) { calls.push(['removeProfilePhoto', path]); },
    }),
    views: viewSpy(),
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  const photo = new Blob(['photo'], { type: 'image/webp' });

  await controller.saveProfile({
    firstName: 'Ari', lastName: 'Person', jobTitle: '', company: '', location: '',
    linkedinUrl: '', profileTags: [], conversationPrompt: '', avatarFile: photo,
  });

  assert.equal(calls[0][0], 'uploadProfilePhoto');
  assert.equal(calls[0][1], photo);
  assert.equal(calls[1][0], 'updateProfile');
  assert.equal(calls[1][1].avatarUrl, 'https://images.example/new.webp');
  assert.equal(calls.some(([name]) => name === 'removeProfilePhoto'), false);
});

test('a failed profile update removes only its newly uploaded photo', async () => {
  const calls = [];
  const controller = appModule.createAppController({
    document: new FakeDocument(),
    location: { hash: '#settings', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices({
      async uploadProfilePhoto() {
        calls.push(['uploadProfilePhoto']);
        return { path: 'user/avatar-new.webp', publicUrl: 'https://images.example/new.webp' };
      },
      async updateProfile() {
        calls.push(['updateProfile']);
        throw Object.assign(new Error('failed'), { code: 'network_error' });
      },
      async removeProfilePhoto(path) { calls.push(['removeProfilePhoto', path]); },
    }),
    views: viewSpy(),
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();

  await controller.saveProfile({
    firstName: 'Ari', lastName: 'Person', jobTitle: '', company: '', location: '',
    linkedinUrl: '', profileTags: [], conversationPrompt: '',
    avatarFile: new Blob(['photo'], { type: 'image/webp' }),
  });

  assert.deepEqual(calls.map(([name]) => name), [
    'uploadProfilePhoto', 'updateProfile', 'removeProfilePhoto',
  ]);
  assert.deepEqual(calls.at(-1), ['removeProfilePhoto', 'user/avatar-new.webp']);
});

test('the camera adapter INVALID_QR callback routes to controlled invalid recovery', async () => {
  const document = new FakeDocument();
  document.register('[data-camera-view]', new FakeElement('video', document));
  let cameraError;
  const controller = appModule.createAppController({
    document,
    location: { hash: '#home', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices(), views: viewSpy(),
    scannerFactory(_video, _onPayload, onError) {
      cameraError = onError;
      return { async start() {}, destroy() {} };
    },
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  await controller.route('scan');
  cameraError(Object.assign(new Error('Malformed DDX code'), { code: 'INVALID_QR' }));

  assert.equal(controller.getState().screen, 'qrerror');
  assert.deepEqual(controller.getState().error, { code: 'invalid', retryable: false });
});

test('the first camera action opens the primer and only a successful start grants permission', async () => {
  const document = new FakeDocument();
  document.register('[data-camera-view]', new FakeElement('video', document));
  let starts = 0;
  const controller = appModule.createAppController({
    document,
    location: { hash: '#home', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices(), views: viewSpy(),
    scannerFactory() {
      return { async start() { starts += 1; }, destroy() {} };
    },
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  const startButton = new FakeElement('button', document);
  startButton.dataset.action = 'start-camera';

  await document.emit('click', { target: startButton });
  assert.equal(controller.getState().screen, 'camperm');
  assert.equal(controller.getState().cameraDecision, 'prompt');
  assert.equal(starts, 0);

  await document.emit('click', { target: startButton });
  assert.equal(controller.getState().screen, 'scan');
  assert.equal(controller.getState().cameraDecision, 'granted');
  assert.equal(starts, 1);
});

test('a denied camera start never leaves permission marked granted', async () => {
  const document = new FakeDocument();
  document.register('[data-camera-view]', new FakeElement('video', document));
  let onCameraError;
  const controller = appModule.createAppController({
    document,
    location: { hash: '#home', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices(), views: viewSpy(),
    scannerFactory(_video, _onPayload, onError) {
      onCameraError = onError;
      return {
        async start() {
          onCameraError(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }));
        },
        destroy() {},
      };
    },
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  const startButton = new FakeElement('button', document);
  startButton.dataset.action = 'start-camera';
  await document.emit('click', { target: startButton });
  await document.emit('click', { target: startButton });

  assert.equal(controller.getState().screen, 'camdenied');
  assert.equal(controller.getState().cameraDecision, 'denied');
});

test('a stopped camera start cannot attach its late error after sign-out', async () => {
  const document = new FakeDocument();
  document.register('[data-camera-view]', new FakeElement('video', document));
  const cameraStart = deferred();
  let destroys = 0;
  const controller = appModule.createAppController({
    document,
    location: { hash: '#home', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices(), views: viewSpy(),
    scannerFactory() {
      return {
        async start() { return cameraStart.promise; },
        destroy() { destroys += 1; },
      };
    },
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  const startButton = new FakeElement('button', document);
  startButton.dataset.action = 'start-camera';
  await document.emit('click', { target: startButton });
  const opening = document.emit('click', { target: startButton });
  await controller.signOut();
  cameraStart.reject(Object.assign(new Error('late camera denial'), { name: 'NotAllowedError' }));
  await opening;

  assert.equal(destroys, 1);
  assert.equal(controller.getState().screen, 'signin');
  assert.equal(controller.getState().error, null);
});

test('rendering a newly selected person always rebinds the visible note status', () => {
  const document = new FakeDocument();
  const status = new FakeElement('span', document);
  document.register('[data-note-status]', status);
  const views = viewsModule.createViews(document);

  views.renderPerson(scanPerson({ connectionId: CONNECTION_ID, attendeeId: PERSON_ID }));
  views.renderPerson(scanPerson({ connectionId: SECOND_CONNECTION_ID, attendeeId: SECOND_PERSON_ID }));

  assert.equal(status.dataset.connectionId, SECOND_CONNECTION_ID);
  assert.equal(status.dataset.status, 'saved');
});

test('local OTP errors are exposed through the accessible error surface without private input', async () => {
  const document = new FakeDocument();
  const panel = new FakeElement('div', document);
  const title = new FakeElement('b', document);
  const message = new FakeElement('p', document);
  document.register('[data-error-panel]', panel);
  document.register('[data-bind="error-title"]', title);
  document.register('[data-bind="error-message"]', message);
  const controller = appModule.createAppController({
    document,
    location: { hash: '#sent', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: {
      async getSession() { return null; }, onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices(), views: viewsModule.createViews(document),
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  await controller.verifyOtp('private@example.com', '12');

  assert.equal(panel.hidden, false);
  assert.equal(title.textContent, 'Code not recognized');
  assert.equal(message.textContent, 'Enter all six digits and try again.');
  assert.doesNotMatch(`${title.textContent} ${message.textContent}`, /private@example\.com|\b12\b/);
});

test('profile and onboarding failures stay visible on their active screen with privacy-safe copy', async () => {
  for (const onboarding of [false, true]) {
    const document = new FakeDocument();
    const panel = new FakeElement('div', document);
    const title = new FakeElement('b', document);
    const message = new FakeElement('p', document);
    document.register('[data-error-panel]', panel);
    document.register('[data-bind="error-title"]', title);
    document.register('[data-bind="error-message"]', message);
    const base = completeServices();
    const context = await base.loadEventContext();
    if (onboarding) {
      Object.assign(context.attendee, {
        displayName: 'ari',
        jobTitle: null,
        company: null,
        avatarUrl: null,
        conversationPrompt: null,
      });
    }
    const controller = appModule.createAppController({
      document,
      location: { hash: onboarding ? '#home' : '#settings', search: '' },
      window: { addEventListener() {}, removeEventListener() {} },
      config: { isDevelopment: false }, client: {},
      auth: {
        async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
        onAuthStateChange() { return () => {}; },
        async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
      },
      data: completeServices({
        async loadEventContext() { return context; },
        async updateProfile() {
          throw Object.assign(new Error('private database row and token'), {
            code: onboarding ? 'network_error' : '42501',
          });
        },
      }),
      views: viewsModule.createViews(document),
      offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
      renderQr: async () => {},
    });
    await controller.start();
    assert.equal(controller.getState().screen, onboarding ? 'onboard' : 'settings');
    await controller.saveProfile({
      displayName: 'Ari', jobTitle: '', company: '', avatarUrl: '', conversationPrompt: '',
    }, { onboarding });

    assert.equal(controller.getState().screen, onboarding ? 'onboard' : 'settings');
    assert.equal(panel.hidden, false);
    assert.ok(title.textContent && message.textContent);
    assert.doesNotMatch(`${title.textContent} ${message.textContent}`, /private|database|token/i);
  }
});

test('a stale sign-out rejection cannot attach an error to a newly loaded principal', async () => {
  const oldSignOut = deferred();
  const views = viewSpy();
  const controller = appModule.createAppController({
    document: new FakeDocument(),
    location: { hash: '#home', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {},
      async signOut() { return oldSignOut.promise; },
    },
    data: completeServices(), views,
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  const signingOut = controller.signOut();
  await controller.handleAuthStateChange('SIGNED_IN', {
    user: { id: SECOND_USER_ID, email: 'bea@example.com' },
  });
  oldSignOut.reject(Object.assign(new Error('Failed to fetch stale sign-out'), { code: 'network_error' }));
  await signingOut;

  assert.equal(controller.getState().session.userId, SECOND_USER_ID);
  assert.equal(controller.getState().error, null);
  assert.equal(views.calls.filter(([name]) => name === 'showError').at(-1)?.[1], null);
});

test('a stale sign-out success cannot clear a newly loaded principal', async () => {
  const oldSignOut = deferred();
  const controller = appModule.createAppController({
    document: new FakeDocument(),
    location: { hash: '#home', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {},
      async signOut() { return oldSignOut.promise; },
    },
    data: completeServices(), views: viewSpy(),
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  const signingOut = controller.signOut();
  await controller.handleAuthStateChange('SIGNED_IN', {
    user: { id: SECOND_USER_ID, email: 'bea@example.com' },
  });
  oldSignOut.resolve();
  await signingOut;

  assert.equal(controller.getState().session.userId, SECOND_USER_ID);
  assert.equal(controller.getState().error, null);
});

test('route transitions focus their new screen exactly once', async () => {
  const views = viewSpy();
  const controller = appModule.createAppController({
    document: new FakeDocument(),
    location: { hash: '#home', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices(), views,
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  views.calls.length = 0;

  await controller.route('agenda');
  await controller.route('agenda');

  assert.deepEqual(
    views.calls.filter(([name]) => name === 'focusScreenDestination').map(([, id]) => id),
    ['agenda'],
  );
});

test('controller direct routes are authenticated and safe when signed out', async () => {
  const makeController = (session) => appModule.createAppController({
    document: new FakeDocument(),
    location: { hash: '#agenda', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: {
      async getSession() { return session; }, onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices(), views: viewSpy(),
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  const signedOut = makeController(null);
  await signedOut.start();
  const authenticated = makeController({ user: { id: USER_ID, email: 'ari@example.com' } });
  await authenticated.start();

  assert.equal(signedOut.getState().screen, 'signin');
  assert.equal(authenticated.getState().screen, 'agenda');
});

async function createSponsorAttemptHarness({
  reviewPayloads = { maya: SCAN_PAYLOAD },
  scannerFactory,
} = {}) {
  const document = new FakeDocument();
  const consent = new FakeElement('input', document);
  consent.dataset.action = 'sponsor-consent';
  document.register('[data-bind="sponsor-consent"]', consent);
  document.register('[data-camera-view]', new FakeElement('video', document));
  const recorded = [];
  const controller = appModule.createAppController({
    document,
    location: { hash: '#home', search: '?review=1' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: true }, client: {},
    auth: {
      async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
      onAuthStateChange() { return () => {}; },
      async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
    },
    data: completeServices({
      async recordSponsorLead(attendeeId) { recorded.push(attendeeId); },
    }),
    views: viewsModule.createViews(document),
    connect: async () => ({ status: 'connected', person: scanPerson() }),
    reviewPayloads,
    scannerFactory: scannerFactory ?? (() => ({ async start() {}, destroy() {} })),
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  consent.checked = true;
  await document.emit('input', { target: consent });
  return { consent, controller, document, recorded };
}

test('a malformed sponsor payload consumes A consent before B can be recorded', async () => {
  const harness = await createSponsorAttemptHarness({
    reviewPayloads: { sponsor: 'not-a-ddx-payload', maya: SCAN_PAYLOAD },
  });

  await harness.controller.simulateReview('sponsor');
  assert.equal(harness.consent.checked, false);
  await harness.controller.simulateReview('maya');

  assert.deepEqual(harness.recorded, []);
  harness.consent.checked = true;
  await harness.document.emit('input', { target: harness.consent });
  await harness.controller.simulateReview('maya');
  assert.deepEqual(harness.recorded, [SECOND_PERSON_ID]);
});

test('scanner INVALID_QR consumes A sponsor consent before B can be recorded', async () => {
  let cameraError;
  const harness = await createSponsorAttemptHarness({
    scannerFactory(_video, _onPayload, onError) {
      cameraError = onError;
      return { async start() {}, destroy() {} };
    },
  });
  const sponsorScan = new FakeElement('button', harness.document);
  sponsorScan.dataset.action = 'start-sponsor-scan';
  const openCamera = new FakeElement('button', harness.document);
  openCamera.dataset.action = 'start-camera';

  await harness.document.emit('click', { target: sponsorScan });
  await harness.document.emit('click', { target: openCamera });
  cameraError(Object.assign(new Error('Malformed QR'), { code: 'INVALID_QR' }));
  assert.equal(harness.consent.checked, false);
  await harness.controller.simulateReview('maya');

  assert.deepEqual(harness.recorded, []);
  harness.consent.checked = true;
  await harness.document.emit('input', { target: harness.consent });
  await harness.controller.simulateReview('maya');
  assert.deepEqual(harness.recorded, [SECOND_PERSON_ID]);
});

test('camera denial consumes A sponsor consent before B can be recorded', async () => {
  let cameraError;
  const harness = await createSponsorAttemptHarness({
    scannerFactory(_video, _onPayload, onError) {
      cameraError = onError;
      return {
        async start() {
          cameraError(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }));
        },
        destroy() {},
      };
    },
  });
  const sponsorScan = new FakeElement('button', harness.document);
  sponsorScan.dataset.action = 'start-sponsor-scan';
  const openCamera = new FakeElement('button', harness.document);
  openCamera.dataset.action = 'start-camera';

  await harness.document.emit('click', { target: sponsorScan });
  await harness.document.emit('click', { target: openCamera });
  assert.equal(harness.consent.checked, false);
  await harness.controller.simulateReview('maya');

  assert.deepEqual(harness.recorded, []);
  harness.consent.checked = true;
  await harness.document.emit('input', { target: harness.consent });
  await harness.controller.simulateReview('maya');
  assert.deepEqual(harness.recorded, [SECOND_PERSON_ID]);
});

test('successful OTP resend clears every prior digit before showing the changed email', async () => {
  const document = new FakeDocument();
  const signin = new FakeElement('section', document);
  const sent = new FakeElement('section', document);
  signin.classList.add('screen', 'on');
  sent.classList.add('screen');
  document.registerId('signin', signin);
  document.registerId('sent', sent);
  document.register('.screen', signin, sent);
  document.register('.screen.on', signin);
  const email = new FakeElement('input', document);
  document.register('[data-value="auth-email"]', email);
  const otp = Array.from({ length: 6 }, () => {
    const input = new FakeElement('input', document);
    input.dataset.otpDigit = '';
    return input;
  });
  document.register('[data-otp-digit]', ...otp);
  const requests = [];
  const verifies = [];
  const controller = appModule.createAppController({
    document,
    location: { hash: '', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: {
      async getSession() { return null; }, onAuthStateChange() { return () => {}; },
      async requestOtp(value) { requests.push(value); },
      async verifyEmailOtp(value, token) { verifies.push([value, token]); },
      async signOut() {},
    },
    data: completeServices(), views: viewsModule.createViews(document),
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  await controller.requestOtp('first@example.com');
  otp.forEach((input, index) => {
    input.value = String(index + 1);
    input.classList.add('filled');
  });
  email.value = 'changed@example.com';
  const resend = new FakeElement('button', document);
  resend.dataset.action = 'request-otp';

  await document.emit('click', { target: resend });

  assert.deepEqual(requests, ['first@example.com', 'changed@example.com']);
  assert.equal(email.value, 'changed@example.com');
  assert.deepEqual(otp.map((input) => input.value), ['', '', '', '', '', '']);
  assert.ok(otp.every((input) => !input.classList.contains('filled')));
  assert.equal(sent.classList.contains('on'), true);

  const verify = new FakeElement('button', document);
  verify.dataset.action = 'verify-otp';
  await document.emit('click', { target: verify });
  assert.deepEqual(verifies, []);
});

for (const outcome of ['saved', 'error']) {
  test(`out-of-order A note ${outcome} cannot rebind B and is restored when A is reselected`, async () => {
    const document = new FakeDocument();
    const noteStatus = new FakeElement('span', document);
    const noteBindings = [];
    noteStatus.dataset = new Proxy({}, {
      set(target, property, value) {
        if (property === 'connectionId') noteBindings.push(value);
        target[property] = value;
        return true;
      },
    });
    document.register('[data-note-status]', noteStatus);
    const saveResult = deferred();
    const saveStarted = deferred();
    let scheduledCallback;
    const base = completeServices();
    const existing = await base.loadConnections();
    const controller = appModule.createAppController({
      document,
      location: { hash: '#list', search: '' },
      window: { addEventListener() {}, removeEventListener() {} },
      config: { isDevelopment: false }, client: {},
      auth: {
        async getSession() { return { user: { id: USER_ID, email: 'ari@example.com' } }; },
        onAuthStateChange() { return () => {}; },
        async requestOtp() {}, async verifyEmailOtp() {}, async signOut() {},
      },
      data: completeServices({
        async loadConnections() { return [...existing, scanPerson()]; },
        async upsertConnectionNote() {
          saveStarted.resolve();
          return saveResult.promise;
        },
      }),
      views: viewsModule.createViews(document),
      offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
      renderQr: async () => {},
      setTimeout(callback) { scheduledCallback = callback; return 1; },
      clearTimeout() {},
    });
    await controller.start();
    const openA = new FakeElement('button', document);
    openA.dataset.action = 'open-person';
    openA.dataset.connectionId = CONNECTION_ID;
    await document.emit('click', { target: openA });
    const note = new FakeElement('textarea', document);
    note.dataset.action = 'edit-note';
    note.dataset.connectionId = CONNECTION_ID;
    note.value = 'Follow up with A';
    await document.emit('input', { target: note });
    const saving = scheduledCallback();
    await saveStarted.promise;
    const openB = new FakeElement('button', document);
    openB.dataset.action = 'open-person';
    openB.dataset.connectionId = SECOND_CONNECTION_ID;
    await document.emit('click', { target: openB });

    assert.equal(noteStatus.dataset.connectionId, SECOND_CONNECTION_ID);
    noteBindings.length = 0;
    if (outcome === 'saved') saveResult.resolve();
    else saveResult.reject(Object.assign(new Error('Failed to fetch'), { code: 'network_error' }));
    await saving;

    assert.equal(noteBindings.includes(CONNECTION_ID), false);
    assert.equal(noteStatus.dataset.connectionId, SECOND_CONNECTION_ID);
    assert.equal(noteStatus.dataset.status, 'saved');
    await document.emit('click', { target: openA });
    assert.equal(noteStatus.dataset.connectionId, CONNECTION_ID);
    assert.equal(noteStatus.dataset.status, outcome);
  });
}

async function createOtpAttemptHarness(
  onRequest,
  {
    authOverride = null,
    initialSession = null,
    dataOverrides = {},
    onVerify = async () => null,
  } = {},
) {
  const document = new FakeDocument();
  const signin = new FakeElement('section', document);
  const sent = new FakeElement('section', document);
  const home = new FakeElement('section', document);
  const settings = new FakeElement('section', document);
  signin.classList.add('screen', 'on');
  sent.classList.add('screen');
  home.classList.add('screen');
  settings.classList.add('screen');
  document.registerId('signin', signin);
  document.registerId('sent', sent);
  document.registerId('home', home);
  document.registerId('settings', settings);
  document.register('.screen', signin, sent, home, settings);
  document.register('.screen.on', signin);
  const email = new FakeElement('input', document);
  const sentEmail = new FakeElement('b', document);
  document.register('[data-value="auth-email"]', email);
  document.register('[data-bind="sent-email"]', sentEmail);
  const otp = Array.from({ length: 6 }, () => {
    const input = new FakeElement('input', document);
    input.dataset.otpDigit = '';
    return input;
  });
  document.register('[data-otp-digit]', ...otp);
  const errorPanel = new FakeElement('div', document);
  const errorTitle = new FakeElement('b', document);
  const errorMessage = new FakeElement('p', document);
  document.register('[data-error-panel]', errorPanel);
  document.register('[data-bind="error-title"]', errorTitle);
  document.register('[data-bind="error-message"]', errorMessage);
  const requests = [];
  const verifies = [];
  const controller = appModule.createAppController({
    document,
    location: { hash: '', search: '' },
    window: { addEventListener() {}, removeEventListener() {} },
    config: { isDevelopment: false }, client: {},
    auth: authOverride ?? {
      async getSession() { return initialSession; }, onAuthStateChange() { return () => {}; },
      async requestOtp(value) {
        requests.push(value);
        return onRequest(value);
      },
      async verifyEmailOtp(value, token) {
        verifies.push([value, token]);
        return onVerify(value, token);
      },
      async signOut() {},
    },
    data: completeServices(dataOverrides), views: viewsModule.createViews(document),
    offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    renderQr: async () => {},
  });
  await controller.start();
  return {
    controller,
    document,
    email,
    errorMessage,
    errorPanel,
    errorTitle,
    home,
    otp,
    requests,
    sent,
    sentEmail,
    settings,
    verifies,
  };
}

function createCallbackBeforeReturnAuthClient({
  afterVerifyNotify = null,
  beforeLocalSignOut = null,
  beforeSetSessionResult = null,
  beforeVerifyNotify = null,
  duringSetSessionEvents = [],
  duringSignOutEvents = [],
  failLocalSignOut = false,
  failSetSession = false,
  onSetSession = null,
  setSessionEvent = 'SIGNED_IN',
} = {}) {
  const pending = [];
  const events = [];
  const knownSessions = new Map();
  let listener = null;
  let persistedSession = null;

  const client = {
    auth: {
      async getSession() {
        return { data: { session: persistedSession }, error: null };
      },
      onAuthStateChange(callback) {
        listener = callback;
        return {
          data: {
            subscription: {
              unsubscribe() {
                if (listener === callback) listener = null;
              },
            },
          },
        };
      },
      async signInWithOtp() {
        return { data: { issued: true }, error: null };
      },
      verifyOtp(params) {
        const result = deferred();
        pending.push({ params, result });
        return (async () => {
          const session = await result.promise;
          knownSessions.set(session.access_token, session);
          persistedSession = session;
          events.push(['persist-verify', session.user.id]);
          if (listener) {
            await beforeVerifyNotify?.({
              notify(event, notifiedSession) {
                return listener?.(event, notifiedSession);
              },
              session,
            });
            events.push(['notify-start', session.user.id]);
            await listener('SIGNED_IN', session);
            events.push(['notify-end', session.user.id]);
          }
          await afterVerifyNotify?.(session);
          events.push(['verify-return', session.user.id]);
          return { data: { user: session.user, session }, error: null };
        })();
      },
      async setSession(credentials) {
        const session = knownSessions.get(credentials.access_token) ?? null;
        if (!session || session.refresh_token !== credentials.refresh_token) {
          return { data: { user: null, session: null }, error: new Error('Unknown session') };
        }
        await beforeSetSessionResult?.(session);
        const shouldFailSetSession = typeof failSetSession === 'function'
          ? failSetSession(session)
          : failSetSession;
        if (shouldFailSetSession) {
          events.push(['restore-error', session.user.id]);
          return { data: { user: null, session: null }, error: new Error('Restore failed') };
        }
        persistedSession = session;
        events.push(['restore-session', session.user.id]);
        await onSetSession?.(session);
        if (listener) await listener(setSessionEvent, session);
        for (const event of duringSetSessionEvents) {
          if (listener) await listener(event, session);
        }
        return { data: { user: session.user, session }, error: null };
      },
      async signOut(options) {
        if (options?.scope === 'local') await beforeLocalSignOut?.();
        if (options?.scope === 'local' && failLocalSignOut) {
          events.push(['sign-out-error', 'local']);
          return { data: null, error: new Error('Local clear failed') };
        }
        persistedSession = null;
        events.push(['sign-out', options?.scope ?? 'global']);
        for (const event of duringSignOutEvents) {
          if (listener) await listener(event, null);
        }
        if (listener) await listener('SIGNED_OUT', null);
        return { data: null, error: null };
      },
    },
    async emitExternal(session, event = 'SIGNED_IN') {
      knownSessions.set(session.access_token, session);
      persistedSession = session;
      events.push(['persist-external', session.user.id]);
      if (listener) await listener(event, session);
    },
    events,
    get persistedSession() {
      return persistedSession;
    },
    resolve(token, session) {
      const attempt = pending.find((candidate) => candidate.params.token === token);
      if (!attempt) throw new Error(`Verification ${token} was not started`);
      attempt.result.resolve(session);
    },
    verificationCalls() {
      return pending.map(({ params }) => params);
    },
  };
  return client;
}

function callbackSession(userId, email, suffix) {
  return {
    access_token: `access-${suffix}`,
    refresh_token: `refresh-${suffix}`,
    expires_in: 3600,
    token_type: 'bearer',
    user: { id: userId, email },
  };
}

test('latest Supabase callback-before-return verification loads once and preserves its result', async () => {
  const client = createCallbackBeforeReturnAuthClient();
  const session = callbackSession(USER_ID, 'latest@example.com', 'latest');
  let eventLoads = 0;
  const harness = await createOtpAttemptHarness(
    async () => null,
    {
      authOverride: createAuthService(client),
      dataOverrides: {
        async loadEventContext() {
          eventLoads += 1;
          return completeServices().loadEventContext();
        },
      },
    },
  );

  const pending = harness.controller.verifyOtp(session.user.email, '101010');
  client.resolve('101010', session);
  const result = await pending;

  assert.strictEqual(result.session, session);
  assert.equal(eventLoads, 1);
  assert.equal(harness.controller.getState().session.userId, USER_ID);
  assert.equal(harness.controller.getState().screen, 'home');
  assert.deepEqual(client.events.slice(0, 4), [
    ['persist-verify', USER_ID],
    ['notify-start', USER_ID],
    ['notify-end', USER_ID],
    ['verify-return', USER_ID],
  ]);
});

for (const restoreOutcome of ['success', 'failure']) {
  test(`external C observed during paused B restoration remains app and raw authority after ${restoreOutcome}`, async () => {
    const restoreStarted = deferred();
    const continueRestore = deferred();
    let paused = false;
    const pauseRestore = async (session) => {
      if (session.user.id !== SECOND_USER_ID || paused) return;
      paused = true;
      restoreStarted.resolve();
      await continueRestore.promise;
    };
    const client = createCallbackBeforeReturnAuthClient({
      beforeSetSessionResult: restoreOutcome === 'failure' ? pauseRestore : null,
      failSetSession: restoreOutcome === 'failure'
        ? (session) => session.user.id === SECOND_USER_ID
        : false,
      onSetSession: restoreOutcome === 'success' ? pauseRestore : null,
    });
    const sessionA = callbackSession(USER_ID, 'during-restore-a@example.com', `during-restore-${restoreOutcome}-a`);
    const sessionB = callbackSession(SECOND_USER_ID, 'during-restore-b@example.com', `during-restore-${restoreOutcome}-b`);
    const externalC = callbackSession(ATTENDEE_ID, undefined, `during-restore-${restoreOutcome}-c`);
    const harness = await createOtpAttemptHarness(
      async () => null,
      { authOverride: createAuthService(client) },
    );

    const pendingA = harness.controller.verifyOtp(sessionA.user.email, '113355');
    const pendingB = harness.controller.verifyOtp(sessionB.user.email, '224466');
    client.resolve('224466', sessionB);
    assert.strictEqual((await pendingB).session, sessionB);
    client.resolve('113355', sessionA);
    await restoreStarted.promise;

    await client.emitExternal(externalC);
    continueRestore.resolve();
    assert.equal(await pendingA, null);
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(harness.controller.getState().session.userId, ATTENDEE_ID);
    assert.strictEqual(client.persistedSession, externalC);
  });
}

test('a same-credential external clone ahead of verify is forwarded while the exact internal event is suppressed', async () => {
  let externalClone = null;
  const client = createCallbackBeforeReturnAuthClient({
    async beforeVerifyNotify({ notify, session }) {
      externalClone = {
        ...session,
        user: { ...session.user },
      };
      await notify('SIGNED_IN', externalClone);
    },
  });
  const session = callbackSession(USER_ID, 'same-value@example.com', 'same-value');
  const auth = createAuthService(client);
  const callbacks = [];
  const unsubscribe = auth.onAuthStateChange((event, callbackSessionValue, context) => {
    callbacks.push({ context, event, session: callbackSessionValue });
    return true;
  });

  const pending = auth.verifyEmailOtpForOperation(
    session.user.email,
    '335577',
    { isCurrent: () => true },
  );
  client.resolve('335577', session);
  assert.strictEqual((await pending).session, session);
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(callbacks.length, 1);
  assert.equal(callbacks[0].event, 'SIGNED_IN');
  assert.strictEqual(callbacks[0].session, externalClone);
  assert.equal(callbacks[0].context, null);
  unsubscribe();
});

test('a same-token session mutated after callback arrival is forwarded instead of misclassified internal', async () => {
  const session = callbackSession(USER_ID, 'before-mutation@example.com', 'mutated-in-place');
  const client = createCallbackBeforeReturnAuthClient({
    afterVerifyNotify(notifiedSession) {
      notifiedSession.user = {
        id: ATTENDEE_ID,
        email: 'after-mutation@example.com',
      };
    },
  });
  const auth = createAuthService(client);
  const callbacks = [];
  const unsubscribe = auth.onAuthStateChange((event, callbackSessionValue, context) => {
    callbacks.push({ context, event, session: callbackSessionValue });
    return true;
  });

  const pending = auth.verifyEmailOtpForOperation(
    session.user.email,
    '446688',
    { isCurrent: () => true },
  );
  client.resolve('446688', session);
  const result = await pending;
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(result.session.user.id, ATTENDEE_ID);
  assert.deepEqual(callbacks.map(({ context, event, session: callbackSessionValue }) => [
    event,
    callbackSessionValue.user.id,
    context,
  ]), [['SIGNED_IN', ATTENDEE_ID, null]]);
  unsubscribe();
});

test('internal and external SIGNED_OUT callbacks are both forwarded without ambiguous null suppression', async () => {
  const client = createCallbackBeforeReturnAuthClient({
    duringSignOutEvents: ['SIGNED_OUT'],
  });
  const auth = createAuthService(client);
  const callbackOrder = [];
  const unsubscribe = auth.onAuthStateChange((event, session, context) => {
    callbackOrder.push([event, session, context]);
    return true;
  });

  await auth.signOut();
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(callbackOrder, [
    ['SIGNED_OUT', null, null],
    ['SIGNED_OUT', null, null],
  ]);
  unsubscribe();
});

test('a verification awaited reentrantly inside an earlier external callback settles without queue deadlock', async () => {
  const client = createCallbackBeforeReturnAuthClient();
  const sessionA = callbackSession(USER_ID, 'reentrant-a@example.com', 'reentrant-a');
  const externalX = callbackSession(SECOND_USER_ID, undefined, 'reentrant-x');
  const sessionB = callbackSession(ATTENDEE_ID, 'reentrant-b@example.com', 'reentrant-b');
  const auth = createAuthService(client);
  const nestedSettled = deferred();
  const callbackOrder = [];
  const unsubscribe = auth.onAuthStateChange(async (event, session) => {
    callbackOrder.push([event, session?.user?.id ?? null]);
    if (session === externalX) {
      const nested = auth.verifyEmailOtpForOperation(
        sessionB.user.email,
        '557799',
        { isCurrent: () => true },
      );
      client.resolve('557799', sessionB);
      nestedSettled.resolve(await nested);
    }
    return true;
  });

  const pendingA = auth.verifyEmailOtpForOperation(
    sessionA.user.email,
    '668800',
    { isCurrent: () => false },
  );
  await client.emitExternal(externalX);
  client.resolve('668800', sessionA);

  const settledBeforeNextTurn = await Promise.race([
    Promise.all([pendingA, nestedSettled.promise]).then(() => true),
    new Promise((resolve) => setImmediate(() => resolve(false))),
  ]);
  assert.equal(settledBeforeNextTurn, true);
  assert.strictEqual((await nestedSettled.promise).session, sessionB);
  assert.deepEqual(callbackOrder[0], ['SIGNED_IN', SECOND_USER_ID]);
  unsubscribe();
});

test('destroy during a blocked external callback settles verification inertly and contains late rejection', async () => {
  const client = createCallbackBeforeReturnAuthClient();
  const externalX = callbackSession(SECOND_USER_ID, undefined, 'destroy-blocked-x');
  const sessionB = callbackSession(ATTENDEE_ID, 'destroy-blocked-b@example.com', 'destroy-blocked-b');
  const auth = createAuthService(client);
  const callbackStarted = deferred();
  let rejectCallback;
  const blockedCallback = new Promise((_, reject) => { rejectCallback = reject; });
  const unhandled = [];
  const onUnhandled = (error) => { unhandled.push(error); };
  process.on('unhandledRejection', onUnhandled);
  const unsubscribe = auth.onAuthStateChange(async () => {
    callbackStarted.resolve();
    await blockedCallback;
    return true;
  });

  try {
    const externalPending = client.emitExternal(externalX);
    await callbackStarted.promise;
    const verification = auth.verifyEmailOtpForOperation(
      sessionB.user.email,
      '779911',
      { isCurrent: () => true },
    );
    unsubscribe();
    client.resolve('779911', sessionB);

    assert.strictEqual((await verification).session, sessionB);
    assert.equal(client.persistedSession, null);
    await externalPending;
    rejectCallback(new Error('late callback rejection'));
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(unhandled, []);
  } finally {
    process.removeListener('unhandledRejection', onUnhandled);
  }
});

test('rapid A B C D verification settlement preserves only D app and raw authority', async () => {
  const client = createCallbackBeforeReturnAuthClient();
  const sessions = [
    callbackSession(USER_ID, 'rapid-a@example.com', 'rapid-a'),
    callbackSession(SECOND_USER_ID, 'rapid-b@example.com', 'rapid-b'),
    callbackSession(USER_ID, 'rapid-c@example.com', 'rapid-c'),
    callbackSession(ATTENDEE_ID, 'rapid-d@example.com', 'rapid-d'),
  ];
  let eventLoads = 0;
  const harness = await createOtpAttemptHarness(async () => null, {
    authOverride: createAuthService(client),
    dataOverrides: {
      async loadEventContext() {
        eventLoads += 1;
        return completeServices().loadEventContext();
      },
    },
  });
  const tokens = ['101112', '202122', '303132', '404142'];
  const pending = sessions.map((session, index) => (
    harness.controller.verifyOtp(session.user.email, tokens[index])
  ));

  for (const index of [3, 2, 1, 0]) client.resolve(tokens[index], sessions[index]);
  const results = await Promise.all(pending);

  assert.strictEqual(results[3].session, sessions[3]);
  assert.deepEqual(results.slice(0, 3), [null, null, null]);
  assert.equal(harness.controller.getState().session.userId, ATTENDEE_ID);
  assert.strictEqual(client.persistedSession, sessions[3]);
  assert.equal(eventLoads, 1);
});

test('sign-out during a Supabase verification callback invalidates the load and persisted session', async () => {
  const client = createCallbackBeforeReturnAuthClient();
  const session = callbackSession(USER_ID, 'during-callback@example.com', 'during-callback');
  const loadStarted = deferred();
  const eventContext = await completeServices().loadEventContext();
  const eventLoad = deferred();
  const harness = await createOtpAttemptHarness(
    async () => null,
    {
      authOverride: createAuthService(client),
      dataOverrides: {
        async loadEventContext() {
          loadStarted.resolve();
          return eventLoad.promise;
        },
      },
    },
  );

  const pending = harness.controller.verifyOtp(session.user.email, '565656');
  client.resolve('565656', session);
  await loadStarted.promise;
  const signingOut = harness.controller.signOut();
  eventLoad.resolve(eventContext);

  await signingOut;
  assert.equal(await pending, null);
  assert.equal(harness.controller.getState().session, null);
  assert.equal(harness.controller.getState().screen, 'signin');
  assert.equal(client.persistedSession, null);
});

test('an old Supabase callback and return cannot replace the fully loaded latest principal', async () => {
  const client = createCallbackBeforeReturnAuthClient();
  const sessionA = callbackSession(USER_ID, 'callback-a@example.com', 'a');
  const sessionB = callbackSession(SECOND_USER_ID, 'callback-b@example.com', 'b');
  const harness = await createOtpAttemptHarness(
    async () => null,
    { authOverride: createAuthService(client) },
  );

  const pendingA = harness.controller.verifyOtp(sessionA.user.email, '111111');
  const pendingB = harness.controller.verifyOtp(sessionB.user.email, '222222');
  client.resolve('222222', sessionB);
  assert.strictEqual((await pendingB).session, sessionB);
  const stateB = harness.controller.getState();
  assert.equal(stateB.session.userId, SECOND_USER_ID);
  assert.equal(client.persistedSession.user.id, SECOND_USER_ID);

  client.resolve('111111', sessionA);

  assert.equal(await pendingA, null);
  assert.strictEqual(harness.controller.getState(), stateB);
  assert.equal(harness.controller.getState().session.userId, SECOND_USER_ID);
  assert.equal(client.persistedSession.user.id, SECOND_USER_ID);
});

for (const [label, callbackEmail] of [
  ['missing', undefined],
  ['mismatched', 'not-the-request@example.com'],
]) {
  test(`opaque verification correlation rejects a stale session with ${label} user email`, async () => {
    const client = createCallbackBeforeReturnAuthClient();
    const sessionA = callbackSession(USER_ID, callbackEmail, `opaque-${label}-a`);
    const sessionB = callbackSession(SECOND_USER_ID, 'opaque-b@example.com', `opaque-${label}-b`);
    let eventLoads = 0;
    const harness = await createOtpAttemptHarness(
      async () => null,
      {
        authOverride: createAuthService(client),
        dataOverrides: {
          async loadEventContext() {
            eventLoads += 1;
            return completeServices().loadEventContext();
          },
        },
      },
    );

    const pendingA = harness.controller.verifyOtp('opaque-a@example.com', '131313');
    const pendingB = harness.controller.verifyOtp(sessionB.user.email, '242424');
    client.resolve('242424', sessionB);
    assert.strictEqual((await pendingB).session, sessionB);
    const stateB = harness.controller.getState();

    client.resolve('131313', sessionA);
    assert.equal(await pendingA, null);

    assert.strictEqual(harness.controller.getState(), stateB);
    assert.equal(harness.controller.getState().session.userId, SECOND_USER_ID);
    assert.equal(client.persistedSession.user.id, SECOND_USER_ID);
    assert.equal(eventLoads, 1);
  });
}

test('a genuine external session during a verification wait is delivered in event order', async () => {
  const client = createCallbackBeforeReturnAuthClient();
  const sessionA = callbackSession(USER_ID, 'waiting-a@example.com', 'waiting-a');
  const externalB = callbackSession(SECOND_USER_ID, undefined, 'waiting-external-b');
  const harness = await createOtpAttemptHarness(
    async () => null,
    { authOverride: createAuthService(client) },
  );

  const pendingA = harness.controller.verifyOtp(sessionA.user.email, '353535');
  await client.emitExternal(externalB);
  client.resolve('353535', sessionA);

  assert.equal(await pendingA, null);
  assert.equal(harness.controller.getState().session.userId, SECOND_USER_ID);
  assert.equal(client.persistedSession.user.id, SECOND_USER_ID);
  assert.deepEqual(client.events.filter(([event]) => (
    event === 'persist-external' || event === 'persist-verify'
  )), [
    ['persist-external', SECOND_USER_ID],
    ['persist-verify', USER_ID],
  ]);
});

test('failed stale-session restoration fails closed in both app and raw auth before returning', async () => {
  const client = createCallbackBeforeReturnAuthClient({ failSetSession: true });
  const sessionA = callbackSession(USER_ID, 'restore-fail-a@example.com', 'restore-fail-a');
  const sessionB = callbackSession(SECOND_USER_ID, 'restore-fail-b@example.com', 'restore-fail-b');
  const harness = await createOtpAttemptHarness(
    async () => null,
    { authOverride: createAuthService(client) },
  );

  const pendingA = harness.controller.verifyOtp(sessionA.user.email, '464646');
  const pendingB = harness.controller.verifyOtp(sessionB.user.email, '575757');
  client.resolve('575757', sessionB);
  assert.strictEqual((await pendingB).session, sessionB);

  client.resolve('464646', sessionA);
  assert.equal(await pendingA, null);

  assert.equal(harness.controller.getState().session, null);
  assert.equal(harness.controller.getState().screen, 'signin');
  assert.equal(client.persistedSession, null);
  assert.deepEqual(client.events.slice(-2), [
    ['restore-error', SECOND_USER_ID],
    ['sign-out', 'local'],
  ]);
});

test('failed local fail-closed cleanup remains app-inert and reports the exact storage risk', async () => {
  const client = createCallbackBeforeReturnAuthClient({
    failLocalSignOut: true,
    failSetSession: true,
  });
  const sessionA = callbackSession(USER_ID, 'clear-fail-a@example.com', 'clear-fail-a');
  const sessionB = callbackSession(SECOND_USER_ID, 'clear-fail-b@example.com', 'clear-fail-b');
  const harness = await createOtpAttemptHarness(
    async () => null,
    { authOverride: createAuthService(client) },
  );

  const pendingA = harness.controller.verifyOtp(sessionA.user.email, '686868');
  const pendingB = harness.controller.verifyOtp(sessionB.user.email, '797979');
  client.resolve('797979', sessionB);
  assert.strictEqual((await pendingB).session, sessionB);

  client.resolve('686868', sessionA);
  assert.equal(await pendingA, null);

  assert.equal(harness.controller.getState().session.userId, SECOND_USER_ID);
  assert.equal(client.persistedSession.user.id, USER_ID);
  assert.deepEqual(client.events.slice(-2), [
    ['restore-error', SECOND_USER_ID],
    ['sign-out-error', 'local'],
  ]);
});

test('TOKEN_REFRESHED from restoration cannot invalidate the latest loading verification', async () => {
  const restoreStarted = deferred();
  const client = createCallbackBeforeReturnAuthClient({
    onSetSession() {
      restoreStarted.resolve();
    },
    setSessionEvent: 'TOKEN_REFRESHED',
  });
  const latestLoadStarted = deferred();
  const latestEventLoad = deferred();
  const eventContext = await completeServices().loadEventContext();
  const sessionA = callbackSession(USER_ID, 'refresh-a@example.com', 'refresh-a');
  const sessionB = callbackSession(SECOND_USER_ID, 'refresh-b@example.com', 'refresh-b');
  let eventLoads = 0;
  const harness = await createOtpAttemptHarness(
    async () => null,
    {
      authOverride: createAuthService(client),
      dataOverrides: {
        async loadEventContext() {
          eventLoads += 1;
          latestLoadStarted.resolve();
          return latestEventLoad.promise;
        },
      },
    },
  );

  const pendingA = harness.controller.verifyOtp(sessionA.user.email, '808080');
  const pendingB = harness.controller.verifyOtp(sessionB.user.email, '909090');
  client.resolve('909090', sessionB);
  await latestLoadStarted.promise;
  client.resolve('808080', sessionA);
  await restoreStarted.promise;
  latestEventLoad.resolve(eventContext);

  assert.equal(await pendingA, null);
  assert.strictEqual((await pendingB).session, sessionB);
  assert.equal(harness.controller.getState().session.userId, SECOND_USER_ID);
  assert.equal(client.persistedSession.user.id, SECOND_USER_ID);
  assert.equal(eventLoads, 1);
});

test('quiescent auth drops rollback credentials before a later stale verification', async () => {
  const client = createCallbackBeforeReturnAuthClient();
  const auth = createAuthService(client);
  const callbackEvents = [];
  auth.onAuthStateChange((event, session, context) => {
    callbackEvents.push([event, session?.user?.id ?? null]);
    return context?.verifyOperation ? context.verifyOperation.isCurrent() : true;
  });
  const priorSession = callbackSession(SECOND_USER_ID, 'quiescent@example.com', 'quiescent');
  await client.emitExternal(priorSession);

  const staleSession = callbackSession(USER_ID, 'later-stale@example.com', 'later-stale');
  const staleOperation = { isCurrent: () => false };
  const pending = auth.verifyEmailOtpForOperation(
    staleSession.user.email,
    '919191',
    staleOperation,
  );
  client.resolve('919191', staleSession);
  await pending;

  assert.equal(client.events.some(([event, userId]) => (
    event === 'restore-session' && userId === SECOND_USER_ID
  )), false);
  assert.equal(client.persistedSession, null);
  const laterExternal = callbackSession(SECOND_USER_ID, 'later-external@example.com', 'later-external');
  await client.emitExternal(laterExternal);
  assert.deepEqual(callbackEvents.at(-1), ['SIGNED_IN', SECOND_USER_ID]);
  assert.equal(client.persistedSession.user.id, SECOND_USER_ID);
});

test('destroy drops rollback credentials before a late stale verification settles', async () => {
  const client = createCallbackBeforeReturnAuthClient();
  const sessionA = callbackSession(USER_ID, 'destroy-retention-a@example.com', 'destroy-retention-a');
  const externalB = callbackSession(SECOND_USER_ID, 'destroy-retention-b@example.com', 'destroy-retention-b');
  const harness = await createOtpAttemptHarness(
    async () => null,
    { authOverride: createAuthService(client) },
  );

  const pendingA = harness.controller.verifyOtp(sessionA.user.email, '929292');
  await client.emitExternal(externalB);
  harness.controller.destroy();
  client.resolve('929292', sessionA);

  assert.equal(await pendingA, null);
  assert.equal(client.events.some(([event, userId]) => (
    event === 'restore-session' && userId === SECOND_USER_ID
  )), false);
  assert.equal(client.persistedSession, null);
});

test('stale-session reconciliation cannot suppress a newer verification callback', async () => {
  const reconciliationStarted = deferred();
  const continueReconciliation = deferred();
  const client = createCallbackBeforeReturnAuthClient({
    async beforeLocalSignOut() {
      reconciliationStarted.resolve();
      await continueReconciliation.promise;
    },
  });
  const sessionA = callbackSession(USER_ID, 'overlap-a@example.com', 'overlap-a');
  const sessionB = callbackSession(SECOND_USER_ID, 'overlap-b@example.com', 'overlap-b');
  const harness = await createOtpAttemptHarness(
    async () => null,
    { authOverride: createAuthService(client) },
  );

  const pendingA = harness.controller.verifyOtp(sessionA.user.email, '121212');
  const pendingB = harness.controller.verifyOtp(sessionB.user.email, '343434');
  client.resolve('121212', sessionA);
  await reconciliationStarted.promise;

  client.resolve('343434', sessionB);
  continueReconciliation.resolve();
  assert.strictEqual((await pendingB).session, sessionB);
  assert.equal(await pendingA, null);

  assert.equal(harness.controller.getState().session.userId, SECOND_USER_ID);
  assert.equal(client.persistedSession.user.id, SECOND_USER_ID);
});

test('stale-session reconciliation preserves a newer callback that is still loading', async () => {
  const client = createCallbackBeforeReturnAuthClient();
  const latestLoadStarted = deferred();
  const latestEventLoad = deferred();
  const eventContext = await completeServices().loadEventContext();
  const sessionA = callbackSession(USER_ID, 'loading-a@example.com', 'loading-a');
  const sessionB = callbackSession(SECOND_USER_ID, 'loading-b@example.com', 'loading-b');
  const harness = await createOtpAttemptHarness(
    async () => null,
    {
      authOverride: createAuthService(client),
      dataOverrides: {
        async loadEventContext() {
          latestLoadStarted.resolve();
          return latestEventLoad.promise;
        },
      },
    },
  );

  const pendingA = harness.controller.verifyOtp(sessionA.user.email, '787878');
  const pendingB = harness.controller.verifyOtp(sessionB.user.email, '898989');
  client.resolve('898989', sessionB);
  await latestLoadStarted.promise;

  client.resolve('787878', sessionA);
  assert.equal(await pendingA, null);
  latestEventLoad.resolve(eventContext);
  assert.strictEqual((await pendingB).session, sessionB);

  assert.equal(harness.controller.getState().session.userId, SECOND_USER_ID);
  assert.equal(client.persistedSession.user.id, SECOND_USER_ID);
});

test('a paused stale restore cannot adopt B after C becomes accepted authority', async () => {
  const restoreStarted = deferred();
  const continueRestore = deferred();
  const client = createCallbackBeforeReturnAuthClient({
    async onSetSession() {
      restoreStarted.resolve();
      await continueRestore.promise;
    },
  });
  const sessionA = callbackSession(USER_ID, 'aba-a@example.com', 'aba-a');
  const sessionB = callbackSession(SECOND_USER_ID, 'aba-b@example.com', 'aba-b');
  const sessionC = callbackSession(ATTENDEE_ID, 'aba-c@example.com', 'aba-c');
  const auth = createAuthService(client);
  const callbackOrder = [];
  let appPrincipal = null;
  const unsubscribe = auth.onAuthStateChange((event, session, context) => {
    if (context?.verifyOperation && !context.verifyOperation.isCurrent()) return false;
    callbackOrder.push([event, session?.user?.id ?? null]);
    appPrincipal = session?.user?.id ?? null;
    return true;
  });

  const pendingA = auth.verifyEmailOtpForOperation(
    sessionA.user.email,
    '141414',
    { isCurrent: () => false },
  );
  const pendingB = auth.verifyEmailOtpForOperation(
    sessionB.user.email,
    '252525',
    { isCurrent: () => true },
  );
  client.resolve('252525', sessionB);
  appPrincipal = (await pendingB).session.user.id;

  client.resolve('141414', sessionA);
  await restoreStarted.promise;

  const pendingC = auth.verifyEmailOtpForOperation(
    sessionC.user.email,
    '363636',
    { isCurrent: () => true },
  );
  client.resolve('363636', sessionC);
  continueRestore.resolve();
  appPrincipal = (await pendingC).session.user.id;
  assert.strictEqual((await pendingA).session, sessionA);

  assert.equal(appPrincipal, ATTENDEE_ID);
  assert.equal(client.persistedSession.user.id, ATTENDEE_ID);
  assert.deepEqual(callbackOrder, []);
  unsubscribe();
});

test('a stale restore rejection after C is accepted cannot clear C authority', async () => {
  const restoreStarted = deferred();
  const continueRestore = deferred();
  let paused = false;
  const client = createCallbackBeforeReturnAuthClient({
    async beforeSetSessionResult(session) {
      if (session.user.id !== SECOND_USER_ID || paused) return;
      paused = true;
      restoreStarted.resolve();
      await continueRestore.promise;
    },
    failSetSession: (session) => session.user.id === SECOND_USER_ID,
  });
  const sessionA = callbackSession(USER_ID, 'aba-fail-a@example.com', 'aba-fail-a');
  const sessionB = callbackSession(SECOND_USER_ID, 'aba-fail-b@example.com', 'aba-fail-b');
  const sessionC = callbackSession(ATTENDEE_ID, 'aba-fail-c@example.com', 'aba-fail-c');
  const auth = createAuthService(client);
  const callbackOrder = [];
  let appPrincipal = null;
  const unsubscribe = auth.onAuthStateChange((event, session, context) => {
    if (context?.verifyOperation && !context.verifyOperation.isCurrent()) return false;
    callbackOrder.push([event, session?.user?.id ?? null]);
    appPrincipal = session?.user?.id ?? null;
    return true;
  });

  const pendingA = auth.verifyEmailOtpForOperation(
    sessionA.user.email,
    '181818',
    { isCurrent: () => false },
  );
  const pendingB = auth.verifyEmailOtpForOperation(
    sessionB.user.email,
    '292929',
    { isCurrent: () => true },
  );
  client.resolve('292929', sessionB);
  appPrincipal = (await pendingB).session.user.id;

  client.resolve('181818', sessionA);
  await restoreStarted.promise;
  const pendingC = auth.verifyEmailOtpForOperation(
    sessionC.user.email,
    '303030',
    { isCurrent: () => true },
  );
  client.resolve('303030', sessionC);
  continueRestore.resolve();
  appPrincipal = (await pendingC).session.user.id;
  assert.strictEqual((await pendingA).session, sessionA);

  assert.equal(appPrincipal, ATTENDEE_ID);
  assert.equal(client.persistedSession.user.id, ATTENDEE_ID);
  assert.deepEqual(callbackOrder, []);
  assert.deepEqual(client.events.filter(([event]) => (
    event === 'restore-error' || event === 'restore-session' || event === 'sign-out'
  )), [
    ['restore-error', SECOND_USER_ID],
    ['restore-session', ATTENDEE_ID],
  ]);
  unsubscribe();
});

test('reconciliation preserves strict external FIFO ahead of a later claimed verification', async () => {
  const cleanupStarted = deferred();
  const continueCleanup = deferred();
  const client = createCallbackBeforeReturnAuthClient({
    async beforeLocalSignOut() {
      cleanupStarted.resolve();
      await continueCleanup.promise;
    },
  });
  const sessionA = callbackSession(USER_ID, 'fifo-a@example.com', 'fifo-a');
  const externalX = callbackSession(SECOND_USER_ID, undefined, 'fifo-x');
  const sessionB = callbackSession(ATTENDEE_ID, 'fifo-b@example.com', 'fifo-b');
  const auth = createAuthService(client);
  const callbackOrder = [];
  let appPrincipal = null;
  let bIsCurrent = true;
  const unsubscribe = auth.onAuthStateChange((event, session, context) => {
    if (context?.staleLocalClear) return false;
    if (context?.verifyOperation && !context.verifyOperation.isCurrent()) return false;
    callbackOrder.push([event, session?.user?.id ?? null]);
    appPrincipal = session?.user?.id ?? null;
    if (!context?.verifyOperation && session === externalX) bIsCurrent = false;
    return true;
  });

  const pendingA = auth.verifyEmailOtpForOperation(
    sessionA.user.email,
    '474747',
    { isCurrent: () => false },
  );
  client.resolve('474747', sessionA);
  await cleanupStarted.promise;

  await client.emitExternal(externalX);
  const pendingB = auth.verifyEmailOtpForOperation(
    sessionB.user.email,
    '585858',
    { isCurrent: () => bIsCurrent },
  );
  client.resolve('585858', sessionB);
  continueCleanup.resolve();

  assert.strictEqual((await pendingA).session, sessionA);
  assert.strictEqual((await pendingB).session, sessionB);
  assert.deepEqual(callbackOrder, [['SIGNED_IN', SECOND_USER_ID]]);
  assert.equal(appPrincipal, SECOND_USER_ID);
  assert.equal(client.persistedSession.user.id, SECOND_USER_ID);
  assert.deepEqual(client.events.filter(([event]) => (
    event === 'persist-external'
    || event === 'persist-verify'
    || event === 'sign-out'
    || event === 'restore-session'
  )), [
    ['persist-verify', USER_ID],
    ['persist-external', SECOND_USER_ID],
    ['persist-verify', ATTENDEE_ID],
    ['sign-out', 'local'],
    ['restore-session', SECOND_USER_ID],
  ]);
  unsubscribe();
});

test('strict FIFO drains external X, stale claimed B, and external Y without losing Y persistence', async () => {
  const cleanupStarted = deferred();
  const continueCleanup = deferred();
  const client = createCallbackBeforeReturnAuthClient({
    async beforeLocalSignOut() {
      cleanupStarted.resolve();
      await continueCleanup.promise;
    },
  });
  const sessionA = callbackSession(USER_ID, 'fifo-many-a@example.com', 'fifo-many-a');
  const externalX = callbackSession(SECOND_USER_ID, undefined, 'fifo-many-x');
  const sessionB = callbackSession(ATTENDEE_ID, 'fifo-many-b@example.com', 'fifo-many-b');
  const externalY = callbackSession(USER_ID, undefined, 'fifo-many-y');
  const auth = createAuthService(client);
  const callbackOrder = [];
  let appPrincipal = null;
  let bIsCurrent = true;
  const unsubscribe = auth.onAuthStateChange((event, session, context) => {
    if (context?.staleLocalClear) return false;
    if (context?.verifyOperation && !context.verifyOperation.isCurrent()) return false;
    callbackOrder.push([event, session?.user?.id ?? null]);
    appPrincipal = session?.user?.id ?? null;
    if (!context?.verifyOperation && session === externalX) bIsCurrent = false;
    return true;
  });

  const pendingA = auth.verifyEmailOtpForOperation(
    sessionA.user.email,
    '818181',
    { isCurrent: () => false },
  );
  client.resolve('818181', sessionA);
  await cleanupStarted.promise;

  await client.emitExternal(externalX);
  const pendingB = auth.verifyEmailOtpForOperation(
    sessionB.user.email,
    '939393',
    { isCurrent: () => bIsCurrent },
  );
  client.resolve('939393', sessionB);
  await client.emitExternal(externalY);
  continueCleanup.resolve();

  assert.strictEqual((await pendingA).session, sessionA);
  assert.strictEqual((await pendingB).session, sessionB);
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(callbackOrder, [
    ['SIGNED_IN', SECOND_USER_ID],
    ['SIGNED_IN', USER_ID],
  ]);
  assert.equal(appPrincipal, USER_ID);
  assert.equal(client.persistedSession.user.id, USER_ID);
  assert.deepEqual(client.events.filter(([event]) => event === 'persist-external'), [
    ['persist-external', SECOND_USER_ID],
    ['persist-external', USER_ID],
  ]);
  unsubscribe();
});

test('strict FIFO survives reconciliation rejection and a callback failure without starving Y', async () => {
  const cleanupStarted = deferred();
  const continueCleanup = deferred();
  const client = createCallbackBeforeReturnAuthClient({
    async beforeLocalSignOut() {
      cleanupStarted.resolve();
      await continueCleanup.promise;
    },
    failLocalSignOut: true,
  });
  const sessionA = callbackSession(USER_ID, 'fifo-fail-a@example.com', 'fifo-fail-a');
  const externalX = callbackSession(SECOND_USER_ID, undefined, 'fifo-fail-x');
  const sessionB = callbackSession(ATTENDEE_ID, 'fifo-fail-b@example.com', 'fifo-fail-b');
  const externalY = callbackSession(USER_ID, undefined, 'fifo-fail-y');
  const auth = createAuthService(client);
  const callbackOrder = [];
  const unhandled = [];
  const onUnhandled = (error) => { unhandled.push(error); };
  let appPrincipal = null;
  process.on('unhandledRejection', onUnhandled);
  const unsubscribe = auth.onAuthStateChange((event, session, context) => {
    if (context?.staleLocalClear) return false;
    callbackOrder.push([event, session?.user?.id ?? null]);
    if (!context?.verifyOperation && session === externalX) {
      throw new Error('External callback failed');
    }
    appPrincipal = session?.user?.id ?? null;
    return true;
  });

  try {
    const pendingA = auth.verifyEmailOtpForOperation(
      sessionA.user.email,
      '121314',
      { isCurrent: () => false },
    );
    client.resolve('121314', sessionA);
    await cleanupStarted.promise;

    await client.emitExternal(externalX);
    const pendingB = auth.verifyEmailOtpForOperation(
      sessionB.user.email,
      '151617',
      { isCurrent: () => true },
    );
    client.resolve('151617', sessionB);
    await Promise.resolve();
    await client.emitExternal(externalY);
    continueCleanup.resolve();

    await assert.rejects(pendingA, /Local clear failed/);
    assert.strictEqual((await pendingB).session, sessionB);
    await new Promise((resolve) => setImmediate(resolve));

    assert.deepEqual(callbackOrder, [
      ['SIGNED_IN', SECOND_USER_ID],
      ['SIGNED_IN', USER_ID],
    ]);
    assert.equal(appPrincipal, USER_ID);
    assert.equal(client.persistedSession.user.id, USER_ID);
    assert.deepEqual(unhandled, []);
  } finally {
    unsubscribe();
    process.removeListener('unhandledRejection', onUnhandled);
  }
});

test('restore suppression forwards same-credential USER_UPDATED and INITIAL_SESSION in order', async () => {
  const client = createCallbackBeforeReturnAuthClient({
    duringSetSessionEvents: ['USER_UPDATED', 'INITIAL_SESSION'],
  });
  const sessionA = callbackSession(USER_ID, 'scope-a@example.com', 'scope-a');
  const sessionB = callbackSession(SECOND_USER_ID, 'scope-b@example.com', 'scope-b');
  const auth = createAuthService(client);
  const callbackOrder = [];
  const laterUserUpdateDelivered = deferred();
  let userUpdateCount = 0;
  const unsubscribe = auth.onAuthStateChange((event, session, context) => {
    if (context?.verifyOperation && !context.verifyOperation.isCurrent()) return false;
    callbackOrder.push([event, session?.user?.id ?? null]);
    if (event === 'USER_UPDATED' && ++userUpdateCount === 2) {
      laterUserUpdateDelivered.resolve();
    }
    return true;
  });

  const pendingA = auth.verifyEmailOtpForOperation(
    sessionA.user.email,
    '696969',
    { isCurrent: () => false },
  );
  const pendingB = auth.verifyEmailOtpForOperation(
    sessionB.user.email,
    '707070',
    { isCurrent: () => true },
  );
  client.resolve('707070', sessionB);
  assert.strictEqual((await pendingB).session, sessionB);
  client.resolve('696969', sessionA);
  assert.strictEqual((await pendingA).session, sessionA);

  await client.emitExternal(sessionB, 'USER_UPDATED');
  await laterUserUpdateDelivered.promise;

  assert.deepEqual(callbackOrder, [
    ['USER_UPDATED', SECOND_USER_ID],
    ['INITIAL_SESSION', SECOND_USER_ID],
    ['USER_UPDATED', SECOND_USER_ID],
  ]);
  assert.equal(client.persistedSession.user.id, SECOND_USER_ID);
  unsubscribe();
});

for (const restoreEvent of ['SIGNED_IN', 'TOKEN_REFRESHED']) {
  test(`restore suppression consumes only one generated same-credential ${restoreEvent} event`, async () => {
    const client = createCallbackBeforeReturnAuthClient({
      duringSetSessionEvents: [restoreEvent],
      setSessionEvent: restoreEvent,
    });
    const suffix = restoreEvent.toLowerCase().replace('_', '-');
    const sessionA = callbackSession(USER_ID, `bounded-${suffix}-a@example.com`, `bounded-${suffix}-a`);
    const sessionB = callbackSession(SECOND_USER_ID, `bounded-${suffix}-b@example.com`, `bounded-${suffix}-b`);
    const auth = createAuthService(client);
    const callbackOrder = [];
    const unsubscribe = auth.onAuthStateChange((event, session, context) => {
      if (context?.verifyOperation && !context.verifyOperation.isCurrent()) return false;
      callbackOrder.push([event, session?.user?.id ?? null]);
      return true;
    });

    const pendingA = auth.verifyEmailOtpForOperation(
      sessionA.user.email,
      '323232',
      { isCurrent: () => false },
    );
    const pendingB = auth.verifyEmailOtpForOperation(
      sessionB.user.email,
      '434343',
      { isCurrent: () => true },
    );
    client.resolve('434343', sessionB);
    assert.strictEqual((await pendingB).session, sessionB);
    client.resolve('323232', sessionA);
    assert.strictEqual((await pendingA).session, sessionA);

    await client.emitExternal(sessionB, restoreEvent);
    await new Promise((resolve) => setImmediate(resolve));

    assert.deepEqual(callbackOrder, [
      [restoreEvent, SECOND_USER_ID],
      [restoreEvent, SECOND_USER_ID],
    ]);
    assert.equal(client.persistedSession.user.id, SECOND_USER_ID);
    unsubscribe();
  });
}

for (const boundary of ['sign-out', 'principal-clear', 'new-pairing', 'destroy']) {
  test(`a Supabase verification callback after ${boundary} leaves no stale app or persisted authority`, async () => {
    const client = createCallbackBeforeReturnAuthClient();
    const session = callbackSession(USER_ID, `${boundary}@example.com`, boundary);
    const harness = await createOtpAttemptHarness(
      async () => null,
      { authOverride: createAuthService(client) },
    );
    const pending = harness.controller.verifyOtp(session.user.email, '333333');

    if (boundary === 'sign-out') await harness.controller.signOut();
    else if (boundary === 'principal-clear') {
      await harness.controller.handleAuthStateChange('SIGNED_OUT', null);
    } else if (boundary === 'new-pairing') {
      await harness.controller.requestOtp('replacement@example.com');
    } else harness.controller.destroy();
    const boundaryState = harness.controller.getState();

    client.resolve('333333', session);

    assert.equal(await pending, null);
    assert.strictEqual(harness.controller.getState(), boundaryState);
    assert.equal(client.persistedSession, null);
    assert.equal(JSON.stringify(harness.controller.getState()).includes(session.user.email), false);
  });
}

test('the authoritative boundary shares one same-email verification while it is pending', async () => {
  const client = createCallbackBeforeReturnAuthClient();
  const session = callbackSession(USER_ID, 'same-callback@example.com', 'same');
  const harness = await createOtpAttemptHarness(
    async () => null,
    { authOverride: createAuthService(client) },
  );

  const first = harness.controller.verifyOtp(session.user.email, '444444');
  const duplicate = harness.controller.verifyOtp(' SAME-CALLBACK@EXAMPLE.COM ', '555555');

  assert.deepEqual(client.verificationCalls(), [{
    email: session.user.email,
    token: '444444',
    type: 'email',
  }]);
  client.resolve('444444', session);
  const [firstResult, duplicateResult] = await Promise.all([first, duplicate]);
  assert.strictEqual(firstResult.session, session);
  assert.strictEqual(duplicateResult.session, session);
  assert.equal(harness.controller.getState().session.userId, USER_ID);
});

test('a genuine external Supabase SIGNED_IN callback remains authoritative', async () => {
  const client = createCallbackBeforeReturnAuthClient();
  const session = callbackSession(SECOND_USER_ID, 'external@example.com', 'external');
  const harness = await createOtpAttemptHarness(
    async () => null,
    { authOverride: createAuthService(client) },
  );

  await client.emitExternal(session);

  assert.equal(harness.controller.getState().session.userId, SECOND_USER_ID);
  assert.equal(harness.controller.getState().screen, 'home');
  assert.equal(client.persistedSession.user.id, SECOND_USER_ID);
});

test('a stale OTP verification success cannot replace the fully loaded latest principal', async () => {
  const verificationA = deferred();
  const verificationB = deferred();
  const emailA = 'verify-a@example.com';
  const emailB = 'verify-b@example.com';
  const tokenA = '123456';
  const tokenB = '654321';
  const harness = await createOtpAttemptHarness(
    async () => null,
    {
      onVerify(email) {
        return email === emailA ? verificationA.promise : verificationB.promise;
      },
    },
  );

  const pendingA = harness.controller.verifyOtp(emailA, tokenA);
  const pendingB = harness.controller.verifyOtp(emailB, tokenB);
  verificationB.resolve({
    session: { user: { id: SECOND_USER_ID, email: emailB } },
  });
  await pendingB;
  const latestState = harness.controller.getState();
  assert.equal(latestState.session.userId, SECOND_USER_ID);
  assert.equal(latestState.screen, 'home');

  verificationA.resolve({
    session: { user: { id: USER_ID, email: emailA } },
  });

  assert.equal(await pendingA, null);
  assert.strictEqual(harness.controller.getState(), latestState);
  assert.equal(harness.controller.getState().session.userId, SECOND_USER_ID);
  assert.equal(harness.controller.getState().screen, 'home');
  assert.equal(harness.controller.getState().error, null);
  assert.equal(harness.email.value, emailB);
  assert.equal(harness.sentEmail.textContent, emailB);
});

test('a stale OTP verification failure cannot attach autherror after the latest success', async () => {
  const verificationA = deferred();
  const verificationB = deferred();
  const emailA = 'failure-a@example.com';
  const emailB = 'success-b@example.com';
  const harness = await createOtpAttemptHarness(
    async () => null,
    {
      onVerify(email) {
        return email === emailA ? verificationA.promise : verificationB.promise;
      },
    },
  );

  const pendingA = harness.controller.verifyOtp(emailA, '112233');
  const pendingB = harness.controller.verifyOtp(emailB, '445566');
  verificationB.resolve({
    session: { user: { id: SECOND_USER_ID, email: emailB } },
  });
  await pendingB;
  const latestState = harness.controller.getState();

  verificationA.reject(Object.assign(new Error('stale invalid token detail'), {
    code: 'otp_expired',
  }));

  assert.equal(await pendingA, null);
  assert.strictEqual(harness.controller.getState(), latestState);
  assert.equal(harness.controller.getState().screen, 'home');
  assert.equal(harness.controller.getState().error, null);
  assert.equal(harness.errorPanel.hidden, true);
});

test('rapid OTP verifications commit only the latest attempt despite out-of-order settlements', async () => {
  const verificationA = deferred();
  const verificationB = deferred();
  const verificationC = deferred();
  const attempts = new Map([
    ['verify-a@example.com', verificationA.promise],
    ['verify-b@example.com', verificationB.promise],
    ['verify-c@example.com', verificationC.promise],
  ]);
  const harness = await createOtpAttemptHarness(
    async () => null,
    { onVerify: (email) => attempts.get(email) },
  );

  const pendingA = harness.controller.verifyOtp('verify-a@example.com', '123456');
  const pendingB = harness.controller.verifyOtp('verify-b@example.com', '234567');
  const pendingC = harness.controller.verifyOtp('verify-c@example.com', '345678');
  verificationB.resolve({ session: { user: { id: USER_ID, email: 'verify-b@example.com' } } });
  verificationA.reject(Object.assign(new Error('stale A failure'), { code: 'otp_expired' }));
  assert.deepEqual(await Promise.all([pendingA, pendingB]), [null, null]);
  assert.equal(harness.controller.getState().screen, 'signin');
  assert.equal(harness.controller.getState().error, null);

  verificationC.resolve({
    session: { user: { id: SECOND_USER_ID, email: 'verify-c@example.com' } },
  });
  const latestResult = await pendingC;

  assert.equal(latestResult.session.user.id, SECOND_USER_ID);
  assert.equal(harness.controller.getState().session.userId, SECOND_USER_ID);
  assert.equal(harness.controller.getState().screen, 'home');
  assert.equal(harness.controller.getState().error, null);
});

for (const boundary of ['sign-out', 'principal-clear', 'destroy']) {
  for (const settlement of ['success', 'rejection']) {
    test(`a late OTP verification ${settlement} after ${boundary} is inert`, async () => {
      const verification = deferred();
      const email = `${boundary}-${settlement}@example.com`;
      const harness = await createOtpAttemptHarness(
        async () => null,
        { onVerify: () => verification.promise },
      );
      const pending = harness.controller.verifyOtp(email, '987654');

      if (boundary === 'sign-out') await harness.controller.signOut();
      else if (boundary === 'principal-clear') {
        await harness.controller.handleAuthStateChange('SIGNED_OUT', null);
      } else harness.controller.destroy();
      const boundaryState = harness.controller.getState();

      if (settlement === 'success') {
        verification.resolve({ session: { user: { id: USER_ID, email } } });
      } else {
        verification.reject(Object.assign(new Error('private stale failure'), {
          code: 'otp_expired',
        }));
      }

      assert.equal(await pending, null);
      assert.strictEqual(harness.controller.getState(), boundaryState);
      assert.equal(harness.controller.getState().screen, 'signin');
      assert.equal(harness.controller.getState().error, null);
      assert.equal(JSON.stringify(harness.controller.getState()).includes(email), false);
    });
  }
}

test('a new OTP request invalidates a pending verification for the replaced pairing', async () => {
  const verification = deferred();
  const oldEmail = 'old-pairing@example.com';
  const newEmail = 'new-pairing@example.com';
  const harness = await createOtpAttemptHarness(
    async (email) => ({ issued: email }),
    { onVerify: () => verification.promise },
  );

  const pendingVerification = harness.controller.verifyOtp(oldEmail, '567890');
  await harness.controller.requestOtp(newEmail);
  const pairingState = harness.controller.getState();
  verification.reject(Object.assign(new Error('replaced pairing failure'), {
    code: 'otp_expired',
  }));

  assert.equal(await pendingVerification, null);
  assert.strictEqual(harness.controller.getState(), pairingState);
  assert.equal(harness.controller.getState().screen, 'sent');
  assert.equal(harness.controller.getState().error, null);
  assert.equal(harness.email.value, newEmail);
  assert.equal(harness.sentEmail.textContent, newEmail);
});

function enterOtp(otp, token) {
  otp.forEach((input, index) => {
    input.value = token[index];
    input.classList.add('filled');
  });
}

async function clickOtpAction(document, action) {
  const button = new FakeElement('button', document);
  button.dataset.action = action;
  await document.emit('click', { target: button });
}

test('authenticated requestOtp preserves a visible profile NETWORK error and unrelated UI state', async () => {
  const principalEmail = 'principal@example.com';
  const hiddenRequestEmail = 'hidden-request@example.com';
  const token = '481516';
  const harness = await createOtpAttemptHarness(
    async (email) => ({ issued: email }),
    {
      initialSession: { user: { id: USER_ID, email: principalEmail } },
      dataOverrides: {
        async updateProfile() {
          throw Object.assign(new Error('private profile save detail'), {
            code: 'network_error',
          });
        },
      },
    },
  );
  await harness.controller.route('settings');
  await harness.controller.saveProfile({
    displayName: 'Ari', jobTitle: '', company: '', avatarUrl: '', conversationPrompt: '',
  });
  enterOtp(harness.otp, token);
  const stateBefore = harness.controller.getState();
  const errorTitleBefore = harness.errorTitle.textContent;
  const errorMessageBefore = harness.errorMessage.textContent;

  assert.deepEqual(stateBefore.error, { code: 'NETWORK', retryable: true });
  assert.equal(stateBefore.syncState, 'error');
  assert.equal(stateBefore.screen, 'settings');
  assert.equal(harness.errorPanel.hidden, false);
  assert.ok(errorTitleBefore);
  assert.ok(errorMessageBefore);

  assert.equal(await harness.controller.requestOtp(hiddenRequestEmail), null);

  assert.deepEqual(harness.requests, []);
  assert.strictEqual(harness.controller.getState(), stateBefore);
  assert.equal(harness.controller.getState().screen, 'settings');
  assert.deepEqual(harness.controller.getState().error, { code: 'NETWORK', retryable: true });
  assert.equal(harness.controller.getState().syncState, 'error');
  assert.equal(harness.email.value, principalEmail);
  assert.equal(harness.sentEmail.textContent, principalEmail);
  assert.deepEqual(harness.otp.map((input) => input.value), [...token]);
  assert.ok(harness.otp.every((input) => input.classList.contains('filled')));
  assert.equal(harness.settings.classList.contains('on'), true);
  assert.equal(harness.sent.classList.contains('on'), false);
  assert.equal(harness.errorPanel.hidden, false);
  assert.equal(harness.errorTitle.textContent, errorTitleBefore);
  assert.equal(harness.errorMessage.textContent, errorMessageBefore);

  await harness.controller.route('settings');
  assert.equal(harness.errorPanel.hidden, false);
  assert.equal(harness.errorTitle.textContent, errorTitleBefore);
  assert.equal(harness.errorMessage.textContent, errorMessageBefore);
});

test('authenticated delegated OTP action is inert without an existing error', async () => {
  const principalEmail = 'principal@example.com';
  const token = '234567';
  const harness = await createOtpAttemptHarness(
    async (email) => ({ issued: email }),
    { initialSession: { user: { id: USER_ID, email: principalEmail } } },
  );
  enterOtp(harness.otp, token);
  const stateBefore = harness.controller.getState();

  await clickOtpAction(harness.document, 'request-otp');

  assert.deepEqual(harness.requests, []);
  assert.strictEqual(harness.controller.getState(), stateBefore);
  assert.equal(harness.controller.getState().screen, 'home');
  assert.equal(harness.controller.getState().error, null);
  assert.equal(harness.controller.getState().syncState, 'synced');
  assert.equal(harness.email.value, principalEmail);
  assert.equal(harness.sentEmail.textContent, principalEmail);
  assert.deepEqual(harness.otp.map((input) => input.value), [...token]);
  assert.ok(harness.otp.every((input) => input.classList.contains('filled')));
  assert.equal(harness.home.classList.contains('on'), true);
  assert.equal(harness.sent.classList.contains('on'), false);
  assert.equal(harness.errorPanel.hidden, true);
  assert.equal(harness.errorTitle.textContent, '');
  assert.equal(harness.errorMessage.textContent, '');
});

test('OTP request stays blocked while principal B is controller-owned but not projected yet', async () => {
  const principalBEmail = 'principal-b@example.com';
  const harness = await createOtpAttemptHarness(
    async (email) => ({ issued: email }),
    { initialSession: { user: { id: USER_ID, email: 'principal-a@example.com' } } },
  );

  const loadingPrincipalB = harness.controller.handleAuthStateChange('SIGNED_IN', {
    user: { id: SECOND_USER_ID, email: principalBEmail },
  });
  const hiddenRequest = harness.controller.requestOtp('bypass@example.com');

  assert.equal(await hiddenRequest, null);
  assert.deepEqual(harness.requests, []);
  await loadingPrincipalB;
  assert.equal(harness.controller.getState().session.userId, SECOND_USER_ID);
  assert.equal(harness.controller.getState().screen, 'home');
  assert.equal(harness.controller.getState().error, null);
  assert.equal(harness.controller.getState().syncState, 'synced');
  assert.equal(harness.email.value, principalBEmail);
  assert.equal(harness.sentEmail.textContent, principalBEmail);
});

test('authenticated delegated OTP action does not read the hidden email field', async () => {
  const principalEmail = 'principal@example.com';
  const harness = await createOtpAttemptHarness(
    async (email) => ({ issued: email }),
    { initialSession: { user: { id: USER_ID, email: principalEmail } } },
  );
  let emailReads = 0;
  let emailValue = principalEmail;
  Object.defineProperty(harness.email, 'value', {
    configurable: true,
    get() {
      emailReads += 1;
      return emailValue;
    },
    set(value) {
      emailValue = value;
    },
  });

  await clickOtpAction(harness.document, 'request-otp');

  assert.equal(emailReads, 0);
  assert.deepEqual(harness.requests, []);
  assert.equal(harness.controller.getState().session.userId, USER_ID);
  assert.equal(harness.controller.getState().screen, 'home');
});

test('a rejected changed-email request preserves the issued email and code for verification', async () => {
  const issuedEmail = 'issued@example.com';
  const rejectedEmail = 'rejected@example.com';
  const token = '123456';
  const harness = await createOtpAttemptHarness(async (email) => {
    if (email === rejectedEmail) {
      throw Object.assign(new Error(`Failed to fetch ${rejectedEmail} ${token}`), {
        code: 'network_error',
      });
    }
  });
  await harness.controller.requestOtp(issuedEmail);
  enterOtp(harness.otp, token);
  await harness.controller.route('signin');
  harness.email.value = rejectedEmail;

  await clickOtpAction(harness.document, 'request-otp');

  assert.deepEqual(harness.requests, [issuedEmail, rejectedEmail]);
  assert.equal(harness.email.value, issuedEmail);
  assert.equal(harness.sentEmail.textContent, issuedEmail);
  assert.deepEqual(harness.otp.map((input) => input.value), [...token]);
  assert.ok(harness.otp.every((input) => input.classList.contains('filled')));
  assert.equal(harness.errorPanel.hidden, false);
  assert.ok(harness.errorMessage.textContent);
  assert.equal(harness.errorMessage.textContent.includes(rejectedEmail), false);
  assert.equal(harness.errorMessage.textContent.includes(token), false);

  await harness.controller.route('sent');
  await clickOtpAction(harness.document, 'verify-otp');
  assert.deepEqual(harness.verifies, [[issuedEmail, token]]);
});

test('Supabase email rate limits keep the newest issued code usable instead of trapping sign-in', async () => {
  const email = 'rate-limited@example.com';
  const privateFailure = `email rate limit exceeded for ${email}`;
  const harness = await createOtpAttemptHarness(async () => {
    throw Object.assign(new Error(privateFailure), {
      name: 'AuthApiError',
      code: 'over_email_send_rate_limit',
      status: 429,
    });
  });

  assert.equal(await harness.controller.requestOtp(email), null);
  assert.deepEqual(harness.requests, [email]);
  assert.equal(harness.controller.getState().screen, 'sent');
  assert.equal(harness.controller.getState().error, null);
  assert.equal(harness.sentEmail.textContent, email);
  assert.equal(harness.errorPanel.hidden, true);
});

test('concurrent requests for the same email share one Supabase OTP attempt', async () => {
  const request = deferred();
  const email = 'same@example.com';
  const harness = await createOtpAttemptHarness(() => request.promise);

  const first = harness.controller.requestOtp(email);
  const second = harness.controller.requestOtp(email);

  assert.deepEqual(harness.requests, [email]);
  request.resolve({ issued: true });
  assert.deepEqual(await Promise.all([first, second]), [{ issued: true }, { issued: true }]);
  assert.equal(harness.controller.getState().screen, 'sent');
  assert.equal(harness.sentEmail.textContent, email);
});

test('a stale A success cannot replace B or clear B digits after B succeeds', async () => {
  const requestA = deferred();
  const requestB = deferred();
  const emailA = 'a@example.com';
  const emailB = 'b@example.com';
  const tokenB = '654321';
  const harness = await createOtpAttemptHarness((email) => (
    email === emailA ? requestA.promise : requestB.promise
  ));

  const pendingA = harness.controller.requestOtp(emailA);
  const pendingB = harness.controller.requestOtp(emailB);
  requestB.resolve({ issued: 'B' });
  assert.deepEqual(await pendingB, { issued: 'B' });
  enterOtp(harness.otp, tokenB);
  requestA.resolve({ issued: 'A' });

  assert.equal(await pendingA, null);
  assert.equal(harness.controller.getState().screen, 'sent');
  assert.equal(harness.email.value, emailB);
  assert.equal(harness.sentEmail.textContent, emailB);
  assert.deepEqual(harness.otp.map((input) => input.value), [...tokenB]);
  assert.ok(harness.otp.every((input) => input.classList.contains('filled')));
  await clickOtpAction(harness.document, 'verify-otp');
  assert.deepEqual(harness.verifies, [[emailB, tokenB]]);
});

test('a stale A rejection cannot attach an error after B succeeds', async () => {
  const requestA = deferred();
  const requestB = deferred();
  const emailA = 'a@example.com';
  const emailB = 'b@example.com';
  const tokenB = '246810';
  const harness = await createOtpAttemptHarness((email) => (
    email === emailA ? requestA.promise : requestB.promise
  ));

  const pendingA = harness.controller.requestOtp(emailA);
  const pendingB = harness.controller.requestOtp(emailB);
  requestB.resolve({ issued: 'B' });
  await pendingB;
  enterOtp(harness.otp, tokenB);
  requestA.reject(Object.assign(new Error(`Failed ${emailA} ${tokenB}`), {
    code: 'network_error',
  }));
  await pendingA;

  assert.equal(harness.controller.getState().screen, 'sent');
  assert.equal(harness.controller.getState().error, null);
  assert.equal(harness.email.value, emailB);
  assert.equal(harness.sentEmail.textContent, emailB);
  assert.deepEqual(harness.otp.map((input) => input.value), [...tokenB]);
  assert.equal(harness.errorPanel.hidden, true);
  await clickOtpAction(harness.document, 'verify-otp');
  assert.deepEqual(harness.verifies, [[emailB, tokenB]]);
});

test('principal clear invalidates a pending OTP request without repopulating private DOM', async () => {
  const request = deferred();
  const email = 'pending@example.com';
  const token = '135790';
  const harness = await createOtpAttemptHarness(() => request.promise);
  harness.email.value = email;
  enterOtp(harness.otp, token);

  const pending = harness.controller.requestOtp(email);
  await harness.controller.handleAuthStateChange('SIGNED_OUT', null);
  request.resolve({ issued: 'stale' });

  assert.equal(await pending, null);
  assert.equal(harness.controller.getState().screen, 'signin');
  assert.equal(harness.controller.getState().error, null);
  assert.equal(harness.email.value, '');
  assert.equal(harness.sentEmail.textContent, '');
  assert.deepEqual(harness.otp.map((input) => input.value), ['', '', '', '', '', '']);
  assert.ok(harness.otp.every((input) => !input.classList.contains('filled')));
  const serializedState = JSON.stringify(harness.controller.getState());
  assert.equal(serializedState.includes(email), false);
  assert.equal(serializedState.includes(token), false);
});

test('a successful latest OTP retry clears its active failure before routing to sent', async () => {
  const rejectedEmail = 'rejected@example.com';
  const issuedEmail = 'issued@example.com';
  const token = '864209';
  const privateFailure = `Failed to fetch ${rejectedEmail} with ${token}`;
  const harness = await createOtpAttemptHarness(async (email) => {
    if (email === rejectedEmail) {
      throw Object.assign(new Error(privateFailure), { code: 'network_error' });
    }
    return { issued: email };
  });

  assert.equal(await harness.controller.requestOtp(rejectedEmail), null);
  assert.deepEqual(harness.controller.getState().error, { code: 'NETWORK', retryable: true });
  assert.equal(harness.controller.getState().syncState, 'error');
  assert.equal(harness.errorPanel.hidden, false);
  assert.ok(harness.errorTitle.textContent);
  assert.ok(harness.errorMessage.textContent);

  enterOtp(harness.otp, token);
  harness.email.value = issuedEmail;
  await clickOtpAction(harness.document, 'request-otp');

  assert.deepEqual(harness.requests, [rejectedEmail, issuedEmail]);
  assert.equal(harness.controller.getState().screen, 'sent');
  assert.equal(harness.controller.getState().error, null);
  assert.equal(harness.controller.getState().syncState, 'idle');
  assert.equal(harness.email.value, issuedEmail);
  assert.equal(harness.sentEmail.textContent, issuedEmail);
  assert.deepEqual(harness.otp.map((input) => input.value), ['', '', '', '', '', '']);
  assert.ok(harness.otp.every((input) => !input.classList.contains('filled')));
  assert.equal(harness.errorPanel.hidden, true);
  assert.equal(harness.errorTitle.textContent, '');
  assert.equal(harness.errorMessage.textContent, '');

  await harness.controller.route('signin');
  await harness.controller.route('sent');
  assert.equal(harness.errorPanel.hidden, true);
  assert.equal(harness.errorTitle.textContent, '');
  assert.equal(harness.errorMessage.textContent, '');
  const serializedState = JSON.stringify(harness.controller.getState());
  for (const privateValue of [rejectedEmail, issuedEmail, token, privateFailure]) {
    assert.equal(serializedState.includes(privateValue), false);
  }
});

test('rapid A, B, and C OTP requests commit only C despite out-of-order settlements', async () => {
  const requestA = deferred();
  const requestB = deferred();
  const requestC = deferred();
  const emailA = 'rapid-a@example.com';
  const emailB = 'rapid-b@example.com';
  const emailC = 'rapid-c@example.com';
  const token = '975310';
  const requestsByEmail = new Map([
    [emailA, requestA.promise],
    [emailB, requestB.promise],
    [emailC, requestC.promise],
  ]);
  const harness = await createOtpAttemptHarness((email) => requestsByEmail.get(email));

  const pendingA = harness.controller.requestOtp(emailA);
  const pendingB = harness.controller.requestOtp(emailB);
  const pendingC = harness.controller.requestOtp(emailC);
  enterOtp(harness.otp, token);

  requestB.resolve({ issued: 'B' });
  assert.equal(await pendingB, null);
  assert.deepEqual(harness.otp.map((input) => input.value), [...token]);
  assert.equal(harness.controller.getState().screen, 'signin');

  requestA.reject(Object.assign(new Error(`Failed ${emailA} ${token}`), {
    code: 'network_error',
  }));
  assert.equal(await pendingA, null);
  assert.equal(harness.errorPanel.hidden, true);
  assert.deepEqual(harness.otp.map((input) => input.value), [...token]);

  requestC.resolve({ issued: 'C' });
  assert.deepEqual(await pendingC, { issued: 'C' });
  assert.deepEqual(harness.requests, [emailA, emailB, emailC]);
  assert.equal(harness.controller.getState().screen, 'sent');
  assert.equal(harness.controller.getState().error, null);
  assert.equal(harness.controller.getState().syncState, 'idle');
  assert.equal(harness.email.value, emailC);
  assert.equal(harness.sentEmail.textContent, emailC);
  assert.deepEqual(harness.otp.map((input) => input.value), ['', '', '', '', '', '']);
  assert.ok(harness.otp.every((input) => !input.classList.contains('filled')));
  assert.equal(harness.errorPanel.hidden, true);

  enterOtp(harness.otp, token);
  await clickOtpAction(harness.document, 'verify-otp');
  assert.deepEqual(harness.verifies, [[emailC, token]]);
  const serializedState = JSON.stringify(harness.controller.getState());
  for (const privateValue of [emailA, emailB, emailC, token]) {
    assert.equal(serializedState.includes(privateValue), false);
  }
});

test('a late OTP rejection after principal clear cannot repopulate private DOM or error state', async () => {
  const request = deferred();
  const email = 'cleared-rejection@example.com';
  const token = '102938';
  const harness = await createOtpAttemptHarness(() => request.promise);
  harness.email.value = email;
  enterOtp(harness.otp, token);

  const pending = harness.controller.requestOtp(email);
  await harness.controller.handleAuthStateChange('SIGNED_OUT', null);
  request.reject(Object.assign(new Error(`Failed ${email} ${token}`), {
    code: 'network_error',
  }));

  assert.equal(await pending, null);
  assert.equal(harness.controller.getState().screen, 'signin');
  assert.equal(harness.controller.getState().error, null);
  assert.equal(harness.controller.getState().syncState, 'idle');
  assert.equal(harness.email.value, '');
  assert.equal(harness.sentEmail.textContent, '');
  assert.deepEqual(harness.otp.map((input) => input.value), ['', '', '', '', '', '']);
  assert.equal(harness.errorPanel.hidden, true);
  assert.equal(JSON.stringify(harness.controller.getState()).includes(email), false);
});

for (const settlement of ['success', 'rejection']) {
  test(`a late OTP ${settlement} after sign-out cannot repopulate private DOM or error state`, async () => {
    const request = deferred();
    const email = `signed-out-${settlement}@example.com`;
    const token = settlement === 'success' ? '314159' : '271828';
    const harness = await createOtpAttemptHarness(() => request.promise);
    harness.email.value = email;
    enterOtp(harness.otp, token);

    const pending = harness.controller.requestOtp(email);
    await harness.controller.signOut();
    if (settlement === 'success') request.resolve({ issued: 'stale' });
    else {
      request.reject(Object.assign(new Error(`Failed ${email} ${token}`), {
        code: 'network_error',
      }));
    }

    assert.equal(await pending, null);
    assert.equal(harness.controller.getState().screen, 'signin');
    assert.equal(harness.controller.getState().error, null);
    assert.equal(harness.controller.getState().syncState, 'idle');
    assert.equal(harness.email.value, '');
    assert.equal(harness.sentEmail.textContent, '');
    assert.deepEqual(harness.otp.map((input) => input.value), ['', '', '', '', '', '']);
    assert.equal(harness.errorPanel.hidden, true);
    const serializedState = JSON.stringify(harness.controller.getState());
    assert.equal(serializedState.includes(email), false);
    assert.equal(serializedState.includes(token), false);
  });
}

for (const settlement of ['success', 'rejection']) {
  test(`a late signed-out OTP ${settlement} cannot replace loaded principal B`, async () => {
    const request = deferred();
    const pendingEmail = `principal-a-${settlement}@example.com`;
    const principalBEmail = 'principal-b@example.com';
    const token = settlement === 'success' ? '112358' : '132134';
    const harness = await createOtpAttemptHarness(() => request.promise);
    harness.email.value = pendingEmail;
    enterOtp(harness.otp, token);

    const pending = harness.controller.requestOtp(pendingEmail);
    await harness.controller.handleAuthStateChange('SIGNED_IN', {
      user: { id: SECOND_USER_ID, email: principalBEmail },
    });
    const stateAfterAuthentication = harness.controller.getState();
    const digitsAfterAuthentication = harness.otp.map((input) => input.value);
    if (settlement === 'success') request.resolve({ issued: 'stale' });
    else {
      request.reject(Object.assign(new Error(`Failed ${pendingEmail} ${token}`), {
        code: 'network_error',
      }));
    }

    assert.equal(await pending, null);
    assert.deepEqual(harness.requests, [pendingEmail]);
    assert.strictEqual(harness.controller.getState(), stateAfterAuthentication);
    assert.equal(harness.controller.getState().session.userId, SECOND_USER_ID);
    assert.equal(harness.controller.getState().screen, 'home');
    assert.equal(harness.controller.getState().error, null);
    assert.equal(harness.controller.getState().syncState, 'synced');
    assert.equal(harness.email.value, principalBEmail);
    assert.equal(harness.sentEmail.textContent, principalBEmail);
    assert.deepEqual(harness.otp.map((input) => input.value), digitsAfterAuthentication);
    assert.equal(harness.errorPanel.hidden, true);
    const serializedState = JSON.stringify(harness.controller.getState());
    assert.equal(serializedState.includes(pendingEmail), false);
    assert.equal(serializedState.includes(principalBEmail), false);
    assert.equal(serializedState.includes(token), false);
  });
}
