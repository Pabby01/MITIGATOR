import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  listExecutionReceipts,
  recordExecutionReceipt,
} from '@/lib/services/execution-receipts-service';

const ReceiptSchema = z.object({
  walletAddress: z.string().min(32).max(64),
  txSignature: z.string().min(32).max(128),
  network: z.enum(['devnet', 'mainnet-beta']).default('devnet'),
  instructionName: z.enum(['execute_guarded_swap', 'upsert_risk_policy', 'faucet_mint_usdc']),
  symbol: z.string().max(16).nullable().optional(),
  side: z.enum(['buy', 'sell', 'policy', 'faucet']).nullable().optional(),
  amountIn: z.number().nonnegative().optional(),
  amountOut: z.number().nonnegative().optional(),
  oraclePriceUsd: z.number().nonnegative().optional(),
  feeUsdc: z.number().nonnegative().optional(),
  riskScoreAtExec: z.number().int().min(0).max(100).nullable().optional(),
  policyMaxOrderUsd: z.number().nonnegative().nullable().optional(),
  policyMaxSlippageBps: z.number().int().min(1).max(5000).nullable().optional(),
});

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const wallet = searchParams.get('wallet') || undefined;
  const receipts = await listExecutionReceipts(wallet);
  return NextResponse.json({ receipts, count: receipts.length });
}

export async function POST(req: Request) {
  try {
    const json = await req.json();
    const parsed = ReceiptSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid receipt payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const receipt = await recordExecutionReceipt(parsed.data);
    return NextResponse.json({
      success: true,
      persisted: Boolean(receipt),
      receipt,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to record execution receipt' },
      { status: 500 }
    );
  }
}
