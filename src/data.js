const EVENT_CONTEXT_COLUMNS = [
  'event_id', 'event_slug', 'event_name', 'starts_at', 'ends_at', 'timezone',
  'venue', 'city', 'event_status', 'registration_id', 'attendee_id',
  'badge_number', 'qr_token', 'attendee_type', 'checked_in_at', 'display_name',
  'first_name', 'last_name', 'job_title', 'company', 'location', 'avatar_url',
  'conversation_prompt', 'profile_tags',
].join(',');

const AGENDA_COLUMNS = [
  'id', 'event_id', 'title', 'description', 'starts_at', 'ends_at', 'location',
  'track', 'speaker_names',
].join(',');

const CONNECTION_COLUMNS = [
  'connection_id', 'event_id', 'connected_at', 'attendee_id', 'display_name',
  'first_name', 'last_name', 'job_title', 'company', 'location', 'avatar_url',
  'conversation_prompt', 'profile_tags', 'email', 'phone', 'linkedin_url',
  'note_id', 'note', 'tags', 'note_updated_at',
].join(',');

const PROFILE_COLUMNS = [
  'id', 'display_name', 'first_name', 'last_name', 'job_title', 'company',
  'location', 'avatar_url', 'conversation_prompt', 'tags',
].join(',');

const SELF_CONTACT_COLUMNS = 'phone,linkedin_url';

const SPONSOR_CONTEXT_COLUMNS = [
  'sponsor_id', 'event_id', 'event_name', 'sponsor_slug', 'sponsor_name',
  'description', 'logo_url', 'membership_id', 'membership_role', 'lead_count',
].join(',');

const LEAD_COLUMNS = [
  'id', 'sponsor_id', 'attendee_id', 'consent_status', 'captured_at',
].join(',');

const PROFILE_FIELD_MAP = Object.freeze({
  displayName: 'display_name',
  firstName: 'first_name',
  lastName: 'last_name',
  jobTitle: 'job_title',
  company: 'company',
  location: 'location',
  avatarUrl: 'avatar_url',
  conversationPrompt: 'conversation_prompt',
  profileTags: 'tags',
});

const CONTACT_FIELD_MAP = Object.freeze({
  linkedinUrl: 'linkedin_url',
  phone: 'phone',
});

function unwrap(result) {
  if (result?.error) throw result.error;
  return result?.data;
}

function normalizeAttendee(row) {
  const legacyGauraviName = String(row.display_name ?? '')
    .toLowerCase()
    .replace(/[^a-z]/g, '') === 'gauravilinjara';
  return {
    id: row.id ?? row.attendee_id,
    displayName: legacyGauraviName ? 'Gauravi Linjara' : row.display_name,
    firstName: legacyGauraviName ? 'Gauravi' : row.first_name ?? null,
    lastName: legacyGauraviName ? 'Linjara' : row.last_name ?? null,
    jobTitle: row.job_title,
    company: row.company,
    location: row.location ?? null,
    avatarUrl: row.avatar_url,
    conversationPrompt: row.conversation_prompt,
    profileTags: row.profile_tags ?? row.tags ?? [],
  };
}

function normalizeEventContext(row, contact = null) {
  return {
    event: {
      id: row.event_id,
      slug: row.event_slug,
      name: row.event_name,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      timezone: row.timezone,
      venue: row.venue,
      city: row.city,
      status: row.event_status,
    },
    attendee: {
      ...normalizeAttendee(row),
      linkedinUrl: contact?.linkedin_url ?? null,
      phone: contact?.phone ?? null,
    },
    registration: {
      id: row.registration_id,
      badgeNumber: row.badge_number,
      qrToken: row.qr_token,
      attendeeType: row.attendee_type,
      checkedInAt: row.checked_in_at,
    },
  };
}

function normalizeAgendaSession(row) {
  return {
    id: row.id,
    eventId: row.event_id,
    title: row.title,
    description: row.description,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    location: row.location,
    track: row.track,
    speakerNames: row.speaker_names ?? [],
  };
}

function normalizeConnection(row) {
  return {
    connectionId: row.connection_id,
    eventId: row.event_id,
    connectedAt: row.connected_at,
    attendeeId: row.attendee_id,
    displayName: row.display_name,
    firstName: row.first_name ?? null,
    lastName: row.last_name ?? null,
    jobTitle: row.job_title,
    company: row.company,
    location: row.location ?? null,
    avatarUrl: row.avatar_url,
    conversationPrompt: row.conversation_prompt,
    profileTags: row.profile_tags ?? [],
    email: row.email,
    phone: row.phone,
    linkedinUrl: row.linkedin_url,
    noteId: row.note_id,
    note: row.note ?? '',
    tags: row.tags ?? [],
    noteUpdatedAt: row.note_updated_at,
  };
}

