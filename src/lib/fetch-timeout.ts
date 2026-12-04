export const SUPABASE_FETCH_TIMEOUT_MS = 15000;
export const SUPABASE_STORAGE_TIMEOUT_MS = 60000;

export function timeoutForRequest(input: RequestInfo | URL): number {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return url.includes('/storage/') ? SUPABASE_STORAGE_TIMEOUT_MS : SUPABASE_FETCH_TIMEOUT_MS;
}

/**
 * A request that never answers used to leave the sign-up spinner up forever.
 * Auth and data calls abort after 15 seconds. Storage uploads get 60.
 */
export function fetchWithTimeout(
  input: RequestInfo | URL,
  init?: RequestInit,
  timeoutMs = timeoutForRequest(input),
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const parent = init?.signal;
  if (parent) {
    if (parent.aborted) controller.abort();
    else parent.addEventListener('abort', () => controller.abort(), { once: true });
  }

  return fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}
