function configError(message) {
  return Object.assign(new Error(message), { code: 'CONFIG_MISSING' });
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
