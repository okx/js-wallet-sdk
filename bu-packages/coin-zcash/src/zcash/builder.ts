import { secp256k1 } from '@okxweb3/crypto-lib';
import { base } from '@okxweb3/coin-base';

import { writeSigScript } from './script';
import { TxIn, TxOut, Network, SignedTx, Tx, TxVersion } from './types';
import { BufferWriter, BufferReader } from './writer';
import { addressToScript, getAddressType, isValidAddr } from './addr';
import { MAINNET } from './network';

const VERSION_SAPLING = 4;
const VERSION_NU5 = 5;
const VERSION_GROUP_ID = {
    [VERSION_SAPLING]: 0x892f2085,
    [VERSION_NU5]: 0x26a7270a,
};
const OVERWINTER_MASK = 0x80000000;

// Empty digests for transparent-only transactions
const EMPTY_SAPLING_DIGEST = Buffer.from(
    '6f2fc8f98feafd94e74a0df4bed74391ee0b5a69945e4ced8ca8a095206f00ae',
    'hex'
);
const EMPTY_ORCHARD_DIGEST = Buffer.from(
    '9fbe4ed13b0c08e671c11a3407d84e1117cd45028a2eee1b9feae78b48a6e2c1',
    'hex'
);

// Personalization keys for BLAKE2b (V5/NU5)
const PK_HEADER = 'ZTxIdHeadersHash';
const PK_TRANSPARENT = 'ZTxIdTranspaHash';
const PK_PREVOUTS = 'ZTxIdPrevoutHash';
const PK_SEQUENCE = 'ZTxIdSequencHash';
const PK_OUTPUTS = 'ZTxIdOutputsHash';
const PK_AMOUNTS = 'ZTxTrAmountsHash';
const PK_SCRIPTS = 'ZTxTrScriptsHash';
const PK_TXIN = 'Zcash___TxInHash';
const PK_TX_DIGEST = 'ZcashTxHash_';

// Personalization keys for V4/Sapling (ZIP-243)
const PK_V4_PREVOUTS = 'ZcashPrevoutHash';
const PK_V4_SEQUENCE = 'ZcashSequencHash';
const PK_V4_OUTPUTS = 'ZcashOutputsHash';
const PK_V4_SIGHASH = 'ZcashSigHash';

const SIGHASH_ALL = 1;

// Default sequence value
const DEFAULT_SEQUENCE = 0xffffffff;

// Fee calculation constants
const MARGINAL_FEE = 5000;
const GRACE_ACTIONS = 2;
const OUTPUT_SIZE = {
    p2pkh: 34,
    p2sh: 32,
};

declare const TextEncoder: any;

function hashBlake2b(
    data: Buffer | Uint8Array,
    personal: string | Buffer | Uint8Array
): Uint8Array {
    const personalBytes =
        typeof personal === 'string'
            ? new TextEncoder().encode(personal)
            : personal;
    return base.blake2b(data, {
        dkLen: 32,
        key: undefined,
        salt: undefined,
        personalization: personalBytes,
    });
}

function hashBlake2bHex(
    data: Buffer | Uint8Array,
    personal: string | Buffer | Uint8Array
): string {
    const h = hashBlake2b(data, personal);
    return base.toHex(h);
}

export function serializeHeader(tx: Tx): Buffer {
    const w = new BufferWriter();
    w.writeUInt32LE(tx.version | OVERWINTER_MASK);
    w.writeUInt32LE(VERSION_GROUP_ID[tx.version]);
    if (tx.version === VERSION_NU5) {
        w.writeUInt32LE(tx.consensusBranchId);
        w.writeUInt32LE(tx.locktime);
        w.writeUInt32LE(tx.height);
    }
    return w.toBuffer();
}

export function headerDigest(tx: Tx): string {
    const headerBytes = serializeHeader(tx);
    return hashBlake2bHex(headerBytes, PK_HEADER);
}

