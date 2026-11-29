import type {
  Asset,
  RoboProfile,
  RiskScore,
} from '@/types';
import { DEVNET_MANIFEST, DevnetAssetManifest } from '@/lib/config/devnet-assets';
import { computeMitigatorRiskScore } from './risk-engine';

const EQUITY_FUNDAMENTALS: Record<
  string,
  {
    exchange: string;
    isin: string;
    marketCap: number;
    beta: number;
    peRatio: number | null;
    eps: number | null;
    dividendYield: number | null;
    sharesOutstanding: number;
    baselineVolatility: number;
    baselineLiquidity: number;
    baselineSentiment: number;
  }
> = {
  NVDAx: {
    exchange: 'NASDAQ',
    isin: 'US67066G1040',
    marketCap: 3_680_000_000_000,
    beta: 1.68,
    peRatio: 52.4,
    eps: 2.87,
    dividendYield: 0.03,
    sharesOutstanding: 24_530_000_000,
    baselineVolatility: 42,
    baselineLiquidity: 92,
    baselineSentiment: 74,
  },
  AAPLx: {
    exchange: 'NASDAQ',
    isin: 'US0378331005',
    marketCap: 3_550_000_000_000,
    beta: 1.24,
    peRatio: 36.2,
    eps: 6.42,
    dividendYield: 0.44,
    sharesOutstanding: 15_115_000_000,
    baselineVolatility: 26,
    baselineLiquidity: 94,
    baselineSentiment: 68,
  },
  TSLAx: {
    exchange: 'NASDAQ',
    isin: 'US88160R1014',
    marketCap: 1_280_000_000_000,
    beta: 2.05,
    peRatio: 96.4,
    eps: 4.15,
    dividendYield: null,
    sharesOutstanding: 3_210_000_000,
    baselineVolatility: 58,
    baselineLiquidity: 86,
    baselineSentiment: 63,
  },
  MSFTx: {
    exchange: 'NASDAQ',
    isin: 'US5949181045',
    marketCap: 3_660_000_000_000,
    beta: 0.91,
    peRatio: 35.8,
    eps: 13.75,
    dividendYield: 0.72,
    sharesOutstanding: 7_430_000_000,
    baselineVolatility: 22,
    baselineLiquidity: 93,
    baselineSentiment: 76,
  },
  AMZNx: {
    exchange: 'NASDAQ',
    isin: 'US0231351067',
    marketCap: 2_670_000_000_000,
    beta: 1.15,
    peRatio: 44.1,
    eps: 5.76,
    dividendYield: null,
    sharesOutstanding: 10_510_000_000,
    baselineVolatility: 31,
    baselineLiquidity: 90,
    baselineSentiment: 71,
  },
  GOOGLx: {
    exchange: 'NASDAQ',
    isin: 'US02079K3059',
    marketCap: 3_360_000_000_000,
    beta: 1.04,
    peRatio: 26.8,
    eps: 10.25,
    dividendYield: 0.3,
    sharesOutstanding: 12_240_000_000,
    baselineVolatility: 28,
    baselineLiquidity: 89,
    baselineSentiment: 70,
  },
  METAx: {
    exchange: 'NASDAQ',
    isin: 'US30303M1027',
    marketCap: 1_590_000_000_000,
    beta: 1.28,
    peRatio: 28.4,
    eps: 22.14,
    dividendYield: 0.32,
    sharesOutstanding: 2_525_000_000,
    baselineVolatility: 34,
    baselineLiquidity: 87,
    baselineSentiment: 69,
  },
  COINx: {
    exchange: 'NASDAQ',
    isin: 'US19260Q1076',
    marketCap: 26_800_000_000,
    beta: 2.84,
    peRatio: 31.2,
    eps: 3.43,
    dividendYield: null,
    sharesOutstanding: 250_400_000,
    baselineVolatility: 68,
    baselineLiquidity: 78,
    baselineSentiment: 64,
  },
};

