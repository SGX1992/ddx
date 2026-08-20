function unwrap(result) {
  if (result?.error) throw result.error;
  return result?.data;
}

function normalizedEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function sessionCredentials(session) {
  const accessToken = typeof session?.access_token === 'string' ? session.access_token : '';
  const refreshToken = typeof session?.refresh_token === 'string' ? session.refresh_token : '';
  if (!accessToken || !refreshToken) return null;
  return { access_token: accessToken, refresh_token: refreshToken };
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
  const pendingVerifications = new Map();
  let committedSession = null;
  let committedRevision = 0;
  let reconciliationTail = Promise.resolve();
  const callbackSuppressions = new Set();

  function commitSession(session) {
    committedSession = session ?? null;
    committedRevision += 1;
  }

  function currentAuthoritySession() {
    for (const record of pendingVerifications.values()) {
      if (record.callbackPending && record.operation.isCurrent()) {
        return record.callbackSession;
      }
    }
    return committedSession;
  }

  function reconcileStaleVerification() {
    const reconcile = async () => {
      let observedRevision;
      do {
        observedRevision = committedRevision;
        const credentials = sessionCredentials(currentAuthoritySession());
        const suppression = credentials
          ? { event: 'SIGNED_IN', accessToken: credentials.access_token }
          : { event: 'SIGNED_OUT', accessToken: null };
        callbackSuppressions.add(suppression);
        try {
          if (credentials) unwrap(await client.auth.setSession(credentials));
          else unwrap(await client.auth.signOut({ scope: 'local' }));
        } finally {
          callbackSuppressions.delete(suppression);
        }
      } while (observedRevision !== committedRevision);
    };
    const pending = reconciliationTail.catch(() => undefined).then(reconcile);
    reconciliationTail = pending.catch(() => undefined);
    return pending;
  }

  async function runEmailOtpVerification(email, token, operation = null) {
    const emailKey = normalizedEmail(email);
    const record = operation ? {
      callbackAccepted: false,
      callbackObserved: false,
      callbackPending: false,
      callbackSession: null,
      operation,
    } : null;
    if (record) pendingVerifications.set(emailKey, record);
    try {
      const result = unwrap(await client.auth.verifyOtp({ email, token, type: 'email' }));
      if (record && (!operation.isCurrent() || (record.callbackObserved && !record.callbackAccepted))) {
        await reconcileStaleVerification();
      }
      return result;
    } finally {
      if (record && pendingVerifications.get(emailKey) === record) {
        pendingVerifications.delete(emailKey);
      }
    }
  }

  return {
    async requestOtp(email) {
      const options = { shouldCreateUser: true };
      if (emailRedirectTo) options.emailRedirectTo = emailRedirectTo;
      return unwrap(await client.auth.signInWithOtp({
        email,
        options,
      }));
    },

    verifyEmailOtp(email, token) {
      return runEmailOtpVerification(email, token);
    },

    verifyEmailOtpForOperation(email, token, operation) {
      return runEmailOtpVerification(email, token, operation);
    },

    async getSession() {
      const session = unwrap(await client.auth.getSession())?.session ?? null;
      commitSession(session);
      return session;
    },

    onAuthStateChange(callback) {
      const result = client.auth.onAuthStateChange(async (event, session) => {
        const suppressed = [...callbackSuppressions].find((candidate) => (
          candidate.event === event
          && (event !== 'SIGNED_IN' || candidate.accessToken === session?.access_token)
        ));
        if (suppressed) {
          callbackSuppressions.delete(suppressed);
          return false;
        }
        const record = event === 'SIGNED_IN'
          ? pendingVerifications.get(normalizedEmail(session?.user?.email)) ?? null
          : null;
        if (record && record.operation.isCurrent()) {
          record.callbackPending = true;
          record.callbackSession = session;
          committedRevision += 1;
        }
        let accepted;
        try {
          accepted = await callback(event, session, record ? {
            verifyOperation: record.operation,
          } : null);
        } finally {
          if (record) {
            record.callbackObserved = true;
            record.callbackAccepted = accepted === true && record.operation.isCurrent();
            if (record.callbackPending) {
              record.callbackPending = false;
              record.callbackSession = null;
              if (record.callbackAccepted) commitSession(session);
              else committedRevision += 1;
            } else if (record.callbackAccepted) commitSession(session);
          } else if (event === 'SIGNED_OUT') commitSession(null);
          else if (session) commitSession(session);
        }
        return accepted;
      });
      const subscription = result?.data?.subscription;
      return () => subscription?.unsubscribe();
    },

    async signOut() {
      const data = unwrap(await client.auth.signOut());
      return data;
    },
  };
}
