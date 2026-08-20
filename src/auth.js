function unwrap(result) {
  if (result?.error) throw result.error;
  return result?.data;
}

export function createAuthRedirectUrl(locationObject) {
  const origin = locationObject?.origin;
  const pathname = locationObject?.pathname;
  if (typeof origin !== 'string' || typeof pathname !== 'string') return null;
  const url = new URL(pathname, origin);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  return url.href;
}

export function createAuthService(client, { emailRedirectTo = null } = {}) {
  return {
    async requestOtp(email) {
      const options = { shouldCreateUser: true };
      if (emailRedirectTo) options.emailRedirectTo = emailRedirectTo;
      return unwrap(await client.auth.signInWithOtp({
        email,
        options,
      }));
    },

    async verifyEmailOtp(email, token) {
      return unwrap(await client.auth.verifyOtp({ email, token, type: 'email' }));
    },

    async getSession() {
      return unwrap(await client.auth.getSession())?.session ?? null;
    },

    onAuthStateChange(callback) {
      const result = client.auth.onAuthStateChange(callback);
      const subscription = result?.data?.subscription;
      return () => subscription?.unsubscribe();
    },

    async signOut() {
      const data = unwrap(await client.auth.signOut());
      return data;
    },
  };
}
