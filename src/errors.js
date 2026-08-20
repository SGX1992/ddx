const UI_ERRORS = Object.freeze({
  CONFIG_MISSING: {
    title: 'Configuration needed',
    message: 'This app is not configured yet. Ask the event team for help.',
    retryable: false,
  },
  OTP_INVALID: {
    title: 'Code not recognized',
    message: 'Check the six-digit code and try again.',
    retryable: true,
  },
  OTP_EXPIRED: {
    title: 'Code expired',
    message: 'Request a new sign-in code and try again.',
    retryable: true,
  },
  OTP_RATE_LIMITED: {
    title: 'Sign-in email limit reached',
    message: 'Use the newest sign-in email already sent to you, or try again later.',
    retryable: true,
  },
  SESSION_EXPIRED: {
    title: 'Session expired',
    message: 'Sign in again to continue.',
    retryable: false,
  },
  NETWORK: {
    title: 'Connection interrupted',
    message: 'Check your connection and try again.',
    retryable: true,
  },
  CAMERA_DENIED: {
    title: 'Camera access needed',
    message: 'Allow camera access in your browser settings, then try again.',
    retryable: false,
  },
  FORBIDDEN: {
    title: 'Action not allowed',
    message: 'You do not have access to complete this action.',
    retryable: false,
  },
  UNKNOWN: {
    title: 'Something went wrong',
    message: 'Try again. If the problem continues, ask the event team for help.',
    retryable: false,
  },
});

function classify(error) {
  const code = String(error?.code ?? '').toLowerCase();
  const name = String(error?.name ?? '').toLowerCase();
  const message = String(error?.message ?? '').toLowerCase();
  const status = Number(
    error?.status ?? error?.statusCode ?? error?.context?.status,
  );

  if (code === 'config_missing' || /configuration is missing|publishable key/.test(message)) {
    return 'CONFIG_MISSING';
  }
  if (code === 'otp_invalid' || code === 'invalid_otp' || /invalid otp|otp is invalid/.test(message)) {
    return 'OTP_INVALID';
  }
  if (code === 'otp_expired' || /otp expired|code (?:has )?expired/.test(message)) {
    return 'OTP_EXPIRED';
  }
  if (code === 'over_email_send_rate_limit'
    || status === 429
    || /email rate limit|too many (?:email|otp|sign-in code)/.test(message)) {
    return 'OTP_RATE_LIMITED';
  }
  if (['session_expired', 'session_not_found', 'refresh_token_not_found', 'invalid_refresh_token', 'jwt_expired', 'bad_jwt'].includes(code)
    || status === 401
    || /session expired|refresh token|jwt (?:has )?expired/.test(message)) {
    return 'SESSION_EXPIRED';
  }
  if (code === 'camera_denied' || name === 'notallowederror' || /camera permission|denied the camera/.test(message)) {
    return 'CAMERA_DENIED';
  }
  if (code === '42501' || status === 403 || /row-level security|permission denied/.test(message)) {
    return 'FORBIDDEN';
  }
  if (['authretryablefetcherror', 'functionsfetcherror', 'functionsrelayerror'].includes(name)
    || (name === 'typeerror' && /fetch|network/.test(message))
    || ['fetch_error', 'network_error', 'econnreset', 'enotfound'].includes(code)
    || /failed to fetch|network request|failed to send a request/.test(message)
    || status === 0
    || status >= 500) {
    return 'NETWORK';
  }
  return 'UNKNOWN';
}

export function toUiError(error) {
  const code = classify(error);
  return { code, ...UI_ERRORS[code] };
}
