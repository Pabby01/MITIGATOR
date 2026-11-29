import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  SYSVAR_CLOCK_PUBKEY,
  SYSVAR_RENT_PUBKEY,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
  LAMPORTS_PER_SOL,
} from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  createMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  setAuthority,
  AuthorityType,
  getAccount,
} from '@solana/spl-token';

const BPF_LOADER_UPGRADEABLE_ID = new PublicKey(
  'BPFLoaderUpgradeab1e11111111111111111111111'
);

const DEVNET_RPCS = [
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.devnet.solana.com',
  'https://solana-devnet-rpc.publicnode.com',
];

const KEYPAIR_PATH = '/Users/admin/.config/solana/id.json';
const PROGRAM_KEYPAIR_PATH = '/Users/admin/.config/solana/mitigator_program-keypair.json';
const MANIFEST_PATH = path.resolve(
  '/Users/admin/Downloads/MITIGATOR/project/lib/config/devnet-manifest.json'
);
const MINTS_CACHE_PATH = '/Users/admin/.config/solana/mitigator-devnet-mints.json';

// Verified Pyth Hermes Feed IDs + SEC EDGAR CIKs
const EQUITY_UNIVERSE = [
  {
    symbol: 'dNVDAx',
    displaySymbol: 'NVDAx',
    ticker: 'NVDA',
    name: 'NVIDIA Corporation',
    sector: 'Technology',
    industry: 'Semiconductors',
    cik: '0001045810',
    pythEquityFeedId: 'b1073854ed24cbc755dc527418f52b7d271f6cc967bbf8d8129112b18860a593',
    pythCryptoFeedId: '4244d07890e4610f46bbde67de8f43a4bf8b569eebe904f136b469f148503b7f',
  },
  {
    symbol: 'dAAPLx',
    displaySymbol: 'AAPLx',
    ticker: 'AAPL',
    name: 'Apple Inc.',
    sector: 'Technology',
    industry: 'Consumer Electronics',
    cik: '0000320193',
    pythEquityFeedId: '49f6b65cb1de6b10eaf75e7c03ca029c306d0357e91b5311b175084a5ad55688',
    pythCryptoFeedId: '978e6cc68a119ce066aa830017318563a9ed04ec3a0a6439010fc11296a58675',
  },
  {
    symbol: 'dTSLAx',
    displaySymbol: 'TSLAx',
    ticker: 'TSLA',
    name: 'Tesla, Inc.',
    sector: 'Consumer Cyclical',
    industry: 'Auto Manufacturers',
    cik: '0001318605',
    pythEquityFeedId: '16dad506d7db8da01c87581c87ca897a012a153557d4d578c3b9c9e1bc0632f1',
    pythCryptoFeedId: '47a156470288850a440df3a6ce85a55917b813a19bb5b31128a33a986566a362',
  },
  {
    symbol: 'dMSFTx',
    displaySymbol: 'MSFTx',
    ticker: 'MSFT',
    name: 'Microsoft Corporation',
    sector: 'Technology',
    industry: 'Software - Infrastructure',
    cik: '0000789019',
    pythEquityFeedId: 'd0ca23c1cc005e004ccf1db5bf76aeb6a49218f43dac3d4b275e92de12ded4d1',
    pythCryptoFeedId: 'bb723a70af731ab56b9a650eb7e8ac22b7bc07ea77f8670bd1fa9a37bf6df3f5',
  },
  {
    symbol: 'dAMZNx',
    displaySymbol: 'AMZNx',
    ticker: 'AMZN',
    name: 'Amazon.com, Inc.',
    sector: 'Consumer Cyclical',
    industry: 'Internet Retail',
    cik: '0001018724',
    pythEquityFeedId: 'b5d0e0fa58a1f8b81498ae670ce93c872d14434b72c364885d4fa1b257cbb07a',
    pythCryptoFeedId: '7148fbe6e493ff2580305c92a8d7f8628c9943b11b9b253aebc24863fec290e8',
  },
  {
    symbol: 'dGOOGLx',
    displaySymbol: 'GOOGLx',
    ticker: 'GOOGL',
    name: 'Alphabet Inc.',
    sector: 'Communication Services',
    industry: 'Internet Content',
    cik: '0001652044',
    pythEquityFeedId: '5a48c03e9b9cb337801073ed9d166817473697efff0d138874e0f6a33d6d5aa6',
    pythCryptoFeedId: 'b911b0329028cd0283e4259c33809d62942bd2716a58084e5f31d64c00b5424e',
  },
  {
    symbol: 'dMETAx',
    displaySymbol: 'METAx',
    ticker: 'META',
    name: 'Meta Platforms, Inc.',
    sector: 'Communication Services',
    industry: 'Internet Content & Information',
    cik: '0001326801',
    pythEquityFeedId: '78a3e3b8e676a8f73c439f5d749737034b139bbbe899ba5775216fba596607fe',
    pythCryptoFeedId: 'bf3e5871be3f80ab7a4d1f1fd039145179fb58569e159aee1ccd472868ea5900',
  },
  {
    symbol: 'dCOINx',
    displaySymbol: 'COINx',
    ticker: 'COIN',
    name: 'Coinbase Global, Inc.',
    sector: 'Financial',
    industry: 'Financial Data & Exchanges',
    cik: '0001679788',
    pythEquityFeedId: 'fee33f2a978bf32dd6b662b65ba8083c6773b494f8401194ec1870c640860245',
    pythCryptoFeedId: '641435d5dffb5311140b480517c79986d8488d5cf08a11eec53b83ad02cab33f',
  },
];

