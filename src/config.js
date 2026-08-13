export function readPublicConfig(env = import.meta.env ?? {}) {
  const supabaseUrl = env.VITE_SUPABASE_URL?.trim();
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!supabaseUrl || !publishableKey) {
    throw new Error('Supabase configuration is missing');
  }
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(supabaseUrl)) {
    throw new Error('Supabase URL is invalid');
  }
  if (!publishableKey.startsWith('sb_publishable_')) {
    throw new Error('Use a Supabase publishable key in the browser');
  }
  return {
    supabaseUrl,
    publishableKey,
    isDevelopment: env.DEV === true,
  };
}
