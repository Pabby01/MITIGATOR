import {
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import {
  DEVNET_MANIFEST,
  DevnetAssetManifest,
  DevnetManifest,
  getDevnetAssetBySymbol,
} from '@/lib/config/devnet-assets';

export { DEVNET_MANIFEST, getDevnetAssetBySymbol };
export type { DevnetAssetManifest, DevnetManifest };

export const MITIGATOR_PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_MITIGATOR_PROGRAM_ID || DEVNET_MANIFEST.programId
);
export const DEVNET_CONFIG_PDA = new PublicKey(DEVNET_MANIFEST.configPda);
export const DEVNET_DUSDC_MINT = new PublicKey(DEVNET_MANIFEST.usdcMint);

// Exact Anchor-compatible discriminators matching programs/mitigator_protocol/src/lib.rs
const DISC_UPSERT_RISK_POLICY = [73, 47, 147, 143, 176, 128, 190, 94];
const DISC_FAUCET_MINT_USDC = [233, 69, 55, 34, 214, 72, 215, 110];
const DISC_EXECUTE_GUARDED_SWAP = [165, 207, 147, 12, 86, 223, 184, 62];

const ERROR_CODE_MAP: Record<number, string> = {
  6000: 'ProtocolPaused: Protocol execution is temporarily paused by governance.',
  6001: 'VaultInactive: This tokenized equity vault is currently inactive.',
  6002: 'UserPolicyPaused: Your on-chain kill switch is active. Unpause your Risk Policy in Settings or Guardrails to trade.',
  6003: 'Unauthorized: Signer is not authorized to mutate this account.',
  6004: 'OrderExceedsPolicyLimit: Order USD size exceeds your on-chain UserRiskPolicy max_order_usd cap.',
  6005: 'SlippageExceeded: Output amount is below your minimum acceptable output threshold.',
  6006: 'OracleDriftExceeded: On-chain vault mark price drifted beyond your on-chain max_slippage_bps tolerance vs oracle quote.',
  6007: 'InsufficientVaultLiquidity: Devnet AssetVault reserve does not have enough liquidity for this trade size.',
  6008: 'InvalidAmount: Order input amount must be greater than zero.',
  6009: 'InvalidTradeSide: Trade side must be BUY (0) or SELL (1).',
  6010: 'InvalidOraclePrice: Vault or expected oracle price is invalid.',
  6011: 'InvalidFeeConfig: Fee configuration exceeds protocol ceiling.',
  6012: 'InvalidSlippageConfig: Max slippage tolerance must be between 1 bps and 2,000 bps (20%).',
  6013: 'PolicyCapTooLow: Minimum on-chain order cap is $1.00 USD.',
  6014: 'InvalidMintDecimals: Expected 6-decimal SPL token mint.',
  6015: 'FaucetLimitExceeded: Requested faucet amount exceeds 10,000 dUSDC per transaction.',
  6016: 'ZeroOutputAmount: Computed output amount rounds to zero.',
  6017: 'MathOverflow: Arithmetic overflow guard triggered on-chain.',
  6018: 'InvalidPda: Account PDA derivation mismatch.',
  6019: 'AlreadyInitialized: Account is already initialized.',
};

export function parseMitigatorProgramError(err: unknown, logs?: string[] | null): string {
  const combined = `${String((err as Error)?.message || err || '')} ${(logs || []).join(' ')}`;
  if (/Attempt to debit an account but found no record of a prior credit/i.test(combined)) {
    return 'Wallet has insufficient Devnet SOL for network & account creation fees. Request Devnet SOL from a faucet first.';
  }
  const hexMatch = combined.match(/custom program error:\s*0x([0-9a-fA-F]+)/i);
  if (hexMatch) {
    const code = parseInt(hexMatch[1], 16);
    if (ERROR_CODE_MAP[code]) return ERROR_CODE_MAP[code];
    if (code === 1) {
      return 'Insufficient Devnet token balance (SPL Token #1 / InsufficientFunds). Ensure your wallet has enough dUSDC (or dSTOCKx for sells) and Devnet SOL.';
    }
    return `Program custom error #${code}`;
  }
  return (err as Error)?.message || 'On-chain transaction failed';
}

export function getUserRiskPolicyPda(userPubkey: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from('policy'), userPubkey.toBuffer()],
    MITIGATOR_PROGRAM_ID
  );
  return pda;
}

export function getAssetVaultPda(stockMint: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from('vault'), stockMint.toBuffer()],
    MITIGATOR_PROGRAM_ID
  );
  return pda;
}

