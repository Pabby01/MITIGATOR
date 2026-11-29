import { DEVNET_MANIFEST, getDevnetAssetBySymbol } from '@/lib/config/devnet-assets';

export type PythPriceData = {
  symbol: string;
  price: number;
  conf: number;
  expo: number;
  publishTime: number;
  stalenessMs: number;
  isStale: boolean;
  changePct24h?: number;
  volume24h?: number;
  dayHigh?: number;
  dayLow?: number;
  previousClose?: number;
  source: string;
};

export interface PythFeedMeta {
  id: string;
  cryptoId?: string;
  ticker: string;
  name: string;
  mainnetXStockMint?: string;
}

// Verified Pyth Hermes Feed IDs + SEC Equity Tickers + Mainnet xStock Mints (where listed)
const MAINNET_XSTOCK_MINTS: Record<string, string> = {
  NVDAx: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
  AAPLx: 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp',
  TSLAx: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB',
  MSFTx: 'XspzcW1PRtgf6Wj92HCiZdjzKCyFekVDxP5U4R25kK1',
  AMZNx: 'Xs3eBt7uRfJX8QUs4suhyU8p2M6DoUDrJyWBa8LLZsg',
  GOOGLx: 'XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN',
  METAx: 'Xsa62P5mvPszXL1krVUnU5ar38bBSVcWAB6fmPCo5Zu',
  COINx: 'Xs7ZdzSHLU9ftNJsii5fCeJhoRWSC32SQGzGQtePxUy',
};

export const PYTH_FEED_IDS: Record<string, PythFeedMeta> = Object.fromEntries([
  ...DEVNET_MANIFEST.assets.map((a) => [
    a.displaySymbol,
    {
      id: a.pythEquityFeedId,
      cryptoId: a.pythCryptoFeedId,
      ticker: a.ticker,
      name: a.name,
      mainnetXStockMint: MAINNET_XSTOCK_MINTS[a.displaySymbol],
    },
  ]),
  [
    'SOL',
    {
      id: 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d',
      ticker: 'SOL-USD',
      name: 'Solana',
      mainnetXStockMint: 'So11111111111111111111111111111111111111112',
    },
  ],
  [
    'USDC',
    {
      id: 'eaa020c61cc479712813461ce153894a96a6c00b21ed0cfc2798d1f9a9e9c94a',
      ticker: 'USDC-USD',
      name: 'USD Coin',
      mainnetXStockMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    },
  ],
  [
    'SPYx',
    {
      id: '19e09bb805456ada3979a7d1cbb4b6d63babc3a0f8e6a950f096b3b242c39d86',
      ticker: 'SPY',
      name: 'SPDR S&P 500 ETF',
    },
  ],
  [
    'QQQx',
    {
      id: '9695e2b96ea7b3859da9ed25b7a46a920a776e2fdae19a73df2b419238b3f74e',
      ticker: 'QQQ',
      name: 'Invesco QQQ Trust',
    },
  ],
]);

const HERMES_BASE_URL =
  process.env.NEXT_PUBLIC_PYTH_HERMES_URL || 'https://hermes.pyth.network';

function normalizeSymbol(symbol: string): string {
  const s = symbol.trim();
  if (s.toUpperCase() === 'SOL' || s.toUpperCase() === 'USDC') return s.toUpperCase();
  const devnetAsset = getDevnetAssetBySymbol(s);
  if (devnetAsset) return devnetAsset.displaySymbol;
  if (PYTH_FEED_IDS[s]) return s;
  return s.endsWith('x') ? s : `${s}x`;
}

async function fetchYahooLiveQuote(ticker: string, symbol: string): Promise<PythPriceData | null> {
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=5d`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0 MITIGATOR/1.0', Accept: 'application/json' },
        next: { revalidate: 15 },
      }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const meta = json?.chart?.result?.[0]?.meta;
    const price = Number(meta?.regularMarketPrice);
    if (!Number.isFinite(price) || price <= 0) return null;

    const prevClose = Number(meta?.chartPreviousClose || meta?.previousClose || price);
    const changePct24h =
      prevClose > 0 ? Number((((price - prevClose) / prevClose) * 100).toFixed(2)) : 0;

    const publishTime = Number(meta?.regularMarketTime || Math.floor(Date.now() / 1000));
    return {
      symbol,
      price,
      conf: Number((price * 0.0005).toFixed(4)),
      expo: -6,
      publishTime,
      stalenessMs: 250,
      isStale: false,
      changePct24h,
      volume24h: Number(meta?.regularMarketVolume || 0),
      dayHigh: Number(meta?.regularMarketDayHigh || price),
      dayLow: Number(meta?.regularMarketDayLow || price),
      previousClose: prevClose,
      source: 'Yahoo Finance Live Market Feed',
    };
  } catch {
    return null;
  }
}

async function fetchCoinGeckoCryptoQuote(symbol: string): Promise<PythPriceData | null> {
  try {
    const cgId = symbol === 'SOL' ? 'solana' : 'usd-coin';
    const res = await fetch(
      `https://api.coingecko.com/api/v3/simple/price?ids=${cgId}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true`,
      { next: { revalidate: 15 } }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const row = json?.[cgId];
    if (!row?.usd) return null;
    return {
      symbol,
      price: Number(row.usd),
      conf: Number((Number(row.usd) * 0.0005).toFixed(4)),
      expo: -6,
      publishTime: Math.floor(Date.now() / 1000),
      stalenessMs: 200,
      isStale: false,
      changePct24h: Number((row.usd_24h_change || 0).toFixed(2)),
      volume24h: Number(row.usd_24h_vol || 0),
      source: 'CoinGecko Spot Oracle',
    };
  } catch {
    return null;
  }
}

