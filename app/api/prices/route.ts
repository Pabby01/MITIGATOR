import { NextResponse } from 'next/server';
import { DEVNET_MANIFEST } from '@/lib/config/devnet-assets';
import { getMultiLivePythPrices } from '@/lib/services/pyth-service';

export interface LivePriceEntry {
  symbol: string;
  ticker: string;
  name: string;
  price: number;
  changePct24h: number;
  volume24h: number;
  dayHigh: number;
  dayLow: number;
  source: string;
  publishTime: number;
  mint: string;
  vaultPda: string;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const symbolParam = searchParams.get('symbol');

  const targetSymbols = symbolParam
    ? [symbolParam]
    : [...DEVNET_MANIFEST.assets.map((a) => a.displaySymbol), 'SOL', 'USDC'];

  const liveMap = await getMultiLivePythPrices(targetSymbols);
  const data: LivePriceEntry[] = [];

  for (const asset of DEVNET_MANIFEST.assets) {
    if (symbolParam && asset.displaySymbol.toUpperCase() !== symbolParam.toUpperCase()) {
      continue;
    }
    const q = liveMap[asset.displaySymbol];
    if (!q || q.price <= 0) continue;
    data.push({
      symbol: asset.displaySymbol,
      ticker: asset.ticker,
      name: asset.name,
      price: Number(q.price.toFixed(4)),
      changePct24h: Number((q.changePct24h ?? 0).toFixed(2)),
      volume24h: Math.round(q.volume24h ?? 0),
      dayHigh: Number((q.dayHigh ?? q.price).toFixed(4)),
      dayLow: Number((q.dayLow ?? q.price).toFixed(4)),
      source: q.source,
      publishTime: q.publishTime,
      mint: asset.stockMint,
      vaultPda: asset.vaultPda,
    });
  }

  for (const cryptoSym of ['SOL', 'USDC']) {
    if (symbolParam && symbolParam.toUpperCase() !== cryptoSym) continue;
    const q = liveMap[cryptoSym];
    if (!q || q.price <= 0) continue;
    data.push({
      symbol: cryptoSym,
      ticker: cryptoSym,
      name: cryptoSym === 'SOL' ? 'Solana' : 'Devnet dUSDC',
      price: Number(q.price.toFixed(4)),
      changePct24h: Number((q.changePct24h ?? 0).toFixed(2)),
      volume24h: Math.round(q.volume24h ?? 0),
      dayHigh: Number((q.dayHigh ?? q.price).toFixed(4)),
      dayLow: Number((q.dayLow ?? q.price).toFixed(4)),
      source: q.source,
      publishTime: q.publishTime,
      mint:
        cryptoSym === 'USDC'
          ? DEVNET_MANIFEST.usdcMint
          : 'So11111111111111111111111111111111111111112',
      vaultPda: DEVNET_MANIFEST.configPda,
    });
  }

  const pricesMap: Record<
    string,
    { price: number; change24h: number; changePct24h: number; lastUpdated: number; source: string }
  > = {};
  for (const entry of data) {
    const prev =
      entry.changePct24h !== 0
        ? entry.price / (1 + entry.changePct24h / 100)
        : entry.price;
    const change24h = Number((entry.price - prev).toFixed(4));
    const rec = {
      price: entry.price,
      change24h,
      changePct24h: entry.changePct24h,
      lastUpdated: entry.publishTime * 1000,
      source: entry.source,
    };
    pricesMap[entry.symbol] = rec;
    pricesMap[entry.ticker] = rec;
  }

  return NextResponse.json({
    updatedAt: new Date().toISOString(),
    network: DEVNET_MANIFEST.network,
    programId: DEVNET_MANIFEST.programId,
    data,
    prices: pricesMap,
  });
}
