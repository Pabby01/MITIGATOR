import { NextResponse } from 'next/server';
import { HistoricalBar } from '@/types';
import { getDevnetAssetBySymbol } from '@/lib/config/devnet-assets';

const TIMEFRAME_MAP: Record<string, { interval: string; range: string }> = {
  '1D': { interval: '5m', range: '1d' },
  '1W': { interval: '1h', range: '5d' },
  '1M': { interval: '1d', range: '1mo' },
  '3M': { interval: '1d', range: '3mo' },
  '6M': { interval: '1d', range: '6mo' },
  YTD: { interval: '1d', range: 'ytd' },
  '1Y': { interval: '1d', range: '1y' },
  '5Y': { interval: '1wk', range: '5y' },
  MAX: { interval: '1mo', range: 'max' },
};

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const symbol = searchParams.get('symbol') || 'NVDAx';
  const timeframe = (searchParams.get('timeframe') || '1M').toUpperCase();

  const manifestAsset = getDevnetAssetBySymbol(symbol);
  const ticker =
    manifestAsset?.ticker ||
    symbol.replace(/^d/i, '').replace(/x$/i, '').toUpperCase();

  const cfg = TIMEFRAME_MAP[timeframe] || TIMEFRAME_MAP['1M'];
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    ticker
  )}?interval=${cfg.interval}&range=${cfg.range}`;

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 MITIGATOR/1.0',
        Accept: 'application/json',
      },
      next: { revalidate: 30 },
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Upstream market feed returned HTTP ${res.status}`, bars: [] },
        { status: 502 }
      );
    }

    const json = await res.json();
    const result = json?.chart?.result?.[0];
    const timestamps: number[] = result?.timestamp || [];
    const quote = result?.indicators?.quote?.[0] || {};
    const opens: (number | null)[] = quote.open || [];
    const highs: (number | null)[] = quote.high || [];
    const lows: (number | null)[] = quote.low || [];
    const closes: (number | null)[] = quote.close || [];
    const volumes: (number | null)[] = quote.volume || [];

    const bars: HistoricalBar[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const o = opens[i];
      const h = highs[i];
      const l = lows[i];
      const c = closes[i];
      if (o == null || h == null || l == null || c == null) continue;
      bars.push({
        timestamp: timestamps[i] * 1000,
        open: Number(o.toFixed(4)),
        high: Number(h.toFixed(4)),
        low: Number(l.toFixed(4)),
        close: Number(c.toFixed(4)),
        volume: Number(volumes[i] || 0),
      });
    }

    return NextResponse.json({
      symbol,
      ticker,
      timeframe,
      source: 'Yahoo Finance Live OHLCV',
      bars,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load historical OHLCV bars', bars: [] },
      { status: 502 }
    );
  }
}
