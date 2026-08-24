function configError(message) {
  return Object.assign(new Error(message), { code: 'CONFIG_MISSING' });
}

const DEFAULT_AGENDA_URL = 'https://www.ddxconference.com/sd-agenda';
const DEFAULT_MAPS_URL = 'https://maps.app.goo.gl/kp8mMvWGzbiZmq7y5';
const DEFAULT_VENUE_MAP_URL = 'https://ddxconference.com/sandiego/floorplan';
const DEFAULT_FEEDBACK_URL = 'https://sgx.notion.site/14af9c27f8dc48b0b787cf3b2dfd7956?pvs=105';
const DEFAULT_WHATSAPP_URL = 'https://chat.whatsapp.com/DCOyhIDPwf74sGdLn7AFjG?s=cl&p=i&ilr=2';
const DEFAULT_WIFI_NAME = 'UCSD-GUEST';

function safeHttpsUrl(value) {
  if (typeof value !== 'string' || !value || value !== value.trim()) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function safePublicText(value, maxLength) {
  if (typeof value !== 'string' || !value || value !== value.trim()
    || value.length > maxLength || /[\u0000-\u001f\u007f]/.test(value)) return null;
  return value;
}

export function readEventHubConfig(env = import.meta.env ?? {}) {
  const agendaValue = Object.hasOwn(env, 'VITE_DDX_AGENDA_URL')
    ? env.VITE_DDX_AGENDA_URL
    : DEFAULT_AGENDA_URL;
  const mapsValue = Object.hasOwn(env, 'VITE_DDX_MAPS_URL')
    ? env.VITE_DDX_MAPS_URL
    : DEFAULT_MAPS_URL;
  const venueMapValue = Object.hasOwn(env, 'VITE_DDX_VENUE_MAP_URL')
    ? env.VITE_DDX_VENUE_MAP_URL
    : DEFAULT_VENUE_MAP_URL;
  const feedbackValue = Object.hasOwn(env, 'VITE_DDX_FEEDBACK_URL')
    ? env.VITE_DDX_FEEDBACK_URL
    : DEFAULT_FEEDBACK_URL;
  const whatsappValue = Object.hasOwn(env, 'VITE_DDX_WHATSAPP_URL')
    ? env.VITE_DDX_WHATSAPP_URL
    : DEFAULT_WHATSAPP_URL;
  const wifiNameValue = Object.hasOwn(env, 'VITE_DDX_WIFI_NAME')
    ? env.VITE_DDX_WIFI_NAME
    : DEFAULT_WIFI_NAME;
  return Object.freeze({
    agendaUrl: safeHttpsUrl(agendaValue),
    mapsUrl: safeHttpsUrl(mapsValue),
    venueMapUrl: safeHttpsUrl(venueMapValue),
    feedbackUrl: safeHttpsUrl(feedbackValue),
    whatsappUrl: safeHttpsUrl(whatsappValue),
    wifiName: safePublicText(wifiNameValue, 64),
    wifiPassword: safePublicText(env.VITE_DDX_WIFI_PASSWORD, 128),
  });
}

export function validatePublicSupabaseConfig(config) {
  const supabaseUrl = config?.supabaseUrl;
  const publishableKey = config?.publishableKey;
  if (typeof supabaseUrl !== 'string' || typeof publishableKey !== 'string'
    || !supabaseUrl || !publishableKey) {
    throw configError('Supabase configuration is missing');
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(supabaseUrl);
  } catch {
    throw configError('Supabase URL is invalid');
  }
  if (supabaseUrl !== supabaseUrl.trim()
    || !['http:', 'https:'].includes(parsedUrl.protocol)
    || !parsedUrl.hostname
    || parsedUrl.username
    || parsedUrl.password) {
    throw configError('Supabase URL is invalid');
  }
  if (!/^sb_publishable_[A-Za-z0-9_-]{24,}$/.test(publishableKey)) {
    throw configError('Use a Supabase publishable key in the browser');
  }
  return { supabaseUrl, publishableKey };
}

export function readPublicConfig(env = import.meta.env ?? {}) {
  const config = validatePublicSupabaseConfig({
    supabaseUrl: env.VITE_SUPABASE_URL,
    publishableKey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
  });
  return {
    ...config,
    isDevelopment: env.DEV === true,
  };
}
