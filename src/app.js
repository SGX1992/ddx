import { createAuthRedirectUrl, createAuthService } from './auth.js';
import { readEventHubConfig, readPublicConfig } from './config.js';
import { createDataService } from './data.js';
import { toUiError } from './errors.js';
import {
  connectQr,
  createOfflineScanQueue,
  createQrScanner,
  parseDdxQr,
  renderBadgeQr,
} from './qr.js';
import { createAppState, resolveInitialScreen } from './state.js';
import { createSupabaseClient } from './supabase-client.js';
import { createViews } from './views.js';

export { readEventHubConfig, readPublicConfig };

const PROFILE_FIELDS = Object.freeze([
  'firstName',
  'lastName',
  'jobTitle',
  'company',
  'location',
  'linkedinUrl',
  'profileTags',
  'conversationPrompt',
]);

const REVIEW_ROUTES = Object.freeze({
  'cold-scan': 'qrteaser',
  'guest-not-found': 'notfound',
  'expired-code': 'autherror',
  'camera-denied': 'camdenied',
  'invalid-qr': 'qrerror',
  'self-scan': 'qrerror',
  'duplicate-scan': 'qrerror',
  'offline-save': 'networkerror',
  sponsor: 'sponsor',
  'people-empty': 'list',
});

const SPONSOR_FLOW_SCREENS = new Set([
  'sponsor', 'camperm', 'scan', 'connecting', 'networkerror', 'qrerror', 'camdenied',
]);

function canonicalId(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : value;
}

function optionalText(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized || null;
}

function requiredText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function safeCount(value) {
  const number = Number(value ?? 0);
  return Number.isSafeInteger(number) && number >= 0 ? number : 0;
}

function profileComplete(profile, session) {
  const displayName = requiredText(profile?.displayName);
  if (!displayName) return false;
  if (requiredText(profile?.firstName) && requiredText(profile?.lastName)) return true;
  const emailPrefix = requiredText(session?.user?.email).split('@')[0]?.toLowerCase() ?? '';
  const customizedName = displayName.toLowerCase() !== emailPrefix;
  const hasOptionalDetail = [
    profile?.jobTitle,
    profile?.company,
    profile?.location,
    profile?.avatarUrl,
    profile?.conversationPrompt,
    ...(Array.isArray(profile?.profileTags) ? profile.profileTags : []),
  ].some((value) => optionalText(value) !== null);
  return customizedName || hasOptionalDetail;
}

function agendaStatus(session, now) {
  const start = Date.parse(session.startsAt);
  const end = Date.parse(session.endsAt);
  if (now >= end) return 'past';
  if (now >= start) return 'live';
  return 'upcoming';
}

function normalizeProfile(profile) {
  if (!profile) return null;
  return {
    id: canonicalId(profile.id),
    displayName: requiredText(profile.displayName),
    firstName: optionalText(profile.firstName),
    lastName: optionalText(profile.lastName),
    jobTitle: optionalText(profile.jobTitle),
    company: optionalText(profile.company),
    location: optionalText(profile.location),
    avatarUrl: optionalText(profile.avatarUrl),
    conversationPrompt: optionalText(profile.conversationPrompt),
    linkedinUrl: optionalText(profile.linkedinUrl),
    profileTags: Array.isArray(profile.profileTags)
      ? profile.profileTags.map(requiredText).filter(Boolean)
      : [],
  };
}

function normalizeEvent(event) {
  if (!event) return null;
  return {
    id: canonicalId(event.id),
    slug: requiredText(event.slug),
    name: requiredText(event.name),
    startsAt: requiredText(event.startsAt),
    endsAt: requiredText(event.endsAt),
    timezone: requiredText(event.timezone),
    venue: optionalText(event.venue),
    city: optionalText(event.city),
    status: requiredText(event.status),
  };
}

function normalizeAgendaRow(row) {
  return {
    id: canonicalId(row.id),
    eventId: canonicalId(row.eventId),
    title: requiredText(row.title),
    description: optionalText(row.description),
    startsAt: requiredText(row.startsAt),
    endsAt: requiredText(row.endsAt),
    location: optionalText(row.location),
    track: optionalText(row.track),
    speakerNames: Array.isArray(row.speakerNames)
      ? row.speakerNames.map(requiredText).filter(Boolean)
      : [],
  };
}

function normalizePerson(row, eventId) {
  return {
    connectionId: canonicalId(row.connectionId),
    eventId: canonicalId(row.eventId ?? eventId),
    attendeeId: canonicalId(row.attendeeId),
    connectedAt: requiredText(row.connectedAt),
    displayName: requiredText(row.displayName),
    firstName: optionalText(row.firstName),
    lastName: optionalText(row.lastName),
    jobTitle: optionalText(row.jobTitle),
    company: optionalText(row.company),
    location: optionalText(row.location),
    avatarUrl: optionalText(row.avatarUrl),
    conversationPrompt: optionalText(row.conversationPrompt),
    profileTags: Array.isArray(row.profileTags)
      ? row.profileTags.map(requiredText).filter(Boolean)
      : [],
    email: optionalText(row.email),
    phone: optionalText(row.phone),
    linkedinUrl: optionalText(row.linkedinUrl),
    noteId: row.noteId ? canonicalId(row.noteId) : null,
    note: optionalText(row.note) ?? '',
    tags: Array.isArray(row.tags) ? row.tags.map(requiredText).filter(Boolean) : [],
    noteUpdatedAt: optionalText(row.noteUpdatedAt),
  };
}

function normalizeDirectoryPerson(row) {
  return {
    attendeeId: canonicalId(row.attendeeId),
    displayName: requiredText(row.displayName),
    company: optionalText(row.company),
    location: optionalText(row.location),
    linkedinUrl: optionalText(row.linkedinUrl),
    connectionId: row.connectionId ? canonicalId(row.connectionId) : null,
    requestId: row.requestId ? canonicalId(row.requestId) : null,
    requestStatus: ['pending', 'accepted', 'declined'].includes(row.requestStatus)
      ? row.requestStatus
      : null,
    requestDirection: ['incoming', 'outgoing'].includes(row.requestDirection)
      ? row.requestDirection
      : null,
  };
}

function normalizeSponsorContext(context) {
  if (!context) return null;
  return {
    sponsor: {
      id: canonicalId(context.sponsor?.id),
      eventId: canonicalId(context.sponsor?.eventId),
      eventName: requiredText(context.sponsor?.eventName),
      slug: requiredText(context.sponsor?.slug),
      name: requiredText(context.sponsor?.name),
      description: optionalText(context.sponsor?.description),
      logoUrl: optionalText(context.sponsor?.logoUrl),
    },
    member: {
      id: canonicalId(context.member?.id),
      role: requiredText(context.member?.role),
    },
    count: safeCount(context.count),
  };
}

