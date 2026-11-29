import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserProfile, saveUserProfile } from '@/lib/services/user-profile';
import { isSupabaseConfigured } from '@/lib/services/supabase';

const ProfileUpdateSchema = z.object({
  walletAddress: z.string().min(2).max(64),
  displayName: z.string().min(1).max(64),
  avatarUrl: z.string().max(300).optional(),
  riskTolerance: z.enum(['conservative', 'balanced', 'aggressive']).default('balanced'),
  maxSlippagePct: z.number().positive().max(20),
  maxOrderSizeUsd: z.number().min(1).max(10_000_000),
  watchlist: z.array(z.string().max(16)).max(32),
  email: z.string().max(120).optional(),
  telegramHandle: z.string().max(64).optional(),
  notifications: z
    .object({
      pegDeviation: z.boolean().default(true),
      secFilings: z.boolean().default(true),
      riskDeterioration: z.boolean().default(true),
    })
    .default({ pegDeviation: true, secFilings: true, riskDeterioration: true }),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const wallet = searchParams.get('wallet') || 'guest';
  const profile = await getUserProfile(wallet);
  return NextResponse.json({
    profile,
    supabaseConfigured: isSupabaseConfigured(),
  });
}

export async function POST(req: Request) {
  try {
    const json = await req.json();
    const parsed = ProfileUpdateSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid profile payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const ok = await saveUserProfile({
      ...parsed.data,
      createdAt: parsed.data.createdAt || now,
      updatedAt: now,
    });

    return NextResponse.json({
      success: ok,
      supabaseConfigured: isSupabaseConfigured(),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to persist user profile' },
      { status: 500 }
    );
  }
}
