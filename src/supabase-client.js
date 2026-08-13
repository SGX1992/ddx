import { createClient } from '@supabase/supabase-js';

export function createSupabaseClient(config, createClientImpl = createClient) {
  const supabaseUrl = config?.supabaseUrl;
  const publishableKey = config?.publishableKey;

  if (typeof supabaseUrl !== 'string' || typeof publishableKey !== 'string') {
    throw Object.assign(new Error('Supabase configuration is missing'), {
      code: 'CONFIG_MISSING',
    });
  }
  if (!publishableKey.startsWith('sb_publishable_')) {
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