export interface OnChainRiskPolicy {
  exists: boolean;
  pda: string;
  owner: string;
  maxOrderUsd: number;
  totalVolumeUsd: number;
  tradeCount: number;
  lastTradeTs: number;
  maxSlippageBps: number;
  paused: boolean;
}

export interface OnChainAssetVault {
  exists: boolean;
  pda: string;
  stockMint: string;
  symbol: string;
  oraclePriceUsd: number;
  lastOracleUpdateTs: number;
  totalVolumeUsd: number;
  totalTrades: number;
  feeBps: number;
  isActive: boolean;
  usdcReserve: number;
  stockReserve: number;
}

export interface DevnetUserBalances {
  usdcBalance: number;
  stockBalances: Record<string, number>; // keyed by displaySymbol (e.g. NVDAx)
}

function readU64LE(view: DataView, offset: number): bigint {
  return view.getBigUint64(offset, true);
}

function readI64LE(view: DataView, offset: number): bigint {
  return view.getBigInt64(offset, true);
}

function readU128LE(view: DataView, offset: number): bigint {
  const lo = view.getBigUint64(offset, true);
  const hi = view.getBigUint64(offset + 8, true);
  return lo + (hi << BigInt(64));
}

function encodeU16(v: number): Uint8Array {
  const b = new ArrayBuffer(2);
  new DataView(b).setUint16(0, v, true);
  return new Uint8Array(b);
}

function encodeU64(v: bigint | number): Uint8Array {
  const b = new ArrayBuffer(8);
  new DataView(b).setBigUint64(0, BigInt(v), true);
  return new Uint8Array(b);
}

function concatBytes(...parts: (Uint8Array | number[])[]): Buffer {
  const bufs = parts.map((p) => Buffer.from(p));
  return Buffer.concat(bufs);
}

export async function fetchUserRiskPolicy(
  connection: Connection,
  userPubkey: PublicKey
): Promise<OnChainRiskPolicy> {
  const pda = getUserRiskPolicyPda(userPubkey);
  const info = await connection.getAccountInfo(pda, 'confirmed');
  if (!info || info.data.length < 88) {
    return {
      exists: false,
      pda: pda.toBase58(),
      owner: userPubkey.toBase58(),
      maxOrderUsd: 25_000,
      totalVolumeUsd: 0,
      tradeCount: 0,
      lastTradeTs: 0,
      maxSlippageBps: 100,
      paused: false,
    };
  }
  const bytes = new Uint8Array(info.data);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = String.fromCharCode(...Array.from(bytes.slice(0, 8)));
  if (magic !== 'MITIPOL1') {
    throw new Error(`Invalid UserRiskPolicy magic header at ${pda.toBase58()}`);
  }
  const owner = new PublicKey(bytes.slice(8, 40)).toBase58();
  const maxOrderUsd = Number(readU64LE(view, 40)) / 1_000_000;
  const totalVolumeUsd = Number(readU128LE(view, 48)) / 1_000_000;
  const tradeCount = Number(readU64LE(view, 64));
  const lastTradeTs = Number(readI64LE(view, 72));
  const maxSlippageBps = view.getUint16(80, true);
  const paused = bytes[82] !== 0;

  return {
    exists: true,
    pda: pda.toBase58(),
    owner,
    maxOrderUsd,
    totalVolumeUsd,
    tradeCount,
    lastTradeTs,
    maxSlippageBps,
    paused,
  };
}

export async function fetchAssetVaultState(
  connection: Connection,
  symbol: string
): Promise<OnChainAssetVault | null> {
  const asset = getDevnetAssetBySymbol(symbol);
  if (!asset) return null;
  const vaultPda = new PublicKey(asset.vaultPda);
  const [vaultInfo, usdcBalResp, stockBalResp] = await Promise.all([
    connection.getAccountInfo(vaultPda, 'confirmed'),
    connection.getTokenAccountBalance(new PublicKey(asset.usdcVault), 'confirmed').catch(() => null),
    connection.getTokenAccountBalance(new PublicKey(asset.stockVault), 'confirmed').catch(() => null),
  ]);

  if (!vaultInfo || vaultInfo.data.length < 264) return null;
  const bytes = new Uint8Array(vaultInfo.data);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = String.fromCharCode(...Array.from(bytes.slice(0, 8)));
  if (magic !== 'MITIVLT1') return null;

  const oraclePriceUsd = Number(readU64LE(view, 216)) / 1_000_000;
  const lastOracleUpdateTs = Number(readI64LE(view, 224));
  const totalVolumeUsd = Number(readU128LE(view, 232)) / 1_000_000;
  const totalTrades = Number(readU64LE(view, 248));
  const feeBps = view.getUint16(256, true);
  const isActive = bytes[258] !== 0;

  return {
    exists: true,
    pda: vaultPda.toBase58(),
    stockMint: asset.stockMint,
    symbol: asset.displaySymbol,
    oraclePriceUsd,
    lastOracleUpdateTs,
    totalVolumeUsd,
    totalTrades,
    feeBps,
    isActive,
    usdcReserve: Number(usdcBalResp?.value?.uiAmount ?? 0),
    stockReserve: Number(stockBalResp?.value?.uiAmount ?? 0),
  };
}

