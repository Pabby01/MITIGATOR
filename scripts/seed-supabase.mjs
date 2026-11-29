import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const envPath = '/Users/admin/Downloads/MITIGATOR/project/.env.local';
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx > 0) {
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim();
      if (!process.env[key] && val) process.env[key] = val;
    }
  }
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error(
    'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY in .env.local'
  );
  process.exit(1);
}

const manifestPath = path.resolve(
  '/Users/admin/Downloads/MITIGATOR/project/lib/config/devnet-manifest.json'
);
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false },
});

async function main() {
  const rows = manifest.assets.map((a) => ({
    symbol: a.displaySymbol,
    devnet_symbol: a.symbol,
    ticker: a.ticker,
    name: a.name,
    sector: a.sector,
    industry: a.industry,
    cik: a.cik,
    stock_mint: a.stockMint,
    vault_pda: a.vaultPda,
    usdc_vault: a.usdcVault,
    stock_vault: a.stockVault,
    pyth_equity_feed_id: a.pythEquityFeedId,
    pyth_crypto_feed_id: a.pythCryptoFeedId,
    fee_bps: 10,
    last_price_usd: a.initialPriceUsd,
    is_active: true,
    updated_at: new Date().toISOString(),
  }));

  const { error } = await supabase.from('assets').upsert(rows, { onConflict: 'symbol' });
  if (error) {
    console.error('Supabase assets upsert failed:', error.message);
    process.exit(1);
  }
  console.log(`Synced ${rows.length} Devnet tokenized equity assets into Supabase.`);
}

main();