export function hashPrevouts(
    inputs: TxIn[],
    version: number = VERSION_NU5
): string {
    const w = new BufferWriter();
    for (const utxo of inputs) {
        w.writeHexReversed(utxo.txId);
        w.writeUInt32LE(utxo.vOut);
    }
    const pk = version === VERSION_SAPLING ? PK_V4_PREVOUTS : PK_PREVOUTS;
    return hashBlake2bHex(w.toBuffer(), pk);
}

export function hashSequence(
    inputs: TxIn[],
    version: number = VERSION_NU5
): string {
    const w = new BufferWriter();
    for (let i = 0; i < inputs.length; i++) {
        w.writeUInt32LE(DEFAULT_SEQUENCE);
    }
    const pk = version === VERSION_SAPLING ? PK_V4_SEQUENCE : PK_SEQUENCE;
    return hashBlake2bHex(w.toBuffer(), pk);
}

export function hashOutputs(
    outputs: TxOut[],
    version: number = VERSION_NU5
): string {
    const w = new BufferWriter();
    for (const out of outputs) {
        w.writeBigInt64LE(out.amount);
        w.writeBytes(out.script!);
    }
    const pk = version === VERSION_SAPLING ? PK_V4_OUTPUTS : PK_OUTPUTS;
    return hashBlake2bHex(w.toBuffer(), pk);
}

export function hashAmounts(inputs: TxIn[]): string {
    const w = new BufferWriter();
    for (const utxo of inputs) {
        w.writeBigInt64LE(utxo.amount);
    }
    return hashBlake2bHex(w.toBuffer(), PK_AMOUNTS);
}

export function hashScripts(inputs: TxIn[]): string {
    const w = new BufferWriter();
    for (const utxo of inputs) {
        w.writeBytes(utxo.script!);
    }
    return hashBlake2bHex(w.toBuffer(), PK_SCRIPTS);
}

export function hashTxIn(utxo: TxIn): string {
    const w = new BufferWriter();
    w.writeHexReversed(utxo.txId);
    w.writeUInt32LE(utxo.vOut);
    w.writeBigInt64LE(utxo.amount);
    w.writeBytes(utxo.script!);
    w.writeUInt32LE(DEFAULT_SEQUENCE);
    return hashBlake2bHex(w.toBuffer(), PK_TXIN);
}

export function transparentDigestV5(inputs: TxIn[], outputs: TxOut[]): string {
    const w = new BufferWriter();
    w.writeHex(hashPrevouts(inputs));
    w.writeHex(hashSequence(inputs));
    w.writeHex(hashOutputs(outputs));
    return hashBlake2bHex(w.toBuffer(), PK_TRANSPARENT);
}

export function transparentSigDigest(
    inputs: TxIn[],
    outputs: TxOut[],
    inputIndex: number
): string {
    const w = new BufferWriter();
    w.writeByte(SIGHASH_ALL);
    w.writeHex(hashPrevouts(inputs));
    w.writeHex(hashAmounts(inputs));
    w.writeHex(hashScripts(inputs));
    w.writeHex(hashSequence(inputs));
    w.writeHex(hashOutputs(outputs));
    w.writeHex(hashTxIn(inputs[inputIndex]));
    return hashBlake2bHex(w.toBuffer(), PK_TRANSPARENT);
}

export function txDigest(tx: Tx, transparentDigest: string): Buffer {
    const w = new BufferWriter();
    w.writeHex(headerDigest(tx));
    w.writeHex(transparentDigest);
    w.writeBytes(EMPTY_SAPLING_DIGEST);
    w.writeBytes(EMPTY_ORCHARD_DIGEST);

    const personal = new BufferWriter();
    personal.writeBytes(Buffer.from(PK_TX_DIGEST));
    personal.writeUInt32LE(tx.consensusBranchId);

    return Buffer.from(hashBlake2b(w.toBuffer(), personal.toBuffer()));
}

export function calcTxHash(rawTx: string): string {
    const tx = deserializeTx(rawTx);
    if (tx.version === VERSION_SAPLING) {
        return base.toHex(base.doubleSha256(base.fromHex(rawTx)).reverse());
    }

    // V5
    const transparent = transparentDigestV5(tx.inputs, tx.outputs);
    const digest = txDigest(tx, transparent);
    return Buffer.from(digest).reverse().toString('hex');
}

