import { createClient } from '@supabase/supabase-js';

export function createSupabaseClient(config, createClientImpl = createClient) {
  const supabaseUrl = config?.supabaseUrl;
  const publishableKey = config?.publishableKey;

  if (typeof supabaseUrl !== 'string' || typeof publishableKey !== 'string') {
    throw Object.assign(new Error('Supabase configuration is missing'), {
      code: 'CONFIG_MISSING',
    });
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(supabaseUrl);
  } catch {
    throw Object.assign(new Error('Supabase URL is invalid'), {
      code: 'CONFIG_MISSING',
    });
  }
  if (supabaseUrl !== supabaseUrl.trim()
    || !['http:', 'https:'].includes(parsedUrl.protocol)
    || !parsedUrl.hostname
    || parsedUrl.username
    || parsedUrl.password) {
    throw Object.assign(new Error('Supabase URL is invalid'), {
      code: 'CONFIG_MISSING',
    });
  }
  if (!/^sb_publishable_[A-Za-z0-9_-]{8,}$/.test(publishableKey)) {
    throw Object.assign(new Error('Use a Supabase publishable key in the browser'), {
      code: 'CONFIG_MISSING',
    });
  }

  return createClientImpl(supabaseUrl, publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}
