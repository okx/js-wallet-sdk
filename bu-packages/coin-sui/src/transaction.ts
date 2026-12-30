import { SuiObjectRef } from './types';
import { TransactionBlock } from './builder/TransactionBlock';
import { TransactionArgument } from './builder/Transactions';
import { Inputs } from './builder/Inputs';
import { base } from '@okxweb3/coin-base';

export interface ValidDuringParams {
    minEpoch?: number;
    maxEpoch?: number;
    minTimestampSeconds?: number;
    maxTimestampSeconds?: number;
    chain?: string; // base58-encoded 32-byte genesis checkpoint digest
    nonce?: number; // default 0
}

export interface CoinRef extends SuiObjectRef {
    balance: string;
}

export interface PayV2Transaction {
    recipient: string;
    /** Total amount to send */
    amount: string;
    /** Coin type, defaults to '0x2::sui::SUI' */
    coinType?: string;

    /** SUI coin objects with balances */
    inputCoins?: CoinRef[];
    /** Available SUI address balance (from RPC fundsInAddressBalance) */
    addressBalance?: string;

    /** Token coin objects with balances (only for non-SUI transfers) */
    tokenCoins?: CoinRef[];
    /** Available token address balance (only for non-SUI transfers) */
    tokenBalance?: string;

    gasBudget: string;
    gasPrice: string;
    expiration: { validDuring: ValidDuringParams };
    isTestnet?: boolean;
}

export const SUI_GENESIS_TESTNET =
    '69WiPg3DAQiwdxfncX6wYQ2siKwAe6L9BZthQea3JNMD';
export const SUI_GENESIS_MAINNET =
    '4btiuiMPvEENsttpZC7CZ53DruC3MAgfznDbASZ7DR6S';

export const MIN_GAS_BUDGET = 1_000_000n;

// ── Helpers ──

function coinTotal(coins: CoinRef[]): bigint {
    return coins.reduce((sum, c) => sum + BigInt(c.balance), 0n);
}

function toObjectRefs(coins: CoinRef[]): SuiObjectRef[] {
    return coins.map(({ objectId, version, digest }) => ({
        objectId,
        version,
        digest,
    }));
}

function buildValidDuringExpiration(
    vd: ValidDuringParams,
    defaultChain?: string
) {
    const chain = vd.chain ?? defaultChain;
    if (!chain) throw new Error('ValidDuring requires chain (genesis digest)');
    return {
        ValidDuring: {
            min_epoch:
                vd.minEpoch != null ? { Some: vd.minEpoch } : { None: null },
            max_epoch:
                vd.maxEpoch != null ? { Some: vd.maxEpoch } : { None: null },
            min_timestamp_seconds:
                vd.minTimestampSeconds != null
                    ? { Some: vd.minTimestampSeconds }
                    : { None: null },
            max_timestamp_seconds:
                vd.maxTimestampSeconds != null
                    ? { Some: vd.maxTimestampSeconds }
                    : { None: null },
            chain,
            nonce: vd.nonce ?? base.randomBytes(4).readUInt32BE(0),
        },
    };
}

// ── Move targets ──

const WITHDRAWAL_SPLIT = '0x2::funds_accumulator::withdrawal_split';
const BALANCE_REDEEM = '0x2::balance::redeem_funds';
const BALANCE_SEND = '0x2::balance::send_funds';
const COIN_SEND = '0x2::coin::send_funds';

function balanceType(coinType: string) {
    return `0x2::balance::Balance<${coinType}>`;
}

// ── Send primitives ──

/**
 * balsend: Send exact amount from pre-existing address balance to recipient.
 * FundsWithdrawal → withdrawal_split → redeem_funds → send_funds(recipient)
 */
function balsend(
    tx: TransactionBlock,
    amount: bigint,
    coinType: string,
    recipient: string
) {
    const bt = balanceType(coinType);
    const withdrawal = tx.withdrawal(amount, coinType);
    const split = tx.moveCall({
        target: WITHDRAWAL_SPLIT,
        typeArguments: [bt],
        arguments: [withdrawal, tx.pure(amount, 'u256')],
    });
    const balance = tx.moveCall({
        target: BALANCE_REDEEM,
        typeArguments: [coinType],
        arguments: [split],
    });
    tx.moveCall({
        target: BALANCE_SEND,
        typeArguments: [coinType],
        arguments: [balance, tx.pure(recipient, 'address')],
    });
}

/**
 * coinsend: Send from coins to recipient via split → into_balance → send_funds.
 *
 * @param useGasCoin - true: base coin is tx.gas (all coins in gasPayment, chain-merged).
 *                     false: base coin is coins[0] (remainder → sender's address balance).
 */
function coinsend(
    tx: TransactionBlock,
    coins: CoinRef[],
    amount: bigint,
    coinType: string,
    recipient: string,
    sender: string,
    useGasCoin: boolean,
    gasBudget: bigint,
) {
    let baseCoin: TransactionArgument;

    if (useGasCoin) {
        baseCoin = tx.gas;
    } else {
        const refs: TransactionArgument[] = toObjectRefs(coins).map((c) =>
            tx.object(Inputs.ObjectRef(c))
        );
        baseCoin = refs[0];
        if (refs.length > 1) {
            tx.mergeCoins(baseCoin, refs.slice(1));
        }
    }

    // Split send amount → recipient
    const splitCoin = tx.splitCoins(baseCoin, [tx.pure(amount)]);
    tx.moveCall({
        target: COIN_SEND,
        typeArguments: [coinType],
        arguments: [splitCoin, tx.pure(recipient, 'address')],
    });

    // Remainder → sender's address balance
    let remainCoin = baseCoin;
    if (useGasCoin) {
        const remainder = coinTotal(coins) - amount - gasBudget;
        remainCoin = tx.splitCoins(baseCoin, [tx.pure(remainder)]);
    }
    tx.moveCall({
        target: COIN_SEND,
        typeArguments: [coinType],
        arguments: [remainCoin, tx.pure(sender, 'address')],
    });
}