export function serializeTx(tx: SignedTx): string {
    const w = new BufferWriter();

    // Header
    w.writeBytes(serializeHeader(tx));

    // tx_in_count
    w.writeCompactInt(tx.inputs.length);

    // tx_in[]
    for (const [i, utxo] of tx.inputs.entries()) {
        w.writeHexReversed(utxo.txId);
        w.writeUInt32LE(utxo.vOut);

        const sigScript =
            utxo.scriptSig ?? writeSigScript(tx.signatures[i], tx.pk);
        w.writeCompactInt(sigScript.length);
        w.writeBytes(sigScript);
        w.writeUInt32LE(utxo.sequence ?? DEFAULT_SEQUENCE);
    }

    // tx_out_count
    w.writeCompactInt(tx.outputs.length);

    // tx_out[]
    for (const out of tx.outputs) {
        w.writeBigInt64LE(out.amount);
        w.writeBytes(out.script!);
    }

    if (tx.version === VERSION_SAPLING) {
        w.writeUInt32LE(tx.locktime);
        w.writeUInt32LE(tx.height);
        w.writeBigInt64LE(0); // valueBalanceSapling
        w.writeByte(0); // nSpendsSapling
        w.writeByte(0); // nOutputsSapling
        w.writeByte(0); // nActionsOrchard
    } else {
        // nSpendsSapling = 0, nOutputsSapling = 0, nActionsOrchard = 0
        w.writeBytes(Buffer.from([0x00, 0x00, 0x00]));
    }

    return w.toHex();
}

export function deserializeTx(hex: string): SignedTx {
    const r = new BufferReader(hex);

    // Header
    const version = r.readUInt32LE() & ~OVERWINTER_MASK;
    r.skip(4); // versionGroupId

    if (version !== VERSION_NU5 && version !== VERSION_SAPLING) {
        throw new Error(`Unsupported version: ${version}`);
    }

    const tx: SignedTx = {
        version,
        consensusBranchId: 0,
        locktime: 0,
        height: 0,
        inputs: [],
        outputs: [],
        fee: 0,
        pk: new Uint8Array(),
        signatures: [],
    };

    if (version === VERSION_NU5) {
        tx.consensusBranchId = r.readUInt32LE();
        tx.locktime = r.readUInt32LE();
        tx.height = r.readUInt32LE();
    }

    // tx_in_count
    const txInCount = r.readCompactInt();

    // tx_in[]
    for (let i = 0; i < txInCount; i++) {
        const txId = r.readHexReversed(32);
        const vOut = r.readUInt32LE();
        const scriptLen = r.readCompactInt();
        const scriptSig = r.readBytes(scriptLen);
        const sequence = r.readUInt32LE();

        tx.inputs.push({
            txId,
            vOut,
            address: '', // Not available from raw tx
            amount: 0, // Not available from raw tx
            sequence,
            scriptSig,
        });
    }

    // tx_out_count
    const txOutCount = r.readCompactInt();

    // tx_out[]
    for (let i = 0; i < txOutCount; i++) {
        const amount = Number(r.readBigInt64LE());

        // scriptPubKey length (embedded in script for p2pkh/p2sh)
        // For P2PKH: 19 76 a9 14 <20 bytes> 88 ac = 26 bytes total with length prefix
        // For P2SH:  17 a9 14 <20 bytes> 87 = 24 bytes total with length prefix
        const scriptLenByte = r.peekByte();
        let scriptLen: number;

        if (scriptLenByte === 0x19) {
            // 25 = P2PKH script length
            scriptLen = 26;
        } else if (scriptLenByte === 0x17) {
            // 23 = P2SH script length
            scriptLen = 24;
        } else {
            throw new Error(
                `Unknown script type at offset ${r.getOffset()}: 0x${scriptLenByte.toString(
                    16
                )}`
            );
        }

        tx.outputs.push({
            address: '', // Not available from raw tx
            script: r.readBytes(scriptLen),
            amount,
        });
    }

    if (version === VERSION_SAPLING) {
        tx.locktime = r.readUInt32LE();
        tx.height = r.readUInt32LE();
    }

    return tx;
}

