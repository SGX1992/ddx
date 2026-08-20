import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
} from '@supabase/supabase-js';
import { toUiError } from '../src/errors.js';

const cases = [
  [Object.assign(new Error('Supabase configuration is missing'), { code: 'CONFIG_MISSING' }), 'CONFIG_MISSING', false],
  [Object.assign(new Error('The OTP is invalid: 998877'), { code: 'otp_invalid' }), 'OTP_INVALID', true],
  [Object.assign(new Error('The OTP expired: 998877'), { code: 'otp_expired' }), 'OTP_EXPIRED', true],
  [Object.assign(new Error('email rate limit exceeded'), {
    name: 'AuthApiError',
    code: 'over_email_send_rate_limit',
    status: 429,
  }), 'OTP_RATE_LIMITED', true],
  [Object.assign(new Error('refresh token expired'), { code: 'refresh_token_not_found' }), 'SESSION_EXPIRED', false],
  [Object.assign(new Error('JWT no longer valid'), { code: 'bad_jwt', status: 401 }), 'SESSION_EXPIRED', false],
  [new TypeError('Failed to fetch https://private.invalid?token=secret'), 'NETWORK', true],
  [Object.assign(new Error('Service temporarily unavailable'), { name: 'AuthRetryableFetchError', status: 503 }), 'NETWORK', true],
  [Object.assign(new Error('Failed to send a request to the Edge Function'), { name: 'FunctionsFetchError' }), 'NETWORK', true],
  [Object.assign(new Error('User denied the camera'), { name: 'NotAllowedError' }), 'CAMERA_DENIED', false],
  [Object.assign(new Error('new row violates row-level security policy'), { code: '42501', status: 403 }), 'FORBIDDEN', false],
  [new Error('unexpected secret token abc123'), 'UNKNOWN', false],
];

const pinnedFunctionCases = [
  [new FunctionsHttpError(new Response('private expired-session body', { status: 401 })), 'SESSION_EXPIRED', false],
  [new FunctionsHttpError(new Response('private forbidden body', { status: 403 })), 'FORBIDDEN', false],
  [new FunctionsHttpError(new Response('private server body', { status: 503 })), 'NETWORK', true],
  [new FunctionsRelayError({ status: 502, privateRequestId: 'do-not-render' }), 'NETWORK', true],
  [new FunctionsFetchError(new TypeError('private network target')), 'NETWORK', true],
];

test('maps operational failures to stable safe UI errors', () => {
  for (const [input, code, retryable] of cases) {
    const result = toUiError(input);
    assert.equal(result.code, code);
    assert.equal(result.retryable, retryable);
    assert.equal(typeof result.title, 'string');
    assert.equal(typeof result.message, 'string');
    assert.ok(result.title.length > 0 && result.message.length > 0);
    assert.doesNotMatch(`${result.title} ${result.message}`, /998877|private\.invalid|secret|abc123/i);
    assert.deepEqual(Object.keys(result).sort(), ['code', 'message', 'retryable', 'title']);
  }
});

test('maps pinned Supabase Function error context without reading private response bodies', () => {
  for (const [input, code, retryable] of pinnedFunctionCases) {
    const result = toUiError(input);
    assert.equal(result.code, code);
    assert.equal(result.retryable, retryable);
    assert.doesNotMatch(`${result.title} ${result.message}`, /private|requestid|network target/i);
  }
});

test('accepts safe adapter error codes without exposing attached details', () => {
  assert.deepEqual(toUiError({ code: 'CAMERA_DENIED', payload: 'private QR token' }), {
    code: 'CAMERA_DENIED',
    title: 'Camera access needed',
    message: 'Allow camera access in your browser settings, then try again.',
    retryable: false,
  });
});
