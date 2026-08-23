const DEFAULT_ALLOWED_ORIGINS =
  'https://ddx.global,https://ddx-connect-preview.vercel.app,http://localhost:4173,http://127.0.0.1:4173';

export function corsHeadersFor(request: Request): Headers {
  const configuredOrigins = Deno.env.get('DDX_ALLOWED_ORIGINS') ??
    DEFAULT_ALLOWED_ORIGINS;
  const allowedOrigins = new Set(
    configuredOrigins
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
  const origin = request.headers.get('Origin');
  const headers = new Headers({
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  });

  if (origin && allowedOrigins.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
  }

  return headers;
}
