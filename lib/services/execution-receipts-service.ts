import { getServerSupabase, getSupabase } from './supabase';

export interface ExecutionReceipt {
  id: string;
  walletAddress: string;
  txSignature: string;
  network: string;
  instructionName: 'execute_guarded_swap' | 'upsert_risk_policy' | 'faucet_mint_usdc';
  symbol: string | null;
  side: 'buy' | 'sell' | 'policy' | 'faucet' | null;
  amountIn: number;
  amountOut: number;
  oraclePriceUsd: number;
  feeUsdc: number;
  riskScoreAtExec: number | null;
  policyMaxOrderUsd: number | null;
  policyMaxSlippageBps: number | null;
  status: string;
  createdAt: string;
}

function mapRow(row: Record<string, any>): ExecutionReceipt {
  return {
    id: String(row.id),
    walletAddress: String(row.wallet_address),
    txSignature: String(row.tx_signature),
    network: String(row.network || 'devnet'),
    instructionName: row.instruction_name,
    symbol: row.symbol ?? null,
    side: row.side ?? null,
    amountIn: Number(row.amount_in ?? 0),
    amountOut: Number(row.amount_out ?? 0),
    oraclePriceUsd: Number(row.oracle_price_usd ?? 0),
    feeUsdc: Number(row.fee_usdc ?? 0),
    riskScoreAtExec: row.risk_score_at_exec !== null ? Number(row.risk_score_at_exec) : null,
    policyMaxOrderUsd: row.policy_max_order_usd !== null ? Number(row.policy_max_order_usd) : null,
    policyMaxSlippageBps:
      row.policy_max_slippage_bps !== null ? Number(row.policy_max_slippage_bps) : null,
    status: String(row.status || 'confirmed'),
    createdAt: String(row.created_at),
  };
}

export async function listExecutionReceipts(walletAddress?: string): Promise<ExecutionReceipt[]> {
  const client = typeof window === 'undefined' ? getServerSupabase() : getSupabase();
  if (!client) return [];

  let query = client
    .from('execution_receipts')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);

  if (walletAddress) {
    query = query.eq('wallet_address', walletAddress);
  }

  const { data, error } = await query;
  if (error) {
    console.warn('[ExecutionReceipts] Query error:', error.message);
    return [];
  }
  return (data || []).map(mapRow);
}

export async function recordExecutionReceipt(input: {
  walletAddress: string;
  txSignature: string;
  network?: string;
  instructionName: 'execute_guarded_swap' | 'upsert_risk_policy' | 'faucet_mint_usdc';
  symbol?: string | null;
  side?: 'buy' | 'sell' | 'policy' | 'faucet' | null;
  amountIn?: number;
  amountOut?: number;
  oraclePriceUsd?: number;
  feeUsdc?: number;
  riskScoreAtExec?: number | null;
  policyMaxOrderUsd?: number | null;
  policyMaxSlippageBps?: number | null;
}): Promise<ExecutionReceipt | null> {
  const client = typeof window === 'undefined' ? getServerSupabase() : getSupabase();
  if (!client) return null;

  const { data, error } = await client
    .from('execution_receipts')
    .upsert(
      {
        wallet_address: input.walletAddress,
        tx_signature: input.txSignature,
        network: input.network || 'devnet',
        instruction_name: input.instructionName,
        symbol: input.symbol ?? null,
        side: input.side ?? null,
        amount_in: input.amountIn ?? 0,
        amount_out: input.amountOut ?? 0,
        oracle_price_usd: input.oraclePriceUsd ?? 0,
        fee_usdc: input.feeUsdc ?? 0,
        risk_score_at_exec: input.riskScoreAtExec ?? null,
        policy_max_order_usd: input.policyMaxOrderUsd ?? null,
        policy_max_slippage_bps: input.policyMaxSlippageBps ?? null,
        status: 'confirmed',
      },
      { onConflict: 'tx_signature' }
    )
    .select()
    .single();

  if (error) {
    console.warn('[ExecutionReceipts] Insert error:', error.message);
    return null;
  }
  return data ? mapRow(data) : null;
}
