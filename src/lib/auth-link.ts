export type AuthCallbackError = {
  error: string;
  code: string | null;
  description: string | null;
};

export const expiredResetLinkMessage = 'הקישור פג תוקף או כבר נוצל. בקשו קישור חדש.';
export const genericResetLinkMessage = 'הקישור אינו תקין. בקשו קישור חדש.';

function readParams(value: string): Record<string, string> {
  const raw = value.startsWith('#') || value.startsWith('?') ? value.slice(1) : value;
  if (!raw || !raw.includes('=')) return {};
  const params = new URLSearchParams(raw);
  const out: Record<string, string> = {};
  params.forEach((item, key) => {
    out[key] = item;
  });
  return out;
}

/** Reads Supabase auth errors from the URL hash and the query string. Hash wins. */
export function parseAuthCallbackError(hash: string, search: string): AuthCallbackError | null {
  const params = { ...readParams(search), ...readParams(hash) };
  const error = params.error?.trim();
  if (!error) return null;
  return {
    error,
    code: params.error_code?.trim() || null,
    description: params.error_description?.trim() || null,
  };
}

export function authCallbackErrorMessage(error: AuthCallbackError): string {
  const code = (error.code ?? '').toLowerCase();
  const description = (error.description ?? '').toLowerCase();
  if (
    code === 'otp_expired' ||
    code === 'flow_state_expired' ||
    description.includes('expired') ||
    description.includes('already used') ||
    description.includes('already been used')
  ) {
    return expiredResetLinkMessage;
  }
  return genericResetLinkMessage;
}

function authErrorSurface(pathname: string): boolean {
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  return (
    path === '/' || path === '/login' || path === '/welcome' || path.includes('reset-password')
  );
}

export function resetLinkMessage(hash: string, search: string, pathname: string): string | null {
  if (!authErrorSurface(pathname)) return null;
  const parsed = parseAuthCallbackError(hash, search);
  if (!parsed) return null;
  return authCallbackErrorMessage(parsed);
}
