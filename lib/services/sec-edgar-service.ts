import { DEVNET_MANIFEST, getDevnetAssetBySymbol } from '@/lib/config/devnet-assets';

export type SECFiling = {
  accessionNumber: string;
  filingDate: string;
  reportDate: string;
  form: string;
  primaryDocument: string;
  primaryDocDescription: string;
  description: string;
  url: string;
  companyName: string;
  cik: string;
};

// Verified SEC EDGAR CIKs (strictly matching DEVNET_MANIFEST equities)
const SEC_CIK_MAP: Record<string, string> = Object.fromEntries(
  DEVNET_MANIFEST.assets.map((a) => [a.displaySymbol, a.cik])
);

const SEC_USER_AGENT =
  process.env.SEC_EDGAR_USER_AGENT || 'MITIGATOR-App/1.0 (contact@mitigator.trade)';

export async function getLiveSECFilings(symbol: string): Promise<SECFiling[]> {
  const devnetAsset = getDevnetAssetBySymbol(symbol);
  const formattedSym =
    devnetAsset?.displaySymbol || (symbol.endsWith('x') ? symbol : `${symbol}x`);
  const cik = SEC_CIK_MAP[formattedSym];
  if (!cik) {
    return [];
  }

  try {
    const res = await fetch(`https://data.sec.gov/submissions/CIK${cik}.json`, {
      headers: {
        'User-Agent': SEC_USER_AGENT,
        Accept: 'application/json',
      },
      next: { revalidate: 3600 },
    });

    if (!res.ok) {
      return [];
    }

    const data = await res.json();
    const recent = data.filings?.recent;
    if (!recent || !recent.form) return [];

    const companyName = data.name || formattedSym.replace('x', '');
    const results: SECFiling[] = [];
    const targetForms = new Set(['10-K', '10-Q', '8-K', '4', '144', 'DEF 14A']);

    for (let i = 0; i < recent.form.length && results.length < 15; i++) {
      const form = recent.form[i];
      if (!targetForms.has(form)) continue;

      const accession = recent.accessionNumber[i];
      const accessionNoDashes = accession.replace(/-/g, '');
      const doc = recent.primaryDocument[i];
      const url = `https://www.sec.gov/Archives/edgar/data/${parseInt(cik, 10)}/${accessionNoDashes}/${doc}`;

      results.push({
        accessionNumber: accession,
        filingDate: recent.filingDate[i] || '',
        reportDate: recent.reportDate[i] || '',
        form,
        primaryDocument: doc || '',
        primaryDocDescription: recent.primaryDocDescription[i] || form,
        description: recent.primaryDocDescription[i] || `Form ${form} filing`,
        url,
        companyName,
        cik,
      });
    }

    return results;
  } catch (err) {
    console.warn(`[SEC EDGAR] Failed to load filings for ${symbol}:`, err);
    return [];
  }
}
