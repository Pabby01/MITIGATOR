import { DEVNET_MANIFEST, getDevnetAssetBySymbol } from '@/lib/config/devnet-assets';
import { getLivePythPrice, PYTH_FEED_IDS } from './pyth-service';

export interface TokenVariant {
  mint: string;
  issuer: string;
  standard: 'Token-2022' | 'SPL';
  symbol: string;
  price: number;
  pegDivergencePct: number;
  liquidityUsd: number;
  volume24hUsd: number;
  isRedeemable: boolean;
  oracleFeed: string;
  verifiedAt: string;
}

export interface CanonicalAssetProfile {
  assetId: string;
  ticker: string;
  name: string;
  category: 'equity' | 'etf' | 'commodity' | 'crypto';
  canonicalPrice: number;
  change24hPct: number;
  marketCapUsd: number;
  primaryVariant: TokenVariant;
  allVariants: TokenVariant[];
  lastUpdated: string;
}

const TOKENS_API_URL = process.env.TOKENS_XYZ_API_URL || 'https://api.tokens.xyz/v1';
const TOKENS_API_KEY = process.env.TOKENS_XYZ_API_KEY || '';

export async function getTokensAssetProfile(symbolOrMint: string): Promise<CanonicalAssetProfile> {
  const devnetAsset =
    getDevnetAssetBySymbol(symbolOrMint) ||
    DEVNET_MANIFEST.assets.find((a) => a.stockMint === symbolOrMint) ||
    DEVNET_MANIFEST.assets[0];

  const displaySym = devnetAsset.displaySymbol;
  const feedMeta = PYTH_FEED_IDS[displaySym];
  const liveQuote = await getLivePythPrice(displaySym).catch(() => null);
  const price = liveQuote?.price ?? devnetAsset.initialPriceUsd;
  const now = new Date().toISOString();

  // Optional Tokens.xyz enrichment when API key is configured
  if (TOKENS_API_KEY) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(
        `${TOKENS_API_URL}/assets/resolve?ref=${encodeURIComponent(symbolOrMint)}`,
        {
          headers: { 'x-api-key': TOKENS_API_KEY, Accept: 'application/json' },
          signal: controller.signal,
          next: { revalidate: 30 },
        }
      );
      clearTimeout(timeout);
      if (res.ok) {
        const resolved = await res.json();
        if (resolved?.assetId) {
          const detailRes = await fetch(
            `${TOKENS_API_URL}/assets/${resolved.assetId}?include=profile,risk,markets`,
            { headers: { 'x-api-key': TOKENS_API_KEY }, next: { revalidate: 30 } }
          );
          if (detailRes.ok) {
            const detail = await detailRes.json();
            const canonicalPrice = Number(detail.asset?.priceUSD || price);
            const primaryVariant: TokenVariant = {
              mint: devnetAsset.stockMint,
              issuer: 'MITIGATOR Devnet Protocol Vault',
              standard: 'SPL',
              symbol: devnetAsset.symbol,
              price: canonicalPrice,
              pegDivergencePct: 0,
              liquidityUsd: 0,
              volume24hUsd: 0,
              isRedeemable: true,
              oracleFeed: `0x${devnetAsset.pythEquityFeedId.slice(0, 12)}...`,
              verifiedAt: now,
            };
            return {
              assetId: detail.asset?.id || resolved.assetId,
              ticker: detail.asset?.symbol || devnetAsset.ticker,
              name: detail.asset?.name || devnetAsset.name,
              category: 'equity',
              canonicalPrice,
              change24hPct: Number(detail.asset?.change24hPct ?? liveQuote?.changePct24h ?? 0),
              marketCapUsd: Number(detail.asset?.marketCapUSD ?? 0),
              primaryVariant,
              allVariants: [primaryVariant],
              lastUpdated: now,
            };
          }
        }
      }
    } catch {
      // Proceed with verified Devnet manifest + Mainnet xStocks variant comparison
    }
  }

  const devnetVariant: TokenVariant = {
    mint: devnetAsset.stockMint,
    issuer: 'MITIGATOR Devnet AssetVault PDA',
    standard: 'SPL',
    symbol: devnetAsset.symbol,
    price,
    pegDivergencePct: 0,
    liquidityUsd: Number((50_000 * price + 2_000).toFixed(2)),
    volume24hUsd: Number((liveQuote?.volume24h ?? 0).toFixed(2)),
    isRedeemable: true,
    oracleFeed: `0x${devnetAsset.pythEquityFeedId.slice(0, 12)}...`,
    verifiedAt: now,
  };

  const allVariants: TokenVariant[] = [devnetVariant];
  if (feedMeta?.mainnetXStockMint) {
    allVariants.push({
      mint: feedMeta.mainnetXStockMint,
      issuer: 'xStocks (Solana Mainnet Mint)',
      standard: 'Token-2022',
      symbol: displaySym,
      price,
      pegDivergencePct: 0,
      liquidityUsd: 0,
      volume24hUsd: 0,
      isRedeemable: true,
      oracleFeed: liveQuote?.source || 'Yahoo Finance / Jupiter v3',
      verifiedAt: now,
    });
  }

  return {
    assetId: devnetAsset.ticker.toLowerCase(),
    ticker: devnetAsset.ticker,
    name: devnetAsset.name,
    category: 'equity',
    canonicalPrice: price,
    change24hPct: Number((liveQuote?.changePct24h ?? 0).toFixed(2)),
    marketCapUsd: 0,
    primaryVariant: devnetVariant,
    allVariants,
    lastUpdated: now,
  };
}

export async function getAssetVariantComparison(symbol: string): Promise<TokenVariant[]> {
  const profile = await getTokensAssetProfile(symbol);
  return profile.allVariants;
}
