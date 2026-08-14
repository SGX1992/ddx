const EVENT_CONTEXT_COLUMNS = [
  'event_id', 'event_slug', 'event_name', 'starts_at', 'ends_at', 'timezone',
  'venue', 'city', 'event_status', 'registration_id', 'attendee_id',
  'badge_number', 'qr_token', 'attendee_type', 'checked_in_at', 'display_name',
  'job_title', 'company', 'avatar_url', 'conversation_prompt',
].join(',');

const AGENDA_COLUMNS = [
  'id', 'event_id', 'title', 'description', 'starts_at', 'ends_at', 'location',
  'track', 'speaker_names',
].join(',');

const CONNECTION_COLUMNS = [
  'connection_id', 'event_id', 'connected_at', 'attendee_id', 'display_name',
  'job_title', 'company', 'avatar_url', 'conversation_prompt', 'email', 'phone',
  'linkedin_url', 'note_id', 'note', 'tags', 'note_updated_at',
].join(',');

const PROFILE_COLUMNS = [
  'id', 'display_name', 'job_title', 'company', 'avatar_url',
  'conversation_prompt',
].join(',');

const SELF_CONTACT_COLUMNS = 'linkedin_url';

const SPONSOR_CONTEXT_COLUMNS = [
  'sponsor_id', 'event_id', 'event_name', 'sponsor_slug', 'sponsor_name',
  'description', 'logo_url', 'membership_id', 'membership_role', 'lead_count',
].join(',');

const LEAD_COLUMNS = [
  'id', 'sponsor_id', 'attendee_id', 'consent_status', 'captured_at',
].join(',');

const PROFILE_FIELD_MAP = Object.freeze({
  displayName: 'display_name',
  jobTitle: 'job_title',
  company: 'company',
  avatarUrl: 'avatar_url',
  conversationPrompt: 'conversation_prompt',
});

function unwrap(result) {
  if (result?.error) throw result.error;
  return result?.data;
}

function normalizeAttendee(row) {
  return {
    id: row.id ?? row.attendee_id,
    displayName: row.display_name,
    jobTitle: row.job_title,
    company: row.company,
    avatarUrl: row.avatar_url,
    conversationPrompt: row.conversation_prompt,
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
    jobTitle: row.job_title,
    company: row.company,
    avatarUrl: row.avatar_url,
    conversationPrompt: row.conversation_prompt,
    email: row.email,
    phone: row.phone,
    linkedinUrl: row.linkedin_url,
    noteId: row.note_id,
    note: row.note ?? '',
    tags: row.tags ?? [],
    noteUpdatedAt: row.note_updated_at,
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

export function createDataService(client, { now = () => new Date() } = {}) {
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

    async updateProfile(patch) {
      const keys = Object.keys(patch ?? {});
      const unsupported = keys.find((key) => !Object.hasOwn(PROFILE_FIELD_MAP, key));
      if (unsupported) throw new TypeError(`Unsupported profile field: ${unsupported}`);
      if (keys.length === 0) throw new TypeError('Profile patch must not be empty');

      const update = Object.fromEntries(keys.map((key) => [PROFILE_FIELD_MAP[key], patch[key]]));
      const attendeeId = await getOwnerAttendeeId();
      const row = unwrap(await client
        .from('attendee_profiles')
        .update(update)
        .eq('id', attendeeId)
        .select(PROFILE_COLUMNS)
        .single());
      return normalizeAttendee(row);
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
