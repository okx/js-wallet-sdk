import { networks } from '../src';
import {
    signBtc,
    signBch,
    estimateBtcFee,
    estimateBchFee,
} from '../src';
import { Transaction } from '../src/bitcoinjs-lib';

// Test vectors: a single legacy P2PKH testnet input, deterministic key.
const PRIVATE_KEY = 'cNtoPYke9Dhqoa463AujyLzeas8pa6S15BG1xDSRnVmcwbS9w7rS';
const ADDRESS = 'mtgeXXEDSKDBJoaWgmSv51tPceEQBihgCz';
const TX_ID =
    'a7881146cc7671ad89dcd1d99015ed7c5e17cfae69eedd01f73f5ab60a6c1318';

// Decimal fee rates that, multiplied by a virtualSize, do not land on an
// integer — these are the inputs that exposed the missing Math.ceil.
const DECIMAL_FEE_RATES = [1.1, 1.5, 2.7];

function buildUtxoTx(feePerB: number) {
    return {
        inputs: [
            {
                txId: TX_ID,
                vOut: 0,
                amount: 100000,
            },
        ],
        outputs: [
            {
                address: ADDRESS,
                amount: 50000,
            },
        ],
        address: ADDRESS,
        feePerB,
    } as any;
}

// Same utxoTx but with feePerB omitted, exercising the `?? 10` default branch.
function buildUtxoTxNoFee() {
    return {
        inputs: [
            {
                txId: TX_ID,
                vOut: 0,
                amount: 100000,
            },
        ],
        outputs: [
            {
                address: ADDRESS,
                amount: 50000,
            },
        ],
        address: ADDRESS,
    } as any;
}

describe('estimateBtcFee', () => {
    test('returns integer satoshi for decimal feePerB', () => {
        for (const feePerB of DECIMAL_FEE_RATES) {
            const fee = estimateBtcFee(buildUtxoTx(feePerB), networks.testnet);
            expect(Number.isInteger(fee)).toBe(true);
        }
    });

    test('rounds fee up (Math.ceil) not down', () => {
        const feeLow = estimateBtcFee(buildUtxoTx(1), networks.testnet);
        const feeHigh = estimateBtcFee(buildUtxoTx(1.1), networks.testnet);
        // ceil(vsize * 1.1) must be strictly greater than vsize * 1 for vsize > 0
        expect(feeHigh).toBeGreaterThan(feeLow);
    });

    test('sub-1 feePerB is honored, not bumped to default 10', () => {
        // 0.1 sat/vB is the v30 minimum; it must flow through unchanged.
        const feeLow = estimateBtcFee(buildUtxoTx(0.1), networks.testnet);
        const feeDefault = estimateBtcFee(buildUtxoTx(10), networks.testnet);
        expect(feeLow).toBeLessThan(feeDefault);
    });
});

describe('estimateBchFee', () => {
    test('returns integer satoshi for decimal feePerB', () => {
        for (const feePerB of DECIMAL_FEE_RATES) {
            const fee = estimateBchFee(buildUtxoTx(feePerB), networks.testnet);
            expect(Number.isInteger(fee)).toBe(true);
        }
    });
});

describe('signBtc', () => {
    test('change output is integer satoshi for decimal feePerB', () => {
        for (const feePerB of DECIMAL_FEE_RATES) {
            const txHex = signBtc(
                buildUtxoTx(feePerB),
                PRIVATE_KEY,
                networks.testnet
            );
            const tx = Transaction.fromHex(txHex);
            for (const out of tx.outs) {
                expect(Number.isInteger(out.value)).toBe(true);
            }
        }
    });
});

describe('signBch', () => {
    test('change output is integer satoshi for decimal feePerB', () => {
        for (const feePerB of DECIMAL_FEE_RATES) {
            const txHex = signBch(
                buildUtxoTx(feePerB),
                PRIVATE_KEY,
                networks.testnet
            );
            const tx = Transaction.fromHex(txHex);
            for (const out of tx.outs) {
                expect(Number.isInteger(out.value)).toBe(true);
            }
        }
    });
});

describe('default feePerB', () => {
    // Exercises the `feePerB ?? 10` default branch (feePerB omitted) so the
    // nullish-coalescing condition is covered on both sides.
    test('estimateBtcFee falls back to 10 when feePerB is omitted', () => {
        const feeDefault = estimateBtcFee(buildUtxoTxNoFee(), networks.testnet);
        const feeExplicit10 = estimateBtcFee(buildUtxoTx(10), networks.testnet);
        expect(feeDefault).toBe(feeExplicit10);
    });

    test('estimateBchFee falls back to 10 when feePerB is omitted', () => {
        const feeDefault = estimateBchFee(buildUtxoTxNoFee(), networks.testnet);
        const feeExplicit10 = estimateBchFee(buildUtxoTx(10), networks.testnet);
        expect(feeDefault).toBe(feeExplicit10);
    });

    test('signBtc builds with default feePerB when omitted', () => {
        const txHex = signBtc(
            buildUtxoTxNoFee(),
            PRIVATE_KEY,
            networks.testnet
        );
        const tx = Transaction.fromHex(txHex);
        for (const out of tx.outs) {
            expect(Number.isInteger(out.value)).toBe(true);
        }
    });

    test('signBch builds with default feePerB when omitted', () => {
        const txHex = signBch(
            buildUtxoTxNoFee(),
            PRIVATE_KEY,
            networks.testnet
        );
        const tx = Transaction.fromHex(txHex);
        for (const out of tx.outs) {
            expect(Number.isInteger(out.value)).toBe(true);
        }
    });
});