export async function fetchUserDevnetBalances(
  connection: Connection,
  userPubkey: PublicKey
): Promise<DevnetUserBalances> {
  const parsed = await connection.getParsedTokenAccountsByOwner(userPubkey, {
    programId: TOKEN_PROGRAM_ID,
  });

  let usdcBalance = 0;
  const stockBalances: Record<string, number> = {};
  const mintToDisplay = new Map<string, string>();
  for (const a of DEVNET_MANIFEST.assets) {
    mintToDisplay.set(a.stockMint, a.displaySymbol);
  }

  for (const item of parsed.value) {
    const info = item.account.data.parsed?.info;
    const mint = info?.mint as string | undefined;
    const uiAmount = Number(info?.tokenAmount?.uiAmount ?? 0);
    if (!mint) continue;
    if (mint === DEVNET_MANIFEST.usdcMint) {
      usdcBalance += uiAmount;
    } else if (mintToDisplay.has(mint)) {
      const sym = mintToDisplay.get(mint)!;
      stockBalances[sym] = (stockBalances[sym] || 0) + uiAmount;
    }
  }

  return { usdcBalance, stockBalances };
}

export function createFaucetMintUsdcInstruction(
  userPubkey: PublicKey,
  amountUsdc: number = 1000
): TransactionInstruction {
  const clamped = Math.min(10_000, Math.max(1, Math.round(amountUsdc)));
  const amountMicro = BigInt(clamped) * BigInt(1_000_000);
  const userUsdcAta = getAssociatedTokenAddressSync(DEVNET_DUSDC_MINT, userPubkey);

  return new TransactionInstruction({
    programId: MITIGATOR_PROGRAM_ID,
    keys: [
      { pubkey: userPubkey, isSigner: true, isWritable: true },
      { pubkey: DEVNET_CONFIG_PDA, isSigner: false, isWritable: false },
      { pubkey: DEVNET_DUSDC_MINT, isSigner: false, isWritable: true },
      { pubkey: userUsdcAta, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: concatBytes(DISC_FAUCET_MINT_USDC, encodeU64(amountMicro)),
  });
}

export async function buildFaucetMintUsdcTx(
  connection: Connection,
  userPubkey: PublicKey,
  amountUsdc: number = 1000
): Promise<Transaction> {
  const ix = createFaucetMintUsdcInstruction(userPubkey, amountUsdc);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: userPubkey, recentBlockhash: blockhash }).add(ix);
  tx.lastValidBlockHeight = lastValidBlockHeight;
  return tx;
}

export function createUpsertPolicyInstruction(
  userPubkey: PublicKey,
  params: { maxOrderUsd: number; maxSlippageBps: number; paused: boolean }
): TransactionInstruction {
  const policyPda = getUserRiskPolicyPda(userPubkey);
  const maxOrderMicro = BigInt(Math.max(1_000_000, Math.round(params.maxOrderUsd * 1_000_000)));
  const maxSlippageBps = Math.min(2000, Math.max(1, Math.round(params.maxSlippageBps)));

  return new TransactionInstruction({
    programId: MITIGATOR_PROGRAM_ID,
    keys: [
      { pubkey: userPubkey, isSigner: true, isWritable: true },
      { pubkey: policyPda, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: concatBytes(
      DISC_UPSERT_RISK_POLICY,
      encodeU64(maxOrderMicro),
      encodeU16(maxSlippageBps),
      [params.paused ? 1 : 0]
    ),
  });
}

export async function buildUpsertRiskPolicyTx(
  connection: Connection,
  userPubkey: PublicKey,
  params: { maxOrderUsd: number; maxSlippageBps: number; paused: boolean }
): Promise<Transaction> {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: userPubkey, recentBlockhash: blockhash }).add(
    createUpsertPolicyInstruction(userPubkey, params)
  );
  tx.lastValidBlockHeight = lastValidBlockHeight;
  return tx;
}

