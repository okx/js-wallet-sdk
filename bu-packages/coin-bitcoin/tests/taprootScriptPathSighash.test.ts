/**
 * Regression tests — Taproot script-path (tapLeafScript) signature sighash.
 *
 * getTaprootHashesForSig previously computed the script-path message hash
 * with a hardcoded SIGHASH_DEFAULT regardless of input.sighashType, while
 * serializeTaprootSignature appended the input's sighash byte — producing
 * signatures that carry e.g. 0x83 but sign the 0x00 message (consensus
 * invalid per BIP342). Fixed by passing the resolved sighashType to
 * hashForWitnessV1, mirroring upstream bitcoinjs-lib 6.1.6.
 *
 * Assertions verify the MESSAGE HASH (BIP340 schnorr verify against both
 * candidate sigmsgs), not just the trailing sighash byte.
 */
import {
    networks,
    BtcWallet,
    toSignInput,
    wif2Public,
    BtcXrcTypes,
    psbt,
    signPsbtWithKeyPathAndScriptPath,
} from '../src';
import * as bitcoin from '../src/bitcoinjs-lib';
import {
    tapleafHash,
    LEAF_VERSION_TAPSCRIPT,
} from '../src/bitcoinjs-lib/payments/bip341';
import { signUtil } from '@okxweb3/crypto-lib';
import { Tapleaf } from '../src/bitcoinjs-lib/types';
import { SignTxParams } from '@okxweb3/coin-base';
import { taprootTweakPubkey } from '../src/taproot';

const schnorr = signUtil.schnorr.secp256k1.schnorr;

// Fixed deterministic key (same convention as other tests in this package).
const PRIV_KEY_WIF = 'L3tMcMa65VSvZNtSRAE75W2HKzkhB3Mqj8FjP5ct4QUaHcznHhYh';
const NETWORK = networks.bitcoin;
const PREV_TXID = '3ca3765b28b9c23b1b13b3d63a8f295d9dc2e631fb49f99514564a42ef86be0f';
const RECIPIENT = 'bc1qfqe6gr2qgghtepj4azpmkc8e52mzrr9678u374';

const SIGHASH_SINGLE_ANYONECANPAY =
    bitcoin.Transaction.SIGHASH_SINGLE |
    bitcoin.Transaction.SIGHASH_ANYONECANPAY; // 0x83

interface ScriptPathFixture {
    psbtHex: string;
    leafHash: Buffer;
    tapScript: Buffer;
    controlBlock: Buffer;
    pubKeyX: Buffer;
}

function buildScriptPathPsbt(inputSighashType?: number): ScriptPathFixture {
    const pubKey = wif2Public(PRIV_KEY_WIF, NETWORK);
    const pubKeyX = pubKey.slice(1, 33);

    const tapScript = bitcoin.script.compile([
        pubKeyX,
        bitcoin.script.OPS.OP_CHECKSIG,
    ]);
    const tapLeaf: Tapleaf = {
        output: tapScript,
        version: LEAF_VERSION_TAPSCRIPT,
    };
    const leafHash = tapleafHash(tapLeaf);

    const {
        output: inputScript,
        hash: merkleRoot,
    } = bitcoin.payments.p2tr({
        internalPubkey: pubKeyX,
        scriptTree: tapLeaf,
        network: NETWORK,
    });

    const [tpk1, parity] = taprootTweakPubkey(pubKeyX, merkleRoot!);
    const controlBlock = Buffer.concat([
        Buffer.from([LEAF_VERSION_TAPSCRIPT | parity]),
        pubKeyX,
    ]);

    const p = new bitcoin.psbt.Psbt({ network: NETWORK });

    // Output at index 0 (SINGLE commits to the output with the same index
    // as the signed input, so one output must exist for input index 0).
    p.addOutput({ address: RECIPIENT, value: 1250 });

    const inputData: any = {
        hash: PREV_TXID,
        index: 0,
        witnessUtxo: {
            script: inputScript!,
            value: 1500,
        },
        tapInternalKey: pubKeyX,
        tapLeafScript: [
            {
                leafVersion: LEAF_VERSION_TAPSCRIPT,
                script: tapScript,
                controlBlock,
            },
        ],
    };
    if (inputSighashType !== undefined) {
        inputData.sighashType = inputSighashType;
    }
    p.addInput(inputData);

    return { psbtHex: p.toHex(), leafHash, tapScript, controlBlock, pubKeyX };
}

