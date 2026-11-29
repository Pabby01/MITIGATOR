import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let client: SupabaseClient | null = null;
let serverAdminClient: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (client) return client;
  if (supabaseUrl && supabaseAnonKey) {
    try {
      client = createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false },
      });
      return client;
    } catch (e) {
      console.warn('[Supabase] Failed to initialize client:', e);
      return null;
    }
  }
  return null;
}

/**
 * Server-side Supabase client (uses service role key if configured, otherwise anon key).
 * Never exposes service role key to client bundles.
 */
export function getServerSupabase(): SupabaseClient | null {
  if (typeof window !== 'undefined') return getSupabase();
  if (serverAdminClient) return serverAdminClient;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (supabaseUrl && serviceKey) {
    try {
      serverAdminClient = createClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      return serverAdminClient;
    } catch (e) {
      console.warn('[Supabase] Failed to initialize server admin client:', e);
    }
  }
  return getSupabase();
}

export const isSupabaseConfigured = (): boolean => {
  return !!(supabaseUrl && supabaseAnonKey);
};
