import { Platform } from 'react-native';

/** Public site key only. The secret stays in Supabase Auth and is never committed. */
export function turnstileSiteKey(): string | null {
  const key = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? '';
  return key.length > 0 ? key : null;
}

export function turnstileEnabled(): boolean {
  return Platform.OS === 'web' && turnstileSiteKey() !== null;
}