async function signViaSdkEntry(
    psbtHex: string,
    sighashTypes: number[]
): Promise<psbt.Psbt> {
    return signInputsViaWallet(psbtHex, [
        { index: 0, address: 'placeholder', sighashTypes },
    ]);
}

async function signInputsViaWallet(
    psbtHex: string,
    toSignInputs: toSignInput[]
): Promise<psbt.Psbt> {
    const wallet = new BtcWallet();
    const signParams: SignTxParams = {
        privateKey: PRIV_KEY_WIF,
        data: {
            type: BtcXrcTypes.PSBT_KEY_SCRIPT_PATH,
            psbt: psbtHex,
            toSignInputs,
            autoFinalized: false,
        },
    };
    const signedHex = (await wallet.signTransaction(signParams)) as string;
    return bitcoin.psbt.Psbt.fromHex(signedHex as string);
}

function msgHashesFor(
    psbtHex: string,
    leafHash: Buffer | undefined
): { tx: bitcoin.Transaction; scripts: Buffer[]; values: number[] } {
    const unsignedPsbt = bitcoin.psbt.Psbt.fromHex(psbtHex);
    const tx = (unsignedPsbt as any).__CACHE.__TX;
    const scripts = unsignedPsbt.data.inputs.map(
        (i: any) => i.witnessUtxo!.script
    );
    const values = unsignedPsbt.data.inputs.map(
        (i: any) => i.witnessUtxo!.value
    );
    return { tx, scripts, values };
}

function buildTwoInputScriptPathPsbt(secondSighashType: number): ScriptPathFixture {
    const fixture = buildScriptPathPsbt(bitcoin.Transaction.SIGHASH_NONE);
    const p = bitcoin.psbt.Psbt.fromHex(fixture.psbtHex);
    p.addInput({
        hash: PREV_TXID,
        index: 1,
        witnessUtxo: p.data.inputs[0].witnessUtxo,
        tapInternalKey: fixture.pubKeyX,
        tapLeafScript: p.data.inputs[0].tapLeafScript,
        sighashType: secondSighashType,
    });
    return { ...fixture, psbtHex: p.toHex() };
}

function signInputsViaSdk(psbtHex: string, toSignInputs: toSignInput[]): psbt.Psbt {
    return bitcoin.psbt.Psbt.fromHex(signPsbtWithKeyPathAndScriptPath(
        psbtHex,
        PRIV_KEY_WIF,
        NETWORK,
        { autoFinalized: false, toSignInputs }
    ));
}

function expectScriptPathSignature(
    signedPsbt: psbt.Psbt,
    fixture: ScriptPathFixture,
    inputIndex: number,
    sighashType: number
) {
    const signature = signedPsbt.data.inputs[inputIndex].tapScriptSig![0].signature;
    expect(signature.length).toBe(65);
    expect(signature[64]).toBe(sighashType);
    const { tx, scripts, values } = msgHashesFor(fixture.psbtHex, fixture.leafHash);
    expect(schnorr.verify(
        signature.subarray(0, 64),
        tx.hashForWitnessV1(inputIndex, scripts, values, sighashType, fixture.leafHash),
        fixture.pubKeyX
    )).toBe(true);
    expect(schnorr.verify(
        signature.subarray(0, 64),
        tx.hashForWitnessV1(inputIndex, scripts, values, bitcoin.Transaction.SIGHASH_DEFAULT, fixture.leafHash),
        fixture.pubKeyX
    )).toBe(false);
}

