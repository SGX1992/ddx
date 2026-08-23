import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const functionUrl = new URL('../supabase/functions/connect-qr/index.ts', import.meta.url);
const corsUrl = new URL('../supabase/functions/_shared/cors.ts', import.meta.url);
const denoConfigUrl = new URL('../supabase/functions/connect-qr/deno.json', import.meta.url);
const denoLockUrl = new URL('../supabase/functions/connect-qr/deno.lock', import.meta.url);
const supabaseConfigUrl = new URL('../supabase/config.toml', import.meta.url);

test('protects the QR connection endpoint with verified auth and strict parsing', () => {
  const source = readFileSync(functionUrl, 'utf8');

  assert.match(source, /auth\.getUser\(token\)/);
  assert.match(source, /ddx:\/\/connect\/v1\//);
  assert.ok(source.includes(
    'const PAYLOAD_PATTERN = /^ddx:\\/\\/connect\\/v1\\/[A-Za-z0-9_-]{32,128}$/;',
  ));
  assert.match(source, /connect_badge_service/);
  assert.match(source, /Access-Control-Allow-Origin/);
  assert.match(source, /req\.method === 'OPTIONS'/);
  assert.match(source, /req\.method !== 'POST'/);
  assert.match(source, /,\s*400,\s*corsHeaders\)/);
  assert.match(source, /,\s*401,\s*corsHeaders\)/);
  assert.match(source, /405,\s*corsHeaders,/);
  assert.match(source, /,\s*500,\s*corsHeaders\)/);
  assert.doesNotMatch(source, /console\.log\([^)]*(token|payload|email)/i);
  assert.doesNotMatch(source, /error\.(message|stack)/);

  const authCheck = source.indexOf('auth.getUser(token)');
  const privilegedClient = source.indexOf('SUPABASE_SERVICE_ROLE_KEY');
  assert.ok(authCheck >= 0 && privilegedClient > authCheck,
    'the service-role client must be created only after authentication succeeds');
});

test('echoes only exact allow-listed origins', () => {
  const source = readFileSync(corsUrl, 'utf8');

  assert.match(source, /DDX_ALLOWED_ORIGINS/);
  assert.match(source, /https:\/\/ddx\.global/);
  assert.match(source, /http:\/\/localhost:4173,http:\/\/127\.0\.0\.1:4173/);
  assert.match(source, /Access-Control-Allow-Origin/);
  assert.match(source, /allowedOrigins\.has\(origin\)/);
  assert.doesNotMatch(source, /Access-Control-Allow-Origin['"]?\s*[:,]\s*['"]\*['"]/);
});

test('pins the Edge Function dependency to the reviewed Supabase client version', () => {
  const denoConfig = JSON.parse(readFileSync(denoConfigUrl, 'utf8'));
  const denoLock = JSON.parse(readFileSync(denoLockUrl, 'utf8'));

  assert.deepEqual(denoConfig.imports, {
    '@supabase/supabase-js': 'npm:@supabase/supabase-js@2.112.3',
  });
  assert.equal(denoLock.version, '4');
  assert.equal(
    denoLock.specifiers['npm:@supabase/supabase-js@2.112.3'],
    '2.112.3',
  );
});

test('declares platform JWT verification for connect-qr', () => {
  const config = readFileSync(supabaseConfigUrl, 'utf8');
  const section = config.match(
    /\[functions\.connect-qr\]([\s\S]*?)(?=\n\[|$)/,
  );

  assert.ok(section, 'missing [functions.connect-qr] configuration');
  assert.match(section[1], /verify_jwt\s*=\s*true/);
  assert.doesNotMatch(section[1], /verify_jwt\s*=\s*false/);
});
