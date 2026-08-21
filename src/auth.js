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

function sessionSnapshot(session) {
  let userSnapshot = 'null';
  try {
    userSnapshot = JSON.stringify(session?.user ?? null);
  } catch {
    userSnapshot = JSON.stringify({
      email: session?.user?.email ?? null,
      id: session?.user?.id ?? null,
    });
  }
  return Object.freeze({
    accessToken: typeof session?.access_token === 'string' ? session.access_token : '',
    refreshToken: typeof session?.refresh_token === 'string' ? session.refresh_token : '',
    userSnapshot,
  });
}

function sameSessionSnapshot(left, right) {
  return left.accessToken === right.accessToken
    && left.refreshToken === right.refreshToken
    && left.userSnapshot === right.userSnapshot;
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
  const authorityEvents = new Set(['INITIAL_SESSION', 'SIGNED_IN', 'SIGNED_OUT', 'TOKEN_REFRESHED']);
  const restorationEvents = new Set(['SIGNED_IN', 'TOKEN_REFRESHED']);
  const verificationEvents = new Set(['SIGNED_IN']);
  const rawOperations = new Set();
  const verificationRecords = new Set();
  const eventBuffer = [];
  let authCallback = null;
  let authorityGeneration = Object.freeze({});
  let callbackDepth = 0;
  let draining = false;
  let eventSequence = 0;
  let reconciliationDepth = 0;
  let reconciliationScheduled = false;
  let pendingReconciliations = 0;
  let rollbackCredentials = null;
  let drainTail = Promise.resolve();
  let reconciliationTail = Promise.resolve();
  let storageGeneration = Object.freeze({});

  function deferred() {
    let resolve;
    const promise = new Promise((nextResolve) => { resolve = nextResolve; });
    return { promise, resolve };
  }

  function createLifecycle() {
    return {
      active: true,
      invalidated: deferred(),
      marker: Object.freeze({}),
    };
  }

  let lifecycle = createLifecycle();

  function hasAuthorityWork() {
    return verificationRecords.size > 0
      || reconciliationDepth > 0
      || pendingReconciliations > 0;
  }

  function clearQuiescentCredentials() {
    if (!hasAuthorityWork()) rollbackCredentials = null;
  }

  function advanceAuthority(session) {
    authorityGeneration = Object.freeze({});
    rollbackCredentials = hasAuthorityWork()
      ? sessionCredentials(session)
      : null;
  }

  function createEntry(event, session, entryLifecycle = lifecycle) {
    const completion = deferred();
    return {
      completion,
      event,
      lifecycle: entryLifecycle,
      sequence: ++eventSequence,
      session,
      snapshot: sessionSnapshot(session),
      status: 'pending',
      storageGenerationAtArrival: storageGeneration,
      rawOperationsAtArrival: [...rawOperations],
    };
  }

  function queueEntry(event, session, entryLifecycle = lifecycle) {
    const entry = createEntry(event, session, entryLifecycle);
    if (event === 'SIGNED_OUT') {
      const signOutOperations = [...rawOperations].filter((operation) => (
        (operation.kind === 'local-clear' || operation.kind === 'sign-out')
        && entry.sequence > operation.startSequence
      ));
      const signOutOperation = signOutOperations.at(-1) ?? null;
      if (signOutOperation) {
        entry.signOutOperation = signOutOperation;
        signOutOperation.signOutEntries.push(entry);
      }
    }
    eventBuffer.push(entry);
    return entry;
  }

  function queueBarrier(entryLifecycle = lifecycle) {
    const completion = deferred();
    const barrier = {
      completion,
      lifecycle: entryLifecycle,
      sequence: ++eventSequence,
      status: 'barrier',
    };
    eventBuffer.push(barrier);
    return barrier;
  }

  function settleEntry(entry, value = false) {
    if (entry.settled) return;
    entry.settled = true;
    entry.completion.resolve(value);
  }

  function mayBelongToRawOperation(entry) {
    if (entry.status !== 'pending') return false;
    for (const operation of rawOperations) {
      if (
        entry.sequence > operation.startSequence
        && operation.internalEvents.has(entry.event)
      ) return true;
    }
    return false;
  }

  function scheduleReconciliation() {
    const pending = reconcileStaleVerification();
    pending.catch(() => undefined);
    return pending;
  }

  async function dispatchExternalEntry(entry) {
    const entryLifecycle = entry.lifecycle;
    const callback = authCallback;
    if (!entryLifecycle.active || lifecycle !== entryLifecycle || !callback) {
      settleEntry(entry, false);
      return false;
    }

    const generationBeforeCallback = authorityGeneration;
    const staleLocalClear = entry.event === 'SIGNED_OUT'
      && entry.signOutOperation?.kind === 'local-clear'
      && entry.signOutOperation.singleGeneratedSignOut
      && (
        entry.signOutOperation.staleForApp
        || authorityGeneration !== entry.signOutOperation.authorityGenerationAtStart
      );
    callbackDepth += 1;
    const callbackResult = Promise.resolve().then(() => (
      callback(entry.event, entry.session, staleLocalClear ? { staleLocalClear: true } : null)
    ));
    callbackResult.catch(() => undefined);
    let accepted = false;
    try {
      const outcome = await Promise.race([
        callbackResult.then(
          (value) => ({ kind: 'callback', value }),
          () => ({ kind: 'callback', value: false }),
        ),
        entryLifecycle.invalidated.promise.then(() => ({ kind: 'invalidated', value: false })),
      ]);
      accepted = outcome.kind === 'callback' && outcome.value === true;
    } finally {
      callbackDepth -= 1;
    }

    const authoritative = accepted
      && entryLifecycle.active
      && lifecycle === entryLifecycle
      && authorityGeneration === generationBeforeCallback;
    const coincidentReturnedSession = entry.rawOperationsAtArrival?.some((operation) => (
      entry.session === operation.returnedSession
    ));
    if (authoritative && authorityEvents.has(entry.event) && !coincidentReturnedSession) {
      if (!staleLocalClear) {
        advanceAuthority(entry.event === 'SIGNED_OUT' ? null : entry.session);
      }
      if (
        entry.event !== 'SIGNED_OUT'
        && storageGeneration !== entry.storageGenerationAtArrival
      ) {
        scheduleReconciliation();
      }
    }
    settleEntry(entry, authoritative);
    return authoritative;
  }

  async function drainBufferedEvents() {
    draining = true;
    try {
      while (eventBuffer.length > 0) {
        const entry = eventBuffer[0];
        if (entry.status === 'suppressed') {
          eventBuffer.shift();
          settleEntry(entry, false);
          continue;
        }
        if (entry.status === 'barrier') {
          eventBuffer.shift();
          settleEntry(entry, true);
          continue;
        }
        if (mayBelongToRawOperation(entry)) break;
        entry.status = 'external';
        eventBuffer.shift();
        await dispatchExternalEntry(entry);
      }
    } finally {
      draining = false;
      clearQuiescentCredentials();
    }
  }

  function requestDrain() {
    const pending = drainTail.catch(() => undefined).then(drainBufferedEvents);
    drainTail = pending.catch(() => undefined);
    return pending;
  }

  function startRawOperation(internalEvents, kind = 'auth') {
    const operation = {
      authorityGenerationAtStart: authorityGeneration,
      internalEvents,
      kind,
      lifecycle,
      signOutEntries: [],
      startSequence: eventSequence,
    };
    rawOperations.add(operation);
    return operation;
  }

  function settleRawOperation(operation, returnedSession) {
    storageGeneration = Object.freeze({});
    operation.returnedSession = returnedSession;
    let exactInternalEntry = null;
    if (returnedSession) {
      const returnedSnapshot = sessionSnapshot(returnedSession);
      exactInternalEntry = eventBuffer.find((entry) => (
        entry.status === 'pending'
        && entry.lifecycle === operation.lifecycle
        && entry.sequence > operation.startSequence
        && operation.internalEvents.has(entry.event)
        && entry.session === returnedSession
        && sameSessionSnapshot(entry.snapshot, returnedSnapshot)
      )) ?? null;
      if (exactInternalEntry) exactInternalEntry.status = 'suppressed';
    }
    rawOperations.delete(operation);
    operation.singleGeneratedSignOut = operation.signOutEntries.length === 1;
    const barrier = queueBarrier(operation.lifecycle);
    void requestDrain();
    return { barrier, exactInternalEntry };
  }

  async function waitForBarrier(barrier) {
    if (!barrier.lifecycle.active || lifecycle !== barrier.lifecycle) return false;
    return Promise.race([
      barrier.completion.promise,
      barrier.lifecycle.invalidated.promise.then(() => false),
    ]);
  }

  async function performLocalClear({ staleForApp = false } = {}) {
    const operation = startRawOperation(new Set(['SIGNED_OUT']), 'local-clear');
    operation.staleForApp = staleForApp;
    let error = null;
    try {
      unwrap(await client.auth.signOut({ scope: 'local' }));
    } catch (caught) {
      error = caught;
    }
    const { barrier } = settleRawOperation(operation, null);
    await waitForBarrier(barrier);
    return error;
  }

  function reconcileStaleVerification() {
    if (reconciliationScheduled) return reconciliationTail;
    reconciliationScheduled = true;
    const reconcile = async () => {
      await drainTail.catch(() => undefined);
      reconciliationDepth += 1;
      try {
        while (true) {
          const targetGeneration = authorityGeneration;
          const requestedCredentials = rollbackCredentials
            ? { ...rollbackCredentials }
            : null;
          if (!requestedCredentials) {
            const clearError = await performLocalClear({ staleForApp: true });
            if (clearError) throw clearError;
            if (authorityGeneration === targetGeneration) advanceAuthority(null);
            else if (rollbackCredentials) continue;
            return;
          }

          let restoreError = null;
          let restoredSession = null;
          const operation = startRawOperation(restorationEvents);
          try {
            const restored = unwrap(await client.auth.setSession(requestedCredentials));
            restoredSession = restored?.session ?? null;
            if (!sessionCredentials(restoredSession)) {
              restoreError = new Error('Auth session restoration returned no session');
            }
          } catch (error) {
            restoreError = error;
          }
          const { barrier } = settleRawOperation(operation, restoredSession);
          await waitForBarrier(barrier);

          if (authorityGeneration !== targetGeneration) continue;

          if (!restoreError) {
            const restoredCredentials = sessionCredentials(restoredSession);
            if (restoredCredentials) rollbackCredentials = { ...restoredCredentials };
            return;
          }

          const clearError = await performLocalClear();
          if (clearError) {
            if (
              authorityGeneration !== targetGeneration
              && rollbackCredentials
            ) continue;
            throw new AggregateError(
              [restoreError, clearError],
              'Auth session restoration and local cleanup failed',
            );
          }
          if (authorityGeneration === targetGeneration) advanceAuthority(null);
          else if (rollbackCredentials) continue;
          throw restoreError;
        }
      } finally {
        reconciliationDepth -= 1;
        pendingReconciliations -= 1;
        reconciliationScheduled = false;
        clearQuiescentCredentials();
        void requestDrain();
      }
    };
    pendingReconciliations += 1;
    const pending = reconciliationTail.catch(() => undefined).then(reconcile);
    reconciliationTail = pending.catch(() => undefined);
    return pending;
  }

  async function runEmailOtpVerification(email, token, operation = null) {
    if (!operation) {
      return unwrap(await client.auth.verifyOtp({ email, token, type: 'email' }));
    }

    const record = {
      authorityGenerationAtStart: authorityGeneration,
      lifecycle,
      operation,
    };
    verificationRecords.add(record);
    const rawOperation = startRawOperation(verificationEvents);

    let result = null;
    let rawError = null;
    try {
      try {
        result = unwrap(await client.auth.verifyOtp({ email, token, type: 'email' }));
      } catch (error) {
        rawError = error;
      }
      const { barrier } = settleRawOperation(rawOperation, result?.session ?? null);

      const provisionallyCurrent = record.lifecycle.active
        && lifecycle === record.lifecycle
        && operation.isCurrent()
        && authorityGeneration === record.authorityGenerationAtStart;
      if (provisionallyCurrent && result?.session) {
        advanceAuthority(result.session);
        record.provisionalAuthorityGeneration = authorityGeneration;
      }

      if (callbackDepth === 0) await waitForBarrier(barrier);
      if (rawError) throw rawError;

      const operationIsCurrent = record.lifecycle.active
        && lifecycle === record.lifecycle
        && operation.isCurrent();
      const authorityChangedAfterProvisional = record.provisionalAuthorityGeneration
        ? authorityGeneration !== record.provisionalAuthorityGeneration
        : authorityGeneration !== record.authorityGenerationAtStart;
      if (operationIsCurrent && !authorityChangedAfterProvisional && result?.session) {
        const activeReconciliation = reconciliationDepth > 0
          ? reconciliationTail
          : null;
        if (!record.provisionalAuthorityGeneration) advanceAuthority(result.session);
        if (activeReconciliation && callbackDepth === 0) {
          await activeReconciliation.catch(() => undefined);
        }
      } else if (result?.session) {
        const reconciliation = scheduleReconciliation();
        if (callbackDepth === 0) await reconciliation;
      }
      return result;
    } finally {
      verificationRecords.delete(record);
      clearQuiescentCredentials();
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
      if (!lifecycle.active) lifecycle = createLifecycle();
      authCallback = callback;
      const result = client.auth.onAuthStateChange(async (event, session) => {
        const entryLifecycle = lifecycle;
        if (
          rawOperations.size > 0
          || reconciliationDepth > 0
          || draining
          || callbackDepth > 0
          || eventBuffer.length > 0
        ) {
          queueEntry(event, session, entryLifecycle);
          void requestDrain();
          return false;
        }
        return dispatchExternalEntry(createEntry(event, session, entryLifecycle));
      });
      const subscription = result?.data?.subscription;
      return () => {
        const invalidatedLifecycle = lifecycle;
        invalidatedLifecycle.active = false;
        invalidatedLifecycle.invalidated.resolve();
        authCallback = null;
        authorityGeneration = Object.freeze({});
        rollbackCredentials = null;
        for (let index = eventBuffer.length - 1; index >= 0; index -= 1) {
          const entry = eventBuffer[index];
          if (entry.lifecycle !== invalidatedLifecycle) continue;
          eventBuffer.splice(index, 1);
          settleEntry(entry, false);
        }
        subscription?.unsubscribe();
      };
    },

    async signOut() {
      const operation = startRawOperation(new Set(['SIGNED_OUT']), 'sign-out');
      let result;
      let error = null;
      try {
        result = unwrap(await client.auth.signOut());
      } catch (caught) {
        error = caught;
      }
      const { barrier } = settleRawOperation(operation, null);
      if (callbackDepth === 0) await waitForBarrier(barrier);
      advanceAuthority(null);
      clearQuiescentCredentials();
      if (error) throw error;
      return result;
    },
  };
}