describe('taproot script-path sighash', () => {
    test('0x83 (SINGLE|ANYONECANPAY) script-path signature signs the 0x83 message', async () => {
        const fixture = buildScriptPathPsbt(SIGHASH_SINGLE_ANYONECANPAY);
        const signedPsbt = await signViaSdkEntry(fixture.psbtHex, [
            SIGHASH_SINGLE_ANYONECANPAY,
        ]);

        const tapScriptSig = signedPsbt.data.inputs[0].tapScriptSig;
        expect(tapScriptSig).toBeDefined();
        expect(tapScriptSig!.length).toBeGreaterThan(0);

        const signature = tapScriptSig![0].signature;
        // 65-byte tapscript signature with the sighash byte appended.
        expect(signature.length).toBe(65);
        expect(signature[64]).toBe(0x83);

        const { tx, scripts, values } = msgHashesFor(
            fixture.psbtHex,
            fixture.leafHash
        );
        const msgHashSingleAcp = tx.hashForWitnessV1(
            0,
            scripts,
            values,
            SIGHASH_SINGLE_ANYONECANPAY,
            fixture.leafHash
        );
        const msgHashDefault = tx.hashForWitnessV1(
            0,
            scripts,
            values,
            bitcoin.Transaction.SIGHASH_DEFAULT,
            fixture.leafHash
        );

        // The signature MUST verify against the 0x83 sigmsg (BIP342)...
        expect(
            schnorr.verify(
                signature.subarray(0, 64),
                msgHashSingleAcp,
                fixture.pubKeyX
            )
        ).toBe(true);
        // ...and must NOT verify against the SIGHASH_DEFAULT sigmsg.
        expect(
            schnorr.verify(
                signature.subarray(0, 64),
                msgHashDefault,
                fixture.pubKeyX
            )
        ).toBe(false);
    });

    test('0x01 (SIGHASH_ALL) script-path signature signs the 0x01 message', async () => {
        const fixture = buildScriptPathPsbt(bitcoin.Transaction.SIGHASH_ALL);
        const signedPsbt = await signViaSdkEntry(fixture.psbtHex, [
            bitcoin.Transaction.SIGHASH_ALL,
        ]);

        const signature = signedPsbt.data.inputs[0].tapScriptSig![0].signature;
        expect(signature.length).toBe(65);
        expect(signature[64]).toBe(0x01);

        const { tx, scripts, values } = msgHashesFor(
            fixture.psbtHex,
            fixture.leafHash
        );
        const msgHashAll = tx.hashForWitnessV1(
            0,
            scripts,
            values,
            bitcoin.Transaction.SIGHASH_ALL,
            fixture.leafHash
        );
        const msgHashDefault = tx.hashForWitnessV1(
            0,
            scripts,
            values,
            bitcoin.Transaction.SIGHASH_DEFAULT,
            fixture.leafHash
        );

        expect(
            schnorr.verify(
                signature.subarray(0, 64),
                msgHashAll,
                fixture.pubKeyX
            )
        ).toBe(true);
        expect(
            schnorr.verify(
                signature.subarray(0, 64),
                msgHashDefault,
                fixture.pubKeyX
            )
        ).toBe(false);
    });

    test('SIGHASH_DEFAULT script-path signing stays correct (no sighash byte)', async () => {
        // No input sighashType => resolved to SIGHASH_DEFAULT.
        const fixture = buildScriptPathPsbt(undefined);
        const signedPsbt = await signViaSdkEntry(fixture.psbtHex, [
            bitcoin.Transaction.SIGHASH_DEFAULT,
        ]);

        const signature = signedPsbt.data.inputs[0].tapScriptSig![0].signature;
        // SIGHASH_DEFAULT tapscript signatures are 64 bytes, no trailing byte.
        expect(signature.length).toBe(64);

        const { tx, scripts, values } = msgHashesFor(
            fixture.psbtHex,
            fixture.leafHash
        );
        const msgHashDefault = tx.hashForWitnessV1(
            0,
            scripts,
            values,
            bitcoin.Transaction.SIGHASH_DEFAULT,
            fixture.leafHash
        );
        expect(
            schnorr.verify(signature, msgHashDefault, fixture.pubKeyX)
        ).toBe(true);
    });

    test('0x83 key-path (tapKeySig) keeps using the real sighashType', async () => {
        const pubKey = wif2Public(PRIV_KEY_WIF, NETWORK);
        const pubKeyX = pubKey.slice(1, 33);
        const { output: inputScript } = bitcoin.payments.p2tr({
            internalPubkey: pubKeyX,
            network: NETWORK,
        });

        const p = new bitcoin.psbt.Psbt({ network: NETWORK });
        p.addOutput({ address: RECIPIENT, value: 1250 });
        p.addInput({
            hash: PREV_TXID,
            index: 0,
            witnessUtxo: { script: inputScript!, value: 1500 },
            tapInternalKey: pubKeyX,
            sighashType: SIGHASH_SINGLE_ANYONECANPAY,
        } as any);
        const psbtHex = p.toHex();

        const signedPsbt = await signViaSdkEntry(psbtHex, [
            SIGHASH_SINGLE_ANYONECANPAY,
        ]);

        const tapKeySig = signedPsbt.data.inputs[0].tapKeySig;
        expect(tapKeySig).toBeDefined();
        expect(tapKeySig!.length).toBe(65);
        expect(tapKeySig![64]).toBe(0x83);

        const { tx, scripts, values } = msgHashesFor(psbtHex, undefined);
        const msgHashSingleAcp = tx.hashForWitnessV1(
            0,
            scripts,
            values,
            SIGHASH_SINGLE_ANYONECANPAY,
            undefined
        );
        // Key-path signature is made with the tweaked output key.
        const tweaked = Buffer.from(taprootTweakPubkey(pubKeyX)[0]);
        expect(
            schnorr.verify(tapKeySig!.subarray(0, 64), msgHashSingleAcp, tweaked)
        ).toBe(true);
    });
    test('signPsbt rejects NONE on an input with omitted whitelist after explicit NONE', async () => {
        const fixture = buildTwoInputScriptPathPsbt(bitcoin.Transaction.SIGHASH_NONE);
        const firstInput: toSignInput = {
            index: 0, address: 'placeholder', sighashTypes: [bitcoin.Transaction.SIGHASH_NONE],
        };
        // First prove input 0 is signable in the same two-input transaction.
        for (const signed of [
            signInputsViaSdk(fixture.psbtHex, [firstInput]),
            await signInputsViaWallet(fixture.psbtHex, [firstInput]),
        ]) {
            expectScriptPathSignature(signed, fixture, 0, bitcoin.Transaction.SIGHASH_NONE);
            expect(signed.data.inputs[1].tapScriptSig).toBeUndefined();
        }
        const toSignInputs: toSignInput[] = [firstInput, { index: 1, address: 'placeholder' }];
        expect(() => signInputsViaSdk(fixture.psbtHex, toSignInputs)).toThrow(
            /Sighash type is not allowed.*SIGHASH_NONE/
        );
        await expect(signInputsViaWallet(fixture.psbtHex, toSignInputs)).rejects.toBe('sign tx error');
    });

    test('signPsbt signs both inputs when each explicitly allows NONE', async () => {
        const fixture = buildTwoInputScriptPathPsbt(bitcoin.Transaction.SIGHASH_NONE);
        const toSignInputs: toSignInput[] = [0, 1].map(index => ({
            index, address: 'placeholder', sighashTypes: [bitcoin.Transaction.SIGHASH_NONE],
        }));
        for (const signed of [
            signInputsViaSdk(fixture.psbtHex, toSignInputs),
            await signInputsViaWallet(fixture.psbtHex, toSignInputs),
        ]) {
            for (const index of [0, 1]) {
                expectScriptPathSignature(signed, fixture, index, bitcoin.Transaction.SIGHASH_NONE);
            }
        }
    });

    test('signPsbt restores default ALL allowance after an explicit NONE whitelist', async () => {
        const fixture = buildTwoInputScriptPathPsbt(bitcoin.Transaction.SIGHASH_ALL);
        const toSignInputs: toSignInput[] = [
            { index: 0, address: 'placeholder', sighashTypes: [bitcoin.Transaction.SIGHASH_NONE] },
            { index: 1, address: 'placeholder' },
        ];
        for (const signed of [
            signInputsViaSdk(fixture.psbtHex, toSignInputs),
            await signInputsViaWallet(fixture.psbtHex, toSignInputs),
        ]) {
            expectScriptPathSignature(signed, fixture, 0, bitcoin.Transaction.SIGHASH_NONE);
            expectScriptPathSignature(signed, fixture, 1, bitcoin.Transaction.SIGHASH_ALL);
        }
    });

    test('signPsbt rejects an explicit empty whitelist instead of restoring defaults', async () => {
        const fixture = buildScriptPathPsbt(bitcoin.Transaction.SIGHASH_ALL);
        const toSignInputs: toSignInput[] = [
            { index: 0, address: 'placeholder', sighashTypes: [] },
        ];
        expect(() => signInputsViaSdk(fixture.psbtHex, toSignInputs)).toThrow(
            /Sighash type is not allowed.*SIGHASH_ALL/
        );
        await expect(signInputsViaWallet(fixture.psbtHex, toSignInputs)).rejects.toBe('sign tx error');
    });
});
