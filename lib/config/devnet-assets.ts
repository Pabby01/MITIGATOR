import devnetManifest from '@/lib/config/devnet-manifest.json';

export interface DevnetAssetManifest {
  symbol: string;
  displaySymbol: string;
  ticker: string;
  name: string;
  sector: string;
  industry: string;
  cik: string;
  pythEquityFeedId: string;
  pythCryptoFeedId: string;
  stockMint: string;
  vaultPda: string;
  usdcVault: string;
  stockVault: string;
  initialPriceUsd: number;
}

export interface DevnetManifest {
  network: string;
  programId: string;
  configPda: string;
  usdcMint: string;
  deployTxSignature: string;
  deployedAt: string;
  assets: DevnetAssetManifest[];
}

export const DEVNET_MANIFEST = devnetManifest as DevnetManifest;

export function getDevnetAssetBySymbol(symbol: string): DevnetAssetManifest | undefined {
  const norm = symbol.toUpperCase().replace(/^D/, '').replace(/X$/, '');
  return DEVNET_MANIFEST.assets.find(
    (a) =>
      a.displaySymbol.toUpperCase() === symbol.toUpperCase() ||
      a.symbol.toUpperCase() === symbol.toUpperCase() ||
      a.ticker.toUpperCase() === norm
  );
}
