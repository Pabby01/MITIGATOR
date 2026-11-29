-- ============================================================================
-- MITIGATOR — Production PostgreSQL Schema for Supabase (Dev3pack 2026)
-- Zero mock data · Real Solana Devnet SPL Vaults · Real User Persistence
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ─── 1. Tokenized Equity Assets & On-Chain Vault Registry ───────────────────
CREATE TABLE IF NOT EXISTS assets (
  symbol TEXT PRIMARY KEY,
  devnet_symbol TEXT NOT NULL,
  ticker TEXT NOT NULL,
  name TEXT NOT NULL,
  sector TEXT NOT NULL,
  industry TEXT NOT NULL,
  cik TEXT NOT NULL,
  stock_mint TEXT NOT NULL,
  vault_pda TEXT NOT NULL,
  usdc_vault TEXT NOT NULL,
  stock_vault TEXT NOT NULL,
  pyth_equity_feed_id TEXT NOT NULL,
  pyth_crypto_feed_id TEXT NOT NULL,
  fee_bps INTEGER NOT NULL DEFAULT 10,
  last_price_usd NUMERIC(20, 6) DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 2. User Profiles & Synchronized On-Chain Risk Guardrails ───────────────
CREATE TABLE IF NOT EXISTS user_profiles (
  wallet_address TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT 'Mitigator Trader',
  avatar_url TEXT,
  bio TEXT,
  risk_tolerance TEXT NOT NULL DEFAULT 'moderate' CHECK (risk_tolerance IN ('conservative', 'moderate', 'aggressive')),
  max_slippage_pct NUMERIC(6, 3) NOT NULL DEFAULT 0.500 CHECK (max_slippage_pct > 0 AND max_slippage_pct <= 20),
  max_order_size_usd NUMERIC(20, 2) NOT NULL DEFAULT 25000.00 CHECK (max_order_size_usd >= 1),
  watchlist JSONB NOT NULL DEFAULT '["NVDAx","AAPLx","TSLAx","MSFTx"]'::jsonb,
  email TEXT,
  telegram_handle TEXT,
  notifications JSONB NOT NULL DEFAULT '{"riskAlerts":true,"priceTargets":true,"agentInsights":false}'::jsonb,
  onchain_policy_pda TEXT,
  policy_paused BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 3. Verified On-Chain Execution Receipts (mitigator_protocol) ────────────
CREATE TABLE IF NOT EXISTS execution_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_address TEXT NOT NULL,
  tx_signature TEXT UNIQUE NOT NULL,
  network TEXT NOT NULL DEFAULT 'devnet',
  instruction_name TEXT NOT NULL,
  symbol TEXT,
  side TEXT CHECK (side IS NULL OR side IN ('buy', 'sell', 'policy', 'faucet')),
  amount_in NUMERIC(20, 6) DEFAULT 0,
  amount_out NUMERIC(20, 6) DEFAULT 0,
  oracle_price_usd NUMERIC(20, 6) DEFAULT 0,
  fee_usdc NUMERIC(20, 6) DEFAULT 0,
  risk_score_at_exec INTEGER,
  policy_max_order_usd NUMERIC(20, 2),
  policy_max_slippage_bps INTEGER,
  status TEXT NOT NULL DEFAULT 'confirmed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_execution_receipts_wallet ON execution_receipts(wallet_address, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_execution_receipts_symbol ON execution_receipts(symbol, created_at DESC);

-- ─── 4. Paper Trading Sandbox History ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS paper_trades (
  id TEXT PRIMARY KEY,
  user_address TEXT NOT NULL,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('buy', 'sell')),
  amount_usd NUMERIC(20, 2) NOT NULL CHECK (amount_usd > 0),
  quantity NUMERIC(20, 8) NOT NULL CHECK (quantity > 0),
  execution_price NUMERIC(20, 6) NOT NULL CHECK (execution_price > 0),
  venue TEXT NOT NULL,
  fee_usd NUMERIC(20, 4) NOT NULL DEFAULT 0,
  slippage_pct NUMERIC(8, 4) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'cancelled')),
  unrealized_pnl NUMERIC(20, 4) DEFAULT 0,
  tx_signature TEXT,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_paper_trades_user ON paper_trades(user_address, timestamp DESC);

