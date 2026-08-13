import { createClient } from '@supabase/supabase-js';
import { corsHeadersFor } from '../_shared/cors.ts';

const PAYLOAD_PREFIX = 'ddx://connect/v1/';
const PAYLOAD_PATTERN = /^ddx:\/\/connect\/v1\/[A-Za-z0-9_-]{32,128}$/;
const CORS_ORIGIN_HEADER = 'Access-Control-Allow-Origin';
const EVENT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VALID_STATUSES = new Set(['connected', 'duplicate', 'self', 'invalid']);

type ConnectionStatus = 'connected' | 'duplicate' | 'self' | 'invalid';

type ConnectBadgeRow = {
  status: ConnectionStatus;
  connection_id: string | null;
  attendee_id: string | null;
  display_name: string | null;
  job_title: string | null;
  company: string | null;
  avatar_url: string | null;
  conversation_prompt: string | null;
  email: string | null;
  phone: string | null;
  linkedin_url: string | null;
  connected_at: string | null;
  note: string | null;
  tags: string[] | null;
};

function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Headers,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = new Headers(corsHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  for (const [name, value] of Object.entries(extraHeaders ?? {})) {
    headers.set(name, value);
  }

  return new Response(JSON.stringify(body), { status, headers });
}

function isStrictRequestBody(
  value: unknown,
): value is { payload: string; eventId: string } {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return keys.length === 2 && keys[0] === 'eventId' && keys[1] === 'payload' &&
    typeof record.payload === 'string' &&
    typeof record.eventId === 'string' &&
    PAYLOAD_PATTERN.test(record.payload) &&
    EVENT_ID_PATTERN.test(record.eventId);
}

Deno.serve(async (req: Request) => {
  const corsHeaders = corsHeadersFor(req);
  const echoedOrigin = corsHeaders.get(CORS_ORIGIN_HEADER);
  if (echoedOrigin !== null && echoedOrigin !== req.headers.get('Origin')) {
    corsHeaders.delete(CORS_ORIGIN_HEADER);
  }

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse(
      { error: 'Method not allowed.' },
      405,
      corsHeaders,
      { Allow: 'POST, OPTIONS' },
    );
  }

  const authorization = req.headers.get('Authorization');
  const bearer = authorization?.match(/^Bearer\s+(\S+)$/i);
  if (!bearer) {
    return jsonResponse({ error: 'Invalid session.' }, 401, corsHeaders);
  }
  const token = bearer[1];

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const publishableKey = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ??
    Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !publishableKey) {
    return jsonResponse({ error: 'Unable to connect badge.' }, 500, corsHeaders);
  }

  const authClient = createClient(supabaseUrl, publishableKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
  const { data: authData, error: authError } =
    await authClient.auth.getUser(token);

  if (authError || !authData.user) {
    return jsonResponse({ error: 'Invalid session.' }, 401, corsHeaders);
  }

  let requestBody: unknown;
  try {
    requestBody = await req.json();
  } catch {
    return jsonResponse({ status: 'invalid', person: null }, 400, corsHeaders);
  }

  if (!isStrictRequestBody(requestBody) ||
    !requestBody.payload.startsWith(PAYLOAD_PREFIX)) {
    return jsonResponse({ status: 'invalid', person: null }, 400, corsHeaders);
  }

  try {
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!serviceRoleKey) {
      throw new Error('Missing server configuration');
    }

    const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    });
    const badgeToken = requestBody.payload.slice(PAYLOAD_PREFIX.length);
    const { data, error } = await serviceClient
      .rpc('connect_badge_service', {
        scanner_user_id: authData.user.id,
        badge_token: badgeToken,
        event_id: requestBody.eventId,
      })
      .single<ConnectBadgeRow>();

    if (error || !data || !VALID_STATUSES.has(data.status)) {
      throw new Error('Database operation failed');
    }

    const person = data.status === 'connected' || data.status === 'duplicate'
      ? {
        connectionId: data.connection_id,
        attendeeId: data.attendee_id,
        displayName: data.display_name,
        jobTitle: data.job_title,
        company: data.company,
        avatarUrl: data.avatar_url,
        conversationPrompt: data.conversation_prompt,
        email: data.email,
        phone: data.phone,
        linkedinUrl: data.linkedin_url,
        connectedAt: data.connected_at,
        note: data.note,
        tags: data.tags ?? [],
      }
      : null;

    return jsonResponse({ status: data.status, person }, 200, corsHeaders);
  } catch {
    return jsonResponse(
      { error: 'Unable to connect badge.' },
      500,
      corsHeaders,
    );
  }
});