function calculateFee(inCount: number, outCount: number): number {
    const logicalActions = Math.max(inCount, outCount);
    return MARGINAL_FEE * Math.max(GRACE_ACTIONS, logicalActions);
}

export function getFee(
    inputs: TxIn[],
    outputs: TxOut[],
    network: Network
): number {
    const inCount = inputs.length;
    const outCount = Math.ceil(
        outputs.reduce((acc, output) => {
            return acc + OUTPUT_SIZE[getAddressType(output.address, network)];
        }, 0) / OUTPUT_SIZE.p2pkh
    );
    return calculateFee(inCount, outCount);
}

export function buildTx(
    changeAddress: string,
    inputs: TxIn[],
    outputs: TxOut[],
    consensusBranchId: number,
    network: Network = MAINNET,
    version: TxVersion = VERSION_NU5,
    height: number = 0,
    dust: number = 546,
    feeRate: number = 1
): Tx {
    if (dust <= 0) {
        dust = 546;
    }

    if (feeRate < 1) {
        throw new Error('Fee rate must be at least 1');
    }

    outputs.push({
        address: changeAddress,
        amount: 0,
    });

    inputs.forEach((input) => {
        if (!isValidAddr(input.address, network)) {
            throw new Error(`Invalid input address: ${input.address}`);
        }
        if (input.script === undefined || input.script.length === 0) {
            input.script = addressToScript(input.address, network);
        }
    });

    outputs.forEach((output) => {
        if (!isValidAddr(output.address, network)) {
            throw new Error(`Invalid output address: ${output.address}`);
        }
        if (output.script === undefined || output.script.length === 0) {
            output.script = addressToScript(output.address, network);
        }
    });

    const fee = getFee(inputs, outputs, network) * feeRate;
    const totalInput = inputs.reduce((sum, utxo) => sum + utxo.amount, 0);
    const totalOutput = outputs.reduce((sum, output) => sum + output.amount, 0);
    const change = totalInput - totalOutput - fee;
    if (change < dust) {
        // Try removing change output to recalculate fee
        outputs.pop();
        const fee = getFee(inputs, outputs, network) * feeRate;
        const change = totalInput - totalOutput - fee;
        if (change < 0) {
            throw new Error('Not enough funds');
        }
    } else {
        outputs[outputs.length - 1].amount = change;
    }

    return {
        version,
        consensusBranchId,
        locktime: 0,
        height,
        inputs,
        outputs,
        fee,
    };
}

/**
 * Sign a V4 (Sapling) transaction using ZIP-243 sighash
 */