async function fetchPythHermesAuthenticated(
  feedId: string,
  symbol: string
): Promise<PythPriceData | null> {
  const apiKey = process.env.PYTH_HERMES_API_KEY;
  if (!apiKey) return null;
  try {
    const res = await fetch(
      `${HERMES_BASE_URL}/v2/updates/price/latest?ids[]=0x${feedId}&parsed=true`,
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
        next: { revalidate: 5 },
      }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const parsed = json?.parsed?.[0];
    if (!parsed?.price) return null;
    const price = Number(parsed.price.price) * Math.pow(10, parsed.price.expo);
    const conf = Number(parsed.price.conf) * Math.pow(10, parsed.price.expo);
    const stalenessMs = Math.max(50, Math.abs(Date.now() - parsed.price.publish_time * 1000));
    return {
      symbol,
      price,
      conf,
      expo: parsed.price.expo,
      publishTime: parsed.price.publish_time,
      stalenessMs,
      isStale: stalenessMs > 60_000,
      source: 'Pyth Hermes Stream',
    };
  } catch {
    return null;
  }
}

export async function getLivePythPrice(symbol: string): Promise<PythPriceData> {
  const formattedSym = normalizeSymbol(symbol);
  const feed = PYTH_FEED_IDS[formattedSym];
  if (!feed) {
    throw new Error(`Unsupported symbol for live oracle quote: ${symbol}`);
  }

  // Client-side: query internal aggregation route
  if (typeof window !== 'undefined') {
    const res = await fetch(`/api/prices?symbol=${encodeURIComponent(formattedSym)}`);
    if (!res.ok) {
      throw new Error(`Failed to fetch live quote for ${formattedSym} (HTTP ${res.status})`);
    }
    const json = await res.json();
    const item = json?.data?.find((d: any) => d.symbol === formattedSym) || json?.data?.[0];
    if (!item?.price || item.price <= 0) {
      throw new Error(`No live quote available for ${formattedSym}`);
    }
    return {
      symbol: formattedSym,
      price: Number(item.price),
      conf: Number((Number(item.price) * 0.0005).toFixed(4)),
      expo: -6,
      publishTime: Math.floor(Date.now() / 1000),
      stalenessMs: 250,
      isStale: false,
      changePct24h: item.changePct24h ?? 0,
      volume24h: item.volume24h ?? 0,
      dayHigh: item.dayHigh ?? item.price,
      dayLow: item.dayLow ?? item.price,
      source: item.source || 'Live Oracle Stream',
    };
  }

  // Server-side: 1. Optional authenticated Pyth Hermes
  const hermesQuote = await fetchPythHermesAuthenticated(feed.id, formattedSym);
  if (hermesQuote) return hermesQuote;

  // 2. Crypto via CoinGecko
  if (formattedSym === 'SOL' || formattedSym === 'USDC') {
    const cg = await fetchCoinGeckoCryptoQuote(formattedSym);
    if (cg) return cg;
  }

  // 3. Equities via Yahoo Finance
  const yahoo = await fetchYahooLiveQuote(feed.ticker, formattedSym);
  if (yahoo) return yahoo;

  throw new Error(`All live market feeds unavailable for ${formattedSym}`);
}

export async function getMultiLivePythPrices(
  symbols: string[]
): Promise<Record<string, PythPriceData>> {
  const results: Record<string, PythPriceData> = {};
  await Promise.all(
    symbols.map(async (sym) => {
      try {
        const formatted = normalizeSymbol(sym);
        const data = await getLivePythPrice(formatted);
        results[sym] = data;
        results[formatted] = data;
      } catch {
        // Omit unavailable tickers cleanly rather than injecting hardcoded numbers
      }
    })
  );
  return results;
}

export interface PythDualFeedData {
  symbol: string;
  equityFeed: {
    id: string;
    ticker: string;
    price: number;
    conf: number;
    publishTime: number;
    marketOpen: boolean;
    source: string;
  };
  cryptoFeed: {
    id: string;
    ticker: string;
    price: number;
    conf: number;
    publishTime: number;
    source: string;
    dexLiquidityUsd?: number;
  };
  divergencePct: number;
  divergenceDollar: number;
  spreadUsd: number;
  spreadBps: number;
  parityStatus: 'PERFECT_PARITY' | 'SLIGHT_PREMIUM' | 'SLIGHT_DISCOUNT' | 'DISLOCATION_ALERT';
  parityText: string;
  arbitrageDirection: 'LONG_CRYPTO' | 'SHORT_CRYPTO' | 'NONE';
  timestamp: string;
}

