import { createClient, SupabaseClient } from '@supabase/supabase-js';

let serverClient: SupabaseClient | null = null;
let serverAdminClient: SupabaseClient | null = null;

function resolveSupabaseUrl(): string | undefined {
  return process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
}

function resolveSupabaseAnonKey(): string | undefined {
  return process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
}

/**
 * Backend-only Supabase client (returns null if mistakenly invoked in browser bundles).
 */
export function getSupabase(): SupabaseClient | null {
  if (typeof window !== 'undefined') return null;
  if (serverClient) return serverClient;
  const supabaseUrl = resolveSupabaseUrl();
  const supabaseAnonKey = resolveSupabaseAnonKey();
  if (supabaseUrl && supabaseAnonKey) {
    try {
      serverClient = createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      return serverClient;
    } catch (e) {
      console.warn('[Supabase] Failed to initialize server client:', e);
      return null;
    }
  }
  return null;
}

/**
 * Server-side Supabase client (uses SUPABASE_SERVICE_ROLE_KEY if configured, else anon key).
 * Never runs in browser bundles or exposes keys to the frontend.
 */
export function getServerSupabase(): SupabaseClient | null {
  if (typeof window !== 'undefined') return null;
  if (serverAdminClient) return serverAdminClient;
  const supabaseUrl = resolveSupabaseUrl();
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
  if (typeof window !== 'undefined') return false;
  return Boolean(resolveSupabaseUrl() && (process.env.SUPABASE_SERVICE_ROLE_KEY || resolveSupabaseAnonKey()));
};
