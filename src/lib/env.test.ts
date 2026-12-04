import {
  SUPABASE_URL_DEFAULT,
  getSupabaseConfigStatus,
  isSupabaseConfigured,
  resolveSupabaseUrl,
} from './env';

const anonLike =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.signature-is-not-checked';

function jwt(payload: object): string {
  const encode = (value: object) => {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    let binary = '';
    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });
    return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
  };
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(payload)}.sig`;
}

describe('supabase config', () => {
  test('uses the public project URL when the env value is missing or a placeholder', () => {
    expect(resolveSupabaseUrl(undefined)).toBe(SUPABASE_URL_DEFAULT);
    expect(resolveSupabaseUrl('')).toBe(SUPABASE_URL_DEFAULT);
    expect(resolveSupabaseUrl('https://your-project-ref.supabase.co')).toBe(SUPABASE_URL_DEFAULT);
    expect(resolveSupabaseUrl('http://127.0.0.1:54321')).toBe('http://127.0.0.1:54321');
  });

  test('stays unconfigured until a real anon key is present', () => {
    expect(isSupabaseConfigured(SUPABASE_URL_DEFAULT, undefined)).toBe(false);
    expect(isSupabaseConfigured(SUPABASE_URL_DEFAULT, 'your-anon-key')).toBe(false);
    expect(isSupabaseConfigured(SUPABASE_URL_DEFAULT, 'placeholder-key-value')).toBe(false);
    expect(getSupabaseConfigStatus(SUPABASE_URL_DEFAULT, anonLike)).toBe('ready');
  });

  test('refuses a service_role key and the newer sb_secret key', () => {
    const serviceRole = jwt({ role: 'service_role', ref: 'zzrmqcyciiucdwgyehfn' });
    expect(getSupabaseConfigStatus(SUPABASE_URL_DEFAULT, serviceRole)).toBe('service_role');
    expect(isSupabaseConfigured(SUPABASE_URL_DEFAULT, serviceRole)).toBe(false);
    expect(
      getSupabaseConfigStatus(SUPABASE_URL_DEFAULT, 'sb_secret_abcdefghijklmnopqrstuvwxyz'),
    ).toBe('service_role');
    expect(getSupabaseConfigStatus(SUPABASE_URL_DEFAULT, jwt({ role: 'anon' }))).toBe('ready');
    expect(
      getSupabaseConfigStatus(SUPABASE_URL_DEFAULT, 'sb_publishable_abcdefghijklmnopqrstuvwxyz'),
    ).toBe('ready');
  });

  test('rejects a URL that is not http(s)', () => {
    expect(getSupabaseConfigStatus('not a url', anonLike)).toBe('missing');
  });

  test('does not read an exported shell key when the argument is explicit', () => {
    const previous = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = anonLike;
    try {
      expect(getSupabaseConfigStatus(SUPABASE_URL_DEFAULT, undefined)).toBe('missing');
      expect(getSupabaseConfigStatus(SUPABASE_URL_DEFAULT, '')).toBe('missing');
      expect(isSupabaseConfigured(SUPABASE_URL_DEFAULT, undefined)).toBe(false);
      expect(getSupabaseConfigStatus()).toBe('ready');
    } finally {
      if (previous === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = previous;
    }
  });
});
