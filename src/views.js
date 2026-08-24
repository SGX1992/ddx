const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

const TAB_ITEMS = Object.freeze([
  { id: 'event', label: 'Event', icon: 'event' },
  { id: 'home', label: 'My QR', icon: 'qr' },
  { id: 'scan', label: 'Scan', icon: 'scan', transient: true },
  { id: 'list', label: 'People', icon: 'people' },
]);

const TAB_ICONS = Object.freeze({
  event: '<path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z"/>',
  qr: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><path d="M14 14h2v2h-2zM18 18h2v2h-2z"/>',
  scan: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M7.5 12h9"/>',
  people: '<circle cx="9.5" cy="8.5" r="3.3"/><path d="M3.8 19.6a5.7 5.7 0 0 1 11.4 0"/><circle cx="17.6" cy="9.4" r="2.4"/><path d="M16.4 14.4a4.7 4.7 0 0 1 3.8 5.2"/>',
});

const AGENDA_FILTERS = Object.freeze([
  ['all', 'All'],
  ['mine', 'My schedule'],
  ['main-stage', 'Main Stage'],
  ['foyer', 'Foyer'],
  ['workshop', 'Workshops'],
  ['networking', 'Networking'],
]);

const SCREEN_DEPTH = Object.freeze({
  signin: 0,
  qrteaser: 1,
  sent: 1,
  notfound: 1,
  autherror: 2,
  onboard: 2,
  connecting: 3,
  networkerror: 3,
  home: 3,
  event: 3,
  list: 3,
  settings: 3,
  qrerror: 4,
  camdenied: 4,
  agenda: 4,
  camperm: 4,
  detail: 4,
  scan: 5,
  connected: 6,
  sponsor: 6,
});

const QR_ERROR_COPY = Object.freeze({
  invalid: {
    title: 'That isn’t a DDX badge',
    message: 'This code does not belong to an attendee. Point the scanner at the QR on a DDX badge.',
    primaryLabel: 'Scan again',
    primaryRoute: 'scan',
    secondaryLabel: 'My QR',
    secondaryRoute: 'home',
  },
  self: {
    title: 'This is your own badge',
    message: 'You cannot connect to your own badge. Ask the other attendee to show theirs; only one of you needs to scan.',
    primaryLabel: 'Scan again',
    primaryRoute: 'scan',
    secondaryLabel: 'My QR',
    secondaryRoute: 'home',
  },
  duplicate: {
    title: 'This person is already saved',
    message: 'This person is already saved in People, so no duplicate was created.',
    primaryLabel: 'Open existing connection',
    primaryRoute: 'detail',
    secondaryLabel: 'Scan again',
    secondaryRoute: 'scan',
  },
});

function text(value, fallback = '') {
  if (value === null || value === undefined) return fallback;
  return String(value);
}

function initials(name) {
  const parts = text(name).trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || '•';
}

function roleLine(person) {
  return [person?.jobTitle, person?.company].map((value) => text(value).trim())
    .filter(Boolean).join(' · ');
}

