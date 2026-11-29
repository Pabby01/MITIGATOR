#![cfg_attr(not(test), no_std)]

use core::mem::size_of;
use pinocchio::{
    cpi::{invoke, Seed, Signer},
    error::ProgramError,
    instruction::{InstructionAccount, InstructionView},
    sysvars::{clock::Clock, rent::Rent, Sysvar},
    AccountView, Address, ProgramResult,
};
use pinocchio_log::log;
use pinocchio_system::instructions::CreateAccount;
use pinocchio_token::{
    instructions::{MintTo, Transfer},
    state::{Account as TokenAccount, Mint},
    ID as TOKEN_PROGRAM_ID,
};

#[cfg(not(test))]
pinocchio::program_entrypoint!(process_instruction);
#[cfg(not(test))]
pinocchio::default_allocator!();
#[cfg(not(test))]
pinocchio::nostd_panic_handler!();

/// Deployed Devnet Program ID (`6c8Sq6u5a5vyU2S5kvohGTnHwD1xK9fAoJJR6xayvJpc`)
pub const PROGRAM_ID: Address =
    Address::from_str_const("6c8Sq6u5a5vyU2S5kvohGTnHwD1xK9fAoJJR6xayvJpc");

pub const SYSTEM_PROGRAM_ID: Address =
    Address::from_str_const("11111111111111111111111111111111");

pub const ASSOCIATED_TOKEN_PROGRAM_ID: Address =
    Address::from_str_const("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

pub const BPS_DENOMINATOR: u128 = 10_000;
pub const MICRO_SCALE: u128 = 1_000_000;
pub const MAX_FEE_BPS: u16 = 500; // 5.00% hard ceiling
pub const MAX_SLIPPAGE_BPS: u16 = 2_000; // 20.00% hard ceiling
pub const MIN_ORDER_USD_MICRO: u64 = 1_000_000; // $1.00 minimum policy cap

// Anchor-compatible 8-byte instruction discriminators: sha256("global:<name>")[0..8]
pub const DISC_INITIALIZE_PROTOCOL: [u8; 8] = [188, 233, 252, 106, 134, 146, 202, 91];
pub const DISC_SET_PROTOCOL_PAUSED: [u8; 8] = [47, 62, 75, 69, 166, 0, 147, 157];
pub const DISC_INITIALIZE_VAULT: [u8; 8] = [48, 191, 163, 44, 71, 129, 63, 164];
pub const DISC_UPDATE_VAULT_PRICE: [u8; 8] = [174, 241, 180, 182, 112, 195, 146, 116];
pub const DISC_UPSERT_RISK_POLICY: [u8; 8] = [73, 47, 147, 143, 176, 128, 190, 94];
pub const DISC_FAUCET_MINT_USDC: [u8; 8] = [233, 69, 55, 34, 214, 72, 215, 110];
pub const DISC_EXECUTE_GUARDED_SWAP: [u8; 8] = [165, 207, 147, 12, 86, 223, 184, 62];

// Account magic headers
pub const MAGIC_CONFIG: [u8; 8] = *b"MITICFG1";
pub const MAGIC_VAULT: [u8; 8] = *b"MITIVLT1";
pub const MAGIC_POLICY: [u8; 8] = *b"MITIPOL1";

#[repr(u32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MitigatorError {
    ProtocolPaused = 6000,
    VaultInactive = 6001,
    UserPolicyPaused = 6002,
    Unauthorized = 6003,
    OrderExceedsPolicyLimit = 6004,
    SlippageExceeded = 6005,
    OracleDriftExceeded = 6006,
    InsufficientVaultLiquidity = 6007,
    InvalidAmount = 6008,
    InvalidTradeSide = 6009,
    InvalidOraclePrice = 6010,
    InvalidFeeConfig = 6011,
    InvalidSlippageConfig = 6012,
    PolicyCapTooLow = 6013,
    InvalidMintDecimals = 6014,
    FaucetLimitExceeded = 6015,
    ZeroOutputAmount = 6016,
    MathOverflow = 6017,
    InvalidPda = 6018,
    AlreadyInitialized = 6019,
}

impl From<MitigatorError> for ProgramError {
    fn from(e: MitigatorError) -> Self {
        ProgramError::Custom(e as u32)
    }
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct ProtocolConfig {
    pub magic: [u8; 8],
    pub admin: Address,
    pub usdc_mint: Address,
    pub default_fee_bps: u16,
    pub paused: u8,
    pub bump: u8,
    pub _pad: [u8; 4],
    pub faucet_max_per_tx: u64,
}

impl ProtocolConfig {
    pub const LEN: usize = size_of::<ProtocolConfig>();

    pub fn from_bytes(data: &[u8]) -> Result<&Self, ProgramError> {
        if data.len() < Self::LEN || data[0..8] != MAGIC_CONFIG {
            return Err(ProgramError::InvalidAccountData);
        }
        Ok(unsafe { &*(data.as_ptr() as *const Self) })
    }

