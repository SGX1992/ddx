function unwrap(result) {
  if (result?.error) throw result.error;
  return result?.data;
}

export function createAuthService(client) {
  return {
    async requestOtp(email) {
      return unwrap(await client.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true },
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
