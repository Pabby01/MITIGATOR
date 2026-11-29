'use client';

import { useState, useEffect } from 'react';
import { ShieldCheck, Wallet, Bell, Eye, Zap, Globe, Sun, Moon, User, ExternalLink, Loader2 } from 'lucide-react';
import { Connection, PublicKey } from '@solana/web3.js';
import { GlassPanel } from '@/components/shared/GlassPanel';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { PageTipSection } from '@/components/shared/PageTipSection';
import { useSolanaWallet, SOLANA_CONFIG } from '@/lib/services/solana-wallet';
import { getSolanaRpcUrl } from '@/lib/services/solana-transaction';
import { getUserProfile, saveUserProfile, UserProfile } from '@/lib/services/user-profile';
import {
  buildUpsertRiskPolicyTx,
  fetchUserRiskPolicy,
  OnChainRiskPolicy,
  signAndSendMitigatorTransaction,
} from '@/lib/services/mitigator-protocol';
import { cn } from '@/lib/utils';

export default function SettingsPage() {
  const { connected, address, shortAddress, balanceSol, walletType, network, setNetwork, disconnect, setIsModalOpen } = useSolanaWallet();
  const [reducedMotion, setReducedMotion] = useState(false);
  const [notifications, setNotifications] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [webglFallback, setWebglFallback] = useState(false);

  // Profile & On-Chain UserRiskPolicy states
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [displayName, setDisplayName] = useState('Solana Trader');
  const [riskTolerance, setRiskTolerance] = useState<'conservative' | 'balanced' | 'aggressive'>('balanced');
  const [maxOrderSize, setMaxOrderSize] = useState(5000);
  const [maxSlippage, setMaxSlippage] = useState(0.5);
  const [policyPaused, setPolicyPaused] = useState(false);
  const [onChainPolicy, setOnChainPolicy] = useState<OnChainRiskPolicy | null>(null);
  const [isSyncingPolicy, setIsSyncingPolicy] = useState(false);
  const [policyTxSig, setPolicyTxSig] = useState<string | null>(null);
  const [policyError, setPolicyError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [isSupabaseActive, setIsSupabaseActive] = useState(false);

  useEffect(() => {
    fetch(`/api/profile?wallet=${encodeURIComponent(address || 'guest')}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (typeof data?.supabaseConfigured === 'boolean') {
          setIsSupabaseActive(data.supabaseConfigured);
        }
        const p: UserProfile | undefined = data?.profile;
        if (p) {
          setProfile(p);
          setDisplayName(p.displayName);
          setRiskTolerance(p.riskTolerance);
          setMaxOrderSize(p.maxOrderSizeUsd);
          setMaxSlippage(p.maxSlippagePct);
        }
      })
      .catch(() => {
        getUserProfile(address || 'guest').then((p) => {
          setProfile(p);
          setDisplayName(p.displayName);
          setRiskTolerance(p.riskTolerance);
          setMaxOrderSize(p.maxOrderSizeUsd);
          setMaxSlippage(p.maxSlippagePct);
        });
      });
    if (connected && address) {
      const conn = new Connection(getSolanaRpcUrl('devnet'), 'confirmed');
      fetchUserRiskPolicy(conn, new PublicKey(address))
        .then((pol) => {
          setOnChainPolicy(pol);
          if (pol.exists) {
            setMaxOrderSize(pol.maxOrderUsd);
            setMaxSlippage(Number((pol.maxSlippageBps / 100).toFixed(2)));
            setPolicyPaused(pol.paused);
          }
        })
        .catch(() => {});
    }
  }, [address, connected]);

  const handleSyncOnChainPolicy = async () => {
    if (!connected || !address) {
      setIsModalOpen(true);
      return;
    }
    setIsSyncingPolicy(true);
    setPolicyError(null);
    setPolicyTxSig(null);
    try {
      const conn = new Connection(`${window.location.origin}/api/rpc?network=devnet`, 'confirmed');
      const userPk = new PublicKey(address);
      const slippageBps = Math.max(1, Math.min(2000, Math.round(maxSlippage * 100)));
      const tx = await buildUpsertRiskPolicyTx(conn, userPk, {
        maxOrderUsd: maxOrderSize,
        maxSlippageBps: slippageBps,
        paused: policyPaused,
      });
      const sig = await signAndSendMitigatorTransaction(conn, tx, walletType);
      setPolicyTxSig(sig);

      await handleSaveProfile();
      const updatedPol = await fetchUserRiskPolicy(conn, userPk).catch(() => null);
      if (updatedPol) setOnChainPolicy(updatedPol);

      fetch('/api/receipts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          walletAddress: address,
          txSignature: sig,
          network: 'devnet',
          instructionName: 'upsert_risk_policy',
          side: 'policy',
          policyMaxOrderUsd: maxOrderSize,
          policyMaxSlippageBps: slippageBps,
        }),
      }).catch(() => {});
    } catch (err: any) {
      setPolicyError(err?.message || 'Failed to sync on-chain UserRiskPolicy PDA');
    } finally {
      setIsSyncingPolicy(false);
    }
  };

  const handleSaveProfile = async () => {
    const updated: UserProfile = {
      walletAddress: address || 'guest',
      displayName,
      riskTolerance,
      maxOrderSizeUsd: maxOrderSize,
      maxSlippagePct: maxSlippage,
      watchlist: profile?.watchlist || ['NVDAx', 'TSLAx', 'AAPLx'],
      notifications: profile?.notifications || {
        pegDeviation: true,
        secFilings: true,
        riskDeterioration: true,
      },
      createdAt: profile?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await saveUserProfile(updated);
    setProfile(updated);
    setSaveStatus('Saved & Synced');
    setTimeout(() => setSaveStatus(null), 3000);
  };

  return (
    <div className="p-4 sm:p-6 pb-12 max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Preferences, display, and safety configuration</p>
      </div>

      {/* Interactive Guide & Defense Section */}
      <PageTipSection
        pageTitle="Platform Settings & Trading Guardrails"
        subtitle="How personal risk limits, cluster switching, and client-side preferences operate"
        badge="System Config"
        storageKey="settings"
        tips={[
          {
            title: 'Personal Risk Thresholds',
            description:
              'Define strict account-level rules: maximum individual order size in USD, maximum acceptable slippage cap, and investment risk profile (Conservative, Balanced, Aggressive).',
            badge: 'Policy Enforcement',
          },
          {
            title: 'Solana Devnet / Mainnet Environment',
            description:
              'Switch effortlessly between Solana Devnet (for zero-risk testing with simulated tokens) and Mainnet-Beta (for live institutional settlement).',
            badge: 'Cluster Switcher',
          },
          {
            title: 'Non-Custodial Persistence',
            description:
              'Settings and watchlist preferences are saved locally and synced with optional Supabase persistence tied directly to your cryptographic wallet address.',
            badge: 'Sovereign Identity',
          },
        ]}
        hackathonDefense="Security starts at the edge. MITIGATOR enforces user-configured maximum order limits and slippage bounds directly within the client before transactions are constructed, guaranteeing users cannot inadvertently exceed their personal risk tolerances."
      />

      {/* Wallet */}
      <GlassPanel className="p-4 sm:p-5">
        <div className="flex items-center gap-2 mb-4">
          <Wallet className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold tracking-wide">Wallet Connection</h2>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/30 p-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 shrink-0 rounded-full bg-gradient-to-br from-primary/30 to-accent/30 flex items-center justify-center">
              <Wallet className="h-4 w-4 text-primary" />
            </div>
            <div className="min-w-0">
              {connected && address ? (
                <>
                  <p className="text-sm font-medium font-mono truncate">{shortAddress}</p>
                  <p className="text-xs text-emerald-400 font-mono truncate">
                    {balanceSol.toFixed(3)} SOL · {network === 'devnet' ? 'Solana Devnet' : 'Solana Mainnet'}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium">No Wallet Connected</p>
                  <p className="text-xs text-muted-foreground">
                    Connect Phantom, Solflare, or Backpack for live trading
                  </p>
                </>
              )}
            </div>
          </div>
          {connected ? (
            <button
              type="button"
              onClick={() => disconnect()}
              className="w-full sm:w-auto shrink-0 rounded-xl border border-border bg-card/60 px-4 py-2 text-xs font-semibold text-muted-foreground hover:text-red-400 hover:border-red-500/40 hover:bg-red-500/10 transition-all"
            >
              Disconnect
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="w-full sm:w-auto shrink-0 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold px-4 py-2 text-xs transition-all shadow-xs"
            >
              Connect Wallet
            </button>
          )}
        </div>
      </GlassPanel>

      {/* User Profile & Persona */}
      <GlassPanel className="p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-emerald-400 shrink-0" />
            <h2 className="text-sm font-semibold tracking-wide">Trader Profile & Risk Persona</h2>
          </div>
          <span className="self-start sm:self-auto text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            {isSupabaseActive ? 'Supabase Sync Active' : 'Client Storage (Encrypted Local)'}
          </span>
        </div>

        <div className="space-y-4">
          <div>
            <label className="text-xs text-muted-foreground block mb-1.5">Trader Alias / Name</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Satoshi.sol"
              className="w-full h-10 rounded-xl bg-background/60 border border-border px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-muted-foreground block mb-1.5">Risk Persona</label>
              <select
                value={riskTolerance}
                onChange={(e) => setRiskTolerance(e.target.value as any)}
                className="w-full h-10 rounded-xl bg-background/60 border border-border px-3 pr-8 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all"
              >
                <option value="conservative">Conservative (Safe)</option>
                <option value="balanced">Balanced (Guardrails)</option>
                <option value="aggressive">Aggressive (Degen)</option>
              </select>
            </div>

            <div>
              <label className="text-xs text-muted-foreground block mb-1.5">Max Order Size Cap</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
                <input
                  type="number"
                  value={maxOrderSize}
                  onChange={(e) => setMaxOrderSize(Number(e.target.value))}
                  className="w-full h-10 rounded-xl bg-background/60 border border-border pl-7 pr-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all"
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-muted-foreground block mb-1.5">Max Slippage Cap</label>
              <div className="relative">
                <input
                  type="number"
                  step="0.05"
                  value={maxSlippage}
                  onChange={(e) => setMaxSlippage(Number(e.target.value))}
                  className="w-full h-10 rounded-xl bg-background/60 border border-border px-3 pr-8 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">%</span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-border/50 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="text-xs text-muted-foreground min-w-0">
              {saveStatus ? (
                <span className="text-emerald-400 font-medium">{saveStatus}</span>
              ) : onChainPolicy?.exists ? (
                <span className="font-mono text-cyan-400 break-all">
                  On-Chain PDA Active: {onChainPolicy.pda.slice(0, 6)}...{onChainPolicy.pda.slice(-4)} ({onChainPolicy.tradeCount} swaps)
                </span>
              ) : (
                'Profile preferences govern pre-trade execution guardrails.'
              )}
            </div>
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPolicyPaused((p) => !p)}
                className={cn(
                  'h-9 rounded-xl border px-3.5 text-xs font-semibold transition-all inline-flex items-center justify-center gap-2',
                  policyPaused
                    ? 'border-red-500/40 bg-red-500/15 text-red-400 hover:bg-red-500/25'
                    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                )}
              >
                <span className={cn('h-1.5 w-1.5 rounded-full', policyPaused ? 'bg-red-400' : 'bg-emerald-400 animate-pulse')} />
                Kill Switch: {policyPaused ? 'PAUSED' : 'ACTIVE'}
              </button>
              <button
                type="button"
                onClick={handleSyncOnChainPolicy}
                disabled={isSyncingPolicy}
                className="h-9 rounded-xl border border-primary/40 bg-primary/10 hover:bg-primary/20 disabled:opacity-60 text-primary font-semibold px-3.5 text-xs transition-all inline-flex items-center justify-center gap-1.5"
              >
                {isSyncingPolicy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
                Sync On-Chain PDA
              </button>
              <button
                type="button"
                onClick={handleSaveProfile}
                className="h-9 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold px-4 text-xs transition-all shadow-sm inline-flex items-center justify-center"
              >
                Save Profile
              </button>
            </div>
          </div>
          {policyError && (
            <p className="text-xs text-red-400 font-mono mt-1">{policyError}</p>
          )}
          {policyTxSig && (
            <a
              href={`https://solscan.io/tx/${policyTxSig}?cluster=devnet`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-mono text-emerald-400 hover:underline mt-1"
            >
              On-Chain Policy Synced ({policyTxSig.slice(0, 8)}...) <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </GlassPanel>

      {/* Display */}
      <GlassPanel className="p-4 sm:p-5">
        <div className="flex items-center gap-2 mb-4">
          <Eye className="h-4 w-4 text-cyan-400" />
          <h2 className="text-sm font-semibold tracking-wide">Display & Performance</h2>
        </div>
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-border/50 bg-background/30 px-3.5 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">Theme</p>
              <p className="text-xs text-muted-foreground">Toggle between dark and light mode</p>
            </div>
            <div className="shrink-0">
              <ThemeToggle />
            </div>
          </div>
          <ToggleRow
            label="Reduced Motion"
            desc="Minimize animations and 3D effects"
            value={reducedMotion}
            onChange={setReducedMotion}
          />
          <ToggleRow
            label="WebGL Fallback"
            desc="Use 2D fallback for low-performance devices"
            value={webglFallback}
            onChange={setWebglFallback}
          />
          <ToggleRow
            label="Auto-Refresh Data"
            desc="Automatically refresh market data every 5 seconds"
            value={autoRefresh}
            onChange={setAutoRefresh}
          />
        </div>
      </GlassPanel>

      {/* Notifications */}
      <GlassPanel className="p-4 sm:p-5">
        <div className="flex items-center gap-2 mb-4">
          <Bell className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-semibold tracking-wide">Notifications</h2>
        </div>
        <ToggleRow
          label="Push Notifications"
          desc="Receive alerts for triggered conditions"
          value={notifications}
          onChange={setNotifications}
        />
      </GlassPanel>

      {/* Safety */}
      <GlassPanel className="p-4 sm:p-5">
        <div className="flex items-center gap-2 mb-4">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold tracking-wide">Safety</h2>
        </div>
        <div className="space-y-2.5 text-sm">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/30 px-3.5 py-3">
            <div className="min-w-0">
              <p className="font-medium">Max Slippage Default</p>
              <p className="text-xs text-muted-foreground">Default slippage tolerance for all trades</p>
            </div>
            <span className="font-mono font-semibold tabular-nums shrink-0">0.50%</span>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/30 px-3.5 py-3">
            <div className="min-w-0">
              <p className="font-medium">Event Blackout</p>
              <p className="text-xs text-muted-foreground">Pause trading around earnings and major events</p>
            </div>
            <span className="text-emerald-400 text-xs font-medium inline-flex items-center gap-1 shrink-0"><ShieldCheck className="h-3.5 w-3.5" /> Enabled</span>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/30 px-3.5 py-3">
            <div className="min-w-0">
              <p className="font-medium">Human Approval</p>
              <p className="text-xs text-muted-foreground">Require manual confirmation for all trades</p>
            </div>
            <span className="text-emerald-400 text-xs font-medium inline-flex items-center gap-1 shrink-0"><ShieldCheck className="h-3.5 w-3.5" /> Required</span>
          </div>
        </div>
      </GlassPanel>

      {/* Network */}
      <GlassPanel className="p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 mb-4">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-violet-400 shrink-0" />
            <h2 className="text-sm font-semibold tracking-wide">Solana Cluster & Network</h2>
          </div>
          <span className="text-[11px] font-mono text-muted-foreground">Configurable in .env or switch live</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setNetwork('devnet')}
            className={cn(
              "flex items-start justify-between gap-3 p-3.5 rounded-xl border text-left transition-all",
              network === 'devnet'
                ? "border-amber-500/50 bg-amber-500/10 ring-1 ring-amber-500/30"
                : "border-border hover:border-border/80 bg-card/40"
            )}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-foreground">Solana Devnet</span>
                {network === 'devnet' && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-medium">Active</span>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">Recommended for testing, airdrops & simulated orders</p>
              <p className="text-[10px] font-mono text-amber-400/80 mt-1.5 break-all">dUSDC: {SOLANA_CONFIG.devnet.usdcMint}</p>
            </div>
            <span className={cn("h-2 w-2 rounded-full mt-1 shrink-0", network === 'devnet' ? "bg-amber-400 animate-pulse" : "bg-muted")} />
          </button>

          <button
            type="button"
            onClick={() => setNetwork('mainnet-beta')}
            className={cn(
              "flex items-start justify-between gap-3 p-3.5 rounded-xl border text-left transition-all",
              network === 'mainnet-beta'
                ? "border-emerald-500/50 bg-emerald-500/10 ring-1 ring-emerald-500/30"
                : "border-border hover:border-border/80 bg-card/40"
            )}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-foreground">Solana Mainnet</span>
                {network === 'mainnet-beta' && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-medium">Active</span>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">Live production trading with real capital & tokenized shares</p>
              <p className="text-[10px] font-mono text-emerald-400/80 mt-1.5 break-all">USDC: {SOLANA_CONFIG['mainnet-beta'].usdcMint}</p>
            </div>
            <span className={cn("h-2 w-2 rounded-full mt-1 shrink-0", network === 'mainnet-beta' ? "bg-emerald-400 animate-pulse" : "bg-muted")} />
          </button>
        </div>
      </GlassPanel>

      <div className="flex items-center gap-2.5 rounded-xl border border-border/70 bg-card/30 p-3.5 text-xs text-muted-foreground">
        <Zap className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
        <span>MITIGATOR never stores your seed phrase, private key, or wallet credentials. All signing happens client-side.</span>
      </div>
    </div>
  );
}

function ToggleRow({ label, desc, value, onChange }: { label: string; desc: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-border/50 bg-background/30 px-3.5 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="text-xs text-muted-foreground">{desc}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={label}
        onClick={() => onChange(!value)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent p-0.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          value ? 'bg-emerald-500' : 'bg-muted-foreground/30 hover:bg-muted-foreground/40'
        )}
      >
        <span
          className={cn(
            'pointer-events-none block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200',
            value ? 'translate-x-5' : 'translate-x-0'
          )}
        />
      </button>
    </div>
  );
}