function loadKeypair(filePath) {
  const arr = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return Keypair.fromSecretKey(Uint8Array.from(arr));
}

function anchorDisc(name) {
  return crypto.createHash('sha256').update(`global:${name}`).digest().subarray(0, 8);
}

function encodeU16LE(v) {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(v, 0);
  return b;
}

function encodeU32LE(v) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(v, 0);
  return b;
}

function encodeU64LE(v) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(v), 0);
  return b;
}

function encodeFixedSymbol(sym) {
  const b = Buffer.alloc(16, 0);
  Buffer.from(sym, 'utf8').copy(b, 0, 0, Math.min(16, sym.length));
  return b;
}

async function getConnection() {
  for (const rpc of DEVNET_RPCS) {
    try {
      const conn = new Connection(rpc, 'confirmed');
      await conn.getVersion();
      console.log(`Connected to Devnet RPC: ${rpc}`);
      return conn;
    } catch (e) {
      console.warn(`RPC ${rpc} unavailable:`, e.message);
    }
  }
  throw new Error('All Devnet RPC endpoints failed.');
}

async function ensureSolBalance(conn, pubkey, minSol) {
  let bal = (await conn.getBalance(pubkey)) / LAMPORTS_PER_SOL;
  console.log(`Admin balance (${pubkey.toBase58()}): ${bal.toFixed(4)} SOL`);
  if (bal >= minSol) return bal;

  for (let i = 0; i < 4 && bal < minSol; i++) {
    try {
      console.log(`Requesting 2 Devnet SOL airdrop (attempt ${i + 1})...`);
      const sig = await conn.requestAirdrop(pubkey, 2 * LAMPORTS_PER_SOL);
      await conn.confirmTransaction(sig, 'confirmed');
      bal = (await conn.getBalance(pubkey)) / LAMPORTS_PER_SOL;
      console.log(`Updated balance: ${bal.toFixed(4)} SOL`);
    } catch (e) {
      console.warn(`Airdrop attempt ${i + 1} failed: ${e.message}`);
      await new Promise((r) => setTimeout(r, 2500));
    }
  }

  if (bal < minSol) {
    throw new Error(
      `Insufficient Devnet SOL (${bal.toFixed(4)} < ${minSol}). Fund ${pubkey.toBase58()} via Dev3pack / Solana faucet and re-run.`
    );
  }
  return bal;
}