function buildAssetFromManifest(m: DevnetAssetManifest): Asset {
  const f = EQUITY_FUNDAMENTALS[m.displaySymbol] || EQUITY_FUNDAMENTALS.NVDAx;
  const price = m.initialPriceUsd;
  const computed = computeMitigatorRiskScore({
    symbol: m.displaySymbol,
    price,
    oracleLatencyMs: 220,
    isOracleStale: false,
    oracleConfidenceRange: Number((price * 0.0005).toFixed(4)),
    secFilingsCount: 10,
    beta: f.beta,
    historicalVolatility: f.baselineVolatility,
    tokensPegDivergencePct: 0.001,
  });

  const riskScore: RiskScore = {
    symbol: m.displaySymbol,
    overall: computed.overallScore,
    level: computed.level,
    confidence: computed.confidence,
    trend: 'flat',
    timestamp: DEVNET_MANIFEST.deployedAt,
    freshness: 'live',
    factors: computed.factors.map((fac) => ({
      key: fac.key,
      label: fac.label,
      category: fac.category,
      weight: fac.weight,
      score: fac.score,
      trend: fac.trend,
      description: fac.description,
    })),
  };

  return {
    tokenizedAsset: {
      symbol: m.displaySymbol,
      name: m.name,
      tokenSymbol: m.symbol,
      tokenMint: m.stockMint,
      chain: 'solana',
      issuer: {
        name: 'MITIGATOR Devnet Protocol Vault',
        entity: `AssetVault PDA (${m.vaultPda.slice(0, 6)}...${m.vaultPda.slice(-4)})`,
        custodian: 'On-Chain Program PDA Escrow',
        auditedBy: `Pyth Feed 0x${m.pythEquityFeedId.slice(0, 8)}...`,
      },
      oracle: {
        provider: 'Yahoo Finance + Pyth Hermes',
        feed: `0x${m.pythEquityFeedId.slice(0, 12)}...`,
        status: 'healthy',
        lastUpdate: DEVNET_MANIFEST.deployedAt,
        confidence: 0.99,
      },
      underlying: {
        ticker: m.ticker,
        exchange: f.exchange,
        isin: f.isin,
        sector: m.sector,
        industry: m.industry,
        marketCap: f.marketCap,
        dividendYield: f.dividendYield,
        beta: f.beta,
        peRatio: f.peRatio,
        eps: f.eps,
        sharesOutstanding: f.sharesOutstanding,
      },
      verificationStatus: 'verified',
      totalSupply: 50_000,
      backingRatio: 1.0,
    },
    quote: {
      symbol: m.displaySymbol,
      price,
      change24h: 0,
      changePct24h: 0,
      volume24h: 0,
      high24h: price,
      low24h: price,
      bid: Number((price * 0.999).toFixed(4)),
      ask: Number((price * 1.001).toFixed(4)),
      spread: 0.1,
      marketStatus: 'open',
      timestamp: DEVNET_MANIFEST.deployedAt,
    },
    riskScore,
    sourceConfidence: computed.confidence,
    liquidityScore: f.baselineLiquidity,
    sentimentScore: f.baselineSentiment,
    volatility: f.baselineVolatility,
    dividend: f.dividendYield !== null,
  };
}

const ASSETS_LIST: Asset[] = DEVNET_MANIFEST.assets.map(buildAssetFromManifest);

export const ALL_SYMBOLS: string[] = ASSETS_LIST.map((a) => a.tokenizedAsset.symbol);

export function getAllAssets(): Asset[] {
  return ASSETS_LIST;
}

export function getAsset(symbol: string): Asset {
  const norm = symbol.toUpperCase().replace(/^D/, '').replace(/X$/, '');
  return (
    ASSETS_LIST.find(
      (a) =>
        a.tokenizedAsset.symbol.toUpperCase() === symbol.toUpperCase() ||
        a.tokenizedAsset.tokenSymbol.toUpperCase() === symbol.toUpperCase() ||
        a.tokenizedAsset.underlying.ticker.toUpperCase() === norm
    ) || ASSETS_LIST[0]
  );
}

export function getRoboProfiles(): RoboProfile[] {
  return [
    {
      id: 'robo-conservative',
      name: 'Capital Preservation Core',
      description: 'Low-beta large-cap technology & diversified equity vaults with tight slippage caps.',
      riskLevel: 'low',
      expectedReturn: 11.4,
      maxDrawdown: 7.2,
      allocation: [
        { symbol: 'MSFTx', weight: 35 },
        { symbol: 'AAPLx', weight: 35 },
        { symbol: 'GOOGLx', weight: 20 },
        { symbol: 'AMZNx', weight: 10 },
      ],
      enabled: true,
    },
    {
      id: 'robo-balanced',
      name: 'MITIGATOR Risk-Parity Equity',
      description: 'Balanced weights across liquid Devnet tokenized equities gated by on-chain risk policies.',
      riskLevel: 'moderate',
      expectedReturn: 18.6,
      maxDrawdown: 13.5,
      allocation: [
        { symbol: 'NVDAx', weight: 25 },
        { symbol: 'MSFTx', weight: 25 },
        { symbol: 'AAPLx', weight: 20 },
        { symbol: 'AMZNx', weight: 15 },
        { symbol: 'GOOGLx', weight: 15 },
      ],
      enabled: true,
    },
    {
      id: 'robo-growth',
      name: 'High-Conviction AI & Crypto Beta',
      description: 'Higher-beta exposure to AI compute and crypto exchange equities under strict max-order caps.',
      riskLevel: 'elevated',
      expectedReturn: 29.2,
      maxDrawdown: 22.8,
      allocation: [
        { symbol: 'NVDAx', weight: 35 },
        { symbol: 'TSLAx', weight: 25 },
        { symbol: 'METAx', weight: 20 },
        { symbol: 'COINx', weight: 20 },
      ],
      enabled: true,
    },
  ];
}