function projectError(error) {
  return error ? { code: error.code, retryable: error.retryable === true } : null;
}

function defaultHashWriter(locationObject) {
  return (hash) => {
    if (locationObject && locationObject.hash !== hash) locationObject.hash = hash;
  };
}

function developmentReviewPayloads() {
  if (import.meta.env?.DEV !== true) return null;
  return Object.freeze({
    maya: 'ddx://connect/v1/Y4n8Kp2vQ7mR5xT9cL3dW6sF1hJ8zB4uN0aE7gC2',
    invalid: 'ddx://connect/v1/00000000000000000000000000000000',
  });
}

export function isReviewMode(config, locationObject) {
  return config?.isDevelopment === true
    && new URLSearchParams(locationObject?.search ?? '').get('review') === '1';
}

export function createAppController(options = {}) {
  const documentObject = options.document ?? globalThis.document;
  const locationObject = options.location ?? globalThis.location ?? { hash: '', search: '' };
  const windowObject = options.window ?? globalThis.window ?? globalThis;
  const config = options.config ?? { isDevelopment: false };
  const eventHub = options.eventHub ?? Object.freeze({});
  const client = options.client;
  const auth = options.auth;
  const data = options.data;
  if (!documentObject || !auth || !data) {
    throw new TypeError('createAppController requires document, auth, and data services');
  }

  const views = options.views ?? createViews(documentObject);
  const store = options.state ?? createAppState({}, {
    writeHash: defaultHashWriter(locationObject),
  });
  const scannerFactory = options.scannerFactory ?? createQrScanner;
  const invokeConnect = options.connect ?? connectQr;
  const drawQr = options.renderQr ?? renderBadgeQr;
  const offlineQueue = options.offlineQueue
    ?? createOfflineScanQueue(windowObject?.localStorage);
  const now = options.now ?? (() => Date.now());
  const schedule = options.setTimeout ?? globalThis.setTimeout;
  const cancel = options.clearTimeout ?? globalThis.clearTimeout;
  const reviewMode = isReviewMode(config, locationObject);
  const reviewPayloads = options.reviewPayloads
    ?? (reviewMode ? developmentReviewPayloads() : null);

  const eventViews = new Map();
  const profileViews = new Map();
  const agendaViews = new Map();
  const connectionViews = new Map();
  const directoryViews = new Map();
  const contactViews = new Map();
  const sponsorViews = new Map();
  const noteTimers = new Map();
  const noteStatusViews = new Map();
  const savedAgendaIds = new Set();

  let currentPrincipalId = null;
  let fullSession = null;
  let registrationPayload = null;
  let pendingPayload = null;
  let currentEmail = '';
  let otpRequestAttemptId = 0;
  let otpRequestInFlight = null;
  let cachedError = null;
  let scanner = null;
  let scannerStart = null;
  let sponsorMode = false;
  let sponsorConsent = false;
  let sponsorAttemptConsent = null;
  let agendaFilter = 'all';
  let agendaQuery = '';
  let connectionQuery = '';
  let directoryRequestId = 0;
  let profileReturnScreen = 'event';
  let authUnsubscribe = null;
  let stateUnsubscribe = null;
  let started = false;
  let destroyed = false;
  let generation = 0;

  function currentEventView(state = store.getState()) {
    return state.event ? eventViews.get(state.event.id) ?? null : null;
  }

  function currentProfileView(state = store.getState()) {
    return state.currentUser ? profileViews.get(state.currentUser.id) ?? null : null;
  }

  function projectedAgenda(state = store.getState()) {
    return state.agenda.map((index) => ({
      ...(agendaViews.get(index.id) ?? {}),
      ...index,
    }));
  }

  function projectedConnections(state = store.getState()) {
    const agenda = projectedAgenda(state);
    return state.connections.map((index) => {
      const person = connectionViews.get(index.connectionId) ?? {};
      const connectedAt = Date.parse(index.connectedAt);
      const session = agenda.find((row) => {
        const startsAt = Date.parse(row.startsAt);
        const endsAt = Date.parse(row.endsAt);
        return connectedAt >= startsAt && connectedAt < endsAt;
      });
      return {
        ...person,
        ...index,
        ...(contactViews.get(index.attendeeId) ?? {}),
        context: session?.title ?? currentEventView(state)?.name ?? null,
      };
    });
  }

  function projectedDirectory() {
    return [...directoryViews.values()].filter((person) => !person.connectionId);
  }

  function selectedPersonView(state = store.getState()) {
    if (!state.selectedPerson) return null;
    return projectedConnections(state)
      .find((person) => person.connectionId === state.selectedPerson.connectionId)
      ?? connectionViews.get(state.selectedPerson.connectionId)
      ?? null;
  }

  function selectedNoteStatus(state = store.getState()) {
    const connectionId = state.selectedPerson?.connectionId;
    return connectionId ? noteStatusViews.get(connectionId) ?? 'saved' : null;
  }

  function setConnectionNoteStatus(connectionId, status) {
    const normalizedId = canonicalId(connectionId);
    noteStatusViews.set(normalizedId, status);
    if (store.getState().selectedPerson?.connectionId === normalizedId) {
      views.setNoteStatus?.(normalizedId, status);
    }
  }

  function renderPrivateEmpty() {
    views.renderAuth({ email: '', currentUser: null, profile: null, clearSensitive: true });
    views.renderEvent({ event: null, currentUser: null, nextSession: null, agendaCount: 0 });
    views.renderAgenda([], { query: '', filter: 'all' });
    views.renderConnections([], { query: '', eventName: 'your event' });
    views.renderDirectory?.([], { query: '', hasConnections: false });
    views.renderPerson(null);
    void Promise.resolve(views.renderMyQr({ profile: null, payload: null, drawQr }))
      .catch(() => {});
    views.renderSponsor({
      sponsor: null,
      person: null,
      count: 0,
      enabled: false,
      consent: false,
    });
    views.showError(null);
  }

  function stopCamera() {
    if (!scanner) return;
    const active = scanner;
    scanner = null;
    scannerStart = null;
    active.destroy();
  }

  async function ensureCameraStarted() {
    if (scanner) return scannerStart ?? true;
    const video = documentObject.querySelector('[data-camera-view]');
    if (!video) return false;
    const active = scannerFactory(
      video,
      (payload) => { void handleScanPayload(payload); },
      (error) => { handleCameraError(error); },
    );
    scanner = active;
    const starting = (async () => {
      try {
        await active.start();
        return scanner === active;
      } catch (error) {
        if (scanner !== active) return false;
        scanner = null;
        scannerStart = null;
        active.destroy();
        handleCameraError(error);
        return false;
      }
    })();
    scannerStart = starting;
    const startedCamera = await starting;
    if (scanner === active) scannerStart = null;
    return startedCamera;
  }

  async function syncCamera(screen = store.getState().screen) {
    if (screen !== 'scan') {
      stopCamera();
      return false;
    }
    const startedCamera = await ensureCameraStarted();
    if (startedCamera && store.getState().screen === 'scan'
      && store.getState().cameraDecision !== 'granted') {
      store.setState({ cameraDecision: 'granted', error: null });
    }
    return startedCamera;
  }

  async function beginCameraAction() {
    if (sponsorMode) beginSponsorAttempt();
    const state = store.getState();
    if (state.screen !== 'camperm' && state.cameraDecision !== 'granted') {
      await route('camperm');
      return false;
    }
    const startedCamera = await ensureCameraStarted();
    if (!startedCamera || store.getState().screen === 'camdenied') return false;
    cachedError = null;
    store.setState({ screen: 'scan', cameraDecision: 'granted', error: null });
    return true;
  }

  function renderState(state = store.getState()) {
    views.showScreen(state.screen);
    views.setLoading(state.loading);
    views.showError(cachedError);

    const event = currentEventView(state);
    const profile = currentProfileView(state);
    const agenda = projectedAgenda(state);
    const connections = projectedConnections(state);
    const directory = projectedDirectory();
    const selected = selectedPersonView(state);
    const sponsor = state.sponsorContext
      ? sponsorViews.get(state.sponsorContext.sponsorId) ?? null
      : null;
    const nextSession = agenda.find((row) => row.status === 'live')
      ?? agenda.find((row) => row.status === 'upcoming')
      ?? null;

    views.renderAuth({ email: currentEmail, currentUser: profile, profile });
    views.renderEvent({ event, currentUser: profile, nextSession, agendaCount: agenda.length });
    views.renderEventHub?.(eventHub);
    views.renderAgenda(agenda, { query: agendaQuery, filter: agendaFilter });
    views.renderConnections(connections, {
      query: connectionQuery,
      eventName: event?.name ?? 'your event',
    });
    views.renderDirectory?.(directory, {
      query: connectionQuery,
      hasConnections: connections.length > 0,
    });
    views.renderPerson(selected);
    void Promise.resolve(views.renderMyQr({
      profile,
      payload: registrationPayload,
      drawQr,
    })).catch((error) => showFailure(error));
    views.renderSponsor({
      sponsor: sponsor?.sponsor ?? null,
      person: selected,
      count: state.sponsorContext?.count ?? 0,
      enabled: state.sponsorContext !== null,
      consent: sponsorConsent,
    });
    if (selected) views.setNoteStatus?.(selected.connectionId, selectedNoteStatus(state));
    if (state.screen === 'connected') views.burst?.();
    void syncCamera(state.screen).catch((error) => handleCameraError(error));
  }

  function clearNoteTimers() {
    for (const timer of noteTimers.values()) cancel(timer);
    noteTimers.clear();
  }

  function resetStateToSignedOut() {
    if (store.getState().session !== null) {
      store.setState({ session: null });
      return;
    }
    store.setState({
      screen: 'signin',
      session: null,
      currentUser: null,
      event: null,
      agenda: [],
      connections: [],
      selectedPerson: null,
      cameraDecision: 'prompt',
      pendingScan: null,
      syncState: 'idle',
      sponsorContext: null,
      loading: false,
      error: null,
    });
  }

  function clearPrivateData({ clearQueue = true } = {}) {
    generation += 1;
    stopCamera();
    clearNoteTimers();
    eventViews.clear();
    profileViews.clear();
    agendaViews.clear();
    connectionViews.clear();
    directoryViews.clear();
    contactViews.clear();
    sponsorViews.clear();
    noteStatusViews.clear();
    savedAgendaIds.clear();
    currentPrincipalId = null;
    fullSession = null;
    registrationPayload = null;
    pendingPayload = null;
    currentEmail = '';
    otpRequestAttemptId += 1;
    otpRequestInFlight = null;
    cachedError = null;
    sponsorMode = false;
    sponsorConsent = false;
    sponsorAttemptConsent = null;
    agendaFilter = 'all';
    agendaQuery = '';
    connectionQuery = '';
    directoryRequestId += 1;
    if (clearQueue) offlineQueue.clear?.();
    resetStateToSignedOut();
    renderPrivateEmpty();
  }

  function showFailure(error, { screen = null } = {}) {
    const uiError = toUiError(error);
    cachedError = uiError;
    const patch = {
      loading: false,
      syncState: uiError.retryable ? 'error' : store.getState().syncState,
      error: projectError(uiError),
    };
    store.setState(patch);
    if (screen) store.route(screen);
    return uiError;
  }

  function updateViewMaps(eventContext, agendaRows, connectionRows, sponsorContext, directoryRows = []) {
    const event = normalizeEvent(eventContext.event);
    const profile = normalizeProfile(eventContext.attendee);
    const agenda = agendaRows.map(normalizeAgendaRow);
    const people = connectionRows.map((row) => normalizePerson(row, event.id));
    const directory = directoryRows.map(normalizeDirectoryPerson);
    const sponsor = normalizeSponsorContext(sponsorContext);

    noteStatusViews.clear();
    eventViews.set(event.id, event);
    profileViews.set(profile.id, profile);
    agenda.forEach((row) => agendaViews.set(row.id, row));
    people.forEach((person) => {
      connectionViews.set(person.connectionId, person);
      noteStatusViews.set(person.connectionId, 'saved');
      contactViews.set(person.attendeeId, {
        email: person.email,
        phone: person.phone,
        linkedinUrl: person.linkedinUrl,
      });
    });
    directoryViews.clear();
    directory.forEach((person) => directoryViews.set(person.attendeeId, person));
    if (sponsor) sponsorViews.set(sponsor.sponsor.id, sponsor);

    registrationPayload = eventContext.registration?.qrToken
      ? `ddx://connect/v1/${eventContext.registration.qrToken}`
      : null;
    return { event, profile, agenda, people, sponsor, directory };
  }

  function stateProjection(session, viewModels) {
    const timestamp = now();
    return {
      session: {
        authenticated: true,
        userId: canonicalId(session.user.id),
      },
      currentUser: {
        id: viewModels.profile.id,
        profileComplete: profileComplete(viewModels.profile, session),
      },
      event: {
        id: viewModels.event.id,
        status: viewModels.event.status,
        startsAt: viewModels.event.startsAt,
        endsAt: viewModels.event.endsAt,
      },
      agenda: viewModels.agenda.map((row) => ({
        id: row.id,
        eventId: row.eventId,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        status: agendaStatus(row, timestamp),
        saved: savedAgendaIds.has(row.id),
      })),
      connections: viewModels.people.map((person) => ({
        connectionId: person.connectionId,
        eventId: person.eventId,
        attendeeId: person.attendeeId,
        connectedAt: person.connectedAt,
        status: 'synced',
        hasNote: Boolean(person.note || person.tags.length),
      })),
      sponsorContext: viewModels.sponsor ? {
        sponsorId: viewModels.sponsor.sponsor.id,
        eventId: viewModels.sponsor.sponsor.eventId,
        memberId: viewModels.sponsor.member.id,
        memberRole: viewModels.sponsor.member.role,
        count: viewModels.sponsor.count,
      } : null,
    };
  }

  function resumableScanForEvent(eventId) {
    let queuedEntries = [];
    try {
      queuedEntries = offlineQueue.list?.() ?? [];
    } catch {
      queuedEntries = [];
    }
    const queued = queuedEntries.find((entry) => (
      canonicalId(entry?.eventId) === eventId && parseDdxQr(entry?.payload)
    ));
    const payload = parseDdxQr(pendingPayload) ? pendingPayload : queued?.payload;
    if (!payload) return null;
    pendingPayload = payload;
    const currentTime = now();
    const queuedAt = Number.isSafeInteger(queued?.queuedAt) && queued.queuedAt >= 0
      ? queued.queuedAt
      : Number.isSafeInteger(currentTime) && currentTime >= 0 ? currentTime : Date.now();
    return {
      payload,
      index: { queued: true, eventId, queuedAt },
    };
  }

  async function loadPrincipal(session, { principalChanged = false } = {}) {
    const loadGeneration = ++generation;
    currentPrincipalId = canonicalId(session.user?.id);
    fullSession = session;
    currentEmail = requiredText(session.user?.email);

    if (principalChanged) await Promise.resolve();
    if (destroyed || loadGeneration !== generation) return;
    store.setState({
      session: { authenticated: true, userId: currentPrincipalId },
      loading: true,
      syncState: 'loading',
      error: null,
    });
    cachedError = null;

    try {
      const eventContext = await data.loadEventContext();
      if (!eventContext) {
        throw Object.assign(new Error('Event context is unavailable'), {
          code: 'SESSION_EXPIRED',
        });
      }
      const eventId = canonicalId(eventContext.event.id);
      const [agendaRows, connectionRows, sponsorContext, directoryRows] = await Promise.all([
        data.loadAgenda(eventId),
        data.loadConnections(),
        data.loadSponsorContext(),
        data.loadDirectory?.(eventId) ?? Promise.resolve([]),
      ]);
      if (destroyed || loadGeneration !== generation) return;

      const viewModels = updateViewMaps(
        eventContext,
        agendaRows ?? [],
        connectionRows ?? [],
        sponsorContext,
        directoryRows ?? [],
      );
      const projection = stateProjection(session, viewModels);
      const resumableScan = resumableScanForEvent(projection.event.id);
      const pendingScan = resumableScan?.index ?? null;
      const screen = resolveInitialScreen({
        hash: locationObject.hash ?? '',
        session: projection.session,
        profileComplete: projection.currentUser.profileComplete,
        pendingScan,
      });
      store.setState({
        ...projection,
        screen,
        pendingScan,
        loading: false,
        syncState: 'synced',
        error: null,
      });
      if (resumableScan && !destroyed && loadGeneration === generation) {
        await handleScanPayload(resumableScan.payload);
      }
    } catch (error) {
      if (destroyed || loadGeneration !== generation) return;
      showFailure(error, {
        screen: toUiError(error).code === 'SESSION_EXPIRED' ? 'signin' : null,
      });
    }
  }

  async function handleAuthStateChange(_event, session) {
    const nextPrincipalId = canonicalId(session?.user?.id ?? null);
    if (!session || !nextPrincipalId) {
      clearPrivateData();
      return;
    }
    otpRequestAttemptId += 1;
    if (currentPrincipalId && currentPrincipalId !== nextPrincipalId) {
      clearPrivateData();
      return loadPrincipal(session, { principalChanged: true });
    }
    if (currentPrincipalId === nextPrincipalId && store.getState().event) {
      fullSession = session;
      currentEmail = requiredText(session.user?.email);
      renderState();
      return;
    }
    return loadPrincipal(session);
  }

  function canRequestOtp() {
    return fullSession === null && store.getState().session === null;
  }

  function requestOtp(email) {
    if (!canRequestOtp()) return null;
    const normalizedEmail = requiredText(email);
    if (!normalizedEmail) {
      views.showToast?.('Enter your registration email');
      return null;
    }
    if (otpRequestInFlight?.email === normalizedEmail) return otpRequestInFlight.promise;
    const attemptId = ++otpRequestAttemptId;
    const promise = (async () => {
      try {
        const result = await auth.requestOtp(normalizedEmail);
        if (destroyed || attemptId !== otpRequestAttemptId) return null;
        currentEmail = normalizedEmail;
        cachedError = null;
        views.renderAuth({
          email: normalizedEmail,
          currentUser: null,
          profile: null,
          clearSensitive: true,
        });
        store.setState({
          syncState: store.getState().session ? 'synced' : 'idle',
          error: null,
        });
        store.route('sent');
        return result;
      } catch (error) {
        if (destroyed || attemptId !== otpRequestAttemptId) return null;
        showFailure(error);
        return null;
      }
    })();
    otpRequestInFlight = { email: normalizedEmail, promise };
    const clearInFlight = () => {
      if (otpRequestInFlight?.promise === promise) otpRequestInFlight = null;
    };
    promise.then(clearInFlight, clearInFlight);
    return promise;
  }

  async function verifyOtp(email, code) {
    const normalizedEmail = requiredText(email || currentEmail);
    const token = requiredText(code);
    if (!/^\d{6}$/.test(token)) {
      cachedError = {
        code: 'OTP_INVALID',
        title: 'Code not recognized',
        message: 'Enter all six digits and try again.',
        retryable: true,
      };
      store.setState({ error: projectError(cachedError) });
      return null;
    }
    try {
      const result = await auth.verifyEmailOtp(normalizedEmail, token);
      if (result?.session) await handleAuthStateChange('SIGNED_IN', result.session);
      return result;
    } catch (error) {
      const uiError = showFailure(error);
      if (uiError.code === 'OTP_EXPIRED' || uiError.code === 'OTP_INVALID') {
        store.route('autherror');
      }
      return null;
    }
  }

  function sanitizeProfilePatch(values) {
    const profileTags = Array.isArray(values?.profileTags)
      ? values.profileTags
      : String(values?.profileTags ?? '').split(',');
    return {
      firstName: requiredText(values?.firstName),
      lastName: requiredText(values?.lastName),
      jobTitle: optionalText(values?.jobTitle),
      company: optionalText(values?.company),
      location: optionalText(values?.location),
      linkedinUrl: optionalText(values?.linkedinUrl),
      profileTags: [...new Set(profileTags.map(requiredText).filter(Boolean))].slice(0, 10),
      conversationPrompt: optionalText(values?.conversationPrompt),
    };
  }

  async function saveProfile(values, { onboarding = false } = {}) {
    const patch = sanitizeProfilePatch(values);
    const saveGeneration = generation;
    try {
      const response = normalizeProfile(await data.updateProfile(patch));
      if (destroyed || saveGeneration !== generation) return null;
      const updated = response;
      if (updated?.id) profileViews.set(updated.id, updated);
      const state = store.getState();
      if (state.session && updated?.id) {
        store.setState({
          currentUser: { id: updated.id, profileComplete: true },
          error: null,
        });
      } else {
        renderState(state);
      }
      views.showToast?.('Profile saved ✓');
      if (onboarding && store.getState().session) await route('home');
      return updated;
    } catch (error) {
      if (destroyed || saveGeneration !== generation) return null;
      showFailure(error);
      return null;
    }
  }

  function profileValuesFromDocument(root = documentObject) {
    const values = {};
    root.querySelectorAll('[data-profile-field]').forEach((element) => {
      if (PROFILE_FIELDS.includes(element.dataset.profileField)) {
        values[element.dataset.profileField] = element.value;
      }
    });
    return values;
  }

  async function reloadConnections(eventId, responsePerson = null, expectedGeneration = generation) {
    const rows = await data.loadConnections();
    if (destroyed || expectedGeneration !== generation) return null;
    const normalized = (rows ?? []).map((row) => normalizePerson(row, eventId));
    if (responsePerson && !normalized.some((person) => person.connectionId === responsePerson.connectionId)) {
      normalized.unshift(responsePerson);
    }
    connectionViews.clear();
    contactViews.clear();
    const connectionIds = new Set(normalized.map((person) => person.connectionId));
    for (const connectionId of noteStatusViews.keys()) {
      if (!connectionIds.has(connectionId)) noteStatusViews.delete(connectionId);
    }
    normalized.forEach((person) => {
      connectionViews.set(person.connectionId, person);
      if (!noteStatusViews.has(person.connectionId)) {
        noteStatusViews.set(person.connectionId, 'saved');
      }
      contactViews.set(person.attendeeId, {
        email: person.email,
        phone: person.phone,
        linkedinUrl: person.linkedinUrl,
      });
    });
    store.setState({
      connections: normalized.map((person) => ({
        connectionId: person.connectionId,
        eventId: person.eventId,
        attendeeId: person.attendeeId,
        connectedAt: person.connectedAt,
        status: 'synced',
        hasNote: Boolean(person.note || person.tags.length),
      })),
    });
    return normalized;
  }

  async function reloadDirectory(
    eventId,
    expectedGeneration = generation,
    query = connectionQuery,
  ) {
    const requestId = ++directoryRequestId;
    const rows = await (data.loadDirectory?.(eventId, query) ?? Promise.resolve([]));
    if (destroyed || expectedGeneration !== generation || requestId !== directoryRequestId) return null;
    const normalized = (rows ?? []).map(normalizeDirectoryPerson);
    directoryViews.clear();
    normalized.forEach((person) => directoryViews.set(person.attendeeId, person));
    renderState();
    return normalized;
  }

  function setScanError(status, person = null) {
    const code = status === 'duplicate' ? 'duplicate' : status === 'self' ? 'self' : 'invalid';
    cachedError = {
      code,
      retryable: false,
      title: code === 'self' ? 'This is your own badge'
        : code === 'duplicate' ? 'This person is already saved'
          : 'That isn’t a DDX badge',
      message: code === 'self'
        ? 'You cannot connect to your own badge.'
        : code === 'duplicate'
          ? 'This person is already saved in People.'
          : 'This code does not belong to a DDX attendee.',
    };
    const selectedPerson = person ? {
      connectionId: person.connectionId,
      eventId: person.eventId,
      attendeeId: person.attendeeId,
    } : null;
    store.setState({ error: projectError(cachedError), selectedPerson });
    store.route('qrerror');
  }

  async function recordSponsorPerson(
    person,
    expectedGeneration = generation,
    consentGranted = false,
  ) {
    const sponsorState = store.getState().sponsorContext;
    if (!sponsorState) {
      throw Object.assign(new Error('Sponsor membership is required'), { code: 'FORBIDDEN' });
    }
    if (!consentGranted) {
      views.showToast?.('Confirm attendee consent before saving');
      store.route('sponsor');
      return;
    }
    await data.recordSponsorLead(person.attendeeId, 'granted');
    if (destroyed || expectedGeneration !== generation) return;
    sponsorConsent = false;
    views.setSponsorConsent?.(false);
    const context = normalizeSponsorContext(await data.loadSponsorContext());
    if (destroyed || expectedGeneration !== generation) return;
    if (context) {
      sponsorViews.set(context.sponsor.id, context);
      store.setState({
        sponsorContext: {
          sponsorId: context.sponsor.id,
          eventId: context.sponsor.eventId,
          memberId: context.member.id,
          memberRole: context.member.role,
          count: context.count,
        },
      });
    }
    views.showToast?.(`${context?.count ?? sponsorState.count} collected`);
    store.route('sponsor');
  }

  async function handleScanPayload(payload, { offline = false } = {}) {
    let sponsorConsentForAttempt = false;
    if (sponsorMode) {
      beginSponsorAttempt();
      sponsorConsentForAttempt = sponsorAttemptConsent === true;
      sponsorAttemptConsent = null;
    }
    if (!parseDdxQr(payload)) {
      setScanError('invalid');
      return null;
    }
    const state = store.getState();
    const eventId = state.event?.id;
    if (!state.session || !eventId) {
      pendingPayload = payload;
      const queuedAt = now();
      const pendingEventId = canonicalId(reviewPayloads?.eventId ?? eventId);
      if (pendingEventId) {
        store.setState({ pendingScan: { queued: true, eventId: pendingEventId, queuedAt } });
      }
      store.route('qrteaser');
      return null;
    }
    if (offline) {
      const queued = offlineQueue.enqueue(payload, eventId, now());
      pendingPayload = payload;
      cachedError = {
        code: 'NETWORK',
        title: 'Connection interrupted',
        message: 'This badge is saved on this device and can be retried.',
        retryable: true,
      };
      store.setState({
        pendingScan: { queued: true, eventId, queuedAt: queued.queuedAt },
        syncState: 'pending',
        error: projectError(cachedError),
      });
      store.route('networkerror');
      return null;
    }

    store.route('connecting');
    store.setState({ loading: true, syncState: 'loading', error: null });
    cachedError = null;
    const scanGeneration = generation;
    try {
      const result = await invokeConnect(client, payload, eventId);
      if (destroyed || scanGeneration !== generation) return null;
      offlineQueue.removeTerminal?.(payload, eventId, result);
      pendingPayload = null;
      if (result.status === 'invalid' || result.status === 'self') {
        store.setState({ loading: false, syncState: 'synced', pendingScan: null });
        setScanError(result.status);
        return result;
      }

      const person = normalizePerson(result.person, eventId);
      connectionViews.set(person.connectionId, person);
      contactViews.set(person.attendeeId, {
        email: person.email,
        phone: person.phone,
        linkedinUrl: person.linkedinUrl,
      });
      const connections = await reloadConnections(eventId, person, scanGeneration);
      if (!connections) return null;
      const selectedPerson = {
        connectionId: person.connectionId,
        eventId: person.eventId,
        attendeeId: person.attendeeId,
      };
      store.setState({
        selectedPerson,
        pendingScan: null,
        loading: false,
        syncState: 'synced',
        error: null,
      });
      if (sponsorMode) {
        await recordSponsorPerson(person, scanGeneration, sponsorConsentForAttempt);
      }
      else if (result.status === 'duplicate') setScanError('duplicate', person);
      else store.route('connected');
      return result;
    } catch (error) {
      if (destroyed || scanGeneration !== generation) return null;
      const uiError = toUiError(error);
      if (uiError.code === 'NETWORK') {
        const queued = offlineQueue.enqueue(payload, eventId, now());
        pendingPayload = payload;
        cachedError = uiError;
        store.setState({
          pendingScan: { queued: true, eventId, queuedAt: queued.queuedAt },
          loading: false,
          syncState: 'pending',
          error: projectError(uiError),
        });
        store.route('networkerror');
      } else {
        showFailure(error, { screen: 'qrerror' });
      }
      return null;
    }
  }

  function handleCameraError(error) {
    if (sponsorMode) resetSponsorAttempt();
    if (error?.code === 'INVALID_QR') {
      setScanError('invalid');
      return;
    }
    const uiError = toUiError(error);
    if (uiError.code === 'CAMERA_DENIED') {
      cachedError = uiError;
      store.setState({
        cameraDecision: 'denied',
        loading: false,
        error: projectError(uiError),
      });
      store.route('camdenied');
    } else {
      showFailure(error);
    }
  }

  async function retryPendingScan() {
    const queued = offlineQueue.list?.() ?? [];
    const candidate = pendingPayload
      ? { payload: pendingPayload, eventId: store.getState().event?.id }
      : queued[0];
    if (!candidate?.payload) return null;
    return handleScanPayload(candidate.payload);
  }

  async function simulateReview(kind) {
    if (!reviewMode) return null;
    if (kind === 'denied') {
      handleCameraError(Object.assign(new Error('Camera permission denied'), { name: 'NotAllowedError' }));
      return null;
    }
    const payload = kind === 'own'
      ? registrationPayload
      : reviewPayloads?.[kind] ?? reviewPayloads?.maya;
    if (!payload) {
      views.showToast?.('Review payload is unavailable');
      return null;
    }
    if (kind === 'sponsor') sponsorMode = true;
    return handleScanPayload(payload, { offline: kind === 'offline' });
  }

  function scheduleNoteSave(connectionId) {
    const person = connectionViews.get(connectionId);
    if (!person) return;
    const previous = noteTimers.get(connectionId);
    if (previous !== undefined) cancel(previous);
    setConnectionNoteStatus(connectionId, 'pending');
    const noteGeneration = generation;
    const timer = schedule(async () => {
      noteTimers.delete(connectionId);
      if (destroyed || noteGeneration !== generation) return;
      try {
        await data.upsertConnectionNote(connectionId, person.note, person.tags);
        if (destroyed || noteGeneration !== generation) return;
        setConnectionNoteStatus(connectionId, 'saved');
        const state = store.getState();
        store.setState({
          connections: state.connections.map((index) => index.connectionId === connectionId
            ? { ...index, hasNote: Boolean(person.note || person.tags.length) }
            : index),
        });
      } catch (error) {
        if (destroyed || noteGeneration !== generation) return;
        setConnectionNoteStatus(connectionId, 'error');
        showFailure(error);
      }
    }, 400);
    noteTimers.set(connectionId, timer);
  }

  function updateNote(connectionId, note) {
    const person = connectionViews.get(connectionId);
    if (!person) return;
    person.note = requiredText(note);
    scheduleNoteSave(connectionId);
  }

  function beginSponsorAttempt() {
    if (sponsorAttemptConsent !== null) return;
    sponsorAttemptConsent = sponsorConsent === true;
    sponsorConsent = false;
    views.setSponsorConsent?.(false);
  }

  function resetSponsorAttempt() {
    sponsorAttemptConsent = null;
    sponsorConsent = false;
    views.setSponsorConsent?.(false);
  }

  function leaveSponsorMode() {
    sponsorMode = false;
    resetSponsorAttempt();
  }

  function toggleTag(connectionId, tag) {
    const person = connectionViews.get(connectionId);
    const normalizedTag = requiredText(tag);
    if (!person || !normalizedTag) return;
    const tags = new Set(person.tags);
    if (tags.has(normalizedTag)) tags.delete(normalizedTag);
    else tags.add(normalizedTag);
    person.tags = [...tags];
    views.renderPerson(person);
    scheduleNoteSave(connectionId);
  }

  async function route(screen) {
    if (sponsorMode && !SPONSOR_FLOW_SCREENS.has(screen)) leaveSponsorMode();
    const destination = store.route(screen);
    await syncCamera(destination);
    return destination;
  }

  function openPerson(connectionId) {
    const person = connectionViews.get(connectionId);
    if (!person) return;
    store.setState({
      selectedPerson: {
        connectionId: person.connectionId,
        eventId: person.eventId,
        attendeeId: person.attendeeId,
      },
    });
    void route('detail');
  }

  function copyContact(connectionId, field, confirmation) {
    const person = connectionViews.get(connectionId);
    const value = person?.[field];
    if (!value) return;
    const write = windowObject.navigator?.clipboard?.writeText
      ?? globalThis.navigator?.clipboard?.writeText;
    try {
      void Promise.resolve(write?.call(windowObject.navigator?.clipboard, value)).catch(() => {});
    } catch {}
    views.showToast?.(confirmation);
  }

  async function signOut() {
    clearPrivateData();
    const signOutGeneration = generation;
    try {
      await auth.signOut();
      if (destroyed || signOutGeneration !== generation) return;
    } catch (error) {
      if (destroyed || signOutGeneration !== generation) return;
      showFailure(error);
    }
  }

  function otpInputs() {
    return [...documentObject.querySelectorAll('[data-otp-digit]')];
  }

  function otpValue() {
    return otpInputs().map((input) => input.value).join('');
  }

  function handleOtpInput(input) {
    const inputs = otpInputs();
    const index = inputs.indexOf(input);
    input.value = input.value.replace(/\D/g, '').slice(0, 1);
    input.classList.toggle('filled', Boolean(input.value));
    if (input.value && index >= 0 && index < inputs.length - 1) inputs[index + 1].focus();
    if (inputs.length === 6 && inputs.every((candidate) => candidate.value)) {
      void verifyOtp(currentEmail, otpValue());
    }
  }

  function onInput(event) {
    const target = event.target;
    if (target?.matches?.('[data-otp-digit]')) {
      handleOtpInput(target);
      return;
    }
    const action = target?.dataset?.action;
    if (action === 'search-agenda') {
      agendaQuery = target.value;
      renderState();
    } else if (action === 'search-connections') {
      connectionQuery = target.value;
      directoryViews.clear();
      renderState();
      const eventId = store.getState().event?.id;
      const searchGeneration = generation;
      if (eventId && data.loadDirectory) {
        void reloadDirectory(eventId, searchGeneration, connectionQuery).catch((error) => {
          if (!destroyed && searchGeneration === generation) showFailure(error);
        });
      }
    } else if (action === 'edit-note') {
      updateNote(target.dataset.connectionId, target.value);
    } else if (action === 'sponsor-consent') {
      sponsorConsent = target.checked === true;
    }
  }

  function onKeyDown(event) {
    if (event.key === 'Escape' && !documentObject.getElementById?.('scenariomenu')?.hidden) {
      views.closeDialog?.();
      return;
    }
    const input = event.target;
    if (!input?.matches?.('[data-otp-digit]') || event.key !== 'Backspace' || input.value) return;
    const inputs = otpInputs();
    const index = inputs.indexOf(input);
    if (index > 0) {
      inputs[index - 1].value = '';
      inputs[index - 1].classList.remove('filled');
      inputs[index - 1].focus();
    }
  }

  function onPaste(event) {
    if (!event.target?.matches?.('[data-otp-digit]')) return;
    const pasted = (event.clipboardData ?? windowObject.clipboardData)
      ?.getData('text')?.replace(/\D/g, '').slice(0, 6) ?? '';
    if (!pasted) return;
    event.preventDefault();
    const inputs = otpInputs();
    pasted.split('').forEach((digit, index) => {
      if (!inputs[index]) return;
      inputs[index].value = digit;
      inputs[index].classList.add('filled');
    });
    if (pasted.length === 6) void verifyOtp(currentEmail, pasted);
    else inputs[Math.min(pasted.length, inputs.length - 1)]?.focus();
  }

  function setScenario(name) {
    if (!reviewMode || !Object.hasOwn(REVIEW_ROUTES, name)) return;
    views.closeDialog?.({ restoreFocus: false });
    if (name === 'invalid-qr') cachedError = { code: 'invalid', retryable: false };
    if (name === 'self-scan') cachedError = { code: 'self', retryable: false };
    if (name === 'duplicate-scan') cachedError = { code: 'duplicate', retryable: false };
    if (name === 'sponsor' && !store.getState().sponsorContext) {
      views.showToast?.('Sponsor membership is required');
      return;
    }
    if (name === 'sponsor') sponsorMode = true;
    if (cachedError) store.setState({ error: projectError(cachedError) });
    void route(REVIEW_ROUTES[name]);
  }

  async function onClick(event) {
    const target = event.target?.closest?.('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    if (action === 'route') await route(target.dataset.route);
    else if (action === 'request-otp') {
      if (!canRequestOtp()) return;
      await requestOtp(documentObject.querySelector('[data-value="auth-email"]')?.value ?? currentEmail);
    } else if (action === 'verify-otp') await verifyOtp(currentEmail, otpValue());
    else if (action === 'start-camera') await beginCameraAction();
    else if (action === 'scanner-back') {
      if (sponsorMode) resetSponsorAttempt();
      await route(sponsorMode ? 'sponsor' : 'home');
    }
    else if (action === 'open-profile') {
      profileReturnScreen = target.dataset.origin || store.getState().screen;
      await route('settings');
    } else if (action === 'close-profile') await route(profileReturnScreen);
    else if (action === 'save-profile') {
      await saveProfile(profileValuesFromDocument(target.closest('.screen') ?? documentObject));
    }
    else if (action === 'finish-onboarding') {
      await saveProfile(
        profileValuesFromDocument(target.closest('.screen') ?? documentObject),
        { onboarding: true },
      );
    } else if (action === 'sign-out') await signOut();
    else if (action === 'open-person') openPerson(target.dataset.connectionId);
    else if (action === 'toggle-person-tag') toggleTag(target.dataset.connectionId, target.dataset.tag);
    else if (action === 'copy-email') copyContact(target.dataset.connectionId, 'email', 'Email copied ✓');
    else if (action === 'copy-phone') copyContact(target.dataset.connectionId, 'phone', 'Phone copied ✓');
    else if (action === 'copy-wifi') {
      const password = eventHub.wifiPassword;
      if (!password) return;
      const clipboard = windowObject.navigator?.clipboard ?? globalThis.navigator?.clipboard;
      try {
        await clipboard?.writeText?.call(clipboard, password);
        views.showToast?.('Wi-Fi password copied ✓');
      } catch {}
    }
    else if (action === 'request-connection') {
      const eventId = store.getState().event?.id;
      const attendeeId = canonicalId(target.dataset.attendeeId);
      if (!eventId || !attendeeId || !data.requestConnection) return;
      const requestGeneration = generation;
      store.setState({ loading: true, error: null });
      try {
        await data.requestConnection(eventId, attendeeId);
        if (destroyed || requestGeneration !== generation) return;
        const directory = await reloadDirectory(eventId, requestGeneration);
        if (directory === null || destroyed || requestGeneration !== generation) return;
        store.setState({ loading: false, error: null });
        views.showToast?.('Connection request sent ✓');
      } catch (error) {
        if (destroyed || requestGeneration !== generation) return;
        showFailure(error);
      }
    }
    else if (action === 'respond-connection') {
      const eventId = store.getState().event?.id;
      const requestId = canonicalId(target.dataset.requestId);
      const decision = target.dataset.decision;
      if (!eventId || !requestId || !['accepted', 'declined'].includes(decision)
        || !data.respondToConnectionRequest) return;
      const requestGeneration = generation;
      store.setState({ loading: true, error: null });
      try {
        await data.respondToConnectionRequest(requestId, decision);
        if (destroyed || requestGeneration !== generation) return;
        if (decision === 'accepted') {
          const connections = await reloadConnections(eventId, null, requestGeneration);
          if (connections === null || destroyed || requestGeneration !== generation) return;
        }
        const directory = await reloadDirectory(eventId, requestGeneration);
        if (directory === null || destroyed || requestGeneration !== generation) return;
        store.setState({ loading: false, error: null });
        views.showToast?.(decision === 'accepted' ? 'Connection accepted ✓' : 'Request declined');
      } catch (error) {
        if (destroyed || requestGeneration !== generation) return;
        showFailure(error);
      }
    }
    else if (action === 'email-person') {
      const email = connectionViews.get(target.dataset.connectionId)?.email;
      if (email && windowObject.location) windowObject.location.href = `mailto:${encodeURIComponent(email)}`;
    } else if (action === 'toggle-agenda') {
      const sessionId = canonicalId(target.dataset.sessionId);
      if (savedAgendaIds.has(sessionId)) savedAgendaIds.delete(sessionId);
      else savedAgendaIds.add(sessionId);
      const state = store.getState();
      store.setState({ agenda: state.agenda.map((row) => row.id === sessionId
        ? { ...row, saved: savedAgendaIds.has(sessionId) }
        : row) });
      views.showToast?.(savedAgendaIds.has(sessionId)
        ? 'Added to your schedule ✓'
        : 'Removed from your schedule');
    } else if (action === 'filter-agenda') {
      agendaFilter = target.dataset.filter;
      renderState();
    } else if (action === 'retry-scan') await retryPendingScan();
    else if (action === 'start-sponsor-scan') {
      if (!store.getState().sponsorContext) views.showToast?.('Sponsor membership is required');
      else {
        sponsorMode = true;
        await beginCameraAction();
      }
    } else if (action === 'exit-sponsor') {
      leaveSponsorMode();
      await route('home');
    } else if (action === 'toggle-sponsor-notes') {
      const panel = documentObject.querySelector('[data-bind="sponsor-notes"]');
      if (panel) panel.hidden = !panel.hidden;
      target.setAttribute('aria-expanded', String(panel && !panel.hidden));
      target.textContent = panel && !panel.hidden ? 'Hide private note' : 'Add a private note';
    } else if (action.startsWith('simulate-')) await simulateReview(action.slice('simulate-'.length));
    else if (action === 'open-review-menu' && reviewMode) views.openDialog?.(target);
    else if (action === 'close-review-menu') views.closeDialog?.();
    else if (action === 'set-scenario') setScenario(target.dataset.scenario);
    else if (action === 'toast') views.showToast?.(target.dataset.message);
  }

  async function start() {
    if (started) return api;
    started = true;
    destroyed = false;
    views.renderTabs?.();
    views.setReviewMode?.(reviewMode);
    documentObject.addEventListener('click', onClick);
    documentObject.addEventListener('input', onInput);
    documentObject.addEventListener('keydown', onKeyDown);
    documentObject.addEventListener('paste', onPaste);
    stateUnsubscribe = store.subscribe((next, previous) => {
      renderState(next);
      if (next.screen !== previous.screen) views.focusScreenDestination?.(next.screen);
    });
    renderState();

    try {
      const restored = await auth.getSession();
      if (destroyed) return api;
      if (restored) await handleAuthStateChange('INITIAL_SESSION', restored);
      else {
        const screen = resolveInitialScreen({
          hash: locationObject.hash ?? '',
          session: null,
          profileComplete: false,
          pendingScan: store.getState().pendingScan,
        });
        store.route(screen);
      }
      if (!destroyed) {
        authUnsubscribe = auth.onAuthStateChange((event, session) => {
          void handleAuthStateChange(event, session);
        });
        windowObject.addEventListener?.('beforeunload', destroy, { once: true });
      }
    } catch (error) {
      showFailure(error);
    }
    return api;
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    generation += 1;
    otpRequestAttemptId += 1;
    otpRequestInFlight = null;
    stopCamera();
    clearNoteTimers();
    authUnsubscribe?.();
    authUnsubscribe = null;
    stateUnsubscribe?.();
    stateUnsubscribe = null;
    documentObject.removeEventListener('click', onClick);
    documentObject.removeEventListener('input', onInput);
    documentObject.removeEventListener('keydown', onKeyDown);
    documentObject.removeEventListener('paste', onPaste);
    windowObject.removeEventListener?.('beforeunload', destroy);
    eventViews.clear();
    profileViews.clear();
    agendaViews.clear();
    connectionViews.clear();
    directoryViews.clear();
    contactViews.clear();
    sponsorViews.clear();
    noteStatusViews.clear();
    sponsorAttemptConsent = null;
    sponsorConsent = false;
    sponsorMode = false;
    registrationPayload = null;
    pendingPayload = null;
    fullSession = null;
  }

  const api = Object.freeze({
    start,
    destroy,
    route,
    requestOtp,
    verifyOtp,
    saveProfile,
    handleScanPayload,
    handleAuthStateChange,
    simulateReview,
    signOut,
    getState: () => store.getState(),
  });
  return api;
}

export async function bootstrapApp(options = {}) {
  const documentObject = options.document ?? globalThis.document;
  const locationObject = options.location ?? globalThis.location;
  const windowObject = options.window ?? globalThis.window;
  const views = options.views ?? createViews(documentObject);
  let config;
  let eventHub;
  try {
    const environment = options.env ?? import.meta.env ?? {};
    config = options.config ?? readPublicConfig(environment);
    eventHub = options.eventHub ?? readEventHubConfig(environment);
  } catch (error) {
    views.setLoading(false);
    views.showError(toUiError(error));
    return null;
  }

  const client = options.client ?? createSupabaseClient(config);
  const auth = options.auth ?? createAuthService(client, {
    emailRedirectTo: createAuthRedirectUrl(locationObject),
  });
  const data = options.data ?? createDataService(client);
  const controller = createAppController({
    ...options,
    document: documentObject,
    location: locationObject,
    window: windowObject,
    views,
    config,
    eventHub,
    client,
    auth,
    data,
  });
  await controller.start();
  return controller;
}

if (typeof document !== 'undefined') {
  const start = () => { void bootstrapApp(); };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
}
