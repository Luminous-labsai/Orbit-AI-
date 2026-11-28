import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { SupabasePublicConfig } from '../server/supabaseStore';

let cachedBrowserClient: SupabaseClient | null = null;
let cachedConfigKey = '';

export async function fetchSupabasePublicConfig(): Promise<SupabasePublicConfig> {
  const res = await fetch('/api/supabase/public-config');
  if (!res.ok) {
    return { configured: false, authEnabled: false, url: null, anonKey: null };
  }
  return (await res.json()) as SupabasePublicConfig;
}

export async function getBrowserSupabaseClient(): Promise<SupabaseClient | null> {
  const config = await fetchSupabasePublicConfig();
  if (!config.configured || !config.url || !config.anonKey) {
    return null;
  }
  const key = `${config.url}|${config.anonKey}`;
  if (!cachedBrowserClient || cachedConfigKey !== key) {
    cachedBrowserClient = createClient(config.url, config.anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    cachedConfigKey = key;
  }
  return cachedBrowserClient;
}
