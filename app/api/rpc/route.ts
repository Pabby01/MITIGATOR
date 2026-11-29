import { NextResponse } from 'next/server';

const ALLOWED_RPC_METHODS = new Set([
  'getAccountInfo',
  'getMultipleAccounts',
  'getBalance',
  'getLatestBlockhash',
  'getTokenAccountBalance',
  'getParsedTokenAccountsByOwner',
  'getTokenAccountsByOwner',
  'getSignatureStatuses',
  'getTransaction',
  'getMinimumBalanceForRentExemption',
  'getFeeForMessage',
  'sendTransaction',
  'simulateTransaction',
  'getSlot',
  'getBlockHeight',
  'getVersion',
  'getEpochInfo',
]);

// Simple per-instance sliding window rate limit (prevents public RPC abuse)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxReq = 120, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxReq) return false;
  entry.count += 1;
  return true;
}

const MAINNET_RPC_NODES = [
  process.env.NEXT_PUBLIC_SOLANA_MAINNET_RPC,
  'https://solana-rpc.publicnode.com',
  'https://api.mainnet-beta.solana.com',
].filter(Boolean) as string[];

const DEVNET_RPC_NODES = [
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL,
  'https://api.devnet.solana.com',
  'https://solana-devnet-rpc.publicnode.com',
].filter(Boolean) as string[];

export async function POST(req: Request) {
  try {
    const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    if (!checkRateLimit(clientIp)) {
      return NextResponse.json(
        { jsonrpc: '2.0', error: { code: -32029, message: 'RPC proxy rate limit exceeded' } },
        { status: 429 }
      );
    }

    const body = await req.json();
    const { searchParams } = new URL(req.url);
    const network =
      searchParams.get('network') ||
      (process.env.NEXT_PUBLIC_SOLANA_NETWORK === 'mainnet-beta' ? 'mainnet-beta' : 'devnet');

    const method = body?.method;
    if (body?.jsonrpc !== '2.0' || typeof method !== 'string' || !ALLOWED_RPC_METHODS.has(method)) {
      return NextResponse.json(
        { jsonrpc: '2.0', id: body?.id ?? null, error: { code: -32601, message: 'RPC method not permitted' } },
        { status: 400 }
      );
    }

    const nodes = network === 'mainnet-beta' ? MAINNET_RPC_NODES : DEVNET_RPC_NODES;
    let lastError: any = null;

    for (const rpcUrl of nodes) {
      try {
        const res = await fetch(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          cache: 'no-store',
        });

        if (res.status === 401 || res.status === 403 || res.status === 429) {
          continue;
        }
        const json = await res.json();
        return NextResponse.json(json, { status: res.status });
      } catch (e) {
        lastError = e;
      }
    }

    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: body?.id ?? null,
        error: { code: -32002, message: lastError?.message || 'All upstream Solana RPC nodes failed' },
      },
      { status: 502 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { jsonrpc: '2.0', error: { code: -32700, message: err?.message || 'Invalid JSON-RPC payload' } },
      { status: 400 }
    );
  }
}
