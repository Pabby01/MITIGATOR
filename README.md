# MITIGATOR — Solana Tokenized Equities Intelligence & Guarded Execution Router

<div align="center">

[![Solana](https://img.shields.io/badge/Solana-Devnet%20Program%20Deployed-14F195?logo=solana&logoColor=black&style=for-the-badge)](https://solscan.io/account/6c8Sq6u5a5vyU2S5kvohGTnHwD1xK9fAoJJR6xayvJpc?cluster=devnet)
[![Next.js 15.5](https://img.shields.io/badge/Next.js%2015.5-App%20Router-000000?logo=next.js&logoColor=white&style=for-the-badge)](https://nextjs.org)
[![Rust Pinocchio](https://img.shields.io/badge/Rust%20Pinocchio-no__std%20sBPF-CE422B?logo=rust&logoColor=white&style=for-the-badge)](programs/mitigator_protocol/src/lib.rs)
[![Supabase](https://img.shields.io/badge/Supabase-Backend--Only%20Postgres-3ECF8E?logo=supabase&logoColor=white&style=for-the-badge)](supabase/schema.sql)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](LICENSE)

**Dev3pack Global Hackathon 2026 • Official Submission**  
*The Bloomberg + Guarded On-Chain Execution Router for Tokenized Equities on Solana.*

[Program Addresses](#-deployed-solana-devnet-program--spl-token-addresses) • [Architecture](#-system-architecture--security-model) • [Features](#-key-features) • [Setup](#-quick-start--local-setup) • [Judging Guide](#-hackathon-judging-verification-script)

</div>

---

## 📖 Executive Summary

Tokenizing US equities (`NVDA`, `AAPL`, `TSLA`, `MSFT`, `AMZN`, `GOOGL`, `META`, `COIN`) on Solana unlocks 24/7 fractional trading and sub-second settlement, but retail and emerging-market traders face real structural hazards:

1. **Unbounded Slippage & Off-Hours Oracle Drift:** Solana pools trade 24/7 while NASDAQ/NYSE close overnight and on weekends.
2. **Unchecked Order Sizing & Missing Kill Switches:** Users can sign transactions that violate personal position limits or trade during high volatility.
3. **Fragmented Verification & Data Opacity:** Traders lack unified access to SEC EDGAR filings, multi-venue DEX quotes, and verifiable custody provenance.

**MITIGATOR** solves this by pairing a **quantitative intelligence & agentic risk terminal** with a **custom `#![no_std]` Solana Rust program (`mitigator_protocol`)** that enforces per-wallet `UserRiskPolicy` PDAs directly on-chain before executing SPL Token vault swaps.

> **Core Mantra:** *“Know the risk. Before you trade.”*

---

## ⛓️ Deployed Solana Devnet Program & SPL Token Addresses

Written in `#![no_std]` Rust using **Pinocchio (`0.12.0`)**, compiled with `cargo-build-sbpf`, and deployed to **Solana Devnet**.

- **Program ID (`mitigator_protocol`):** [`6c8Sq6u5a5vyU2S5kvohGTnHwD1xK9fAoJJR6xayvJpc`](https://solscan.io/account/6c8Sq6u5a5vyU2S5kvohGTnHwD1xK9fAoJJR6xayvJpc?cluster=devnet)
- **`ProtocolConfig` PDA:** `C3YsNwvoo7QaFRocf9LrEJEXAhKxJoVMrT4inVhFZULt`
- **Devnet Settlement Mint (`dUSDC`):** `8fHKN4EaSmnn1FRbnGsXQcNzyvHX9xuNWu3jq4gBd386`
- **Program Source:** [`programs/mitigator_protocol/src/lib.rs`](programs/mitigator_protocol/src/lib.rs)

| Token | Underlying Equity | Devnet SPL Mint | `AssetVault` PDA |
| :--- | :--- | :--- | :--- |
| `dNVDAx` | NVIDIA (`NVDA`) | `J6JUoPkkwVC6e7yfz9x2o8bBtPs7kBbcUsbkx4YmDHDG` | `D6DbdAXTM69igoNzGRednYDaRQ3WJTPNPmEtRm8J1fgE` |
| `dAAPLx` | Apple (`AAPL`) | `3ybySQhg3uQ3Hrinwn5wGqnNmLx4ZLG7D5gseait1KGR` | `2xrs2MCJmcE5P8AiMM4Z6YN23dcfDLE3QccdGnMGNMXH` |
| `dTSLAx` | Tesla (`TSLA`) | `9qTJ5KmFDvHZADmw7pA62NF92DTH2bLZrqPYusYxDEoe` | `EFwqbPoaxg8qodBDXw5XVSjJxdkcgAkjyRnhdN2CPPCh` |
| `dMSFTx` | Microsoft (`MSFT`) | `9TzXGf46jXkQ3UZdER9tdMPL87yYnhuATcUCuEdyKMNr` | `443f4hTCwzWnteD5kVJ2WWRAkGozUYZZV4XhuMzSjAdF` |
| `dAMZNx` | Amazon (`AMZN`) | `HDmimKwbebRRyp68yt4UzJTw57erP7LMhEg8Km1EHWP2` | `DN9iCTJFdEbhHT952cvVDnpwRq425xnjZWcuALw6EyST` |
| `dGOOGLx` | Alphabet (`GOOGL`) | `7WK8G4W94cpHSiysmAPLK5r1hhvxJen1vvnrCa8YXF7r` | `G6RuwdibpjGFSzNiNmpPu9z27CGLSsFpkamk1w5WnTgp` |
| `dMETAx` | Meta (`META`) | `5qcrKZaZGYwngwSKoVbju94erTTNmhQ2XLzzxynxjLvo` | `FtXxHPQAzgM3nAqr8kQTEVCVCkA9afKEn1PeANr9PiBf` |
| `dCOINx` | Coinbase (`COIN`) | `E5mfKrW3736oGi3jaaJ87BKZFDUWZ7DowEkjaznjLrxh` | `Hmv6W9rFSsPcZdBK8Lu9ChKrq1vWHymLXDNXAGfmpkyz` |

### On-Chain Instructions (`mitigator_protocol`)
- `initialize_protocol` / `set_protocol_paused` — Protocol governance, `0.10%` (`10 bps`) fee ceiling, and `10,000 dUSDC` faucet cap per tx.
- `initialize_vault` / `update_vault_price` — Registers each tokenized equity `AssetVault` PDA, Pyth feed ID reference, and liquidity reserves (`dUSDC` ATA + `dSTOCKx` ATA).
- `faucet_mint_usdc` — Mints Devnet `dUSDC` to a connected user's Associated Token Account for zero-risk testing.
- `upsert_risk_policy` — Creates/updates the user's on-chain `UserRiskPolicy` PDA (`max_order_usd`, `max_slippage_bps`, `paused` kill switch).
- `execute_guarded_swap` — Validates `amount_usd <= policy.max_order_usd`, checks `!policy.paused` and oracle/slippage bounds, executes SPL Token CPI transfers (`dUSDC <-> dSTOCKx`), and updates on-chain policy stats.

---

## 🏛️ System Architecture & Security Model

MITIGATOR is engineered with **Next.js 15.5 (App Router)**, **React 18.3**, **TypeScript 5.7**, **Solana Web3.js / SPL Token**, and **backend-only Supabase PostgreSQL**.

```mermaid
flowchart TB
    subgraph Client ["Client Presentation Tier (Next.js 15.5 / React 18.3)"]
        Hero["3D WebGL Asset Constellation (R3F + Three.js)"]
        Terminal["Risk Engine, AI Copilot, Execution Router & Vault UI"]
        Wallet["Non-Custodial Wallet Signing (Phantom, Solflare, Backpack)"]
    end

    subgraph API ["Server API Gateway (/app/api/* — Backend Only)"]
        Prices["/api/prices & /api/bars (Live Equity, Crypto & OHLCV Feeds)"]
        DualFeed["/api/pyth/dual-feed (TradFi vs On-Chain DEX Parity)"]
        Filings["/api/filings & /api/ai/analyze (SEC EDGAR + Quantitative AI)"]
        Persistence["/api/profile, /api/receipts, /api/paper, /api/alerts, /api/strategies, /api/community"]
        RpcProxy["/api/rpc (Allowlisted JSON-RPC Proxy + Rate Limiter)"]
    end

    subgraph Data ["Data & On-Chain Settlement"]
        Supabase[("Supabase PostgreSQL + Realtime (Server-Side Only)")]
        Solana["Solana Devnet: mitigator_protocol (6c8Sq6u...vJpc)"]
        External["Yahoo Finance · CoinGecko · Jupiter v3/v6 · DexScreener · SEC EDGAR"]
    end

    Client -->|HTTPS /api/*| API
    Wallet -->|Pre-Flight simulateTransaction + User Signature| RpcProxy
    API --> Supabase
    RpcProxy --> Solana
    API --> External
```

### Security Highlights
- **Backend-Only Database Access:** Browser components never instantiate `@supabase/supabase-js` or query Supabase directly. All reads and writes go through validated Next.js `/api/*` routes (`zod` schema validation).
- **Pre-Flight Guardrail Simulation:** Swaps execute `connection.simulateTransaction` before prompting the user wallet and decode custom `MitigatorError` codes (`6000`–`6019`, such as `OrderExceedsPolicyLimit` and `UserPolicyPaused`).
- **Hardened RPC Gateway (`/api/rpc`):** Enforces an explicit JSON-RPC method allowlist and per-IP sliding-window rate limiting.
- **No Tracked Secrets:** All environment variables and deployer keys stay strictly outside version control. Check `.env.example` for template variable names.

---

## 🚀 Key Features

1. **On-Chain Guarded Execution Router (`/execution`):** Compare routes across `MITIGATOR Devnet Protocol Vault`, Jupiter, Raydium, Meteora, and Backpack RFQ; mint Devnet `dUSDC`; run pre-flight guardrail checks; and execute atomic `dUSDC <-> dSTOCKx` swaps.
2. **Wallet-Linked On-Chain Policy Guardrails (`/settings`):** Configure per-order USD caps, slippage limits, and an emergency kill switch, synchronized between Supabase (`user_profiles`) and your Solana `UserRiskPolicy` PDA.
3. **Live On-Chain Portfolio & Receipts (`/portfolio`):** Tracks live SOL, Devnet `dUSDC`, and SPL `dSTOCKx` balances alongside Solscan-verified `execution_receipts` persisted in Supabase.
4. **Quantitative Risk Engine & Market Terminal (`/risk`, `/markets`, `/market/[symbol]`):** Multi-factor risk scoring, live historical OHLCV candlestick charts (`/api/bars`), SEC EDGAR filings (`/api/filings`), and TradFi-vs-Solana dual-feed peg radar (`/api/pyth/dual-feed`).
5. **Multi-Agent Risk & Research Copilot (`/agents`, `/intelligence`):** Orchestrates SEC Sentinel, Risk Engine, Execution Router, and Gemini/OpenAI/Deterministic quantitative analysis.
6. **Global & Pan-African Venues Directory (`/venues`):** Side-by-side comparison of global Solana DEX/RFQ venues and regional Nigerian/African on-ramps.

---

## 🏃 Quick Start & Local Setup

### Prerequisites
- Node.js `18.17+` (or `20+` / `22+`)
- Rust + `cargo-build-sbpf` *(only required if modifying/rebuilding the Solana program)*
- A Supabase project *(schema in [`supabase/schema.sql`](supabase/schema.sql))*
- A Solana wallet extension (`Phantom`, `Solflare`, or `Backpack`) switched to **Solana Devnet**

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/Pabby01/MITIGATOR.git
cd MITIGATOR/project

# 2. Install dependencies
npm install

# 3. Configure environment variables (keep secrets local in .env.local; never commit it)
cp .env.example .env.local
# Fill in NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and optional AI keys

# 4. Initialize Supabase PostgreSQL schema & seed Devnet asset metadata
# Paste supabase/schema.sql into the Supabase SQL Editor and run it, then:
node scripts/seed-supabase.mjs

# 5. Run the development server
npm run dev
```

Open your local browser to the app URL printed by Next.js (default port `3000`).

### Building & Testing the Solana Rust Program

```bash
cd programs/mitigator_protocol
cargo test
cargo build-sbpf
```

---

## 🧪 Hackathon Judging Verification Script

1. **Connect Wallet on Devnet:** Click **Connect Wallet** and connect **Phantom**, **Solflare**, or **Backpack** on **Solana Devnet**.
2. **Sync On-Chain Risk Guardrails (`/settings`):** Set **Max Order Size Cap** to `$500` and **Max Slippage Cap** to `0.50%`, then click **Sync On-Chain PDA** and **Save Profile**.
3. **Mint Devnet Liquidity & Verify Policy Rejection (`/execution`):**
   - Click **Mint 1,000 dUSDC** (`faucet_mint_usdc`) and approve in your wallet.
   - Enter `$600` (above your `$500` policy cap) and submit — pre-flight simulation catches and blocks the order (`OrderExceedsPolicyLimit`).
4. **Execute a Guarded On-Chain Swap (`/execution` -> `/portfolio`):**
   - Enter `$250` **BUY `dNVDAx`** and approve the transaction.
   - Click the **Solscan Devnet TX** link to inspect the SPL Token CPI swap (`dUSDC` -> `dNVDAx`), then open **`/portfolio`** (**On-Chain Vault** view) to verify live SPL balances and your Supabase-persisted **Verified Devnet On-Chain Receipts**.
5. **Verify Live Market & SEC Telemetry (`/market/NVDAx`, `/risk`, `/agents`):** Inspect live OHLCV bars, SEC EDGAR filings, TradFi-vs-DEX parity, and multi-agent risk diagnostics.

---

## 📜 Documentation & Submission Reference

- **Hackathon Submission Dossier:** [`HACKATHON_SUBMISSION.md`](HACKATHON_SUBMISSION.md)
- **Devnet Program & Mint Manifest:** [`lib/config/devnet-manifest.json`](lib/config/devnet-manifest.json)
- **Supabase PostgreSQL Schema:** [`supabase/schema.sql`](supabase/schema.sql)

---

## 🛡️ License

Licensed under the MIT License — see [LICENSE](LICENSE) for details.

<div align="center">

**MITIGATOR — Built for the Dev3pack Global Hackathon 2026.**  
*“Don't just trade. Understand the risk first.”*

</div>