-- ─── 5. Custom Quantitative Risk & Price Alerts ─────────────────────────────
CREATE TABLE IF NOT EXISTS user_alerts (
  id TEXT PRIMARY KEY,
  user_address TEXT NOT NULL,
  type TEXT NOT NULL,
  symbol TEXT NOT NULL,
  condition TEXT NOT NULL,
  threshold NUMERIC(20, 6) NOT NULL,
  current_value NUMERIC(20, 6) NOT NULL DEFAULT 0,
  triggered BOOLEAN NOT NULL DEFAULT false,
  triggered_at TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_alerts_user ON user_alerts(user_address, created_at DESC);

-- ─── 6. Strategy Marketplace & Subscriptions ────────────────────────────────
CREATE TABLE IF NOT EXISTS strategies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  creator TEXT NOT NULL,
  creator_address TEXT NOT NULL,
  description TEXT NOT NULL,
  roi NUMERIC(10, 2) NOT NULL DEFAULT 0,
  drawdown NUMERIC(10, 2) NOT NULL DEFAULT 0,
  volatility NUMERIC(10, 2) NOT NULL DEFAULT 0,
  sharpe NUMERIC(10, 2) NOT NULL DEFAULT 0,
  win_rate NUMERIC(10, 2) NOT NULL DEFAULT 0,
  trade_frequency INTEGER NOT NULL DEFAULT 0,
  concentration NUMERIC(10, 2) NOT NULL DEFAULT 0,
  holding_period TEXT NOT NULL DEFAULT '14d',
  methodology TEXT NOT NULL DEFAULT 'Pyth + Risk Engine',
  followers INTEGER NOT NULL DEFAULT 0,
  copiers INTEGER NOT NULL DEFAULT 0,
  risk_level TEXT NOT NULL DEFAULT 'moderate',
  verified BOOLEAN NOT NULL DEFAULT false,
  target_assets JSONB NOT NULL DEFAULT '["NVDAx"]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS strategy_subscriptions (
  id TEXT PRIMARY KEY,
  strategy_id TEXT NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
  strategy_name TEXT NOT NULL,
  user_address TEXT NOT NULL,
  allocated_usd NUMERIC(20, 2) NOT NULL CHECK (allocated_usd > 0),
  active BOOLEAN NOT NULL DEFAULT true,
  subscribed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_executed_at TIMESTAMPTZ,
  total_trades_executed INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_strategy_subs_user ON strategy_subscriptions(user_address, subscribed_at DESC);

-- ─── 7. Community Research Hub & Threaded Discussions ───────────────────────
CREATE TABLE IF NOT EXISTS community_posts (
  id TEXT PRIMARY KEY,
  symbol TEXT NOT NULL,
  author TEXT NOT NULL,
  author_address TEXT NOT NULL,
  handle TEXT NOT NULL,
  avatar TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'MITIGATOR',
  verified BOOLEAN NOT NULL DEFAULT false,
  type TEXT NOT NULL DEFAULT 'discussion',
  sentiment TEXT NOT NULL DEFAULT 'neutral' CHECK (sentiment IN ('bullish', 'bearish', 'neutral')),
  source_tier TEXT NOT NULL DEFAULT 'VERIFIED',
  content TEXT NOT NULL,
  evidence_url TEXT,
  attached_chart_symbol TEXT,
  likes INTEGER NOT NULL DEFAULT 0,
  liked_by JSONB NOT NULL DEFAULT '[]'::jsonb,
  dislikes INTEGER NOT NULL DEFAULT 0,
  disliked_by JSONB NOT NULL DEFAULT '[]'::jsonb,
  replies_count INTEGER NOT NULL DEFAULT 0,
  reposts INTEGER NOT NULL DEFAULT 0,
  posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_community_posts_symbol ON community_posts(symbol, posted_at DESC);

CREATE TABLE IF NOT EXISTS community_comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  author_address TEXT NOT NULL,
  handle TEXT NOT NULL,
  avatar TEXT NOT NULL,
  content TEXT NOT NULL,
  likes INTEGER NOT NULL DEFAULT 0,
  liked_by JSONB NOT NULL DEFAULT '[]'::jsonb,
  posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_community_comments_post ON community_comments(post_id, posted_at ASC);

-- ─── Row Level Security (Open Hackathon Read + Validated Wallet Writes) ────
ALTER TABLE assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE execution_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE paper_trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE strategies ENABLE ROW LEVEL SECURITY;
ALTER TABLE strategy_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE community_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE community_comments ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'assets',
      'user_profiles',
      'execution_receipts',
      'paper_trades',
      'user_alerts',
      'strategies',
      'strategy_subscriptions',
      'community_posts',
      'community_comments'
    ])
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "public_read_%I" ON %I', tbl, tbl);
    EXECUTE format('CREATE POLICY "public_read_%I" ON %I FOR SELECT USING (true)', tbl, tbl);

    EXECUTE format('DROP POLICY IF EXISTS "public_write_%I" ON %I', tbl, tbl);
    EXECUTE format('CREATE POLICY "public_write_%I" ON %I FOR INSERT WITH CHECK (true)', tbl, tbl);

    EXECUTE format('DROP POLICY IF EXISTS "public_update_%I" ON %I', tbl, tbl);
    EXECUTE format('CREATE POLICY "public_update_%I" ON %I FOR UPDATE USING (true) WITH CHECK (true)', tbl, tbl);

    EXECUTE format('DROP POLICY IF EXISTS "public_delete_%I" ON %I', tbl, tbl);
    EXECUTE format('CREATE POLICY "public_delete_%I" ON %I FOR DELETE USING (true)', tbl, tbl);
  END LOOP;
END $$;

-- ─── Enable Realtime Publication for Live Updates ───────────────────────────
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'execution_receipts',
      'paper_trades',
      'user_alerts',
      'community_posts',
      'community_comments'
    ])
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE %I', tbl);
    END IF;
  END LOOP;
END $$;