    pub fn from_bytes_mut(data: &mut [u8]) -> Result<&mut Self, ProgramError> {
        if data.len() < Self::LEN || data[0..8] != MAGIC_CONFIG {
            return Err(ProgramError::InvalidAccountData);
        }
        Ok(unsafe { &mut *(data.as_mut_ptr() as *mut Self) })
    }
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct AssetVault {
    pub magic: [u8; 8],
    pub authority: Address,
    pub stock_mint: Address,
    pub usdc_mint: Address,
    pub usdc_vault: Address,
    pub stock_vault: Address,
    pub symbol: [u8; 16],
    pub pyth_feed_id: [u8; 32],
    pub oracle_price_micro: u64,
    pub last_oracle_update_ts: i64,
    pub total_volume_usd_micro: [u8; 16],
    pub total_trades: u64,
    pub fee_bps: u16,
    pub is_active: u8,
    pub bump: u8,
    pub _pad: [u8; 4],
}

impl AssetVault {
    pub const LEN: usize = size_of::<AssetVault>();

    pub fn from_bytes(data: &[u8]) -> Result<&Self, ProgramError> {
        if data.len() < Self::LEN || data[0..8] != MAGIC_VAULT {
            return Err(ProgramError::InvalidAccountData);
        }
        Ok(unsafe { &*(data.as_ptr() as *const Self) })
    }

    pub fn from_bytes_mut(data: &mut [u8]) -> Result<&mut Self, ProgramError> {
        if data.len() < Self::LEN || data[0..8] != MAGIC_VAULT {
            return Err(ProgramError::InvalidAccountData);
        }
        Ok(unsafe { &mut *(data.as_mut_ptr() as *mut Self) })
    }
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct UserRiskPolicy {
    pub magic: [u8; 8],
    pub owner: Address,
    pub max_order_usd_micro: u64,
    pub total_volume_usd_micro: [u8; 16],
    pub trade_count: u64,
    pub last_trade_ts: i64,
    pub max_slippage_bps: u16,
    pub paused: u8,
    pub bump: u8,
    pub _pad: [u8; 4],
}

impl UserRiskPolicy {
    pub const LEN: usize = size_of::<UserRiskPolicy>();

    pub fn from_bytes(data: &[u8]) -> Result<&Self, ProgramError> {
        if data.len() < Self::LEN || data[0..8] != MAGIC_POLICY {
            return Err(ProgramError::InvalidAccountData);
        }
        Ok(unsafe { &*(data.as_ptr() as *const Self) })
    }