function safeHttpUrl(value) {
  if (typeof value !== 'string' || value !== value.trim() || !value) return null;
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function dateTimeFormatter(options) {
  try {
    return new Intl.DateTimeFormat(undefined, options);
  } catch {
    return null;
  }
}

const TIME_FORMATTER = dateTimeFormatter({ hour: 'numeric', minute: '2-digit' });
const DATE_FORMATTER = dateTimeFormatter({ month: 'short', day: 'numeric' });
const FULL_DATE_FORMATTER = dateTimeFormatter({ month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function formatTimestamp(value, formatter, fallback = '') {
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime()) || !formatter) return fallback;
  return formatter.format(instant);
}

function normalizeTrack(value) {
  const track = text(value).trim().toLowerCase();
  if (track.includes('work')) return 'workshop';
  if (track.includes('foyer')) return 'foyer';
  if (track.includes('network') || track.includes('lobby')) return 'networking';
  return 'main-stage';
}

function createTextElement(documentObject, tagName, className, value) {
  const element = documentObject.createElement(tagName);
  if (className) element.className = className;
  element.textContent = text(value);
  return element;
}

function createLinkedInIcon(documentObject) {
  const svg = documentObject.createElementNS?.(SVG_NAMESPACE, 'svg')
    ?? documentObject.createElement('svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = documentObject.createElementNS?.(SVG_NAMESPACE, 'path')
    ?? documentObject.createElement('path');
  path.setAttribute('d', 'M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.36V9h3.41v1.56h.05c.47-.9 1.63-1.85 3.36-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45z');
  svg.append(path);
  return svg;
}

export function createViews(documentObject) {
  if (!documentObject || typeof documentObject.querySelectorAll !== 'function'
    || typeof documentObject.createElement !== 'function') {
    throw new TypeError('createViews requires a document');
  }

  let currentScreen = documentObject.querySelector('.screen.on')?.id ?? 'signin';
  let toastTimer = null;
  let dialogReturnFocus = null;
  let qrRenderGeneration = 0;
  let qrDrawQueue = Promise.resolve();
  let latestQrAvailable = false;

  function all(selector) {
    return [...documentObject.querySelectorAll(selector)];
  }

  function first(selector) {
    return documentObject.querySelector(selector);
  }

  function setText(binding, value, fallback = '') {
    all(`[data-bind="${binding}"]`).forEach((element) => {
      element.textContent = text(value, fallback);
    });
  }

  function setValue(binding, value) {
    all(`[data-value="${binding}"]`).forEach((element) => {
      const next = text(value);
      if (element.value !== next) element.value = next;
    });
  }

  function setPersonText(binding, value, fallback = '') {
    all(`[data-person-bind="${binding}"]`).forEach((element) => {
      element.textContent = text(value, fallback);
    });
  }

  function showScreen(id, { focus = false } = {}) {
    const target = documentObject.getElementById?.(id);
    if (!target) return false;
    const backwards = (SCREEN_DEPTH[id] ?? 0) < (SCREEN_DEPTH[currentScreen] ?? 0);
    all('.screen').forEach((screen) => {
      screen.classList.remove('on', 'back');
      screen.setAttribute?.('aria-hidden', 'true');
    });
    target.classList.add('on');
    target.classList.toggle('back', backwards);
    target.setAttribute?.('aria-hidden', 'false');
    currentScreen = id;
    if (focus) focusScreenDestination(id);
    return true;
  }

  function renderAuth({
    email = '',
    currentUser = null,
    profile = currentUser,
    clearSensitive = false,
  } = {}) {
    setValue('auth-email', email);
    if (clearSensitive) {
      all('[data-otp-digit]').forEach((element) => {
        element.value = '';
        element.classList.remove('filled');
      });
    }
    setText('sent-email', email, 'your email');
    setText('current-user-name', profile?.displayName, 'Your badge');
    setText('current-user-role', roleLine(profile), 'Complete your profile');
    setText('current-user-initials', initials(profile?.displayName));
    setValue('profile-first-name', profile?.firstName);
    setValue('profile-last-name', profile?.lastName);
    setValue('profile-job-title', profile?.jobTitle);
    setValue('profile-company', profile?.company);
    setValue('profile-location', profile?.location);
    setValue('profile-conversation-prompt', profile?.conversationPrompt);
    setValue('profile-linkedin-url', profile?.linkedinUrl);
    setValue('profile-tags', Array.isArray(profile?.profileTags) ? profile.profileTags.join(', ') : '');
  }

  function renderEvent({ event = null, currentUser = null, nextSession = null, agendaCount = 0 } = {}) {
    setText('event-name', event?.name, 'Your DDX event');
    setText('event-date', event?.startsAt
      ? formatTimestamp(event.startsAt, DATE_FORMATTER, '')
      : '', 'Date to come');
    setText('event-venue', [event?.venue, event?.city].map((value) => text(value).trim())
      .filter(Boolean).join(' · '), 'Venue to come');
    setText('event-timezone', event?.timezone);
    setText('current-user-name', currentUser?.displayName, 'Your badge');
    setText('current-user-initials', initials(currentUser?.displayName));
    setText('next-session-time', nextSession?.startsAt
      ? formatTimestamp(nextSession.startsAt, TIME_FORMATTER, '')
      : 'Agenda');
    setText('next-session-title', nextSession?.title, 'Open the full agenda');
    setText('next-session-location', nextSession?.location);
    setText('agenda-count', Number.isSafeInteger(agendaCount) ? agendaCount : 0);
  }

  function renderEventHub(config = {}) {
    const links = [
      ['agenda', config.agendaUrl],
      ['maps', config.mapsUrl],
      ['venue-map', config.venueMapUrl],
      ['whatsapp', config.whatsappUrl],
      ['feedback', config.feedbackUrl],
    ];
    for (const [name, value] of links) {
      const href = safeHttpUrl(value);
      all(`[data-event-link="${name}"]`).forEach((element) => {
        const available = Boolean(href?.startsWith('https:'));
        element.classList.toggle('is-unavailable', !available);
        element.setAttribute('aria-disabled', String(!available));
        if (available) {
          element.setAttribute('href', href);
          element.setAttribute('target', '_blank');
          element.setAttribute('rel', 'noopener noreferrer');
        } else {
          element.removeAttribute('href');
          element.removeAttribute('target');
          element.removeAttribute('rel');
        }
      });
    }

    const hasWifiPassword = typeof config.wifiPassword === 'string' && Boolean(config.wifiPassword);
    all('[data-action="copy-wifi"]').forEach((element) => {
      element.disabled = !hasWifiPassword;
      element.setAttribute('aria-disabled', String(!hasWifiPassword));
    });
    setText('wifi-name', config.wifiName, 'Venue Wi-Fi');
    setText('wifi-help', hasWifiPassword ? 'Tap to copy password' : null, 'Password coming soon');
  }

  function renderAgenda(rows = [], { query = '', filter = 'all' } = {}) {
    const list = first('[data-list="agenda"]');
    if (!list) return;
    const needle = text(query).trim().toLowerCase();
    const visible = rows.filter((row) => {
      const track = normalizeTrack(row.track);
      const matchesFilter = filter === 'all'
        || (filter === 'mine' && row.saved === true)
        || track === filter;
      const haystack = [row.title, row.description, row.location, row.track, ...(row.speakerNames ?? [])]
        .map((value) => text(value)).join(' ').toLowerCase();
      return matchesFilter && haystack.includes(needle);
    });

    const filters = first('[data-list="agenda-filters"]');
    if (filters) {
      const buttons = AGENDA_FILTERS.map(([value, label]) => {
        const button = documentObject.createElement('button');
        button.type = 'button';
        button.className = `chip${value === filter ? ' on' : ''}`;
        button.dataset.action = 'filter-agenda';
        button.dataset.filter = value;
        button.setAttribute('aria-pressed', String(value === filter));
        button.textContent = label;
        return button;
      });
      filters.replaceChildren(...buttons);
    }

    if (visible.length === 0) {
      const empty = createTextElement(documentObject, 'p', 'emptyfilter', 'No sessions match. Try another search or filter.');
      list.replaceChildren(empty);
      return;
    }

    const slots = [];
    for (const row of visible) {
      const key = row.startsAt;
      let slot = slots.find((candidate) => candidate.key === key);
      if (!slot) {
        slot = { key, rows: [] };
        slots.push(slot);
      }
      slot.rows.push(row);
    }

    const slotNodes = slots.map((slot) => {
      const wrapper = documentObject.createElement('div');
      const status = slot.rows.some((row) => row.status === 'live')
        ? ' live'
        : slot.rows.every((row) => row.status === 'past') ? ' past' : '';
      wrapper.className = `slot${status}`;

      const rail = documentObject.createElement('div');
      rail.className = 'rail';
      rail.append(
        createTextElement(documentObject, 'div', 'dot', ''),
        createTextElement(documentObject, 'div', 't', formatTimestamp(slot.key, TIME_FORMATTER, '')),
      );

      const cards = documentObject.createElement('div');
      cards.className = 'slotcards';
      for (const row of slot.rows) {
        const card = documentObject.createElement('article');
        card.className = `sess${row.status === 'live' ? ' livecard' : ''}`;
        const top = documentObject.createElement('div');
        top.className = 'top';
        top.append(createTextElement(documentObject, 'span', `room ${normalizeTrack(row.track)}`, row.location || row.track));
        if (row.status === 'live') top.append(createTextElement(documentObject, 'span', 'nowtag', 'Now'));
        const star = documentObject.createElement('button');
        star.type = 'button';
        star.className = `star${row.saved ? ' on' : ''}`;
        star.dataset.action = 'toggle-agenda';
        star.dataset.sessionId = row.id;
        star.setAttribute('aria-label', row.saved ? 'Remove saved session' : 'Save session');
        star.setAttribute('aria-pressed', String(row.saved === true));
        star.textContent = '☆';
        top.append(star);
        const title = createTextElement(documentObject, 'b', '', row.title);
        const speakers = createTextElement(documentObject, 'span', 'spk', (row.speakerNames ?? []).join(' · '));
        card.append(top, title);
        if (speakers.textContent) card.append(speakers);
        cards.append(card);
      }
      wrapper.append(rail, cards);
      return wrapper;
    });
    list.replaceChildren(...slotNodes);
  }

  function renderConnections(rows = [], { query = '', eventName = 'your event' } = {}) {
    const list = first('[data-list="connections"]');
    if (!list) return;
    const needle = text(query).trim().toLowerCase();
    const visible = rows.filter((person) => [
      person.displayName,
      person.firstName,
      person.lastName,
      person.jobTitle,
      person.company,
      ...(person.profileTags ?? []),
    ].map((value) => text(value)).join(' ').toLowerCase().includes(needle));
    const hasPeople = rows.length > 0;

    setText('people-count', hasPeople ? `${rows.length} collected at ${eventName}` : 'Nothing collected yet');
    all('[data-bind="people-search"]').forEach((element) => { element.hidden = !hasPeople; });
    all('[data-bind="scan-first-cta"]').forEach((element) => { element.hidden = hasPeople; });
    all('[data-bind="people-list-wrap"]').forEach((element) => { element.hidden = visible.length === 0; });
    all('[data-bind="people-empty"]').forEach((element) => {
      element.hidden = visible.length > 0;
      const heading = element.querySelector?.('h3');
      const copy = element.querySelector?.('p');
      if (heading) heading.textContent = hasPeople ? 'No matching people' : 'Your people will land here';
      if (copy) copy.textContent = hasPeople
        ? 'Try a name, role, company, or interest.'
        : "Scan someone's badge and they'll appear with the time — and the session you were both in.";
    });

    const nodes = visible.map((person) => {
      const row = documentObject.createElement('button');
      row.type = 'button';
      row.className = 'person';
      row.dataset.action = 'open-person';
      row.dataset.connectionId = person.connectionId;
      row.setAttribute('aria-label', `Open ${text(person.displayName, 'connection')}`);

      const avatar = createTextElement(documentObject, 'div', 'avatar', initials(person.displayName));
      const info = documentObject.createElement('div');
      info.className = 'info';
      info.append(
        createTextElement(documentObject, 'b', '', person.displayName),
        createTextElement(documentObject, 'span', '', roleLine(person)),
      );
      const context = [person.context ? `during ${person.context}` : '', person.note, ...(person.tags ?? [])]
        .map((value) => text(value).trim()).filter(Boolean).join(' · ');
      info.append(createTextElement(documentObject, 'span', 'note', context));
      const time = createTextElement(documentObject, 'time', '', formatTimestamp(person.connectedAt, TIME_FORMATTER, ''));
      time.dateTime = text(person.connectedAt);
      row.append(avatar, info, time);
      return row;
    });
    list.replaceChildren(...nodes);
  }

  function renderDirectory(rows = [], { query = '', hasConnections = false } = {}) {
    const list = first('[data-list="directory"]');
    if (!list) return;
    const visible = rows;

    all('[data-bind="people-search"]').forEach((element) => {
      element.hidden = !hasConnections && rows.length === 0;
    });

    all('[data-bind="directory-section"]').forEach((element) => {
      element.hidden = rows.length === 0;
    });
    all('[data-bind="directory-empty"]').forEach((element) => {
      element.hidden = visible.length > 0;
      element.textContent = rows.length > 0
        ? 'No attendees match this search.'
        : 'More attendee profiles will appear here as they join.';
    });
    setText('directory-count', `${rows.length} ${rows.length === 1 ? 'attendee' : 'attendees'} to discover`);

    const nodes = visible.map((person) => {
      const card = documentObject.createElement('article');
      card.className = 'directory-person';

      const identity = documentObject.createElement('div');
      identity.className = 'directory-identity';
      const avatar = createTextElement(documentObject, 'div', 'avatar', initials(person.displayName));
      const info = documentObject.createElement('div');
      info.className = 'directory-info';
      info.append(
        createTextElement(documentObject, 'b', '', person.displayName),
        createTextElement(documentObject, 'span', '', person.company),
        createTextElement(documentObject, 'span', 'directory-location', person.location),
      );
      identity.append(avatar, info);

      const actions = documentObject.createElement('div');
      actions.className = 'directory-actions';
      const linkedin = safeHttpUrl(person.linkedinUrl);
      if (linkedin) {
        const link = documentObject.createElement('a');
        link.className = 'directory-linkedin';
        link.setAttribute('href', linkedin);
        link.setAttribute('target', '_blank');
        link.setAttribute('rel', 'noopener noreferrer');
        link.setAttribute('aria-label', `Open ${text(person.displayName, 'attendee')} on LinkedIn`);
        link.append(
          createLinkedInIcon(documentObject),
          createTextElement(documentObject, 'span', 'sr-only', 'LinkedIn'),
        );
        actions.append(link);
      }

      if (person.connectionId) {
        const connected = createTextElement(documentObject, 'span', 'directory-status', 'Connected');
        actions.append(connected);
      } else if (person.requestStatus === 'pending' && person.requestDirection === 'incoming') {
        for (const [decision, label, className] of [
          ['declined', 'Decline', 'directory-secondary'],
          ['accepted', 'Accept', 'directory-primary'],
        ]) {
          const button = createTextElement(documentObject, 'button', className, label);
          button.type = 'button';
          button.dataset.action = 'respond-connection';
          button.dataset.requestId = text(person.requestId);
          button.dataset.decision = decision;
          actions.append(button);
        }
      } else if (person.requestStatus === 'pending') {
        const requested = createTextElement(documentObject, 'button', 'directory-secondary', 'Requested');
        requested.type = 'button';
        requested.disabled = true;
        requested.setAttribute('aria-label', `Connection requested from ${text(person.displayName, 'attendee')}`);
        actions.append(requested);
      } else {
        const connect = createTextElement(documentObject, 'button', 'directory-primary', 'Connect');
        connect.type = 'button';
        connect.dataset.action = 'request-connection';
        connect.dataset.attendeeId = text(person.attendeeId);
        connect.setAttribute('aria-label', `Request to connect with ${text(person.displayName, 'attendee')}`);
        actions.append(connect);
      }

      card.append(identity);
      card.append(actions);
      return card;
    });
    list.replaceChildren(...nodes);
  }

  function renderPerson(person = null) {
    const value = person ?? {};
    setPersonText('name', value.displayName, 'Connection');
    setPersonText('initials', initials(value.displayName));
    setPersonText('role', roleLine(value), 'DDX attendee');
    setPersonText('company', value.company);
    setPersonText('prompt', value.conversationPrompt, 'Ask what brought them to DDX.');
    setPersonText('context', value.context ? `Met at ${value.context}` : 'Met at DDX');
    setPersonText('connected-time', formatTimestamp(value.connectedAt, FULL_DATE_FORMATTER, ''));
    setPersonText('email', value.email, 'Email unavailable');
    setPersonText('phone', value.phone, 'Phone unavailable');
    setPersonText('linkedin-label', value.linkedinUrl ? value.linkedinUrl.replace(/^https?:\/\/(?:www\.)?/, '') : 'LinkedIn unavailable');

    all('[data-person-link="linkedin"]').forEach((element) => {
      const href = safeHttpUrl(value.linkedinUrl);
      element.hidden = !href;
      if (href) {
        element.setAttribute('href', href);
        element.setAttribute('target', '_blank');
        element.setAttribute('rel', 'noopener noreferrer');
        element.setAttribute('aria-label', `Open ${text(value.displayName, 'connection')} on LinkedIn`);
      } else {
        element.removeAttribute('href');
      }
    });
    all('[data-person-action="copy-email"]').forEach((element) => {
      element.hidden = !value.email;
      element.dataset.connectionId = text(value.connectionId);
      element.setAttribute('aria-label', `Copy ${text(value.displayName, 'connection')}'s email`);
    });
    all('[data-person-action="copy-phone"]').forEach((element) => {
      element.hidden = !value.phone;
      element.dataset.connectionId = text(value.connectionId);
      element.setAttribute('aria-label', `Copy ${text(value.displayName, 'connection')}'s phone number`);
    });
    all('[data-person-action="email-person"]').forEach((element) => {
      element.hidden = !value.email;
      element.dataset.connectionId = text(value.connectionId);
      element.textContent = value.displayName ? `Email ${value.displayName}` : 'Email connection';
    });
    all('[data-person-note]').forEach((element) => {
      element.dataset.connectionId = text(value.connectionId);
      element.value = text(value.note);
    });
    const tags = new Set(value.tags ?? []);
    all('[data-person-tag]').forEach((element) => {
      element.dataset.connectionId = text(value.connectionId);
      const selected = tags.has(element.dataset.tag);
      element.classList.toggle('on', selected);
      element.setAttribute('aria-pressed', String(selected));
    });
    setNoteStatus(value.connectionId, 'saved');
  }

  async function renderMyQr({ profile = null, payload = null, drawQr = null } = {}) {
    const renderGeneration = ++qrRenderGeneration;
    setText('current-user-name', profile?.displayName, 'Your badge');
    setText('current-user-role', roleLine(profile), 'DDX attendee');
    setText('current-user-initials', initials(profile?.displayName));
    const target = first('[data-bind="registration-qr"]');
    if (!target) return;
    const clearTarget = () => {
      const width = Number.isFinite(target.width) ? target.width : 0;
      const height = Number.isFinite(target.height) ? target.height : 0;
      try { target.getContext?.('2d')?.clearRect?.(0, 0, width, height); } catch {}
    };
    if (!payload || typeof drawQr !== 'function') {
      latestQrAvailable = false;
      clearTarget();
      target.setAttribute('aria-label', 'Connection QR unavailable');
      return;
    }
    latestQrAvailable = true;
    target.setAttribute('aria-label', `${text(profile?.displayName, 'Your')} connection QR code`);
    qrDrawQueue = qrDrawQueue.catch(() => {}).then(async () => {
      if (renderGeneration !== qrRenderGeneration) return;
      try {
        await drawQr(target, payload);
      } catch (error) {
        if (renderGeneration === qrRenderGeneration) throw error;
        return;
      }
      if (renderGeneration !== qrRenderGeneration) {
        clearTarget();
        if (!latestQrAvailable) target.setAttribute('aria-label', 'Connection QR unavailable');
      }
    });
    await qrDrawQueue;
  }

  function setSponsorConsent(consent) {
    all('[data-bind="sponsor-consent"]').forEach((element) => {
      element.checked = consent === true;
    });
  }

  function setSponsorNotesVisible(visible) {
    const expanded = visible === true;
    all('[data-bind="sponsor-notes"]').forEach((panel) => {
      panel.hidden = !expanded;
    });
    all('[data-action="toggle-sponsor-notes"]').forEach((trigger) => {
      trigger.setAttribute('aria-expanded', String(expanded));
      trigger.textContent = expanded ? 'Hide private note' : 'Add a private note';
    });
  }

  function renderSponsor({
    sponsor = null,
    person = null,
    count = 0,
    enabled = false,
    consent = false,
  } = {}) {
    setText('sponsor-name', sponsor?.name, 'Sponsor capture');
    setText('sponsor-description', sponsor?.description);
    const safeCount = Number.isSafeInteger(count) && count >= 0 ? count : 0;
    setText('sponsor-count', safeCount);
    all('[data-bind="sponsor-count-wrap"]').forEach((element) => {
      element.setAttribute('aria-label', `${safeCount} collected`);
    });
    all('[data-sponsor-only]').forEach((element) => { element.hidden = !enabled; });
    setSponsorConsent(consent);
    if (person) renderPerson(person);
  }

  function setLoading(loading) {
    const active = loading === true;
    const root = documentObject.getElementById?.('app') ?? documentObject.documentElement;
    root?.setAttribute?.('aria-busy', String(active));
    all('[data-loading]').forEach((element) => { element.hidden = !active; });
    all('[data-disable-while-loading]').forEach((element) => { element.disabled = active; });
  }

  function showError(error = null) {
    const panel = first('[data-error-panel]');
    if (panel) panel.hidden = !error;
    setText('error-title', error?.title);
    setText('error-message', error?.message);
    all('[data-error-retry]').forEach((element) => { element.hidden = !error?.retryable; });
    if (!error) return;
    if (error.code === 'CONFIG_MISSING') {
      panel?.focus?.();
      return;
    }
    const recovery = QR_ERROR_COPY[error.code];
    if (recovery) {
      setText('qr-error-title', recovery.title);
      setText('qr-error-message', recovery.message);
      const primary = first('[data-bind="qr-error-primary"]');
      const secondary = first('[data-bind="qr-error-secondary"]');
      if (primary) {
        primary.textContent = recovery.primaryLabel;
        primary.dataset.route = recovery.primaryRoute;
      }
      if (secondary) {
        secondary.textContent = recovery.secondaryLabel;
        secondary.dataset.route = recovery.secondaryRoute;
      }
    }
  }

  function renderTabs() {
    all('.tabbar').forEach((bar) => {
      const active = bar.dataset.tab;
      const buttons = TAB_ITEMS.map((item) => {
        const button = documentObject.createElement('button');
        button.type = 'button';
        button.className = `titem${item.id === active ? ' on' : ''}${item.transient ? ' scan' : ''}`;
        button.dataset.action = item.transient ? 'start-camera' : 'route';
        if (!item.transient) button.dataset.route = item.id;
        if (item.id === active) button.setAttribute('aria-current', 'page');
        const iconFrame = documentObject.createElement('span');
        iconFrame.className = 'ib';
        const svg = documentObject.createElementNS?.(SVG_NAMESPACE, 'svg')
          ?? documentObject.createElement('svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.innerHTML = TAB_ICONS[item.icon];
        iconFrame.append(svg);
        button.append(iconFrame, documentObject.createTextNode?.(item.label)
          ?? createTextElement(documentObject, 'span', '', item.label));
        return button;
      });
      bar.replaceChildren(...buttons);
    });
  }

  function setReviewMode(enabled) {
    all('[data-review-only]').forEach((element) => {
      if (element.dataset?.reviewDialog !== undefined) {
        element.hidden = true;
        return;
      }
      element.hidden = enabled !== true;
    });
  }

  function setNoteStatus(connectionId, status) {
    all('[data-note-status]').forEach((element) => {
      element.dataset.connectionId = text(connectionId);
      element.dataset.status = status;
      element.textContent = status === 'pending'
        ? 'Saving…'
        : status === 'error' ? 'Couldn’t save yet' : 'Saved automatically';
    });
  }

  function showToast(message) {
    const toast = documentObject.getElementById?.('toast');
    if (!toast) return;
    toast.textContent = text(message);
    toast.classList.add('show');
    if (toastTimer !== null) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
      toastTimer = null;
    }, 1_900);
  }

  function burst() {
    const container = documentObject.getElementById?.('burst');
    if (!container) return;
    const sparks = [];
    for (let index = 0; index < 18; index += 1) {
      const spark = documentObject.createElement('i');
      spark.className = 'spark';
      const angle = Math.random() * Math.PI * 2;
      const distance = 60 + Math.random() * 110;
      spark.style?.setProperty?.('--dx', `${Math.cos(angle) * distance}px`);
      spark.style?.setProperty?.('--dy', `${Math.sin(angle) * distance - 40}px`);
      if (spark.style) {
        spark.style.left = '50%';
        spark.style.top = '90px';
        spark.style.animationDelay = `${Math.random() * 0.15}s`;
        if (Math.random() < 0.35) spark.style.background = '#fff';
      }
      sparks.push(spark);
    }
    container.replaceChildren(...sparks);
  }

  function openDialog(trigger) {
    const dialog = documentObject.getElementById?.('scenariomenu');
    if (!dialog) return;
    dialogReturnFocus = trigger ?? null;
    dialog.hidden = false;
    dialog.focus?.();
  }

  function closeDialog({ restoreFocus = true } = {}) {
    const dialog = documentObject.getElementById?.('scenariomenu');
    if (!dialog || dialog.hidden) return;
    dialog.hidden = true;
    if (restoreFocus) dialogReturnFocus?.focus?.();
    dialogReturnFocus = null;
  }

  function focusScreenDestination(id) {
    const target = documentObject.getElementById?.(id)?.querySelector?.('h1,h2,h3');
    if (!target) return;
    target.setAttribute('tabindex', '-1');
    target.focus?.();
    target.addEventListener?.('blur', () => target.removeAttribute('tabindex'), { once: true });
  }

  return Object.freeze({
    showScreen,
    renderAuth,
    renderEvent,
    renderEventHub,
    renderAgenda,
    renderConnections,
    renderDirectory,
    renderPerson,
    renderMyQr,
    renderSponsor,
    setSponsorConsent,
    setSponsorNotesVisible,
    setLoading,
    showError,
    renderTabs,
    setReviewMode,
    setNoteStatus,
    showToast,
    burst,
    openDialog,
    closeDialog,
    focusScreenDestination,
  });
}