function normalizeDirectoryAttendee(row) {
  return {
    attendeeId: row.attendee_id,
    displayName: row.display_name,
    company: row.company,
    location: row.location,
    linkedinUrl: row.linkedin_url,
    avatarUrl: row.avatar_url,
    jobTitle: row.job_title,
    profileTags: row.profile_tags ?? [],
    attendeeType: row.attendee_type,
    connectionId: row.connection_id,
    requestId: row.request_id,
    requestStatus: row.request_status,
    requestDirection: row.request_direction,
  };
}

function normalizeRequestOutcome(row) {
  return {
    requestId: row.request_id,
    status: row.status,
    connectionId: row.connection_id,
  };
}

function normalizeSponsorContext(row) {
  return {
    sponsor: {
      id: row.sponsor_id,
      eventId: row.event_id,
      eventName: row.event_name,
      slug: row.sponsor_slug,
      name: row.sponsor_name,
      description: row.description,
      logoUrl: row.logo_url,
    },
    member: {
      id: row.membership_id,
      role: row.membership_role,
    },
    count: Number(row.lead_count ?? 0),
  };
}

export function createDataService(
  client,
  { now = () => new Date(), randomId = () => crypto.randomUUID() } = {},
) {
  async function loadPreferredEventRow(columns) {
    const active = unwrap(await client
      .from('my_event_context')
      .select(columns)
      .eq('event_status', 'active')
      .order('starts_at', { ascending: true })
      .order('event_id', { ascending: true })
      .limit(1)
      .maybeSingle());
    if (active) return active;

    return unwrap(await client
      .from('my_event_context')
      .select(columns)
      .in('event_status', ['active', 'draft'])
      .gte('starts_at', now().toISOString())
      .order('starts_at', { ascending: true })
      .order('event_id', { ascending: true })
      .limit(1)
      .maybeSingle());
  }

  async function loadEventContext() {
    const row = await loadPreferredEventRow(EVENT_CONTEXT_COLUMNS);
    if (!row) return null;
    const contact = unwrap(await client
      .from('attendee_contacts')
      .select(SELF_CONTACT_COLUMNS)
      .eq('attendee_id', row.attendee_id)
      .maybeSingle());
    return normalizeEventContext(row, contact);
  }

  async function getOwnerAttendeeId() {
    const row = await loadPreferredEventRow('attendee_id');
    if (!row) {
      throw Object.assign(new Error('Event context is unavailable'), {
        code: 'SESSION_EXPIRED',
      });
    }
    return row.attendee_id;
  }

  async function loadSponsorContextForEvent(eventId) {
    const row = unwrap(await client
      .from('my_sponsor_context')
      .select(SPONSOR_CONTEXT_COLUMNS)
      .eq('event_id', eventId)
      .order('sponsor_name', { ascending: true })
      .order('sponsor_id', { ascending: true })
      .limit(1)
      .maybeSingle());
    if (!row) return null;
    return normalizeSponsorContext(row);
  }

  async function loadSponsorContext() {
    const event = await loadPreferredEventRow('event_id');
    return event ? loadSponsorContextForEvent(event.event_id) : null;
  }

  return {
    loadEventContext,

    async uploadProfilePhoto(photo) {
      const extensionByType = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
      };
      const extension = extensionByType[photo?.type];
      if (!extension) throw new TypeError('Unsupported profile photo type');
      const auth = unwrap(await client.auth.getUser());
      const userId = auth?.user?.id;
      if (!userId) {
        throw Object.assign(new Error('Authenticated user is unavailable'), {
          code: 'SESSION_EXPIRED',
        });
      }
      const path = `${userId}/avatar-${randomId()}.${extension}`;
      const bucket = client.storage.from('profile-photos');
      unwrap(await bucket.upload(path, photo, {
        cacheControl: '3600',
        contentType: photo.type,
        upsert: false,
      }));
      const publicUrl = bucket.getPublicUrl(path)?.data?.publicUrl;
      if (typeof publicUrl !== 'string' || !publicUrl) {
        throw new Error('Profile photo URL is unavailable');
      }
      return { path, publicUrl };
    },

    async removeProfilePhoto(path) {
      unwrap(await client.storage.from('profile-photos').remove([path]));
    },

    async loadAgenda(eventId) {
      const rows = unwrap(await client
        .from('agenda_sessions')
        .select(AGENDA_COLUMNS)
        .eq('event_id', eventId)
        .order('starts_at', { ascending: true })
        .order('id', { ascending: true }));
      return (rows ?? []).map(normalizeAgendaSession);
    },

    async loadConnections() {
      const rows = unwrap(await client
        .from('my_connections')
        .select(CONNECTION_COLUMNS)
        .order('connected_at', { ascending: false })
        .order('connection_id', { ascending: true }));
      return (rows ?? []).map(normalizeConnection);
    },

    async loadDirectory(eventId, query = '') {
      const rows = unwrap(await client.rpc('search_event_directory', {
        target_event_id: eventId,
        search_query: typeof query === 'string' ? query.trim().slice(0, 80) : '',
      }));
      return (rows ?? []).map(normalizeDirectoryAttendee);
    },

    async requestConnection(eventId, attendeeId) {
      const row = unwrap(await client.rpc('send_connect_request', {
        target_event_id: eventId,
        target_attendee_id: attendeeId,
      }));
      return normalizeRequestOutcome(row);
    },

    async respondToConnectionRequest(requestId, decision) {
      if (!['accepted', 'declined'].includes(decision)) {
        throw new TypeError(`Unsupported connection decision: ${decision}`);
      }
      const row = unwrap(await client.rpc('respond_connect_request', {
        target_request_id: requestId,
        decision,
      }));
      return normalizeRequestOutcome(row);
    },

    async updateProfile(patch) {
      const keys = Object.keys(patch ?? {});
      const unsupported = keys.find((key) => (
        !Object.hasOwn(PROFILE_FIELD_MAP, key) && !Object.hasOwn(CONTACT_FIELD_MAP, key)
      ));
      if (unsupported) throw new TypeError(`Unsupported profile field: ${unsupported}`);
      if (keys.length === 0) throw new TypeError('Profile patch must not be empty');

      const profileKeys = keys.filter((key) => Object.hasOwn(PROFILE_FIELD_MAP, key));
      const contactKeys = keys.filter((key) => Object.hasOwn(CONTACT_FIELD_MAP, key));
      const update = Object.fromEntries(profileKeys.map((key) => [PROFILE_FIELD_MAP[key], patch[key]]));
      if (profileKeys.includes('firstName') || profileKeys.includes('lastName')) {
        const firstName = String(patch.firstName ?? '').trim();
        const lastName = String(patch.lastName ?? '').trim();
        if (!firstName || !lastName) throw new TypeError('First and last name are required together');
        update.first_name = firstName;
        update.last_name = lastName;
        update.display_name = `${firstName} ${lastName}`;
      }
      const attendeeId = await getOwnerAttendeeId();
      const profileQuery = client.from('attendee_profiles');
      const row = profileKeys.length > 0
        ? unwrap(await profileQuery
          .update(update)
          .eq('id', attendeeId)
          .select(PROFILE_COLUMNS)
          .single())
        : unwrap(await profileQuery
          .select(PROFILE_COLUMNS)
          .eq('id', attendeeId)
          .single());

      let contact = null;
      if (contactKeys.length > 0) {
        const contactUpdate = Object.fromEntries(contactKeys.map((key) => [
          CONTACT_FIELD_MAP[key], patch[key],
        ]));
        contact = unwrap(await client
          .from('attendee_contacts')
          .update(contactUpdate)
          .eq('attendee_id', attendeeId)
          .select(SELF_CONTACT_COLUMNS)
          .single());
      }
      return {
        ...normalizeAttendee(row),
        linkedinUrl: contact?.linkedin_url ?? null,
        phone: contact?.phone ?? null,
      };
    },

    async upsertConnectionNote(connectionId, note, tags) {
      const attendeeId = await getOwnerAttendeeId();
      const data = unwrap(await client.from('connection_notes').upsert({
        connection_id: connectionId,
        owner_attendee_id: attendeeId,
        note,
        tags,
      }, { onConflict: 'connection_id,owner_attendee_id' }));
      if (!data) return undefined;
      const row = Array.isArray(data) ? data[0] : data;
      return {
        connectionId: row.connection_id,
        ownerAttendeeId: row.owner_attendee_id,
        note: row.note,
        tags: row.tags ?? [],
      };
    },

    loadSponsorContext,

    async recordSponsorLead(attendeeId, consentState) {
      if (!['pending', 'granted', 'declined'].includes(consentState)) {
        throw new TypeError('Unsupported sponsor lead consent state');
      }
      const identity = await loadPreferredEventRow('event_id,attendee_id');
      if (!identity) {
        throw Object.assign(new Error('Event context is unavailable'), {
          code: 'SESSION_EXPIRED',
        });
      }
      const collectorAttendeeId = identity.attendee_id;
      const context = await loadSponsorContextForEvent(identity.event_id);
      if (!context) throw new Error('Sponsor membership is required');

      let row = unwrap(await client
        .from('sponsor_leads')
        .upsert({
          sponsor_id: context.sponsor.id,
          attendee_id: attendeeId,
          captured_by_member_attendee_id: collectorAttendeeId,
          consent_status: consentState,
        }, {
          onConflict: 'sponsor_id,attendee_id',
          ignoreDuplicates: true,
        })
        .select(LEAD_COLUMNS)
        .maybeSingle());
      if (!row) {
        row = unwrap(await client
          .from('sponsor_leads')
          .select(LEAD_COLUMNS)
          .eq('sponsor_id', context.sponsor.id)
          .eq('attendee_id', attendeeId)
          .limit(1)
          .maybeSingle());
      }
      if (!row) {
        throw Object.assign(new Error('Unable to record sponsor lead'), {
          code: 'UNKNOWN',
        });
      }
      return {
        id: row.id,
        sponsorId: row.sponsor_id,
        attendeeId: row.attendee_id,
        consentState: row.consent_status,
        capturedAt: row.captured_at,
      };
    },
  };
}
