import { createClient } from '@supabase/supabase-js';
import { validatePublicSupabaseConfig } from './config.js';

export function createSupabaseClient(config, createClientImpl = createClient) {
  const { supabaseUrl, publishableKey } = validatePublicSupabaseConfig(config);

  return createClientImpl(supabaseUrl, publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}
