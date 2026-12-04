export const SUPABASE_PROJECT_REF = 'zzrmqcyciiucdwgyehfn';
export const SUPABASE_URL_DEFAULT = `https://${SUPABASE_PROJECT_REF}.supabase.co`;

export type SupabaseConfigStatus = 'ready' | 'missing' | 'service_role';

export function resolveSupabaseUrl(url?: string | null): string {
  const value = arguments.length === 0 ? process.env.EXPO_PUBLIC_SUPABASE_URL : url;
  const trimmed = value?.trim();
  if (!trimmed || /your-project/i.test(trimmed)) return SUPABASE_URL_DEFAULT;
  return trimmed;
}

export function getSupabaseConfigStatus(
  url?: string | null,
  key?: string | null,
): SupabaseConfigStatus {
  const urlValue = arguments.length === 0 ? process.env.EXPO_PUBLIC_SUPABASE_URL : url;
  const keyValue = arguments.length < 2 ? process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY : key;
  const trimmedKey = keyValue?.trim() ?? '';
  if (isSecretKey(trimmedKey)) return 'service_role';
  const resolved = resolveSupabaseUrl(urlValue);
  if (!isUsableUrl(resolved) || !isUsableKey(trimmedKey)) return 'missing';
  return 'ready';
}

export function isSupabaseConfigured(url?: string | null, key?: string | null): boolean {
  if (arguments.length === 0) return getSupabaseConfigStatus() === 'ready';
  if (arguments.length === 1) return getSupabaseConfigStatus(url) === 'ready';
  return getSupabaseConfigStatus(url, key) === 'ready';
}

export function configMessage(status: SupabaseConfigStatus): string {
  if (status === 'service_role') {
    return 'המפתח שהוגדר הוא מפתח סודי של השרת. אסור לשים אותו באפליקציה או בגיט. השתמשו רק במפתח הציבורי.';
  }
  return 'החיבור לשרת עדיין לא מוגדר. חסר מפתח Supabase ציבורי (EXPO_PUBLIC_SUPABASE_ANON_KEY). מוסיפים אותו לקובץ .env המקומי או למשתני הסביבה של Cloudflare Pages. בלי המפתח אי אפשר להירשם או להיכנס.';
}

function isUsableUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isUsableKey(key: string): boolean {
  if (key.length < 20) return false;
  if (/your-anon|placeholder|changeme|xxxx+/i.test(key)) return false;
  return true;
}

function isSecretKey(key: string): boolean {
  if (/^sb_secret_/i.test(key)) return true;
  if (/service_role/i.test(key) && !key.startsWith('eyJ')) return true;
  const payload = decodeJwtPayload(key);
  return payload?.role === 'service_role';
}

function decodeJwtPayload(key: string): { role?: string } | null {
  const parts = key.split('.');
  if (parts.length < 2) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    if (typeof globalThis.atob !== 'function') return null;
    return JSON.parse(globalThis.atob(padded)) as { role?: string };
  } catch {
    return null;
  }
}