async function signTxV4(
    sk: Uint8Array,
    pk: Uint8Array,
    tx: Tx
): Promise<SignedTx> {
    const { inputs, outputs } = tx;

    // Pre-compute shared hashes with V4 personalization
    const prevoutsHash = hashPrevouts(inputs, VERSION_SAPLING);
    const sequencesHash = hashSequence(inputs, VERSION_SAPLING);
    const outputsHash = hashOutputs(outputs, VERSION_SAPLING);

    // Build personalization: "ZcashSigHash" + consensusBranchId (little-endian)
    const personal = new BufferWriter();
    personal.writeBytes(Buffer.from(PK_V4_SIGHASH));
    personal.writeUInt32LE(tx.consensusBranchId);
    const personalBuf = personal.toBuffer();

    const signatures: Uint8Array[] = [];

    for (const input of inputs) {
        // ZIP-243 sighash preimage for SIGHASH_ALL
        const preimage = new BufferWriter();

        // 1. header (version | OVERWINTER_MASK)
        preimage.writeUInt32LE((tx.version >>> 0) | OVERWINTER_MASK);
        // 2. nVersionGroupId
        preimage.writeUInt32LE(VERSION_GROUP_ID[tx.version]);
        // 3. hashPrevouts
        preimage.writeHex(prevoutsHash);
        // 4. hashSequence
        preimage.writeHex(sequencesHash);
        // 5. hashOutputs
        preimage.writeHex(outputsHash);
        // 6. hashJoinSplits (empty = 32 zero bytes)
        preimage.writeBytes(Buffer.alloc(32));
        // 7. hashShieldedSpends (empty = 32 zero bytes)
        preimage.writeBytes(Buffer.alloc(32));
        // 8. hashShieldedOutputs (empty = 32 zero bytes)
        preimage.writeBytes(Buffer.alloc(32));
        // 9. nLockTime
        preimage.writeUInt32LE(tx.locktime);
        // 10. nExpiryHeight
        preimage.writeUInt32LE(tx.height);
        // 11. valueBalance (0 for transparent-only)
        preimage.writeBigInt64LE(0);
        // 12. nHashType (SIGHASH_ALL = 1)
        preimage.writeUInt32LE(SIGHASH_ALL);

        // 13. outpoint (txid + index)
        preimage.writeHexReversed(input.txId);
        preimage.writeUInt32LE(input.vOut);
        // 14. scriptCode (the scriptPubKey of the input)
        preimage.writeBytes(input.script!);
        // 15. value
        preimage.writeBigInt64LE(input.amount);
        // 16. nSequence
        preimage.writeUInt32LE(DEFAULT_SEQUENCE);

        const sigHash = hashBlake2b(preimage.toBuffer(), personalBuf);

        const signature = await secp256k1.sign(sigHash, sk, {
            canonical: true,
            der: true,
        });
        signatures.push(signature);
    }

    return { ...tx, pk, signatures };
}

/**
 * Sign a V5 (NU5) transaction using ZIP-244 sighash
 */
async function signTxV5(
    sk: Uint8Array,
    pk: Uint8Array,
    tx: Tx
): Promise<SignedTx> {
    const { inputs, outputs } = tx;

    // Pre-compute shared hashes
    const headerHash = headerDigest(tx);
    const prevoutsHash = hashPrevouts(inputs);
    const amountsHash = hashAmounts(inputs);
    const scriptsHash = hashScripts(inputs);
    const sequencesHash = hashSequence(inputs);
    const outputsHash = hashOutputs(outputs);

    // Build personalization for final digest
    const personal = new BufferWriter();
    personal.writeBytes(Buffer.from(PK_TX_DIGEST));
    personal.writeUInt32LE(tx.consensusBranchId);
    const personalBuf = personal.toBuffer();

    const signatures: Uint8Array[] = [];

    for (const input of inputs) {
        // Build transparent sig digest
        const sigDigest = new BufferWriter();
        sigDigest.writeByte(SIGHASH_ALL);
        sigDigest.writeHex(prevoutsHash);
        sigDigest.writeHex(amountsHash);
        sigDigest.writeHex(scriptsHash);
        sigDigest.writeHex(sequencesHash);
        sigDigest.writeHex(outputsHash);
        sigDigest.writeHex(hashTxIn(input));

        const transparentHash = hashBlake2bHex(
            sigDigest.toBuffer(),
            PK_TRANSPARENT
        );

        // Build final digest
        const finalDigest = new BufferWriter();
        finalDigest.writeHex(headerHash);
        finalDigest.writeHex(transparentHash);
        finalDigest.writeBytes(EMPTY_SAPLING_DIGEST);
        finalDigest.writeBytes(EMPTY_ORCHARD_DIGEST);

        const sigHash = hashBlake2b(finalDigest.toBuffer(), personalBuf);

        const signature = await secp256k1.sign(sigHash, sk, {
            canonical: true,
            der: true,
        });
        signatures.push(signature);
    }

    return { ...tx, pk, signatures };
}

export async function signTx(skb: Uint8Array, tx: Tx): Promise<SignedTx> {
    const pk = secp256k1.getPublicKey(skb, true);

    if (tx.version === VERSION_SAPLING) {
        return signTxV4(skb, pk, tx);
    } else {
        return signTxV5(skb, pk, tx);
    }
}
