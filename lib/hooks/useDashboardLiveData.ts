'use client';

import { useState, useEffect, useCallback } from 'react';
import { Connection, PublicKey } from '@solana/web3.js';
import { getLiveSECFilings, SECFiling } from '@/lib/services/sec-edgar-service';
import { useSolanaWallet, SOLANA_CONFIG } from '@/lib/services/solana-wallet';
import { getSolanaRpcUrl } from '@/lib/services/solana-transaction';
import {
  DEVNET_MANIFEST,
  fetchUserDevnetBalances,
  DevnetUserBalances,
} from '@/lib/services/mitigator-protocol';

export interface DashboardAssetQuote {
  symbol: string;
  name: string;
  price: number;
  change24h: number;
  changePct24h: number;
  prevClose: number;
  isLive: boolean;
  lastUpdated: number;
  conf: number;
  source?: string;
}

function buildInitialQuotes(): Record<string, DashboardAssetQuote> {
  const initial: Record<string, DashboardAssetQuote> = {};
  for (const asset of DEVNET_MANIFEST.assets) {
    const entry: DashboardAssetQuote = {
      symbol: asset.ticker,
      name: asset.name,
      price: asset.initialPriceUsd,
      change24h: 0,
      changePct24h: 0,
      prevClose: asset.initialPriceUsd,
      isLive: false,
      lastUpdated: new Date(DEVNET_MANIFEST.deployedAt).getTime(),
      conf: Number((asset.initialPriceUsd * 0.0005).toFixed(4)),
      source: 'Devnet AssetVault Snapshot',
    };
    initial[asset.ticker] = entry;
    initial[asset.displaySymbol] = entry;
  }
  return initial;
}

export function useDashboardLiveData() {
  const { balanceSol, balanceUsdc, connected, address, network } = useSolanaWallet();
  const [quotes, setQuotes] = useState<Record<string, DashboardAssetQuote>>(buildInitialQuotes);
  const [filings, setFilings] = useState<SECFiling[]>([]);
  const [isPythConnected, setIsPythConnected] = useState(false);
  const [lastHeartbeat, setLastHeartbeat] = useState<number>(Date.now());
  const [loading, setLoading] = useState(false);
  const [devnetBalances, setDevnetBalances] = useState<DevnetUserBalances>({
    usdcBalance: 0,
    stockBalances: {},
  });

  const loadPythPrices = useCallback(async () => {
    try {
      const liveRes = await fetch('/api/prices', { cache: 'no-store' }).catch(() => null);
      if (liveRes && liveRes.ok) {
        const liveData = await liveRes.json();
        const entries = Array.isArray(liveData?.data) ? liveData.data : [];
        if (entries.length > 0) {
          setQuotes((prev) => {
            const next = { ...prev };
            for (const item of entries) {
              const ticker = item.ticker || String(item.symbol).replace(/x$/, '');
              const prevClose =
                item.changePct24h !== 0
                  ? item.price / (1 + item.changePct24h / 100)
                  : item.price;
              const quoteObj: DashboardAssetQuote = {
                symbol: ticker,
                name: item.name || ticker,
                price: item.price,
                change24h: Number((item.price - prevClose).toFixed(2)),
                changePct24h: Number((item.changePct24h ?? 0).toFixed(2)),
                prevClose: Number(prevClose.toFixed(4)),
                isLive: true,
                lastUpdated: (item.publishTime || Math.floor(Date.now() / 1000)) * 1000,
                conf: Number((item.price * 0.0005).toFixed(4)),
                source: item.source,
              };
              next[ticker] = quoteObj;
              if (item.symbol !== ticker) {
                next[item.symbol] = quoteObj;
              }
            }
            return next;
          });
          setIsPythConnected(true);
          setLastHeartbeat(Date.now());
        }
      }
    } catch (err) {
      console.warn('[useDashboardLiveData] Price poll error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDevnetBalances = useCallback(async () => {
    if (!connected || !address) {
      setDevnetBalances({ usdcBalance: 0, stockBalances: {} });
      return;
    }
    try {
      const conn = new Connection(getSolanaRpcUrl('devnet'), 'confirmed');
      const bal = await fetchUserDevnetBalances(conn, new PublicKey(address));
      setDevnetBalances(bal);
    } catch {
      // Keep previous on-chain balances if RPC temporarily throttles
    }
  }, [connected, address]);

  const loadSecFilings = useCallback(async () => {
    try {
      const res = await fetch('/api/filings?symbol=NVDAx');
      if (res.ok) {
        const data = await res.json();
        if (data?.filings && data.filings.length > 0) {
          setFilings(data.filings.slice(0, 6));
          return;
        }
      }
      const nvdaFilings = await getLiveSECFilings('NVDAx');
      if (nvdaFilings.length > 0) {
        setFilings(nvdaFilings.slice(0, 6));
      }
    } catch (err) {
      console.warn('[useDashboardLiveData] SEC poll error:', err);
    }
  }, []);

  useEffect(() => {
    loadPythPrices();
    loadSecFilings();
    loadDevnetBalances();

    const interval = setInterval(() => {
      loadPythPrices();
      loadDevnetBalances();
    }, 8000);

    return () => clearInterval(interval);
  }, [loadPythPrices, loadSecFilings, loadDevnetBalances, network]);

  const solPrice = quotes['SOL']?.price || 0;
  const walletSolValue = balanceSol * solPrice;
  const effectiveUsdcBalance = connected ? devnetBalances.usdcBalance || balanceUsdc : 0;

  let stocksMarketValue = 0;
  let stocksDailyChange = 0;
  for (const [sym, qty] of Object.entries(devnetBalances.stockBalances)) {
    const q = quotes[sym];
    const p = q?.price ?? 0;
    stocksMarketValue += qty * p;
    stocksDailyChange += qty * (q?.change24h ?? 0);
  }

  const solDailyChange = balanceSol * (quotes['SOL']?.change24h ?? 0);
  const totalPortfolioValue = connected
    ? Number((walletSolValue + effectiveUsdcBalance + stocksMarketValue).toFixed(2))
    : 0;
  const dailyPnl = connected ? Number((solDailyChange + stocksDailyChange).toFixed(2)) : 0;
  const dailyPnlPct =
    totalPortfolioValue > 0 ? Number(((dailyPnl / totalPortfolioValue) * 100).toFixed(2)) : 0;

  return {
    quotes,
    filings,
    isPythConnected,
    lastHeartbeat,
    loading,
    portfolio: {
      totalValue: totalPortfolioValue,
      dailyPnl,
      dailyPnlPct,
      totalPnl: dailyPnl,
      totalPnlPct: dailyPnlPct,
      solBalance: balanceSol,
      usdcBalance: effectiveUsdcBalance,
      stocksMarketValue: Number(stocksMarketValue.toFixed(2)),
      stockBalances: devnetBalances.stockBalances,
    },
    refresh: () => {
      loadPythPrices();
      loadDevnetBalances();
    },
  };
}
