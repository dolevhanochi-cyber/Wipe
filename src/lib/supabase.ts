import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { getSupabaseConfigStatus, resolveSupabaseUrl } from '@/lib/env';
import { fetchWithTimeout } from '@/lib/fetch-timeout';

const memory = new Map<string, string>();

const webStorage = {
  getItem: (key: string) => {
    if (typeof window === 'undefined') return Promise.resolve(memory.get(key) ?? null);
    try {
      return Promise.resolve(window.localStorage.getItem(key));
    } catch {
      return Promise.resolve(memory.get(key) ?? null);
    }
  },
  setItem: (key: string, value: string) => {
    if (typeof window === 'undefined') {
      memory.set(key, value);
      return Promise.resolve();
    }
    try {
      window.localStorage.setItem(key, value);
    } catch {
      memory.set(key, value);
    }
    return Promise.resolve();
  },
  removeItem: (key: string) => {
    if (typeof window === 'undefined') {
      memory.delete(key);
      return Promise.resolve();
    }
    try {
      window.localStorage.removeItem(key);
    } catch {
      memory.delete(key);
    }
    return Promise.resolve();
  },
};

let client: SupabaseClient | null = null;

/**
 * Returns the browser/native Supabase client, or null when the public
 * anon key is missing or is a service_role key. The service role key
 * must never be shipped in this app.
 */
export function getSupabase(): SupabaseClient | null {
  if (getSupabaseConfigStatus() !== 'ready') return null;
  if (client) return client;

  const url = resolveSupabaseUrl();
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';
  client = createClient(url, key, {
    global: { fetch: fetchWithTimeout },
    auth: {
      storage: Platform.OS === 'web' ? webStorage : AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: Platform.OS === 'web',
    },
  });
  return client;
}