export interface GuardedSwapParams {
  userPubkey: PublicKey;
  symbol: string;
  side: 'buy' | 'sell';
  amountInUi: number; // dUSDC if BUY, dSTOCKx if SELL
  minAmountOutUi: number; // minimum dSTOCKx if BUY, minimum dUSDC if SELL
  expectedOraclePriceUsd: number;
  autoInitPolicy?: { maxOrderUsd: number; maxSlippageBps: number };
}

export async function buildGuardedSwapTx(
  connection: Connection,
  params: GuardedSwapParams
): Promise<{ tx: Transaction; asset: DevnetAssetManifest; policyPda: PublicKey }> {
  const asset = getDevnetAssetBySymbol(params.symbol);
  if (!asset) {
    throw new Error(`No Devnet SPL vault registered for ${params.symbol}`);
  }

  const stockMintPk = new PublicKey(asset.stockMint);
  const vaultPda = new PublicKey(asset.vaultPda);
  const policyPda = getUserRiskPolicyPda(params.userPubkey);
  const usdcVaultPk = new PublicKey(asset.usdcVault);
  const stockVaultPk = new PublicKey(asset.stockVault);
  const userUsdcAta = getAssociatedTokenAddressSync(DEVNET_DUSDC_MINT, params.userPubkey);
  const userStockAta = getAssociatedTokenAddressSync(stockMintPk, params.userPubkey);

  const tx = new Transaction();
  tx.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 2_000 }));
  const [existingPolicy, usdcBalResp, stockBalResp] = await Promise.all([
    connection.getAccountInfo(policyPda, 'confirmed'),
    params.side === 'buy'
      ? connection.getTokenAccountBalance(userUsdcAta, 'confirmed').catch(() => null)
      : Promise.resolve(null),
    params.side === 'sell'
      ? connection.getTokenAccountBalance(userStockAta, 'confirmed').catch(() => null)
      : Promise.resolve(null),
  ]);

  if (params.side === 'buy') {
    const currentUsdcUi = Number(usdcBalResp?.value?.uiAmount ?? 0);
    if (currentUsdcUi < params.amountInUi) {
      const shortfall = params.amountInUi - currentUsdcUi;
      if (shortfall > 10_000) {
        throw new Error(
          `Insufficient Devnet dUSDC balance (${currentUsdcUi.toFixed(2)} available, ${params.amountInUi.toFixed(2)} needed). Max auto-faucet top-up is 10,000 dUSDC per transaction.`
        );
      }
      // Auto-mint needed Devnet dUSDC in the same atomic transaction so first-time wallets succeed in 1 click
      const topUpAmount = Math.min(10_000, Math.max(1000, Math.ceil(shortfall + 50)));
      tx.add(createFaucetMintUsdcInstruction(params.userPubkey, topUpAmount));
    }
  } else {
    const currentStockUi = Number(stockBalResp?.value?.uiAmount ?? 0);
    if (currentStockUi < params.amountInUi) {
      throw new Error(
        `Insufficient Devnet ${asset.displaySymbol} balance (${currentStockUi.toFixed(4)} available, ${params.amountInUi.toFixed(4)} required). Buy ${asset.displaySymbol} on Devnet first.`
      );
    }
  }

  if (!existingPolicy && params.autoInitPolicy) {
    tx.add(
      createUpsertPolicyInstruction(params.userPubkey, {
        maxOrderUsd: params.autoInitPolicy.maxOrderUsd,
        maxSlippageBps: params.autoInitPolicy.maxSlippageBps,
        paused: false,
      })
    );
  }

  const sideByte = params.side === 'buy' ? 0 : 1;
  const amountInMicro = BigInt(Math.max(1, Math.round(params.amountInUi * 1_000_000)));
  const minOutMicro = BigInt(Math.max(1, Math.round(params.minAmountOutUi * 1_000_000)));
  const expectedPriceMicro = BigInt(
    Math.max(0, Math.round(params.expectedOraclePriceUsd * 1_000_000))
  );

  tx.add(
    new TransactionInstruction({
      programId: MITIGATOR_PROGRAM_ID,
      keys: [
        { pubkey: params.userPubkey, isSigner: true, isWritable: true },
        { pubkey: DEVNET_CONFIG_PDA, isSigner: false, isWritable: false },
        { pubkey: DEVNET_DUSDC_MINT, isSigner: false, isWritable: false },
        { pubkey: stockMintPk, isSigner: false, isWritable: false },
        { pubkey: vaultPda, isSigner: false, isWritable: true },
        { pubkey: policyPda, isSigner: false, isWritable: true },
        { pubkey: usdcVaultPk, isSigner: false, isWritable: true },
        { pubkey: stockVaultPk, isSigner: false, isWritable: true },
        { pubkey: userUsdcAta, isSigner: false, isWritable: true },
        { pubkey: userStockAta, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: concatBytes(
        DISC_EXECUTE_GUARDED_SWAP,
        [sideByte],
        encodeU64(amountInMicro),
        encodeU64(minOutMicro),
        encodeU64(expectedPriceMicro)
      ),
    })
  );

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('finalized');
  tx.feePayer = params.userPubkey;
  tx.recentBlockhash = blockhash;
  tx.lastValidBlockHeight = lastValidBlockHeight;

  return { tx, asset, policyPda };
}

export interface SimulationReport {
  ok: boolean;
  unitsConsumed: number;
  error?: string;
  logs: string[];
}

export async function simulateTransactionPreflight(
  connection: Connection,
  tx: Transaction
): Promise<SimulationReport> {
  try {
    const sim = await connection.simulateTransaction(tx);
    const logs = sim.value.logs || [];
    if (sim.value.err) {
      return {
        ok: false,
        unitsConsumed: sim.value.unitsConsumed || 0,
        error: parseMitigatorProgramError(JSON.stringify(sim.value.err), logs),
        logs,
      };
    }
    return {
      ok: true,
      unitsConsumed: sim.value.unitsConsumed || 0,
      logs,
    };
  } catch (e) {
    return {
      ok: false,
      unitsConsumed: 0,
      error: parseMitigatorProgramError(e),
      logs: [],
    };
  }
}

export function getBrowserWalletProvider(walletType?: string | null): any {
  if (typeof window === 'undefined') return null;
  const win = window as any;
  if (walletType === 'phantom') return win.phantom?.solana || win.solana;
  if (walletType === 'solflare') return win.solflare;
  if (walletType === 'backpack') return win.backpack?.solana || win.backpack;
  return win.phantom?.solana || win.solana || win.solflare || win.backpack?.solana || win.backpack;
}

async function pollSignatureConfirmation(
  connection: Connection,
  signature: string,
  rawTxBytes?: Buffer | Uint8Array
): Promise<void> {
  const maxAttempts = 45;
  for (let i = 0; i < maxAttempts; i++) {
    const statusResp = await connection
      .getSignatureStatuses([signature], { searchTransactionHistory: true })
      .catch(() => null);
    const status = statusResp?.value?.[0];
    if (status) {
      if (status.err) {
        throw new Error(parseMitigatorProgramError(JSON.stringify(status.err)));
      }
      if (
        status.confirmationStatus === 'confirmed' ||
        status.confirmationStatus === 'finalized'
      ) {
        return;
      }
    }
    if (rawTxBytes && i > 0 && i % 4 === 0) {
      await connection
        .sendRawTransaction(rawTxBytes, { skipPreflight: true, maxRetries: 2 })
        .catch(() => {});
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(
    `Transaction ${signature} confirmation timed out on Devnet. Check Explorer to verify if it landed.`
  );
}

export async function signAndSendMitigatorTransaction(
  connection: Connection,
  tx: Transaction,
  walletType?: string | null
): Promise<string> {
  const provider = getBrowserWalletProvider(walletType);
  if (!provider) {
    throw new Error('No connected Solana wallet extension found (Phantom, Solflare, or Backpack).');
  }

  // Run mandatory pre-flight simulation first so policy rejections return clear errors before signing
  const sim = await simulateTransactionPreflight(connection, tx);
  if (!sim.ok) {
    throw new Error(sim.error || 'Pre-flight simulation rejected by MITIGATOR on-chain guardrails.');
  }

  // Refresh finalized blockhash right before wallet prompt so user approval time does not expire the tx
  const fresh = await connection.getLatestBlockhash('finalized').catch(() => null);
  if (fresh) {
    tx.recentBlockhash = fresh.blockhash;
    tx.lastValidBlockHeight = fresh.lastValidBlockHeight;
  }

  let signature = '';
  let rawTxBytes: Buffer | Uint8Array | undefined;
  try {
    if (typeof provider.signTransaction === 'function') {
      const signedTx = await provider.signTransaction(tx);
      const bytes = signedTx.serialize();
      rawTxBytes = bytes;
      signature = await connection.sendRawTransaction(bytes, {
        skipPreflight: true,
        maxRetries: 5,
      });
    } else if (typeof provider.signAndSendTransaction === 'function') {
      const res = await provider.signAndSendTransaction(tx);
      signature = typeof res === 'string' ? res : res?.signature || '';
    } else {
      throw new Error('Connected wallet provider does not support transaction signing.');
    }

    await pollSignatureConfirmation(connection, signature, rawTxBytes);
    return signature;
  } catch (err: any) {
    throw new Error(parseMitigatorProgramError(err));
  }
}