function findSoFile() {
  const candidates = [
    '/Users/admin/Downloads/MITIGATOR/project/target/deploy/mitigator_protocol.so',
    '/Users/admin/Downloads/MITIGATOR/project/target/sbpf-solana-solana/release/mitigator_protocol.so',
    '/Users/admin/Downloads/MITIGATOR/project/target/sbf-solana-solana/release/mitigator_protocol.so',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Compiled mitigator_protocol.so not found in target/. Run build first.');
}

async function deployUpgradeableProgram(conn, payer, programKeypair, programBytes) {
  const programId = programKeypair.publicKey;
  const [programDataAddress] = PublicKey.findProgramAddressSync(
    [programId.toBuffer()],
    BPF_LOADER_UPGRADEABLE_ID
  );

  const existingProgram = await conn.getAccountInfo(programId);
  const bufferKeypair = Keypair.generate();
  const bufferSize = 37 + programBytes.length;
  const bufferLamports = await conn.getMinimumBalanceForRentExemption(bufferSize);

  console.log(
    `Creating buffer ${bufferKeypair.publicKey.toBase58()} (${programBytes.length} bytes, ${(
      bufferLamports / LAMPORTS_PER_SOL
    ).toFixed(4)} SOL)...`
  );

  // 1. Create & Initialize Buffer
  const initBufferData = encodeU32LE(0); // InitializeBuffer = enum index 0
  const createBufTx = new Transaction().add(
    SystemProgram.createAccount({
      fromPubkey: payer.publicKey,
      newAccountPubkey: bufferKeypair.publicKey,
      lamports: bufferLamports,
      space: bufferSize,
      programId: BPF_LOADER_UPGRADEABLE_ID,
    }),
    new TransactionInstruction({
      programId: BPF_LOADER_UPGRADEABLE_ID,
      keys: [
        { pubkey: bufferKeypair.publicKey, isSigner: false, isWritable: true },
        { pubkey: payer.publicKey, isSigner: false, isWritable: false },
      ],
      data: initBufferData,
    })
  );
  await sendAndConfirmTransaction(conn, createBufTx, [payer, bufferKeypair]);

  // 2. Write program bytes with shared blockhash & batched signature confirmation (avoids Devnet 429s)
  const chunkSize = 900;
  const chunks = [];
  for (let offset = 0; offset < programBytes.length; offset += chunkSize) {
    chunks.push({
      offset,
      bytes: programBytes.subarray(offset, Math.min(offset + chunkSize, programBytes.length)),
    });
  }

          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          const pending = [...chunks];
          while(pending.length > 0) {
          const batch = pending.splice(0, 4);
          const { blockhash } = await conn.getLatestBlockhash('confirmed');
          const sent = [];

          for (const item of batch) {
            const writeData = Buffer.concat([
              encodeU32LE(1),
              encodeU32LE(item.offset),
              encodeU64LE(item.bytes.length),
              Buffer.from(item.bytes),
            ]);
            const writeTx = new Transaction({ recentBlockhash: blockhash, feePayer: payer.publicKey }).add(
              new TransactionInstruction({
                programId: BPF_LOADER_UPGRADEABLE_ID,
                keys: [
                  { pubkey: bufferKeypair.publicKey, isSigner: false, isWritable: true },
                  { pubkey: payer.publicKey, isSigner: true, isWritable: false },
                ],
                data: writeData,
              })
            );
            writeTx.sign(payer);
            try {
              const sig = await conn.sendRawTransaction(writeTx.serialize(), { skipPreflight: true });
              sent.push({ item, sig });
            } catch (e) {
              pending.unshift(item);
              await sleep(1200);
              continue;
            }
            await sleep(250);
          }

          if (sent.length > 0) {
            let confirmedSet = new Set();
            for (let poll = 0; poll < 12 && confirmedSet.size < sent.length; poll++) {
              await sleep(1200);
              const statuses = await conn.getSignatureStatuses(sent.map((s) => s.sig));
              statuses.value.forEach((st, idx) => {
                if (st && !st.err && (st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized')) {
                  confirmedSet.add(sent[idx].sig);
                }
              });
  }
  for (const s of sent) {
    if (!confirmedSet.has(s.sig)) {
      pending.push(s.item);
    }
  }
}

const doneCount = chunks.length - pending.length;
console.log(
    `Uploaded ${Math.min(doneCount * chunkSize, programBytes.length)} / ${programBytes.length} bytes (${doneCount}/${chunks.length} chunks)...`
);
  }

// 3. Deploy or Upgrade
if (!existingProgram) {
  const programLamports = await conn.getMinimumBalanceForRentExemption(36);
  const maxDataLen = programBytes.length * 2;
  const deployData = Buffer.concat([encodeU32LE(2), encodeU64LE(maxDataLen)]);

  const deployTx = new Transaction().add(
    SystemProgram.createAccount({
      fromPubkey: payer.publicKey,
      newAccountPubkey: programId,
      lamports: programLamports,
      space: 36,
      programId: BPF_LOADER_UPGRADEABLE_ID,
    }),
    new TransactionInstruction({
      programId: BPF_LOADER_UPGRADEABLE_ID,
      keys: [
        { pubkey: payer.publicKey, isSigner: true, isWritable: true },
        { pubkey: programDataAddress, isSigner: false, isWritable: true },
        { pubkey: programId, isSigner: false, isWritable: true },
        { pubkey: bufferKeypair.publicKey, isSigner: false, isWritable: true },
        { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
        { pubkey: SYSVAR_CLOCK_PUBKEY, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        { pubkey: payer.publicKey, isSigner: true, isWritable: false },
      ],
      data: deployData,
    })
  );
  const sig = await sendAndConfirmTransaction(conn, deployTx, [payer, programKeypair]);
  console.log(`Deployed mitigator_protocol ${programId.toBase58()} (tx: ${sig})`);
  return sig;
} else {
  const upgradeData = encodeU32LE(3);
  const upgradeTx = new Transaction().add(
    new TransactionInstruction({
      programId: BPF_LOADER_UPGRADEABLE_ID,
      keys: [
        { pubkey: programDataAddress, isSigner: false, isWritable: true },
        { pubkey: programId, isSigner: false, isWritable: true },
        { pubkey: bufferKeypair.publicKey, isSigner: false, isWritable: true },
        { pubkey: payer.publicKey, isSigner: false, isWritable: true },
        { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
        { pubkey: SYSVAR_CLOCK_PUBKEY, isSigner: false, isWritable: false },
        { pubkey: payer.publicKey, isSigner: true, isWritable: false },
      ],
      data: upgradeData,
    })
  );
  const sig = await sendAndConfirmTransaction(conn, upgradeTx, [payer]);
  console.log(`Upgraded mitigator_protocol ${programId.toBase58()} (tx: ${sig})`);
  return sig;
}
}

async function fetchLiveEquitiesPricesMap() {
  const map = {};
  const headers = { 'User-Agent': 'Mozilla/5.0 MITIGATOR/1.0', Accept: 'application/json' };

  // Optional Pyth Hermes Pro if key is provided
  if (process.env.PYTH_HERMES_API_KEY) {
    try {
      const ids = EQUITY_UNIVERSE.map((a) => a.pythEquityFeedId);
      const qs = ids.map((id) => `ids[]=0x${id}`).join('&');
      const res = await fetch(`https://hermes.pyth.network/v2/updates/price/latest?${qs}&parsed=true`, {
        headers: { ...headers, Authorization: `Bearer ${process.env.PYTH_HERMES_API_KEY}` },
      });
      if (res.ok) {
        const json = await res.json();
        for (const item of json.parsed || []) {
          const p = Number(item.price.price) * Math.pow(10, item.price.expo);
          if (p > 0) map[item.id] = Math.round(p * 1_000_000);
        }
      }
    } catch { }
  }

  // Primary live equity oracle: Yahoo Finance market feed
  await Promise.all(
    EQUITY_UNIVERSE.map(async (asset) => {
      if (map[asset.pythEquityFeedId]) return;
      const res = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${asset.ticker}?interval=1d&range=5d`,
        { headers }
      );
      if (!res.ok) throw new Error(`Yahoo Finance HTTP ${res.status} for ${asset.ticker}`);
      const json = await res.json();
      const price = Number(json?.chart?.result?.[0]?.meta?.regularMarketPrice);
      if (!Number.isFinite(price) || price <= 0) {
        throw new Error(`Invalid live market price for ${asset.ticker}`);
      }
      map[asset.pythEquityFeedId] = Math.round(price * 1_000_000);
    })
  );

  return map;
}

async function main() {
  const payer = loadKeypair(KEYPAIR_PATH);
  const programKeypair = loadKeypair(PROGRAM_KEYPAIR_PATH);
  const programId = programKeypair.publicKey;
  const conn = await getConnection();

  const soPath = findSoFile();
  const programBytes = fs.readFileSync(soPath);
  const minRentSol = ((programBytes.length * 2 + 10000) / 1000) * 0.007 + 0.35;
  await ensureSolBalance(conn, payer.publicKey, Math.max(0.85, minRentSol));

  const deployTxSig = await deployUpgradeableProgram(conn, payer, programKeypair, programBytes);

  // Load or create SPL mints
  let mintCache = fs.existsSync(MINTS_CACHE_PATH)
    ? JSON.parse(fs.readFileSync(MINTS_CACHE_PATH, 'utf8'))
    : { stocks: {} };

  if (!mintCache.usdcMint) {
    const usdcMint = await createMint(conn, payer, payer.publicKey, null, 6);
    mintCache.usdcMint = usdcMint.toBase58();
    fs.writeFileSync(MINTS_CACHE_PATH, JSON.stringify(mintCache, null, 2));
    console.log(`Created Devnet dUSDC mint: ${mintCache.usdcMint}`);
  }
  const usdcMintPk = new PublicKey(mintCache.usdcMint);

  const [configPda] = PublicKey.findProgramAddressSync([Buffer.from('config')], programId);

  // Initialize ProtocolConfig if missing
  const configAcct = await conn.getAccountInfo(configPda);
  if (!configAcct) {
    // Transfer dUSDC mint authority to ProtocolConfig PDA so faucet_mint_usdc works permissionlessly
    await setAuthority(conn, payer, usdcMintPk, payer, AuthorityType.MintTokens, configPda);

    const initProtoData = Buffer.concat([
      anchorDisc('initialize_protocol'),
      encodeU16LE(10), // 10 bps (0.10%) fee
      encodeU64LE(10_000_000_000), // 10,000 dUSDC max per faucet tx
    ]);
    const tx = new Transaction().add(
      new TransactionInstruction({
        programId,
        keys: [
          { pubkey: payer.publicKey, isSigner: true, isWritable: true },
          { pubkey: usdcMintPk, isSigner: false, isWritable: false },
          { pubkey: configPda, isSigner: false, isWritable: true },
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        ],
        data: initProtoData,
      })
    );
    const sig = await sendAndConfirmTransaction(conn, tx, [payer]);
    console.log(`Initialized ProtocolConfig PDA ${configPda.toBase58()} (tx: ${sig})`);
  }

  // Mint admin dUSDC reserve via faucet_mint_usdc so we can seed vaults
  const adminUsdcAta = await getOrCreateAssociatedTokenAccount(conn, payer, usdcMintPk, payer.publicKey);
  if (Number(adminUsdcAta.amount) < 5_000_000_000) {
    const faucetData = Buffer.concat([
      anchorDisc('faucet_mint_usdc'),
      encodeU64LE(10_000_000_000),
    ]);
    for (let k = 0; k < 2; k++) {
      const fTx = new Transaction().add(
        new TransactionInstruction({
          programId,
          keys: [
            { pubkey: payer.publicKey, isSigner: true, isWritable: true },
            { pubkey: configPda, isSigner: false, isWritable: false },
            { pubkey: usdcMintPk, isSigner: false, isWritable: true },
            { pubkey: adminUsdcAta.address, isSigner: false, isWritable: true },
            { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
            { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
            { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
          ],
          data: faucetData,
        })
      );
      await sendAndConfirmTransaction(conn, fTx, [payer]);
    }
  }

  // Fetch live equity oracle prices
  const pythPrices = await fetchLiveEquitiesPricesMap();
  const vaultsOut = [];

  for (const asset of EQUITY_UNIVERSE) {
    let stockMintStr = mintCache.stocks[asset.symbol];
    if (!stockMintStr) {
      const m = await createMint(conn, payer, payer.publicKey, null, 6);
      stockMintStr = m.toBase58();
      mintCache.stocks[asset.symbol] = stockMintStr;
      fs.writeFileSync(MINTS_CACHE_PATH, JSON.stringify(mintCache, null, 2));
      console.log(`Created Devnet ${asset.symbol} mint: ${stockMintStr}`);
    }
    const stockMintPk = new PublicKey(stockMintStr);
    const [vaultPda] = PublicKey.findProgramAddressSync(
      [Buffer.from('vault'), stockMintPk.toBuffer()],
      programId
    );

    const [usdcVaultAta] = PublicKey.findProgramAddressSync(
      [vaultPda.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), usdcMintPk.toBuffer()],
      ASSOCIATED_TOKEN_PROGRAM_ID
    );
    const [stockVaultAta] = PublicKey.findProgramAddressSync(
      [vaultPda.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), stockMintPk.toBuffer()],
      ASSOCIATED_TOKEN_PROGRAM_ID
    );

    const livePriceMicro = pythPrices[asset.pythEquityFeedId];
    if (!livePriceMicro || livePriceMicro <= 0) {
      throw new Error(`No live Pyth Hermes price for ${asset.symbol}`);
    }

    const vaultInfo = await conn.getAccountInfo(vaultPda);
    if (!vaultInfo) {
      const initVaultData = Buffer.concat([
        anchorDisc('initialize_vault'),
        encodeFixedSymbol(asset.symbol),
        Buffer.from(asset.pythEquityFeedId, 'hex'),
        encodeU64LE(livePriceMicro),
        encodeU16LE(10),
      ]);
      const tx = new Transaction().add(
        new TransactionInstruction({
          programId,
          keys: [
            { pubkey: payer.publicKey, isSigner: true, isWritable: true },
            { pubkey: configPda, isSigner: false, isWritable: false },
            { pubkey: usdcMintPk, isSigner: false, isWritable: false },
            { pubkey: stockMintPk, isSigner: false, isWritable: false },
            { pubkey: vaultPda, isSigner: false, isWritable: true },
            { pubkey: usdcVaultAta, isSigner: false, isWritable: true },
            { pubkey: stockVaultAta, isSigner: false, isWritable: true },
            { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
            { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
            { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
          ],
          data: initVaultData,
        })
      );
      const sig = await sendAndConfirmTransaction(conn, tx, [payer]);
      console.log(`Initialized AssetVault ${asset.symbol} (${vaultPda.toBase58()}) at $${(livePriceMicro / 1e6).toFixed(2)} (tx: ${sig})`);
    } else {
      const updData = Buffer.concat([
        anchorDisc('update_vault_price'),
        encodeU64LE(livePriceMicro),
        Buffer.from([1]),
      ]);
      const tx = new Transaction().add(
        new TransactionInstruction({
          programId,
          keys: [
            { pubkey: payer.publicKey, isSigner: true, isWritable: false },
            { pubkey: vaultPda, isSigner: false, isWritable: true },
          ],
          data: updData,
        })
      );
      await sendAndConfirmTransaction(conn, tx, [payer]);
    }

    // Seed vault token liquidity if low
    const stockVaultAcc = await getAccount(conn, stockVaultAta);
    if (stockVaultAcc.amount < 10_000_000_000n) {
      await mintTo(conn, payer, stockMintPk, stockVaultAta, payer, 50_000_000_000n); // 50,000 shares
      console.log(`Seeded 50,000 ${asset.symbol} into ${stockVaultAta.toBase58()}`);
    }

    const usdcVaultAcc = await getAccount(conn, usdcVaultAta);
    if (usdcVaultAcc.amount < 1_000_000_000n) {
      // Transfer 2,000 dUSDC from admin to vault for SELL liquidity
      const { transfer } = await import('@solana/spl-token');
      await transfer(conn, payer, adminUsdcAta.address, usdcVaultAta, payer, 2_000_000_000n);
      console.log(`Seeded 2,000 dUSDC into ${usdcVaultAta.toBase58()}`);
    }

    vaultsOut.push({
      ...asset,
      stockMint: stockMintStr,
      vaultPda: vaultPda.toBase58(),
      usdcVault: usdcVaultAta.toBase58(),
      stockVault: stockVaultAta.toBase58(),
      initialPriceUsd: livePriceMicro / 1e6,
    });
  }

  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  const manifest = {
    network: 'devnet',
    programId: programId.toBase58(),
    configPda: configPda.toBase58(),
    usdcMint: mintCache.usdcMint,
    deployTxSignature: deployTxSig,
    deployedAt: new Date().toISOString(),
    assets: vaultsOut,
  };
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  console.log(`Saved Devnet manifest to ${MANIFEST_PATH}`);

  // ─── End-to-End On-Chain Devnet Integration Test ───
  console.log('\nRunning live Devnet integration test...');
  const testUser = Keypair.generate();
  const fundTx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: payer.publicKey,
      toPubkey: testUser.publicKey,
      lamports: Math.round(0.05 * LAMPORTS_PER_SOL),
    })
  );
  await sendAndConfirmTransaction(conn, fundTx, [payer]);

  const [policyPda] = PublicKey.findProgramAddressSync(
    [Buffer.from('policy'), testUser.publicKey.toBuffer()],
    programId
  );
  const [userUsdcAta] = PublicKey.findProgramAddressSync(
    [testUser.publicKey.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), usdcMintPk.toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID
  );

  // 1. Faucet mint 1,000 dUSDC + Upsert policy ($500 max, 50 bps slippage)
  const setupTx = new Transaction().add(
    new TransactionInstruction({
      programId,
      keys: [
        { pubkey: testUser.publicKey, isSigner: true, isWritable: true },
        { pubkey: configPda, isSigner: false, isWritable: false },
        { pubkey: usdcMintPk, isSigner: false, isWritable: true },
        { pubkey: userUsdcAta, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: Buffer.concat([anchorDisc('faucet_mint_usdc'), encodeU64LE(1_000_000_000)]),
    }),
    new TransactionInstruction({
      programId,
      keys: [
        { pubkey: testUser.publicKey, isSigner: true, isWritable: true },
        { pubkey: policyPda, isSigner: false, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: Buffer.concat([
        anchorDisc('upsert_risk_policy'),
        encodeU64LE(500_000_000), // $500 cap
        encodeU16LE(50),
        Buffer.from([0]),
      ]),
    })
  );
  await sendAndConfirmTransaction(conn, setupTx, [testUser]);
  console.log('✓ Faucet 1,000 dUSDC + UserRiskPolicy ($500 cap) confirmed');

  const nvda = vaultsOut[0];
  const nvdaMintPk = new PublicKey(nvda.stockMint);
  const nvdaVaultPk = new PublicKey(nvda.vaultPda);
  const [userStockAta] = PublicKey.findProgramAddressSync(
    [testUser.publicKey.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), nvdaMintPk.toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID
  );

  // 2. Policy rejection test: attempt $600 BUY (> $500 cap)
  let rejected = false;
  try {
    const badSwap = new Transaction().add(
      new TransactionInstruction({
        programId,
        keys: [
          { pubkey: testUser.publicKey, isSigner: true, isWritable: true },
          { pubkey: configPda, isSigner: false, isWritable: false },
          { pubkey: usdcMintPk, isSigner: false, isWritable: false },
          { pubkey: nvdaMintPk, isSigner: false, isWritable: false },
          { pubkey: nvdaVaultPk, isSigner: false, isWritable: true },
          { pubkey: policyPda, isSigner: false, isWritable: true },
          { pubkey: new PublicKey(nvda.usdcVault), isSigner: false, isWritable: true },
          { pubkey: new PublicKey(nvda.stockVault), isSigner: false, isWritable: true },
          { pubkey: userUsdcAta, isSigner: false, isWritable: true },
          { pubkey: userStockAta, isSigner: false, isWritable: true },
          { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
          { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        ],
        data: Buffer.concat([
          anchorDisc('execute_guarded_swap'),
          Buffer.from([0]),
          encodeU64LE(600_000_000),
          encodeU64LE(1),
          encodeU64LE(Math.round(nvda.initialPriceUsd * 1e6)),
        ]),
      })
    );
    await sendAndConfirmTransaction(conn, badSwap, [testUser]);
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error('Expected $600 order to be rejected by UserRiskPolicy!');
  console.log('✓ On-chain Risk Policy correctly REJECTED $600 order (> $500 cap)');

  // 3. Valid $250 BUY swap
  const buyTx = new Transaction().add(
    new TransactionInstruction({
      programId,
      keys: [
        { pubkey: testUser.publicKey, isSigner: true, isWritable: true },
        { pubkey: configPda, isSigner: false, isWritable: false },
        { pubkey: usdcMintPk, isSigner: false, isWritable: false },
        { pubkey: nvdaMintPk, isSigner: false, isWritable: false },
        { pubkey: nvdaVaultPk, isSigner: false, isWritable: true },
        { pubkey: policyPda, isSigner: false, isWritable: true },
        { pubkey: new PublicKey(nvda.usdcVault), isSigner: false, isWritable: true },
        { pubkey: new PublicKey(nvda.stockVault), isSigner: false, isWritable: true },
        { pubkey: userUsdcAta, isSigner: false, isWritable: true },
        { pubkey: userStockAta, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: Buffer.concat([
        anchorDisc('execute_guarded_swap'),
        Buffer.from([0]),
        encodeU64LE(250_000_000),
        encodeU64LE(1),
        encodeU64LE(Math.round(nvda.initialPriceUsd * 1e6)),
      ]),
    })
  );
  const buySig = await sendAndConfirmTransaction(conn, buyTx, [testUser]);
  const stockBal = await getAccount(conn, userStockAta);
  console.log(`✓ Valid $250 BUY swap confirmed (${buySig}): received ${(Number(stockBal.amount) / 1e6).toFixed(6)} ${nvda.symbol}`);

  // 4. Valid SELL swap (half position)
  const sellAmt = stockBal.amount / 2n;
  const sellTx = new Transaction().add(
    new TransactionInstruction({
      programId,
      keys: [
        { pubkey: testUser.publicKey, isSigner: true, isWritable: true },
        { pubkey: configPda, isSigner: false, isWritable: false },
        { pubkey: usdcMintPk, isSigner: false, isWritable: false },
        { pubkey: nvdaMintPk, isSigner: false, isWritable: false },
        { pubkey: nvdaVaultPk, isSigner: false, isWritable: true },
        { pubkey: policyPda, isSigner: false, isWritable: true },
        { pubkey: new PublicKey(nvda.usdcVault), isSigner: false, isWritable: true },
        { pubkey: new PublicKey(nvda.stockVault), isSigner: false, isWritable: true },
        { pubkey: userUsdcAta, isSigner: false, isWritable: true },
        { pubkey: userStockAta, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: Buffer.concat([
        anchorDisc('execute_guarded_swap'),
        Buffer.from([1]),
        encodeU64LE(sellAmt),
        encodeU64LE(1),
        encodeU64LE(Math.round(nvda.initialPriceUsd * 1e6)),
      ]),
    })
  );
  const sellSig = await sendAndConfirmTransaction(conn, sellTx, [testUser]);
  console.log(`✓ Valid SELL swap confirmed (${sellSig})`);
}

main().catch((err) => {
  console.error('DEPLOY FAILED:', err);
  process.exit(1);
});
