import { getServerSupabase, isSupabaseConfigured } from './supabase';

export interface UserProfile {
  walletAddress: string;
  displayName: string;
  avatarUrl?: string;
  riskTolerance: 'conservative' | 'balanced' | 'aggressive';
  maxSlippagePct: number;
  maxOrderSizeUsd: number;
  watchlist: string[];
  email?: string;
  telegramHandle?: string;
  notifications: {
    pegDeviation: boolean;
    secFilings: boolean;
    riskDeterioration: boolean;
  };
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_PROFILE: Omit<UserProfile, 'walletAddress'> = {
  displayName: 'Solana Trader',
  riskTolerance: 'balanced',
  maxSlippagePct: 0.5,
  maxOrderSizeUsd: 5000,
  watchlist: ['NVDAx', 'TSLAx', 'AAPLx', 'MSFTx'],
  notifications: {
    pegDeviation: true,
    secFilings: true,
    riskDeterioration: true,
  },
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

function dbRiskToUi(val: string | null | undefined): UserProfile['riskTolerance'] {
  if (val === 'conservative' || val === 'aggressive') return val;
  return 'balanced';
}

function uiRiskToDb(val: UserProfile['riskTolerance']): 'conservative' | 'moderate' | 'aggressive' {
  if (val === 'conservative' || val === 'aggressive') return val;
  return 'moderate';
}

/**
 * Load profile for a given wallet address.
 * Browser calls go exclusively through Next.js `/api/profile`; server calls query Supabase directly.
 */
export async function getUserProfile(walletAddress: string): Promise<UserProfile> {
  const addr = walletAddress || 'guest';

  // Browser path: call backend API route (never direct browser -> Supabase)
  if (typeof window !== 'undefined') {
    try {
      const res = await fetch(`/api/profile?wallet=${encodeURIComponent(addr)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.profile) {
          try {
            localStorage.setItem(`mitigator_profile_${addr}`, JSON.stringify(json.profile));
          } catch {}
          return json.profile;
        }
      }
    } catch {
      // Fallback to browser cache if backend temporarily unreachable
    }
    try {
      const stored = localStorage.getItem(`mitigator_profile_${addr}`);
      if (stored) return JSON.parse(stored);
    } catch {}
    return {
      walletAddress: addr,
      ...DEFAULT_PROFILE,
      displayName: addr === 'guest' ? 'Solana Trader' : `${addr.slice(0, 4)}...${addr.slice(-4)}`,
    };
  }

  // Server path: query Supabase PostgreSQL
  if (isSupabaseConfigured()) {
    const supabase = getServerSupabase();
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('user_profiles')
          .select('*')
          .eq('wallet_address', addr)
          .maybeSingle();

        if (data && !error) {
          return {
            walletAddress: data.wallet_address,
            displayName: data.display_name || DEFAULT_PROFILE.displayName,
            avatarUrl: data.avatar_url ?? undefined,
            riskTolerance: dbRiskToUi(data.risk_tolerance),
            maxSlippagePct: Number(data.max_slippage_pct ?? DEFAULT_PROFILE.maxSlippagePct),
            maxOrderSizeUsd: Number(data.max_order_size_usd ?? DEFAULT_PROFILE.maxOrderSizeUsd),
            watchlist: Array.isArray(data.watchlist) ? data.watchlist : DEFAULT_PROFILE.watchlist,
            email: data.email ?? undefined,
            telegramHandle: data.telegram_handle ?? undefined,
            notifications: data.notifications || DEFAULT_PROFILE.notifications,
            createdAt: data.created_at || new Date().toISOString(),
            updatedAt: data.updated_at || new Date().toISOString(),
          };
        }
      } catch (err) {
        console.warn('[Profile] Supabase query error:', err);
      }
    }
  }

  return {
    walletAddress: addr,
    ...DEFAULT_PROFILE,
    displayName: addr === 'guest' ? 'Solana Trader' : `${addr.slice(0, 4)}...${addr.slice(-4)}`,
  };
}

/**
 * Save / Update user profile strictly via backend API -> Supabase PostgreSQL
 */
export async function saveUserProfile(profile: UserProfile): Promise<boolean> {
  if (!profile.walletAddress) return false;
  profile.updatedAt = new Date().toISOString();

  // Browser path: POST to `/api/profile`
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(`mitigator_profile_${profile.walletAddress}`, JSON.stringify(profile));
    } catch {}
    try {
      const res = await fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profile),
      });
      return res.ok;
    } catch (err) {
      console.warn('[Profile] API save error:', err);
      return false;
    }
  }

  // Server path: write directly to Supabase PostgreSQL
  if (isSupabaseConfigured()) {
    const supabase = getServerSupabase();
    if (supabase) {
      const { error } = await supabase.from('user_profiles').upsert(
        {
          wallet_address: profile.walletAddress,
          display_name: profile.displayName,
          avatar_url: profile.avatarUrl ?? null,
          risk_tolerance: uiRiskToDb(profile.riskTolerance),
          max_slippage_pct: profile.maxSlippagePct,
          max_order_size_usd: profile.maxOrderSizeUsd,
          watchlist: profile.watchlist,
          email: profile.email ?? null,
          telegram_handle: profile.telegramHandle ?? null,
          notifications: profile.notifications,
          updated_at: profile.updatedAt,
        },
        { onConflict: 'wallet_address' }
      );
      if (error) {
        console.warn('[Profile] Supabase upsert error:', error.message);
        return false;
      }
      return true;
    }
  }

  return false;
}