    pub fn from_bytes_mut(data: &mut [u8]) -> Result<&mut Self, ProgramError> {
        if data.len() < Self::LEN || data[0..8] != MAGIC_POLICY {
            return Err(ProgramError::InvalidAccountData);
        }
        Ok(unsafe { &mut *(data.as_mut_ptr() as *mut Self) })
    }
}

#[derive(Debug, PartialEq, Eq)]
pub struct SwapQuoteResult {
    pub order_usd_micro: u64,
    pub fee_usdc_micro: u64,
    pub amount_out: u64,
}

/// Pure, overflow-checked swap calculation shared by on-chain instruction and unit tests.
pub fn calculate_swap_amounts(
    side: u8,
    amount_in: u64,
    oracle_price_micro: u64,
    fee_bps: u16,
) -> Result<SwapQuoteResult, MitigatorError> {
    if amount_in == 0 {
        return Err(MitigatorError::InvalidAmount);
    }
    if oracle_price_micro == 0 {
        return Err(MitigatorError::InvalidOraclePrice);
    }
    if fee_bps > MAX_FEE_BPS {
        return Err(MitigatorError::InvalidFeeConfig);
    }

    let amt = amount_in as u128;
    let price = oracle_price_micro as u128;
    let fee_rate = fee_bps as u128;

    match side {
        // BUY: amount_in is dUSDC (6 decimals) -> amount_out is dSTOCKx (6 decimals)
        0 => {
            let order_usd_micro = amount_in;
            let fee_usdc = amt
                .checked_mul(fee_rate)
                .ok_or(MitigatorError::MathOverflow)?
                .checked_div(BPS_DENOMINATOR)
                .ok_or(MitigatorError::MathOverflow)?;
            let net_usdc = amt
                .checked_sub(fee_usdc)
                .ok_or(MitigatorError::MathOverflow)?;
            let amount_out_u128 = net_usdc
                .checked_mul(MICRO_SCALE)
                .ok_or(MitigatorError::MathOverflow)?
                .checked_div(price)
                .ok_or(MitigatorError::MathOverflow)?;

            let fee_usdc_micro =
                u64::try_from(fee_usdc).map_err(|_| MitigatorError::MathOverflow)?;
            let amount_out =
                u64::try_from(amount_out_u128).map_err(|_| MitigatorError::MathOverflow)?;

            if amount_out == 0 {
                return Err(MitigatorError::ZeroOutputAmount);
            }

            Ok(SwapQuoteResult {
                order_usd_micro,
                fee_usdc_micro,
                amount_out,
            })
        }
        // SELL: amount_in is dSTOCKx (6 decimals) -> amount_out is dUSDC (6 decimals)
        1 => {
            let gross_usdc = amt
                .checked_mul(price)
                .ok_or(MitigatorError::MathOverflow)?
                .checked_div(MICRO_SCALE)
                .ok_or(MitigatorError::MathOverflow)?;
            let order_usd_micro =
                u64::try_from(gross_usdc).map_err(|_| MitigatorError::MathOverflow)?;
            let fee_usdc = gross_usdc
                .checked_mul(fee_rate)
                .ok_or(MitigatorError::MathOverflow)?
                .checked_div(BPS_DENOMINATOR)
                .ok_or(MitigatorError::MathOverflow)?;
            let net_usdc = gross_usdc
                .checked_sub(fee_usdc)
                .ok_or(MitigatorError::MathOverflow)?;

            let fee_usdc_micro =
                u64::try_from(fee_usdc).map_err(|_| MitigatorError::MathOverflow)?;
            let amount_out = u64::try_from(net_usdc).map_err(|_| MitigatorError::MathOverflow)?;

            if amount_out == 0 {
                return Err(MitigatorError::ZeroOutputAmount);
            }

            Ok(SwapQuoteResult {
                order_usd_micro,
                fee_usdc_micro,
                amount_out,
            })
        }
        _ => Err(MitigatorError::InvalidTradeSide),
    }
}

/// Validates oracle deviation between vault mark and user's expected price against slippage tolerance.
pub fn validate_oracle_slippage(
    vault_price_micro: u64,
    expected_price_micro: u64,
    max_slippage_bps: u16,
) -> Result<(), MitigatorError> {
    if vault_price_micro == 0 {
        return Err(MitigatorError::InvalidOraclePrice);
    }
    if expected_price_micro == 0 {
        return Ok(());
    }
    let vp = vault_price_micro as u128;
    let ep = expected_price_micro as u128;
    let diff = vp.abs_diff(ep);
    let diff_bps = diff
        .checked_mul(BPS_DENOMINATOR)
        .ok_or(MitigatorError::MathOverflow)?
        .checked_div(ep)
        .ok_or(MitigatorError::MathOverflow)?;

    if diff_bps > max_slippage_bps as u128 {
        return Err(MitigatorError::OracleDriftExceeded);
    }
    Ok(())
}

fn read_u16_le(data: &[u8], offset: usize) -> Result<u16, ProgramError> {
    if data.len() < offset + 2 {
        return Err(ProgramError::InvalidInstructionData);
    }
    Ok(u16::from_le_bytes([data[offset], data[offset + 1]]))
}

fn read_u64_le(data: &[u8], offset: usize) -> Result<u64, ProgramError> {
    if data.len() < offset + 8 {
        return Err(ProgramError::InvalidInstructionData);
    }
    let mut buf = [0u8; 8];
    buf.copy_from_slice(&data[offset..offset + 8]);
    Ok(u64::from_le_bytes(buf))
}

fn ensure_ata_idempotent(
    payer: &AccountView,
    ata: &AccountView,
    owner: &AccountView,
    mint: &AccountView,
    system_program: &AccountView,
    token_program: &AccountView,
    ata_program: &AccountView,
) -> ProgramResult {
    if ata.data_len() > 0 {
        return Ok(());
    }
    if ata_program.address() != &ASSOCIATED_TOKEN_PROGRAM_ID {
        return Err(ProgramError::IncorrectProgramId);
    }
    let account_metas = [
        InstructionAccount::writable_signer(payer.address()),
        InstructionAccount::writable(ata.address()),
        InstructionAccount::readonly(owner.address()),
        InstructionAccount::readonly(mint.address()),
        InstructionAccount::readonly(system_program.address()),
        InstructionAccount::readonly(token_program.address()),
    ];
    let ix_data = [1u8]; // CreateIdempotent
    let ix = InstructionView {
        program_id: &ASSOCIATED_TOKEN_PROGRAM_ID,
        accounts: &account_metas,
        data: &ix_data,
    };
    invoke(
        &ix,
        &[payer, ata, owner, mint, system_program, token_program],
    )
}

fn create_pda_account(
    payer: &AccountView,
    pda: &AccountView,
    space: usize,
    program_id: &Address,
    seeds: &[Seed],
) -> ProgramResult {
    if pda.data_len() > 0 || pda.lamports() > 0 {
        return Err(MitigatorError::AlreadyInitialized.into());
    }
    let rent = Rent::get()?;
    let lamports = rent.try_minimum_balance(space)?;
    let signer = [Signer::from(seeds)];
    CreateAccount {
        from: payer,
        to: pda,
        lamports,
        space: space as u64,
        owner: program_id,
    }
    .invoke_signed(&signer)
}

pub fn process_instruction(
    program_id: &Address,
    accounts: &mut [AccountView],
    instruction_data: &[u8],
) -> ProgramResult {
    if instruction_data.len() < 8 {
        return Err(ProgramError::InvalidInstructionData);
    }
    let disc: [u8; 8] = instruction_data[0..8]
        .try_into()
        .map_err(|_| ProgramError::InvalidInstructionData)?;
    let args = &instruction_data[8..];

    match disc {
        DISC_INITIALIZE_PROTOCOL => process_initialize_protocol(program_id, accounts, args),
        DISC_SET_PROTOCOL_PAUSED => process_set_protocol_paused(program_id, accounts, args),
        DISC_INITIALIZE_VAULT => process_initialize_vault(program_id, accounts, args),
        DISC_UPDATE_VAULT_PRICE => process_update_vault_price(program_id, accounts, args),
        DISC_UPSERT_RISK_POLICY => process_upsert_risk_policy(program_id, accounts, args),
        DISC_FAUCET_MINT_USDC => process_faucet_mint_usdc(program_id, accounts, args),
        DISC_EXECUTE_GUARDED_SWAP => process_execute_guarded_swap(program_id, accounts, args),
        _ => Err(ProgramError::InvalidInstructionData),
    }
}

fn process_initialize_protocol(
    program_id: &Address,
    accounts: &mut [AccountView],
    args: &[u8],
) -> ProgramResult {
    let [admin, usdc_mint, config_acc, _system_program] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    if !admin.is_signer() {
        return Err(ProgramError::MissingRequiredSignature);
    }
    let default_fee_bps = read_u16_le(args, 0)?;
    let faucet_max_per_tx = read_u64_le(args, 2)?;

    if default_fee_bps > MAX_FEE_BPS {
        return Err(MitigatorError::InvalidFeeConfig.into());
    }
    if faucet_max_per_tx == 0 {
        return Err(MitigatorError::InvalidAmount.into());
    }

    {
        let mint_state = Mint::from_account_view(usdc_mint)?;
        if mint_state.decimals() != 6 {
            return Err(MitigatorError::InvalidMintDecimals.into());
        }
    }

    let (expected_config, bump) = Address::derive_program_address(&[b"config"], program_id)
        .ok_or(MitigatorError::InvalidPda)?;
    if config_acc.address() != &expected_config {
        return Err(MitigatorError::InvalidPda.into());
    }

    let bump_slice = [bump];
    let seeds = [Seed::from(b"config".as_slice()), Seed::from(&bump_slice)];
    create_pda_account(admin, config_acc, ProtocolConfig::LEN, program_id, &seeds)?;

    let mut data = config_acc.try_borrow_mut()?;
    data[0..8].copy_from_slice(&MAGIC_CONFIG);
    let cfg = ProtocolConfig::from_bytes_mut(&mut data)?;
    cfg.admin = *admin.address();
    cfg.usdc_mint = *usdc_mint.address();
    cfg.default_fee_bps = default_fee_bps;
    cfg.paused = 0;
    cfg.bump = bump;
    cfg._pad = [0u8; 4];
    cfg.faucet_max_per_tx = faucet_max_per_tx;

    log!("MITIGATOR: ProtocolConfig initialized");
    Ok(())
}

fn process_set_protocol_paused(
    program_id: &Address,
    accounts: &mut [AccountView],
    args: &[u8],
) -> ProgramResult {
    let [admin, config_acc] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    if !admin.is_signer() {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if !config_acc.owned_by(program_id) {
        return Err(ProgramError::IncorrectProgramId);
    }
    if args.is_empty() {
        return Err(ProgramError::InvalidInstructionData);
    }

    let mut data = config_acc.try_borrow_mut()?;
    let cfg = ProtocolConfig::from_bytes_mut(&mut data)?;
    if &cfg.admin != admin.address() {
        return Err(MitigatorError::Unauthorized.into());
    }
    cfg.paused = if args[0] != 0 { 1 } else { 0 };
    Ok(())
}

fn process_initialize_vault(
    program_id: &Address,
    accounts: &mut [AccountView],
    args: &[u8],
) -> ProgramResult {
    let [admin, config_acc, usdc_mint, stock_mint, vault_acc, usdc_vault, stock_vault, token_program, ata_program, system_program] =
        accounts
    else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    if !admin.is_signer() {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if !config_acc.owned_by(program_id) || token_program.address() != &TOKEN_PROGRAM_ID {
        return Err(ProgramError::IncorrectProgramId);
    }
    if args.len() < 16 + 32 + 8 + 2 {
        return Err(ProgramError::InvalidInstructionData);
    }

    {
        let cfg_data = config_acc.try_borrow()?;
        let cfg = ProtocolConfig::from_bytes(&cfg_data)?;
        if &cfg.admin != admin.address() {
            return Err(MitigatorError::Unauthorized.into());
        }
        if &cfg.usdc_mint != usdc_mint.address() {
            return Err(ProgramError::InvalidAccountData);
        }
    }

    let mut symbol = [0u8; 16];
    symbol.copy_from_slice(&args[0..16]);
    let mut pyth_feed_id = [0u8; 32];
    pyth_feed_id.copy_from_slice(&args[16..48]);
    let initial_price_micro = read_u64_le(args, 48)?;
    let fee_bps = read_u16_le(args, 56)?;

    if initial_price_micro == 0 {
        return Err(MitigatorError::InvalidOraclePrice.into());
    }
    if fee_bps > MAX_FEE_BPS {
        return Err(MitigatorError::InvalidFeeConfig.into());
    }

    {
        let stock_mint_state = Mint::from_account_view(stock_mint)?;
        if stock_mint_state.decimals() != 6 {
            return Err(MitigatorError::InvalidMintDecimals.into());
        }
    }

    let (expected_vault, bump) =
        Address::derive_program_address(&[b"vault", stock_mint.address().as_ref()], program_id)
            .ok_or(MitigatorError::InvalidPda)?;
    if vault_acc.address() != &expected_vault {
        return Err(MitigatorError::InvalidPda.into());
    }

    let bump_slice = [bump];
    let seeds = [
        Seed::from(b"vault".as_slice()),
        Seed::from(stock_mint.address().as_ref()),
        Seed::from(&bump_slice),
    ];
    create_pda_account(admin, vault_acc, AssetVault::LEN, program_id, &seeds)?;

    ensure_ata_idempotent(
        admin,
        usdc_vault,
        vault_acc,
        usdc_mint,
        system_program,
        token_program,
        ata_program,
    )?;
    ensure_ata_idempotent(
        admin,
        stock_vault,
        vault_acc,
        stock_mint,
        system_program,
        token_program,
        ata_program,
    )?;

    let clock = Clock::get()?;
    let mut vdata = vault_acc.try_borrow_mut()?;
    vdata[0..8].copy_from_slice(&MAGIC_VAULT);
    let vault = AssetVault::from_bytes_mut(&mut vdata)?;
    vault.authority = *admin.address();
    vault.stock_mint = *stock_mint.address();
    vault.usdc_mint = *usdc_mint.address();
    vault.usdc_vault = *usdc_vault.address();
    vault.stock_vault = *stock_vault.address();
    vault.symbol = symbol;
    vault.pyth_feed_id = pyth_feed_id;
    vault.oracle_price_micro = initial_price_micro;
    vault.last_oracle_update_ts = clock.unix_timestamp;
    vault.total_volume_usd_micro = 0u128.to_le_bytes();
    vault.total_trades = 0;
    vault.fee_bps = fee_bps;
    vault.is_active = 1;
    vault.bump = bump;
    vault._pad = [0u8; 4];

    log!("MITIGATOR: AssetVault initialized");
    Ok(())
}

fn process_update_vault_price(
    program_id: &Address,
    accounts: &mut [AccountView],
    args: &[u8],
) -> ProgramResult {
    let [authority, vault_acc] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    if !authority.is_signer() {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if !vault_acc.owned_by(program_id) {
        return Err(ProgramError::IncorrectProgramId);
    }
    if args.len() < 9 {
        return Err(ProgramError::InvalidInstructionData);
    }
    let oracle_price_micro = read_u64_le(args, 0)?;
    if oracle_price_micro == 0 {
        return Err(MitigatorError::InvalidOraclePrice.into());
    }
    let is_active = if args[8] != 0 { 1 } else { 0 };

    let clock = Clock::get()?;
    let mut vdata = vault_acc.try_borrow_mut()?;
    let vault = AssetVault::from_bytes_mut(&mut vdata)?;
    if &vault.authority != authority.address() {
        return Err(MitigatorError::Unauthorized.into());
    }
    vault.oracle_price_micro = oracle_price_micro;
    vault.last_oracle_update_ts = clock.unix_timestamp;
    vault.is_active = is_active;
    Ok(())
}

fn process_upsert_risk_policy(
    program_id: &Address,
    accounts: &mut [AccountView],
    args: &[u8],
) -> ProgramResult {
    let [user, policy_acc, _system_program] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    if !user.is_signer() {
        return Err(ProgramError::MissingRequiredSignature);
    }
    let max_order_usd_micro = read_u64_le(args, 0)?;
    let max_slippage_bps = read_u16_le(args, 8)?;
    if args.len() < 11 {
        return Err(ProgramError::InvalidInstructionData);
    }
    let paused = if args[10] != 0 { 1 } else { 0 };

    if max_order_usd_micro < MIN_ORDER_USD_MICRO {
        return Err(MitigatorError::PolicyCapTooLow.into());
    }
    if max_slippage_bps < 1 || max_slippage_bps > MAX_SLIPPAGE_BPS {
        return Err(MitigatorError::InvalidSlippageConfig.into());
    }

    let (expected_policy, bump) =
        Address::derive_program_address(&[b"policy", user.address().as_ref()], program_id)
            .ok_or(MitigatorError::InvalidPda)?;
    if policy_acc.address() != &expected_policy {
        return Err(MitigatorError::InvalidPda.into());
    }

    let is_new = policy_acc.data_len() == 0;
    if is_new {
        let bump_slice = [bump];
        let seeds = [
            Seed::from(b"policy".as_slice()),
            Seed::from(user.address().as_ref()),
            Seed::from(&bump_slice),
        ];
        create_pda_account(user, policy_acc, UserRiskPolicy::LEN, program_id, &seeds)?;

        let mut pdata = policy_acc.try_borrow_mut()?;
        pdata[0..8].copy_from_slice(&MAGIC_POLICY);
        let policy = UserRiskPolicy::from_bytes_mut(&mut pdata)?;
        policy.owner = *user.address();
        policy.total_volume_usd_micro = 0u128.to_le_bytes();
        policy.trade_count = 0;
        policy.last_trade_ts = 0;
        policy.bump = bump;
        policy._pad = [0u8; 4];
        policy.max_order_usd_micro = max_order_usd_micro;
        policy.max_slippage_bps = max_slippage_bps;
        policy.paused = paused;
    } else {
        if !policy_acc.owned_by(program_id) {
            return Err(ProgramError::IncorrectProgramId);
        }
        let mut pdata = policy_acc.try_borrow_mut()?;
        let policy = UserRiskPolicy::from_bytes_mut(&mut pdata)?;
        if &policy.owner != user.address() {
            return Err(MitigatorError::Unauthorized.into());
        }
        policy.max_order_usd_micro = max_order_usd_micro;
        policy.max_slippage_bps = max_slippage_bps;
        policy.paused = paused;
    }

    log!("MITIGATOR: UserRiskPolicy updated");
    Ok(())
}

fn process_faucet_mint_usdc(
    program_id: &Address,
    accounts: &mut [AccountView],
    args: &[u8],
) -> ProgramResult {
    let [user, config_acc, usdc_mint, user_usdc_ata, token_program, ata_program, system_program] =
        accounts
    else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    if !user.is_signer() {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if !config_acc.owned_by(program_id) || token_program.address() != &TOKEN_PROGRAM_ID {
        return Err(ProgramError::IncorrectProgramId);
    }
    let amount = read_u64_le(args, 0)?;

    let cfg_bump = {
        let cfg_data = config_acc.try_borrow()?;
        let cfg = ProtocolConfig::from_bytes(&cfg_data)?;
        if cfg.paused != 0 {
            return Err(MitigatorError::ProtocolPaused.into());
        }
        if &cfg.usdc_mint != usdc_mint.address() {
            return Err(ProgramError::InvalidAccountData);
        }
        if amount == 0 || amount > cfg.faucet_max_per_tx {
            return Err(MitigatorError::FaucetLimitExceeded.into());
        }
        cfg.bump
    };

    ensure_ata_idempotent(
        user,
        user_usdc_ata,
        user,
        usdc_mint,
        system_program,
        token_program,
        ata_program,
    )?;

    let bump_slice = [cfg_bump];
    let seeds = [Seed::from(b"config".as_slice()), Seed::from(&bump_slice)];
    let signer = [Signer::from(&seeds)];
    MintTo::<&AccountView>::with_multisig_signers(
        usdc_mint,
        user_usdc_ata,
        config_acc,
        amount,
        &[],
    )
    .invoke_signed(&signer)?;

    log!("MITIGATOR: Devnet dUSDC minted via faucet");
    Ok(())
}

fn process_execute_guarded_swap(
    program_id: &Address,
    accounts: &mut [AccountView],
    args: &[u8],
) -> ProgramResult {
    let [user, config_acc, usdc_mint, stock_mint, vault_acc, policy_acc, usdc_vault, stock_vault, user_usdc_ata, user_stock_ata, token_program, ata_program, system_program] =
        accounts
    else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };

    if !user.is_signer() {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if !config_acc.owned_by(program_id)
        || !vault_acc.owned_by(program_id)
        || !policy_acc.owned_by(program_id)
        || token_program.address() != &TOKEN_PROGRAM_ID
    {
        return Err(ProgramError::IncorrectProgramId);
    }
    if args.len() < 1 + 8 + 8 + 8 {
        return Err(ProgramError::InvalidInstructionData);
    }

    let side = args[0];
    let amount_in = read_u64_le(args, 1)?;
    let min_amount_out = read_u64_le(args, 9)?;
    let expected_oracle_price_micro = read_u64_le(args, 17)?;

    // 1. Validate Config
    {
        let cfg_data = config_acc.try_borrow()?;
        let cfg = ProtocolConfig::from_bytes(&cfg_data)?;
        if cfg.paused != 0 {
            return Err(MitigatorError::ProtocolPaused.into());
        }
        if &cfg.usdc_mint != usdc_mint.address() {
            return Err(ProgramError::InvalidAccountData);
        }
    }

    // 2. Ensure user ATAs exist before checking balances/transferring
    ensure_ata_idempotent(
        user,
        user_usdc_ata,
        user,
        usdc_mint,
        system_program,
        token_program,
        ata_program,
    )?;
    ensure_ata_idempotent(
        user,
        user_stock_ata,
        user,
        stock_mint,
        system_program,
        token_program,
        ata_program,
    )?;

    // 3. Read & verify Policy PDA + Vault PDA using stored canonical bumps
    let (max_order_usd_micro, max_slippage_bps) = {
        let pdata = policy_acc.try_borrow()?;
        let policy = UserRiskPolicy::from_bytes(&pdata)?;
        if &policy.owner != user.address() {
            return Err(MitigatorError::Unauthorized.into());
        }
        let expected_policy = Address::derive_address(
            &[b"policy", user.address().as_ref()],
            Some(policy.bump),
            program_id,
        );
        if policy_acc.address() != &expected_policy {
            return Err(MitigatorError::InvalidPda.into());
        }
        if policy.paused != 0 {
            return Err(MitigatorError::UserPolicyPaused.into());
        }
        (policy.max_order_usd_micro, policy.max_slippage_bps)
    };

    let (oracle_price_micro, fee_bps, vault_bump) = {
        let vdata = vault_acc.try_borrow()?;
        let vault = AssetVault::from_bytes(&vdata)?;
        let expected_vault = Address::derive_address(
            &[b"vault", stock_mint.address().as_ref()],
            Some(vault.bump),
            program_id,
        );
        if vault_acc.address() != &expected_vault {
            return Err(MitigatorError::InvalidPda.into());
        }
        if vault.is_active == 0 {
            return Err(MitigatorError::VaultInactive.into());
        }
        if &vault.stock_mint != stock_mint.address()
            || &vault.usdc_mint != usdc_mint.address()
            || &vault.usdc_vault != usdc_vault.address()
            || &vault.stock_vault != stock_vault.address()
        {
            return Err(ProgramError::InvalidAccountData);
        }
        (vault.oracle_price_micro, vault.fee_bps, vault.bump)
    };

    // 4. Enforce on-chain oracle slippage & quantitative risk limits
    validate_oracle_slippage(
        oracle_price_micro,
        expected_oracle_price_micro,
        max_slippage_bps,
    )?;

    let quote = calculate_swap_amounts(side, amount_in, oracle_price_micro, fee_bps)?;

    if quote.order_usd_micro > max_order_usd_micro {
        return Err(MitigatorError::OrderExceedsPolicyLimit.into());
    }
    if quote.amount_out < min_amount_out {
        return Err(MitigatorError::SlippageExceeded.into());
    }

    // 5. Verify token account ownership & mints
    {
        let u_usdc = TokenAccount::from_account_view(user_usdc_ata)?;
        let u_stock = TokenAccount::from_account_view(user_stock_ata)?;
        let v_usdc = TokenAccount::from_account_view(usdc_vault)?;
        let v_stock = TokenAccount::from_account_view(stock_vault)?;

        if u_usdc.mint() != usdc_mint.address()
            || u_usdc.owner() != user.address()
            || u_stock.mint() != stock_mint.address()
            || u_stock.owner() != user.address()
            || v_usdc.mint() != usdc_mint.address()
            || v_usdc.owner() != vault_acc.address()
            || v_stock.mint() != stock_mint.address()
            || v_stock.owner() != vault_acc.address()
        {
            return Err(ProgramError::InvalidAccountData);
        }

        if side == 0 && v_stock.amount() < quote.amount_out {
            return Err(MitigatorError::InsufficientVaultLiquidity.into());
        }
        if side == 1 && v_usdc.amount() < quote.amount_out {
            return Err(MitigatorError::InsufficientVaultLiquidity.into());
        }
    }

    // 6. Execute atomic SPL Token CPI transfers
    let bump_slice = [vault_bump];
    let vault_seeds = [
        Seed::from(b"vault".as_slice()),
        Seed::from(stock_mint.address().as_ref()),
        Seed::from(&bump_slice),
    ];
    let vault_signer = [Signer::from(&vault_seeds)];

    if side == 0 {
        Transfer::<&AccountView>::with_multisig_signers(
            user_usdc_ata,
            usdc_vault,
            user,
            amount_in,
            &[],
        )
        .invoke()?;

        Transfer::<&AccountView>::with_multisig_signers(
            stock_vault,
            user_stock_ata,
            vault_acc,
            quote.amount_out,
            &[],
        )
        .invoke_signed(&vault_signer)?;
    } else {
        Transfer::<&AccountView>::with_multisig_signers(
            user_stock_ata,
            stock_vault,
            user,
            amount_in,
            &[],
        )
        .invoke()?;

        Transfer::<&AccountView>::with_multisig_signers(
            usdc_vault,
            user_usdc_ata,
            vault_acc,
            quote.amount_out,
            &[],
        )
        .invoke_signed(&vault_signer)?;
    }

    // 7. Update cumulative policy & vault statistics
    let clock = Clock::get()?;
    {
        let mut pdata = policy_acc.try_borrow_mut()?;
        let policy = UserRiskPolicy::from_bytes_mut(&mut pdata)?;
        let prev_vol = u128::from_le_bytes(policy.total_volume_usd_micro);
        policy.total_volume_usd_micro = prev_vol
            .checked_add(quote.order_usd_micro as u128)
            .ok_or(MitigatorError::MathOverflow)?
            .to_le_bytes();
        policy.trade_count = policy
            .trade_count
            .checked_add(1)
            .ok_or(MitigatorError::MathOverflow)?;
        policy.last_trade_ts = clock.unix_timestamp;
    }
    {
        let mut vdata = vault_acc.try_borrow_mut()?;
        let vault = AssetVault::from_bytes_mut(&mut vdata)?;
        let prev_vol = u128::from_le_bytes(vault.total_volume_usd_micro);
        vault.total_volume_usd_micro = prev_vol
            .checked_add(quote.order_usd_micro as u128)
            .ok_or(MitigatorError::MathOverflow)?
            .to_le_bytes();
        vault.total_trades = vault
            .total_trades
            .checked_add(1)
            .ok_or(MitigatorError::MathOverflow)?;
    }

    log!(
        "MITIGATOR_SWAP side={} in={} out={} fee={} price={}",
        side,
        amount_in,
        quote.amount_out,
        quote.fee_usdc_micro,
        oracle_price_micro
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_buy_swap_calculation_with_fee() {
        let res = calculate_swap_amounts(0, 1_000_000_000, 200_000_000, 10).unwrap();
        assert_eq!(res.order_usd_micro, 1_000_000_000);
        assert_eq!(res.fee_usdc_micro, 1_000_000);
        assert_eq!(res.amount_out, 4_995_000);
    }

    #[test]
    fn test_sell_swap_calculation_with_fee() {
        let res = calculate_swap_amounts(1, 5_000_000, 200_000_000, 10).unwrap();
        assert_eq!(res.order_usd_micro, 1_000_000_000);
        assert_eq!(res.fee_usdc_micro, 1_000_000);
        assert_eq!(res.amount_out, 999_000_000);
    }

    #[test]
    fn test_invalid_inputs_rejected() {
        assert_eq!(
            calculate_swap_amounts(0, 0, 200_000_000, 10),
            Err(MitigatorError::InvalidAmount)
        );
        assert_eq!(
            calculate_swap_amounts(0, 1_000_000, 0, 10),
            Err(MitigatorError::InvalidOraclePrice)
        );
        assert_eq!(
            calculate_swap_amounts(2, 1_000_000, 200_000_000, 10),
            Err(MitigatorError::InvalidTradeSide)
        );
        assert_eq!(
            calculate_swap_amounts(0, 1_000_000, 200_000_000, 501),
            Err(MitigatorError::InvalidFeeConfig)
        );
    }

    #[test]
    fn test_oracle_slippage_guard() {
        assert!(validate_oracle_slippage(200_800_000, 200_000_000, 50).is_ok());
        assert!(validate_oracle_slippage(201_000_000, 200_000_000, 50).is_ok());
        assert!(validate_oracle_slippage(199_200_000, 200_000_000, 50).is_ok());
        assert_eq!(
            validate_oracle_slippage(202_000_000, 200_000_000, 50),
            Err(MitigatorError::OracleDriftExceeded)
        );
        assert!(validate_oracle_slippage(200_000_000, 0, 50).is_ok());
    }

    #[test]
    fn test_zero_output_and_large_order_math() {
        assert_eq!(
            calculate_swap_amounts(0, 1, 1_000_000_000, 10),
            Err(MitigatorError::ZeroOutputAmount)
        );
        let big = calculate_swap_amounts(0, 100_000_000_000, 218_290_000, 10).unwrap();
        assert_eq!(big.order_usd_micro, 100_000_000_000);
        assert_eq!(big.fee_usdc_micro, 100_000_000);
        assert!(big.amount_out > 457_000_000);
    }
}