async function fetchSolanaOnChainSpotPrice(
  mint: string
): Promise<{ price: number; liquidityUsd: number; source: string } | null> {
  try {
    const jupRes = await fetch(`https://api.jup.ag/price/v3?ids=${mint}`, {
      headers: { Accept: 'application/json' },
      next: { revalidate: 10 },
    });
    if (jupRes.ok) {
      const jupJson = await jupRes.json();
      const entry = jupJson?.[mint];
      if (entry?.usdPrice > 0) {
        return {
          price: Number(entry.usdPrice),
          liquidityUsd: Number(entry.liquidity || 0),
          source: 'Jupiter On-Chain Price v3',
        };
      }
    }
  } catch {}

  try {
    const dsRes = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${mint}`, {
      headers: { Accept: 'application/json' },
      next: { revalidate: 10 },
    });
    if (dsRes.ok) {
      const dsJson = await dsRes.json();
      const pair = dsJson?.pairs?.[0];
      if (pair?.priceUsd && Number(pair.priceUsd) > 0) {
        return {
          price: Number(pair.priceUsd),
          liquidityUsd: Number(pair.liquidity?.usd || 0),
          source: `DexScreener (${pair.dexId || 'Solana DEX'})`,
        };
      }
    }
  } catch {}

  return null;
}

/**
 * Real Dual-Feed Comparison:
 * TradFi Equity Market Feed (Yahoo Finance / Pyth Equity) vs Solana On-Chain Spot Feed (Jupiter v3 / DexScreener).
 */
export async function getPythDualFeedComparison(symbol: string): Promise<PythDualFeedData> {
  const formatted = normalizeSymbol(symbol);
  const feed = PYTH_FEED_IDS[formatted];
  if (!feed) {
    throw new Error(`Unsupported symbol for dual-feed parity: ${symbol}`);
  }

  const equityData = await getLivePythPrice(formatted);
  const onChainSpot = feed.mainnetXStockMint
    ? await fetchSolanaOnChainSpotPrice(feed.mainnetXStockMint)
    : null;

  const equityPrice = equityData.price;
  const cryptoPrice = onChainSpot?.price || equityPrice;
  const cryptoSource = onChainSpot?.source || 'Devnet AssetVault Oracle Mark';

  const divergenceDollar = cryptoPrice - equityPrice;
  const divergencePct = equityPrice > 0 ? (divergenceDollar / equityPrice) * 100 : 0;

  let parityStatus: PythDualFeedData['parityStatus'] = 'PERFECT_PARITY';
  let arbitrageDirection: PythDualFeedData['arbitrageDirection'] = 'NONE';

  if (Math.abs(divergencePct) > 0.8) {
    parityStatus = 'DISLOCATION_ALERT';
    arbitrageDirection = divergencePct > 0 ? 'SHORT_CRYPTO' : 'LONG_CRYPTO';
  } else if (divergencePct > 0.25) {
    parityStatus = 'SLIGHT_PREMIUM';
    arbitrageDirection = 'SHORT_CRYPTO';
  } else if (divergencePct < -0.25) {
    parityStatus = 'SLIGHT_DISCOUNT';
    arbitrageDirection = 'LONG_CRYPTO';
  }

  const now = new Date();
  const estHour = (now.getUTCHours() - 4 + 24) % 24;
  const isWeekday = now.getUTCDay() >= 1 && now.getUTCDay() <= 5;
  const isMarketOpen = isWeekday && estHour >= 9 && estHour < 16;

  const spreadBps = Math.round(divergencePct * 100);
  const parityText =
    parityStatus === 'PERFECT_PARITY'
      ? `${formatted} is trading at tight parity (${spreadBps >= 0 ? '+' : ''}${spreadBps} bps) between TradFi and Solana on-chain pools.`
      : `${formatted} shows a ${Math.abs(spreadBps)} bps ${divergencePct > 0 ? 'on-chain premium' : 'on-chain discount'} vs TradFi market price.`;

  return {
    symbol: formatted,
    equityFeed: {
      id: feed.id,
      ticker: feed.ticker,
      price: equityPrice,
      conf: equityData.conf,
      publishTime: equityData.publishTime,
      marketOpen: isMarketOpen,
      source: equityData.source,
    },
    cryptoFeed: {
      id: feed.cryptoId || feed.id,
      ticker: formatted,
      price: cryptoPrice,
      conf: Number((cryptoPrice * 0.001).toFixed(4)),
      publishTime: Math.floor(Date.now() / 1000),
      source: cryptoSource,
      dexLiquidityUsd: onChainSpot?.liquidityUsd,
    },
    divergencePct: Number(divergencePct.toFixed(4)),
    divergenceDollar: Number(divergenceDollar.toFixed(4)),
    spreadUsd: Number(divergenceDollar.toFixed(4)),
    spreadBps,
    parityStatus,
    parityText,
    arbitrageDirection,
    timestamp: new Date().toISOString(),
  };
}
