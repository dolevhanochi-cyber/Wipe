const SUPABASE = 'https://*.supabase.co';
const WSS = 'wss://*.supabase.co';
const TURNSTILE = 'https://challenges.cloudflare.com';

export function contentSecurityPolicy() {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${TURNSTILE}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${SUPABASE}`,
    "font-src 'self' data:",
    `connect-src 'self' ${SUPABASE} ${WSS} ${TURNSTILE}`,
    `frame-src ${TURNSTILE}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

export const SECURITY_HEADERS = {
  'Content-Security-Policy': contentSecurityPolicy(),
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
};

export function redirectHttps(request) {
  const url = new URL(request.url);
  if (url.protocol !== 'http:') return null;
  url.protocol = 'https:';
  return Response.redirect(url.toString(), 301);
}

export function applySecurityHeaders(response) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request, env) {
    const redirected = redirectHttps(request);
    if (redirected) return applySecurityHeaders(redirected);
    if (!env.ASSETS) {
      return applySecurityHeaders(new Response('Wipe', { status: 200 }));
    }
    const asset = await env.ASSETS.fetch(request);
    return applySecurityHeaders(asset);
  },
};
