function unwrap(result) {
  if (result?.error) throw result.error;
  return result?.data;
}

function sessionCredentials(session) {
  const accessToken = typeof session?.access_token === 'string' ? session.access_token : '';
  const refreshToken = typeof session?.refresh_token === 'string' ? session.refresh_token : '';
  if (!accessToken || !refreshToken) return null;
  return { access_token: accessToken, refresh_token: refreshToken };
}

function sameCredentials(left, right) {
  return Boolean(left && right
    && left.access_token === right.access_token
    && left.refresh_token === right.refresh_token);
}

function sameSessionIdentity(left, right) {
  if (left === right && left !== null) return true;
  return sameCredentials(sessionCredentials(left), sessionCredentials(right));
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
  const restorationEvents = new Set([
    'SIGNED_IN',
    'TOKEN_REFRESHED',
  ]);
  const verificationEvents = new Set(['SIGNED_IN']);
  const verificationRecords = new Set();
  const eventBuffer = [];
  let activeRawVerifications = 0;
  let activeReconciliationScope = null;
  let activeSignOutScope = null;
  let authCallback = null;
  let draining = false;
  let eventSequence = 0;
  let reconciliationDepth = 0;
  let storageRevision = 0;
  let authorityRevision = 0;
  let rollbackCredentials = null;
  let drainTail = Promise.resolve();
  let reconciliationTail = Promise.resolve();
  let reconciliationScopeId = 0;
  let signOutScopeId = 0;

  function deferred() {
    let resolve;
    const promise = new Promise((nextResolve) => { resolve = nextResolve; });
    return { promise, resolve };
  }

  function setRollbackCredentials(credentials) {
    const nextCredentials = credentials
      ? { ...credentials }
      : null;
    if (
      (!rollbackCredentials && !nextCredentials)
      || sameCredentials(rollbackCredentials, nextCredentials)
    ) return;
    rollbackCredentials = nextCredentials;
    authorityRevision += 1;
  }

  function maybeClearRollbackCredentials() {
    if (verificationRecords.size === 0 && reconciliationDepth === 0) {
      setRollbackCredentials(null);
    }
  }

  function rememberAcceptedAuthority(event, session) {
    if (event === 'SIGNED_OUT') {
      setRollbackCredentials(null);
      return;
    }
    if (!session) return;
    setRollbackCredentials(verificationRecords.size > 0 || reconciliationDepth > 0
      ? sessionCredentials(session)
      : null);
  }

  function completeRecord(record, accepted = false, error = null) {
    if (record.callbackComplete) return;
    record.callbackComplete = true;
    record.callbackObserved = record.resultSession !== null;
    record.callbackAccepted = accepted === true && record.operation.isCurrent();
    record.callbackError = error;
    record.completion.resolve();
  }

  function queueEvent(event, session) {
    const entry = {
      claimed: false,
      event,
      record: null,
      reconciliationScope: activeReconciliationScope,
      signOutScope: activeSignOutScope,
      sequence: ++eventSequence,
      session,
      suppressed: false,
    };
    eventBuffer.push(entry);
    return entry;
  }

  function queueBarrier(record) {
    eventBuffer.push({
      barrier: record,
      claimed: true,
      reconciliationScope: activeReconciliationScope,
      sequence: ++eventSequence,
      suppressed: false,
    });
  }

  function assignRecordEvent(record) {
    if (!record.rawSettled || record.eventAssigned || record.callbackComplete) return;
    record.eventAssigned = true;
    if (!record.resultSession) {
      queueBarrier(record);
      return;
    }
    let entry = eventBuffer.find((candidate) => (
      !candidate.barrier
      && !candidate.claimed
      && !candidate.suppressed
      && verificationEvents.has(candidate.event)
      && sameSessionIdentity(candidate.session, record.resultSession)
    ));
    if (!entry) {
      entry = queueEvent('SIGNED_IN', record.resultSession);
      entry.synthetic = true;
    }
    entry.claimed = true;
    if (!record.operation.isCurrent()) {
      entry.suppressed = true;
      completeRecord(record, false);
      return;
    }
    entry.record = record;
  }

  function assignSettledRecords() {
    for (const record of verificationRecords) assignRecordEvent(record);
  }

  async function dispatchEvent(entry) {
    const record = entry.record;
    if (record && !record.operation.isCurrent()) {
      completeRecord(record, false);
      return false;
    }
    const credentials = sessionCredentials(entry.session);
    const previousRollback = rollbackCredentials ? { ...rollbackCredentials } : null;
    if (credentials && verificationRecords.size > 0) setRollbackCredentials(credentials);
    let accepted = false;
    let callbackError = null;
    try {
      if (authCallback) {
        accepted = await authCallback(entry.event, entry.session, record ? {
          verifyOperation: record.operation,
        } : null);
      }
    } catch (error) {
      callbackError = error;
    }
    const authoritative = accepted === true && (!record || record.operation.isCurrent());
    if (authoritative) rememberAcceptedAuthority(entry.event, entry.session);
    else setRollbackCredentials(previousRollback);
    if (record) completeRecord(record, authoritative, callbackError);
    return authoritative;
  }

  async function drainBufferedEvents() {
    draining = true;
    try {
      assignSettledRecords();
      while (eventBuffer.length > 0) {
        const entry = eventBuffer[0];
        if (
          reconciliationDepth > 0
          && !entry.suppressed
          && !entry.barrier
          && !entry.record
        ) break;
        if (entry.suppressed) {
          eventBuffer.shift();
          if (entry.record) completeRecord(entry.record, false);
          continue;
        }
        if (entry.barrier) {
          eventBuffer.shift();
          completeRecord(entry.barrier, false);
          continue;
        }
        if (!entry.record && (activeRawVerifications > 0 || activeSignOutScope !== null)) break;
        eventBuffer.shift();
        await dispatchEvent(entry);
        assignSettledRecords();
      }
    } finally {
      draining = false;
    }
  }

  function requestDrain() {
    const pending = drainTail.catch(() => undefined).then(drainBufferedEvents);
    drainTail = pending.catch(() => undefined);
    return pending;
  }

  function markRestoreEvents(scope, restoredSession, requestedCredentials) {
    for (const entry of eventBuffer) {
      if (entry.reconciliationScope !== scope || entry.barrier) continue;
      const matchesSession = restoredSession && sameSessionIdentity(entry.session, restoredSession);
      const matchesRequest = requestedCredentials
        && sameCredentials(sessionCredentials(entry.session), requestedCredentials);
      if (restorationEvents.has(entry.event) && (matchesSession || matchesRequest)) {
        entry.suppressed = true;
        break;
      }
    }
  }

  function markOneSignedOut(scope, minimumSequence, scopeKey = 'reconciliationScope') {
    const entry = eventBuffer.find((candidate) => (
      candidate[scopeKey] === scope
      && candidate.sequence > minimumSequence
      && candidate.event === 'SIGNED_OUT'
      && !candidate.suppressed
    ));
    if (entry) entry.suppressed = true;
  }

  async function clearLocalAuth(scope) {
    const startSequence = eventSequence;
    let clearError = null;
    try {
      unwrap(await client.auth.signOut({ scope: 'local' }));
    } catch (error) {
      clearError = error;
    } finally {
      storageRevision += 1;
      markOneSignedOut(scope, startSequence);
    }
    return clearError;
  }

  function reconcileStaleVerification() {
    const reconcile = async () => {
      const scope = ++reconciliationScopeId;
      reconciliationDepth += 1;
      activeReconciliationScope = scope;
      try {
        let authorityRevisionAtStart;
        do {
          authorityRevisionAtStart = authorityRevision;
          const requestedCredentials = rollbackCredentials
            ? { ...rollbackCredentials }
            : null;
          if (!requestedCredentials) {
            const clearError = await clearLocalAuth(scope);
            if (clearError) throw clearError;
            continue;
          }

          let restoreError = null;
          let restoredSession = null;
          try {
            const restored = unwrap(await client.auth.setSession(requestedCredentials));
            restoredSession = restored?.session ?? null;
            if (!sessionCredentials(restoredSession)) {
              restoreError = new Error('Auth session restoration returned no session');
            }
          } catch (error) {
            restoreError = error;
          } finally {
            storageRevision += 1;
            markRestoreEvents(scope, restoredSession, requestedCredentials);
          }

          const restoreTargetIsCurrent = authorityRevisionAtStart === authorityRevision
            && sameCredentials(rollbackCredentials, requestedCredentials);
          if (!restoreTargetIsCurrent) continue;

          if (!restoreError) {
            if (rollbackCredentials) {
              setRollbackCredentials(sessionCredentials(restoredSession));
            }
            continue;
          }

          const clearError = await clearLocalAuth(scope);
          setRollbackCredentials(null);
          if (clearError) {
            throw new AggregateError(
              [restoreError, clearError],
              'Auth session restoration and local cleanup failed',
            );
          }
          throw restoreError;
        } while (authorityRevisionAtStart !== authorityRevision);
      } finally {
        activeReconciliationScope = null;
        reconciliationDepth -= 1;
        maybeClearRollbackCredentials();
        void requestDrain();
      }
    };
    const pending = reconciliationTail.catch(() => undefined).then(reconcile);
    reconciliationTail = pending.catch(() => undefined);
    return pending;
  }

  async function runEmailOtpVerification(email, token, operation = null) {
    if (!operation) {
      return unwrap(await client.auth.verifyOtp({ email, token, type: 'email' }));
    }

    const completion = deferred();
    const record = {
      callbackAccepted: false,
      callbackComplete: false,
      callbackError: null,
      callbackObserved: false,
      completion,
      eventAssigned: false,
      operation,
      rawSettled: false,
      resultSession: null,
      storageRevisionAtStart: storageRevision,
    };
    verificationRecords.add(record);
    activeRawVerifications += 1;

    let result = null;
    let rawError = null;
    try {
      try {
        result = unwrap(await client.auth.verifyOtp({ email, token, type: 'email' }));
        record.resultSession = result?.session ?? null;
      } catch (error) {
        rawError = error;
      } finally {
        record.rawSettled = true;
        record.overlappedReconciliation = reconciliationDepth > 0
          || storageRevision !== record.storageRevisionAtStart;
        activeRawVerifications -= 1;
        assignRecordEvent(record);
        void requestDrain();
      }

      await completion.promise;
      if (rawError) throw rawError;

      const current = operation.isCurrent();
      const needsReconciliation = !current
        || (record.callbackObserved && !record.callbackAccepted)
        || (current && record.callbackAccepted && (
          record.overlappedReconciliation
          || storageRevision !== record.storageRevisionAtStart
        ) && reconciliationDepth === 0);
      if (needsReconciliation) await reconcileStaleVerification();
      if (record.callbackError) throw record.callbackError;
      return result;
    } finally {
      record.resultSession = null;
      verificationRecords.delete(record);
      maybeClearRollbackCredentials();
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
      return unwrap(await client.auth.getSession())?.session ?? null;
    },

    onAuthStateChange(callback) {
      authCallback = callback;
      const result = client.auth.onAuthStateChange(async (event, session) => {
        if (
          activeRawVerifications > 0
          || reconciliationDepth > 0
          || activeSignOutScope !== null
          || draining
          || eventBuffer.length > 0
        ) {
          queueEvent(event, session);
          void requestDrain();
          return false;
        }
        return dispatchEvent({ event, record: null, session });
      });
      const subscription = result?.data?.subscription;
      return () => {
        authCallback = null;
        setRollbackCredentials(null);
        for (const entry of eventBuffer.splice(0)) {
          if (entry.record) completeRecord(entry.record, false);
          if (entry.barrier) completeRecord(entry.barrier, false);
        }
        subscription?.unsubscribe();
      };
    },

    async signOut() {
      const scope = ++signOutScopeId;
      const previousScope = activeSignOutScope;
      const startSequence = eventSequence;
      activeSignOutScope = scope;
      try {
        return unwrap(await client.auth.signOut());
      } finally {
        markOneSignedOut(scope, startSequence, 'signOutScope');
        activeSignOutScope = previousScope;
        setRollbackCredentials(null);
        void requestDrain();
      }
    },
  };
}