/**
 * Resolve send: dispatch to balsend, coinsend, or gasCoinSend based on available resources.
 * Priority: balance first → coins → shortfall from balance.
 */
function resolveSend(
    tx: TransactionBlock,
    amount: bigint,
    availBal: bigint,
    coins: CoinRef[],
    coinType: string,
    recipient: string,
    sender: string,
    gasFromCoin: boolean,
    gasBudget: bigint,
) {
    if (coins.length > 0) {
        // Coin-first: consume coins to reduce UTXO, shortfall from balance
        const maxFromCoins = gasFromCoin
            ? coinTotal(coins) - gasBudget
            : coinTotal(coins);
        const fromCoins = amount < maxFromCoins ? amount : maxFromCoins;
        coinsend(tx, coins, fromCoins, coinType, recipient, sender, gasFromCoin, gasBudget);
        const left = amount - fromCoins;
        if (left > 0n) {
            balsend(tx, left, coinType, recipient);
        }
    } else if (availBal >= amount) {
        // No coins — pure balance send
        balsend(tx, amount, coinType, recipient);
    } else {
        throw new Error('insufficient funds');
    }
}

// ── Main builder ──

export function buildPayV2Transaction(
    params: PayV2Transaction,
    sender: string
): TransactionBlock {
    const amount = BigInt(params.amount);
    const gasBudget = BigInt(params.gasBudget);
    const gasPrice = BigInt(params.gasPrice);
    const gasless = gasBudget === 0n && gasPrice === 0n;

    if (amount < 0n) throw new Error('amount must be non-negative');
    if (!gasless && (gasBudget < MIN_GAS_BUDGET || gasPrice <= 0n)) {
        throw new Error('invalid gas parameters');
    }
    if (!params.expiration || !('validDuring' in params.expiration)) {
        throw new Error('ValidDuring expiration is required');
    }

    const coinType = params.coinType || '0x2::sui::SUI';
    const isSUI = coinType === '0x2::sui::SUI';
    const suiCoins = params.inputCoins || [];
    const suiBal = BigInt(params.addressBalance || '0');

    // ── Gasless structural guard (Sui v125 / SIP-58) ──
    // Eligible coinType and minimum amount are protocol policy (the whitelist
    // may change), so they are left to the caller — the SDK signs whatever
    // coinType the client passes. The only check kept here is structural: when
    // gasless with no coin objects (pure address-balance path), the ValidDuring
    // window must span at most 2 epochs (maxEpoch - minEpoch <= 1, closed
    // interval), otherwise the transaction is silently rejected by the node.
    if (gasless) {
        const noCoinObjects =
            suiCoins.length === 0 && (params.tokenCoins || []).length === 0;
        if (noCoinObjects) {
            const { minEpoch, maxEpoch } = params.expiration.validDuring;
            if (minEpoch == null || maxEpoch == null) {
                throw new Error(
                    'gasless balance-only transfer requires both minEpoch and maxEpoch'
                );
            }
            if (maxEpoch < minEpoch || maxEpoch - minEpoch > 1) {
                throw new Error(
                    'gasless balance-only transfer epoch window must span at most 2 epochs (maxEpoch - minEpoch <= 1)'
                );
            }
        }
    }

    const tx = new TransactionBlock();
    tx.setGasPrice(gasPrice);
    tx.setGasBudget(gasBudget);
    tx.setSender(sender);

    const defaultChain = params.isTestnet
        ? SUI_GENESIS_TESTNET
        : SUI_GENESIS_MAINNET;
    tx.setExpiration(
        buildValidDuringExpiration(params.expiration.validDuring, defaultChain)
    );

    // ── Gas resolution ──
    const gasFromCoin = !gasless && suiBal < gasBudget;
    if (gasFromCoin) {
        if (coinTotal(suiCoins) < gasBudget)
            throw new Error('insufficient SUI for gas');
        tx.setGasPayment(toObjectRefs(suiCoins));
    } else {
        tx.setGasPayment([]);
    }

    // ── Send resolution ──
    const tokenCoins = isSUI ? suiCoins : (params.tokenCoins || []);
    const tokenBal = isSUI ? suiBal : BigInt(params.tokenBalance || '0');
    const totalNeeded = isSUI ? amount + gasBudget : amount;

    if (tokenBal + coinTotal(tokenCoins) < totalNeeded)
        throw new Error('insufficient funds');

    const availBal = isSUI
        ? (gasFromCoin ? suiBal : suiBal - gasBudget)
        : tokenBal;

    resolveSend(
        tx, amount, availBal, tokenCoins,
        coinType, params.recipient, sender, isSUI && gasFromCoin, gasBudget,
    );

    return tx;
}
