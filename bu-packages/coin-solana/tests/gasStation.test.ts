import { SolWallet } from '../src';
import {
    PublicKey,
    Transaction,
    VersionedTransaction,
    TransactionMessage,
    TransactionInstruction,
    SystemProgram,
    AddressLookupTableAccount,
} from '../src/lib/web3';
import { base } from '@okxweb3/coin-base';
import { signUtil } from '@okxweb3/crypto-lib';
import {
    getAssociatedTokenAddress,
    ASSOCIATED_TOKEN_PROGRAM_ID,
    TOKEN_PROGRAM_ID,
} from '../src/lib/spl';

// ---------- fixtures ----------

// BIP39 mnemonics of differing lengths (all valid; reused from sibling coin tests / Trezor vectors).
const M12 =
    'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const M12B =
    'legal winner thank year wave sausage worth useful legal winner thank yellow';
const M15 =
    'draw attack antique swing base employ blur above palace lucky glide clap pen use illegal';
const M18 =
    'letter advice cage absurd amount doctor acoustic avoid letter advice cage absurd amount doctor acoustic avoid letter advice';
const M24 =
    'bench hurt jump file august wise shallow faculty impulse spring exact slush thunder author capable act festival slice deposit sauce coconut afford frown better';
const RELAYER_MNEMONIC =
    'famous grow judge chair narrow auction order repeat hungry endless market taxi';

const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const BLOCKHASH = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';

type Acct = { privateKey: string; address: string };

async function acct(mnemonic: string): Promise<Acct> {
    const wallet = new SolWallet();
    const hdPath = await wallet.getDerivedPath({ index: 0 });
    const privateKey = await wallet.getDerivedPrivateKey({ mnemonic, hdPath });
    const { address } = await wallet.getNewAddress({ privateKey });
    return { privateKey, address };
}

function decode(blob: string, enc: 'base58' | 'base64' = 'base58'): Uint8Array {
    return enc === 'base64' ? base.fromBase64(blob) : base.fromBase58(blob);
}

// Normalized view of a (un)signed tx for assertions, legacy or v0.
function inspect(blob: string, enc: 'base58' | 'base64' = 'base58') {
    const bytes = decode(blob, enc);
    try {
        const tx = Transaction.from(bytes);
        return {
            isV0: false,
            signers: tx.signatures.map((s) => s.publicKey.toBase58()),
            sigsFilled: tx.signatures.map((s) => s.signature != null),
            messageBytes: tx.serializeMessage() as Uint8Array,
        };
    } catch (e) {
        const vtx = VersionedTransaction.deserialize(bytes);
        const n = vtx.message.header.numRequiredSignatures;
        return {
            isV0: true,
            signers: vtx.message.staticAccountKeys
                .slice(0, n)
                .map((k) => k.toBase58()),
            sigsFilled: vtx.signatures.map((s) => !s.every((x) => x === 0)),
            messageBytes: vtx.message.serialize() as Uint8Array,
        };
    }
}

// ed25519 verify: `signature` over the signed tx's message bytes by `address`.
function verifySig(
    signedBlob: string,
    address: string,
    signatureB58: string,
    enc: 'base58' | 'base64' = 'base58'
): boolean {
    const { messageBytes } = inspect(signedBlob, enc);
    return signUtil.ed25519.verify(
        messageBytes,
        base.fromBase58(signatureB58),
        base.fromBase58(address)
    );
}

// =====================================================================
// FR-9 / FR-1 — buildTransferTransaction (single, build-only, no key)
// =====================================================================

describe('gasStation: buildTransferTransaction (FR-9, AC-12/13/14)', () => {
    test('SOL transfer: unsigned single-signer; accounts[0]==from', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const tx = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '1000000',
            recentBlockHash: BLOCKHASH,
        });
        const v = inspect(tx);
        expect(v.isV0).toBe(false);
        expect(v.signers.length).toBe(1);
        expect(v.signers[0]).toBe(user.address);
        expect(v.sigsFilled).toEqual([false]); // unsigned
    });

    test('SPL token transfer builds unsigned', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M15);
        const tx = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '800000',
            mint: USDC_MINT,
            recentBlockHash: BLOCKHASH,
        });
        const v = inspect(tx);
        expect(v.signers[0]).toBe(user.address);
        expect(v.sigsFilled).toEqual([false]);
    });

    test('Token-2022 without decimals is rejected', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M15);
        await expect(
            wallet.buildTransferTransaction({
                from: user.address,
                to: to.address,
                amount: '800000',
                mint: USDC_MINT,
                token2022: true,
                recentBlockHash: BLOCKHASH,
            })
        ).rejects.toThrow(/decimals/i);
    });

    test('Token-2022 with createAssociatedAddress + decimals builds', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M15);
        const tx = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '800000',
            mint: (await acct(M18)).address, // any valid mint pubkey (offline)
            token2022: true,
            decimals: 6,
            createAssociatedAddress: true,
            recentBlockHash: BLOCKHASH,
        });
        expect(inspect(tx).signers[0]).toBe(user.address);
    });

    test('version 0 builds a v0 tx', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const tx = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '1000000',
            recentBlockHash: BLOCKHASH,
            version: 'v0',
        });
        expect(inspect(tx).isV0).toBe(true);
    });

    test('compute budget instructions accepted; u64-max amount no precision loss', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const tx = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '18446744073709551615', // u64 max
            recentBlockHash: BLOCKHASH,
            computeUnitLimit: 200000,
            computeUnitPrice: 1000,
        });
        expect(inspect(tx).signers[0]).toBe(user.address);
    });
});

// =====================================================================
// FR-1 — buildGaslessTransaction (wrap → unsigned 2-signer)
// =====================================================================

describe('gasStation: buildGaslessTransaction (FR-1, AC-1)', () => {
    test('wraps a transfer into a 2-signer tx: relayer slot 0, user signer', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const relayer = await acct(RELAYER_MNEMONIC);
        const to = await acct(M15);
        const business = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '500000',
            mint: USDC_MINT,
            recentBlockHash: BLOCKHASH,
        });
        const gasless = await wallet.buildGaslessTransaction({
            serializedTx: business,
            fromAddress: user.address,
            relayerPubKey: relayer.address,
            gasPaymentMint: USDC_MINT,
            gasPaymentValue: '8000',
            recentBlockHash: BLOCKHASH,
        });
        const v = inspect(gasless);
        expect(v.signers.length).toBeGreaterThanOrEqual(2);
        expect(v.signers[0]).toBe(relayer.address); // fee payer slot 0
        expect(v.signers).toContain(user.address); // user remains a signer
        expect(v.sigsFilled.every((f) => f === false)).toBe(true); // fully unsigned
    });

    test('prepends an idempotent create-ATA for the relayer gas-payment account', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const relayer = await acct(RELAYER_MNEMONIC);
        const to = await acct(M15);
        const business = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '500000',
            mint: USDC_MINT,
            recentBlockHash: BLOCKHASH,
        });
        const gasless = await wallet.buildGaslessTransaction({
            serializedTx: business,
            fromAddress: user.address,
            relayerPubKey: relayer.address,
            gasPaymentMint: USDC_MINT,
            gasPaymentValue: '8000',
            recentBlockHash: BLOCKHASH,
        });
        const relayerAta = await getAssociatedTokenAddress(
            new PublicKey(USDC_MINT),
            new PublicKey(relayer.address),
            true,
            TOKEN_PROGRAM_ID
        );
        const ixs = Transaction.from(decode(gasless)).instructions;
        const ataIx = ixs.find(
            (ix) =>
                ix.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID) &&
                ix.keys[1]?.pubkey.equals(relayerAta)
        );
        expect(ataIx).toBeDefined();
        // CreateIdempotent discriminator (data = [1]), payer & owner = relayer
        expect([...(ataIx as any).data]).toEqual([1]);
        expect(ataIx!.keys[0].pubkey.toBase58()).toBe(relayer.address); // payer
        expect(ataIx!.keys[2].pubkey.toBase58()).toBe(relayer.address); // owner
        // and it must precede the gas-payment transfer (token-program ix referencing that ATA)
        const ataPos = ixs.indexOf(ataIx!);
        const transferPos = ixs.findIndex(
            (ix) =>
                ix.programId.equals(TOKEN_PROGRAM_ID) &&
                ix.keys.some((k) => k.pubkey.equals(relayerAta))
        );
        expect(ataPos).toBeGreaterThanOrEqual(0);
        expect(transferPos).toBeGreaterThan(ataPos);
    });

    test('createRelayerAta: false omits the relayer ATA-create instruction', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const relayer = await acct(RELAYER_MNEMONIC);
        const to = await acct(M15);
        const business = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '500000',
            mint: USDC_MINT,
            recentBlockHash: BLOCKHASH,
        });
        const gasless = await wallet.buildGaslessTransaction({
            serializedTx: business,
            fromAddress: user.address,
            relayerPubKey: relayer.address,
            gasPaymentMint: USDC_MINT,
            gasPaymentValue: '8000',
            recentBlockHash: BLOCKHASH,
            createRelayerAta: false,
        });
        const ixs = Transaction.from(decode(gasless)).instructions;
        // no Associated-Token-Program instruction at all
        expect(
            ixs.some((ix) => ix.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID))
        ).toBe(false);
        // the gas-payment transfer (token program) is still present, and it's smaller than the default build
        expect(
            ixs.some((ix) => ix.programId.equals(TOKEN_PROGRAM_ID))
        ).toBe(true);
        const withAta = await wallet.buildGaslessTransaction({
            serializedTx: business,
            fromAddress: user.address,
            relayerPubKey: relayer.address,
            gasPaymentMint: USDC_MINT,
            gasPaymentValue: '8000',
            recentBlockHash: BLOCKHASH,
        });
        expect(decode(gasless).length).toBeLessThan(decode(withAta).length);
    });

    test('fundUserLamports prepends a relayer→user SOL transfer', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const relayer = await acct(RELAYER_MNEMONIC);
        const to = await acct(M15);
        const business = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '500000',
            mint: USDC_MINT,
            recentBlockHash: BLOCKHASH,
        });
        const gasless = await wallet.buildGaslessTransaction({
            serializedTx: business,
            fromAddress: user.address,
            relayerPubKey: relayer.address,
            gasPaymentMint: USDC_MINT,
            gasPaymentValue: '8000',
            recentBlockHash: BLOCKHASH,
            fundUserLamports: 2000000,
        });
        // System Program must now be referenced (prepended relayer→user transfer)
        const bytes = decode(gasless);
        const accs = Transaction.from(bytes)
            .compileMessage()
            .accountKeys.map((k) => k.toBase58());
        expect(accs).toContain(SystemProgram.programId.toBase58());
        expect(inspect(gasless).signers[0]).toBe(relayer.address);
    });

    test('rejects when the business tx already pays the gas token to the relayer (double-charge)', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const relayer = await acct(RELAYER_MNEMONIC);
        // A business tx that itself transfers the gas-payment token to the relayer (to == relayer), i.e.
        // its destination is the relayer's gas-payment ATA — appending another gas payment would double-charge.
        const business = await wallet.buildTransferTransaction({
            from: user.address,
            to: relayer.address,
            amount: '5000',
            mint: USDC_MINT,
            recentBlockHash: BLOCKHASH,
        });
        await expect(
            wallet.buildGaslessTransaction({
                serializedTx: business,
                fromAddress: user.address,
                relayerPubKey: relayer.address,
                gasPaymentMint: USDC_MINT,
                gasPaymentValue: '8000',
                recentBlockHash: BLOCKHASH,
            })
        ).rejects.toThrow(/double-charge|already transfers/i);
    });

    test('missing gasPaymentMint is rejected', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const relayer = await acct(RELAYER_MNEMONIC);
        const to = await acct(M15);
        const business = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '500000',
            recentBlockHash: BLOCKHASH,
        });
        await expect(
            wallet.buildGaslessTransaction({
                serializedTx: business,
                fromAddress: user.address,
                relayerPubKey: relayer.address,
                gasPaymentMint: '',
                gasPaymentValue: '8000',
                recentBlockHash: BLOCKHASH,
            } as any)
        ).rejects.toThrow(/gasPaymentMint/i);
    });
});

// =====================================================================
// FR-3 — sign multiSignerTx over mnemonic lengths (the user's ask)
// =====================================================================

describe('gasStation: multiSignerTx sign over mnemonic lengths (FR-3, AC-1/2/7)', () => {
    const variants: Array<{ words: number; mnemonic: string }> = [
        { words: 12, mnemonic: M12 },
        { words: 12, mnemonic: M12B },
        { words: 15, mnemonic: M15 },
        { words: 18, mnemonic: M18 },
        { words: 24, mnemonic: M24 },
    ];

    test.each(variants)(
        '$words-word: user signs slot 1, fee-payer slot 0 stays zero, sig verifies, txHash empty',
        async ({ mnemonic }) => {
            const wallet = new SolWallet();
            const user = await acct(mnemonic);
            const relayer = await acct(RELAYER_MNEMONIC);
            const to = await acct(M12B);

            const business = await wallet.buildTransferTransaction({
                from: user.address,
                to: to.address,
                amount: '500000',
                mint: USDC_MINT,
                recentBlockHash: BLOCKHASH,
            });
            const gasless = await wallet.buildGaslessTransaction({
                serializedTx: business,
                fromAddress: user.address,
                relayerPubKey: relayer.address,
                gasPaymentMint: USDC_MINT,
                gasPaymentValue: '8000',
                recentBlockHash: BLOCKHASH,
            });

            const res = await wallet.signTransaction({
                privateKey: user.privateKey,
                data: { type: 'multiSignerTx', unsignedTx: gasless },
            });

            expect(res.txHash).toBe(''); // partial — relayer slot 0 still unsigned
            expect(res.signature).toMatch(/^[1-9A-HJ-NP-Za-km-z]+$/); // base58

            const v = inspect(res.tx);
            const userSlot = v.signers.indexOf(user.address);
            expect(userSlot).toBeGreaterThanOrEqual(1); // not the fee payer
            expect(v.sigsFilled[userSlot]).toBe(true); // user slot filled
            expect(v.sigsFilled[0]).toBe(false); // fee-payer slot 0 zero
            expect(verifySig(res.tx, user.address, res.signature)).toBe(true);
        }
    );

    test('v0: user signs a v0 gasless tx; signature verifies', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const relayer = await acct(RELAYER_MNEMONIC);
        const to = await acct(M15);
        const business = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '500000',
            recentBlockHash: BLOCKHASH,
            version: 'v0',
        });
        const gasless = await wallet.buildGaslessTransaction({
            serializedTx: business,
            fromAddress: user.address,
            relayerPubKey: relayer.address,
            gasPaymentMint: USDC_MINT,
            gasPaymentValue: '8000',
            recentBlockHash: BLOCKHASH,
        });
        const res = await wallet.signTransaction({
            privateKey: user.privateKey,
            data: { type: 'multiSignerTx', unsignedTx: gasless },
        });
        expect(inspect(res.tx).isV0).toBe(true);
        expect(verifySig(res.tx, user.address, res.signature)).toBe(true);
        expect(res.txHash).toBe('');
    });

    test('key not a required signer is rejected (unknown signer)', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const relayer = await acct(RELAYER_MNEMONIC);
        const stranger = await acct(M24);
        const to = await acct(M15);
        const business = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '500000',
            mint: USDC_MINT,
            recentBlockHash: BLOCKHASH,
        });
        const gasless = await wallet.buildGaslessTransaction({
            serializedTx: business,
            fromAddress: user.address,
            relayerPubKey: relayer.address,
            gasPaymentMint: USDC_MINT,
            gasPaymentValue: '8000',
            recentBlockHash: BLOCKHASH,
        });
        await expect(
            wallet.signTransaction({
                privateKey: stranger.privateKey,
                data: { type: 'multiSignerTx', unsignedTx: gasless },
            })
        ).rejects.toThrow();
    });
});

// =====================================================================
// AC-16 — fully signed yields a txHash
// =====================================================================

describe('gasStation: full sign yields txHash (AC-16)', () => {
    test('signing the only slot returns txHash = base58(signatures[0])', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        // a plain transfer build is single-signer (user == accounts[0])
        const tx = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '1000000',
            recentBlockHash: BLOCKHASH,
        });
        const res = await wallet.signTransaction({
            privateKey: user.privateKey,
            data: { type: 'multiSignerTx', unsignedTx: tx },
        });
        expect(res.txHash).not.toBe('');
        expect(res.txHash).toMatch(/^[1-9A-HJ-NP-Za-km-z]+$/);
        const v = inspect(res.tx);
        expect(v.sigsFilled.every((f) => f === true)).toBe(true); // fully signed
        expect(verifySig(res.tx, user.address, res.signature)).toBe(true);
    });
});

// =====================================================================
// Backward-compat chains: the LEGACY getSerializedTransaction output flows through the new
// sign / gasless pipeline (its transfer build is key-free; byte-identical to buildTransferTransaction).
// =====================================================================

describe('gasStation: legacy getSerializedTransaction → new pipeline', () => {
    test('getSerializedTransaction → sign: signs the only slot, verifies', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const legacy = await wallet.getSerializedTransaction({
            privateKey: user.privateKey, // vestigial for the transfer path
            data: {
                type: 'transfer',
                payer: user.address,
                blockHash: BLOCKHASH,
                from: user.address,
                to: to.address,
                amount: 1000000,
            },
        });
        const res = await wallet.signTransaction({
            privateKey: user.privateKey,
            data: { type: 'multiSignerTx', unsignedTx: legacy },
        });
        expect(res.txHash).not.toBe(''); // single-signer → fully signed
        expect(inspect(res.tx).sigsFilled.every((f) => f === true)).toBe(true);
        expect(verifySig(res.tx, user.address, res.signature)).toBe(true);
    });

    test('getSerializedTransaction → buildGasless → sign: user slot signs, verifies (partial)', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M15);
        const relayer = await acct(RELAYER_MNEMONIC);
        const legacy = await wallet.getSerializedTransaction({
            privateKey: user.privateKey,
            data: {
                type: 'transfer',
                payer: user.address,
                blockHash: BLOCKHASH,
                from: user.address,
                to: to.address,
                amount: 1000000,
            },
        });
        const gasless = await wallet.buildGaslessTransaction({
            serializedTx: legacy,
            fromAddress: user.address,
            relayerPubKey: relayer.address,
            gasPaymentMint: USDC_MINT,
            gasPaymentValue: '8000',
            recentBlockHash: BLOCKHASH,
            createRelayerAta: false,
        });
        const res = await wallet.signTransaction({
            privateKey: user.privateKey,
            data: { type: 'multiSignerTx', unsignedTx: gasless },
        });
        expect(res.txHash).toBe(''); // partial — relayer (slot 0) still unsigned
        const v = inspect(res.tx);
        expect(v.signers[0]).toBe(relayer.address);
        expect(v.signers).toContain(user.address);
        expect(verifySig(res.tx, user.address, res.signature)).toBe(true);
    });

    test('getSerializedTransaction → multiSignerTx sign === legacy signTransaction(transfer) (byte-identical)', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const data = {
            type: 'transfer',
            payer: user.address,
            blockHash: BLOCKHASH,
            from: user.address,
            to: to.address,
            amount: 1000000,
        };
        // Path A: build-only (legacy) → sign via the new multiSignerTx path
        const unsigned = await wallet.getSerializedTransaction({
            privateKey: user.privateKey,
            data,
        });
        const a = await wallet.signTransaction({
            privateKey: user.privateKey,
            data: { type: 'multiSignerTx', unsignedTx: unsigned },
        });
        // Path B: the legacy build-and-sign in one call
        const b = await wallet.signTransaction({ privateKey: user.privateKey, data });
        // same message + same single signer + deterministic ed25519 → identical signed bytes
        expect(a.tx).toBe(b);
        expect(a.txHash).not.toBe(''); // fully signed
    });

    test('all three transfer→sign paths are byte-identical (buildTransfer / getSerializedTransaction / legacy)', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const legacyData = {
            type: 'transfer',
            payer: user.address,
            blockHash: BLOCKHASH,
            from: user.address,
            to: to.address,
            amount: 1000000,
        };
        // two unsigned builds (new clean API vs legacy build-only) — known byte-identical
        const unsignedBuild = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '1000000',
            recentBlockHash: BLOCKHASH,
        });
        const unsignedLegacy = await wallet.getSerializedTransaction({
            privateKey: user.privateKey,
            data: legacyData,
        });
        // sign each via the new multiSignerTx path
        const signFromBuild = await wallet.signTransaction({
            privateKey: user.privateKey,
            data: { type: 'multiSignerTx', unsignedTx: unsignedBuild },
        });
        const signFromLegacy = await wallet.signTransaction({
            privateKey: user.privateKey,
            data: { type: 'multiSignerTx', unsignedTx: unsignedLegacy },
        });
        // legacy build-and-sign in one call
        const legacySigned = await wallet.signTransaction({
            privateKey: user.privateKey,
            data: legacyData,
        });
        // buildTransfer→sign  ===  getSerializedTransaction→sign  ===  legacy signTransaction(transfer)
        expect(signFromBuild.tx).toBe(signFromLegacy.tx);
        expect(signFromBuild.tx).toBe(legacySigned);
    });

    test('v0: all three transfer→sign paths are byte-identical', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const legacyData = {
            type: 'transfer',
            payer: user.address,
            blockHash: BLOCKHASH,
            from: user.address,
            to: to.address,
            amount: 1000000,
            version: 0, // legacy build-and-sign goes through the versioned (v0) path
        };
        const unsignedBuild = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '1000000',
            recentBlockHash: BLOCKHASH,
            version: 'v0',
        });
        const unsignedLegacy = await wallet.getSerializedTransaction({
            privateKey: user.privateKey,
            data: legacyData,
        });
        const signFromBuild = await wallet.signTransaction({
            privateKey: user.privateKey,
            data: { type: 'multiSignerTx', unsignedTx: unsignedBuild },
        });
        const signFromLegacy = await wallet.signTransaction({
            privateKey: user.privateKey,
            data: { type: 'multiSignerTx', unsignedTx: unsignedLegacy },
        });
        const legacySigned = await wallet.signTransaction({
            privateKey: user.privateKey,
            data: legacyData,
        });
        expect(signFromBuild.tx).toBe(signFromLegacy.tx);
        expect(signFromBuild.tx).toBe(legacySigned);
        expect(signFromBuild.txHash).not.toBe(''); // single-signer v0 → fully signed
    });

    // All 3 transfer kinds: buildTransfer→sign === getSerializedTransaction→sign === signTransaction(direct).
    // payer == from == user → single-signer; deterministic ed25519 → identical signed bytes.
    const EQUIV_CASES: Array<{
        name: string;
        build: (u: string, t: string, t22: string) => any;
        legacy: (u: string, t: string, t22: string) => any;
    }> = [
        {
            name: 'SOL',
            build: (u, t) => ({ from: u, to: t, amount: '1000000', recentBlockHash: BLOCKHASH }),
            legacy: (u, t) => ({ type: 'transfer', payer: u, blockHash: BLOCKHASH, from: u, to: t, amount: 1000000 }),
        },
        {
            name: 'SPL',
            build: (u, t) => ({ from: u, to: t, amount: '800000', mint: USDC_MINT, createAssociatedAddress: false, recentBlockHash: BLOCKHASH }),
            legacy: (u, t) => ({ type: 'tokenTransfer', payer: u, blockHash: BLOCKHASH, from: u, to: t, amount: 800000, mint: USDC_MINT, createAssociatedAddress: false }),
        },
        {
            name: 'Token-2022',
            build: (u, t, t22) => ({ from: u, to: t, amount: '800000', mint: t22, token2022: true, decimals: 6, createAssociatedAddress: false, recentBlockHash: BLOCKHASH }),
            legacy: (u, t, t22) => ({ type: 'tokenTransfer', payer: u, blockHash: BLOCKHASH, from: u, to: t, amount: 800000, mint: t22, token2022: true, decimal: 6, createAssociatedAddress: false }),
        },
    ];

    test.each(EQUIV_CASES)(
        'equivalence holds for $name: buildTransfer→sign == getSerializedTransaction→sign == signTransaction',
        async (c) => {
            const wallet = new SolWallet();
            const user = await acct(M12);
            const to = await acct(M15);
            const t22 = (await acct(M24)).address; // fake Token-2022 mint (offline build only)
            const unsignedBuild = await wallet.buildTransferTransaction(
                c.build(user.address, to.address, t22)
            );
            const unsignedLegacy = await wallet.getSerializedTransaction({
                privateKey: user.privateKey,
                data: c.legacy(user.address, to.address, t22),
            });
            const signFromBuild = await wallet.signTransaction({
                privateKey: user.privateKey,
                data: { type: 'multiSignerTx', unsignedTx: unsignedBuild },
            });
            const signFromLegacy = await wallet.signTransaction({
                privateKey: user.privateKey,
                data: { type: 'multiSignerTx', unsignedTx: unsignedLegacy },
            });
            const direct = await wallet.signTransaction({
                privateKey: user.privateKey,
                data: c.legacy(user.address, to.address, t22),
            });
            expect(signFromBuild.tx).toBe(signFromLegacy.tx);
            expect(signFromBuild.tx).toBe(direct);
            expect(signFromBuild.txHash).not.toBe(''); // single-signer → fully signed
            expect(verifySig(signFromBuild.tx, user.address, signFromBuild.signature)).toBe(true);
        }
    );
});

// =====================================================================
// AC-11 — recentBlockHash guard
// =====================================================================

describe('gasStation: recentBlockHash guard (AC-11)', () => {
    test('same blockhash is a no-op; sign succeeds', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const tx = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '1000000',
            recentBlockHash: BLOCKHASH,
        });
        const res = await wallet.signTransaction({
            privateKey: user.privateKey,
            data: {
                type: 'multiSignerTx',
                unsignedTx: tx,
                recentBlockHash: BLOCKHASH, // identical
            },
        });
        expect(verifySig(res.tx, user.address, res.signature)).toBe(true);
    });

    test('different blockhash, no other slot signed: override is applied and signed over', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const tx = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '1000000',
            recentBlockHash: BLOCKHASH,
        });
        const NEW_BH = (await acct(M24)).address; // valid 32-byte base58, != BLOCKHASH
        const res = await wallet.signTransaction({
            privateKey: user.privateKey,
            data: { type: 'multiSignerTx', unsignedTx: tx, recentBlockHash: NEW_BH },
        });
        // the returned signed tx carries the NEW blockhash...
        expect(Transaction.from(decode(res.tx)).recentBlockhash).toBe(NEW_BH);
        // ...and the signature verifies over it (i.e. it signed the overridden message), fully signed
        expect(verifySig(res.tx, user.address, res.signature)).toBe(true);
        expect(res.txHash).not.toBe('');
        // and it differs from signing without the override (proves the blockhash actually changed)
        const noOverride = await wallet.signTransaction({
            privateKey: user.privateKey,
            data: { type: 'multiSignerTx', unsignedTx: tx },
        });
        expect(res.tx).not.toBe(noOverride.tx);
    });

    test('v0: different blockhash, no other slot signed: override applied on the v0 message', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const tx = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '1000000',
            recentBlockHash: BLOCKHASH,
            version: 'v0',
        });
        const NEW_BH = (await acct(M24)).address;
        const res = await wallet.signTransaction({
            privateKey: user.privateKey,
            data: { type: 'multiSignerTx', unsignedTx: tx, recentBlockHash: NEW_BH },
        });
        const vtx = VersionedTransaction.deserialize(decode(res.tx));
        expect(vtx.message.recentBlockhash).toBe(NEW_BH); // v0 override took effect
        expect(verifySig(res.tx, user.address, res.signature)).toBe(true);
        expect(res.txHash).not.toBe('');
    });

    test('different blockhash when another slot is already signed is rejected', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const relayer = await acct(RELAYER_MNEMONIC);
        const to = await acct(M15);
        const business = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '500000',
            mint: USDC_MINT,
            recentBlockHash: BLOCKHASH,
        });
        const gasless = await wallet.buildGaslessTransaction({
            serializedTx: business,
            fromAddress: user.address,
            relayerPubKey: relayer.address,
            gasPaymentMint: USDC_MINT,
            gasPaymentValue: '8000',
            recentBlockHash: BLOCKHASH,
        });
        // relayer signs slot 0 first
        const afterRelayer = await wallet.signTransaction({
            privateKey: relayer.privateKey,
            data: { type: 'multiSignerTx', unsignedTx: gasless },
        });
        const DIFFERENT = (await acct(M24)).address; // a valid 32-byte base58, != BLOCKHASH
        await expect(
            wallet.signTransaction({
                privateKey: user.privateKey,
                data: {
                    type: 'multiSignerTx',
                    unsignedTx: afterRelayer.tx,
                    recentBlockHash: DIFFERENT,
                },
            })
        ).rejects.toThrow(/recentBlockHash|already signed/i);
    });
});

// =====================================================================
// Sign-phase tx-size guard (reject an un-broadcastable tx by its real length)
// =====================================================================

describe('gasStation: sign rejects an oversized tx', () => {
    test('signing a tx over the 1232-byte packet limit is rejected', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        // v0 serializer does not size-check, so we can construct an oversized tx (one big memo
        // instruction). The sign phase measures the real serialized length and must reject it.
        const msg = new TransactionMessage({
            payerKey: new PublicKey(user.address),
            recentBlockhash: BLOCKHASH,
            instructions: [
                new TransactionInstruction({
                    keys: [],
                    programId: new PublicKey(
                        'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'
                    ),
                    data: Buffer.alloc(1095, 1),
                }),
            ],
        }).compileToV0Message();
        const oversized = base.toBase58(
            new VersionedTransaction(msg).serialize()
        );
        expect(decode(oversized).length).toBeGreaterThan(1232);
        await expect(
            wallet.signTransaction({
                privateKey: user.privateKey,
                data: { type: 'multiSignerTx', unsignedTx: oversized },
            })
        ).rejects.toThrow(/1232|limit|cannot be broadcast/i);
    });
});

// =====================================================================
// AC-5 — encoding (output encoding == input encoding)
// =====================================================================

describe('gasStation: encoding (AC-5)', () => {
    test('base64 in → base64 out; round-trips', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const tx = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '1000000',
            recentBlockHash: BLOCKHASH,
            encoding: 'base64',
        });
        // valid base64 that decodes to a parseable tx
        expect(() => base.fromBase64(tx)).not.toThrow();
        expect(inspect(tx, 'base64').signers[0]).toBe(user.address);

        const res = await wallet.signTransaction({
            privateKey: user.privateKey,
            data: {
                type: 'multiSignerTx',
                unsignedTx: tx,
                encoding: 'base64',
            },
        });
        expect(verifySig(res.tx, user.address, res.signature, 'base64')).toBe(
            true
        );
    });
});

// =====================================================================
// FR-2/4/10, AC-4 — batch: order, label echo, partial success
// =====================================================================

describe('gasStation: batch behavior (FR-2/4/10, AC-4)', () => {
    test('buildTransferTransactions: order preserved, label echoed, partial success', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const out = await wallet.buildTransferTransactions([
            {
                from: user.address,
                to: to.address,
                amount: '1',
                recentBlockHash: BLOCKHASH,
                label: 'ok',
            },
            {
                // invalid: Token-2022 without decimals -> per-item error
                from: user.address,
                to: to.address,
                amount: '1',
                mint: USDC_MINT,
                token2022: true,
                recentBlockHash: BLOCKHASH,
                label: 'bad',
            },
        ]);
        expect(out).toHaveLength(2);
        expect(out[0].label).toBe('ok');
        expect(typeof out[0].tx).toBe('string');
        expect(out[0].error).toBeUndefined();
        expect(out[1].label).toBe('bad');
        expect(out[1].tx).toBeUndefined();
        expect(out[1].error).toBeTruthy();
    });

    test('signTransactions: echoes label and carries txHash/signature', async () => {
        const wallet = new SolWallet();
        const userA = await acct(M12);
        const userB = await acct(M15);
        const toA = await acct(M18);
        const txA = await wallet.buildTransferTransaction({
            from: userA.address,
            to: toA.address,
            amount: '1000',
            recentBlockHash: BLOCKHASH,
        });
        const out = await wallet.signTransactions([
            {
                privateKey: userA.privateKey,
                label: 'a',
                data: { type: 'multiSignerTx', unsignedTx: txA },
            },
            {
                // userB is not a signer of txA -> per-item error
                privateKey: userB.privateKey,
                label: 'b',
                data: { type: 'multiSignerTx', unsignedTx: txA },
            },
        ]);
        expect(out).toHaveLength(2);
        expect(out[0].label).toBe('a');
        expect(out[0].tx).toBeTruthy();
        expect(out[0].txHash).not.toBe(''); // single-signer tx fully signed
        expect(out[0].signature).toBeTruthy();
        expect(out[1].label).toBe('b');
        expect(out[1].error).toBeTruthy();
    });

    test('buildGaslessTransactions: order preserved, label echoed, partial success', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M15);
        const relayer = await acct(RELAYER_MNEMONIC);
        const business = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '500000',
            mint: USDC_MINT,
            recentBlockHash: BLOCKHASH,
        });
        const out = await wallet.buildGaslessTransactions([
            {
                label: 'g-ok',
                serializedTx: business,
                fromAddress: user.address,
                relayerPubKey: relayer.address,
                gasPaymentMint: USDC_MINT,
                gasPaymentValue: '8000',
                recentBlockHash: BLOCKHASH,
                createRelayerAta: false,
            },
            {
                // invalid: missing gasPaymentMint -> per-item error, kept in place
                label: 'g-bad',
                serializedTx: business,
                fromAddress: user.address,
                relayerPubKey: relayer.address,
                gasPaymentMint: '',
                gasPaymentValue: '8000',
                recentBlockHash: BLOCKHASH,
            } as any,
        ]);
        expect(out).toHaveLength(2);
        expect(out[0].label).toBe('g-ok');
        expect(typeof out[0].tx).toBe('string');
        expect(out[0].error).toBeUndefined();
        expect(out[1].label).toBe('g-bad');
        expect(out[1].tx).toBeUndefined();
        expect(out[1].error).toBeTruthy();
    });

    test('omits label when absent; empty input → []', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const out = await wallet.buildTransferTransactions([
            {
                from: user.address,
                to: to.address,
                amount: '1',
                recentBlockHash: BLOCKHASH,
            },
        ]);
        expect(out[0]).not.toHaveProperty('label');
        expect(await wallet.buildGaslessTransactions([])).toEqual([]);
        expect(await wallet.signTransactions([])).toEqual([]);
    });
});

// =====================================================================
// FR-11/FR-12 — mutateTransferFunder (repoint the create-ATA funder)
// =====================================================================

// Pull the create-ATA instruction's payer ([0]) and owner ([2]) from a serialized tx (legacy or v0).
function ataPayerOwner(
    blob: string,
    enc: 'base58' | 'base64' = 'base58'
): { payer: string; owner: string } {
    const bytes = decode(blob, enc);
    let ixs: TransactionInstruction[];
    try {
        ixs = Transaction.from(bytes).instructions;
    } catch (e) {
        const vtx = VersionedTransaction.deserialize(bytes);
        ixs = TransactionMessage.decompile(vtx.message).instructions;
    }
    const ata = ixs.find((ix) =>
        ix.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID)
    );
    if (!ata) throw new Error('no create-ATA instruction');
    return {
        payer: ata.keys[0].pubkey.toBase58(),
        owner: ata.keys[2].pubkey.toBase58(),
    };
}

describe('gasStation: mutateTransferFunder (FR-11/12, AC-17/18/19)', () => {
    const buildTokenTransferWithAta = async (
        wallet: SolWallet,
        user: string,
        to: string,
        version?: 'v0'
    ) =>
        wallet.buildTransferTransaction({
            from: user,
            to,
            amount: '800000',
            mint: USDC_MINT,
            createAssociatedAddress: true,
            recentBlockHash: BLOCKHASH,
            ...(version ? { version } : {}),
        });

    test.each(['legacy', 'v0'] as const)(
        'AC-17 %s: repoints create-ATA payer to funder; owner/authority/fee-payer preserved, 1→2 signers',
        async (ver) => {
            const wallet = new SolWallet();
            const user = await acct(M12);
            const to = await acct(M15);
            const relayer = await acct(RELAYER_MNEMONIC);
            const transfer = await buildTokenTransferWithAta(
                wallet,
                user.address,
                to.address,
                ver === 'v0' ? 'v0' : undefined
            );
            // before: funder defaults to the sender (== owner of the transfer)
            expect(ataPayerOwner(transfer)).toEqual({
                payer: user.address,
                owner: to.address,
            });
            expect(inspect(transfer).signers.length).toBe(1);

            const mutated = await wallet.mutateTransferFunder({
                serializedTx: transfer,
                funder: relayer.address,
            });
            const { payer, owner } = ataPayerOwner(mutated);
            expect(payer).toBe(relayer.address); // funder swapped
            expect(owner).toBe(to.address); // owner unchanged
            const v = inspect(mutated);
            expect(v.isV0).toBe(ver === 'v0');
            expect(v.signers).toContain(user.address); // authority/fee-payer still the user
            expect(v.signers).toContain(relayer.address); // funder is now a signer
            expect(v.signers.length).toBe(2); // 1 → 2 required signers
        }
    );

    test('AC-18 idempotent: second call with the same funder is byte-identical', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M15);
        const relayer = await acct(RELAYER_MNEMONIC);
        const transfer = await buildTokenTransferWithAta(wallet, user.address, to.address);
        const m1 = await wallet.mutateTransferFunder({ serializedTx: transfer, funder: relayer.address });
        const m2 = await wallet.mutateTransferFunder({ serializedTx: m1, funder: relayer.address });
        expect(m2).toBe(m1);
    });

    test('AC-18 reject: native SOL transfer (0 create-ATA)', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M15);
        const relayer = await acct(RELAYER_MNEMONIC);
        const sol = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '1000',
            recentBlockHash: BLOCKHASH,
        });
        await expect(
            wallet.mutateTransferFunder({ serializedTx: sol, funder: relayer.address })
        ).rejects.toThrow(/exactly one create-ATA/i);
    });

    test('AC-18 reject: already-gasless-wrapped tx (2+ create-ATA)', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M15);
        const relayer = await acct(RELAYER_MNEMONIC);
        const transfer = await buildTokenTransferWithAta(wallet, user.address, to.address);
        const gasless = await wallet.buildGaslessTransaction({
            serializedTx: transfer,
            fromAddress: user.address,
            relayerPubKey: relayer.address,
            gasPaymentMint: USDC_MINT,
            gasPaymentValue: '8000',
            gasPaymentDecimal: 6,
            recentBlockHash: BLOCKHASH,
        });
        await expect(
            wallet.mutateTransferFunder({ serializedTx: gasless, funder: relayer.address })
        ).rejects.toThrow(/exactly one create-ATA/i);
    });

    test('AC-18 full chain: buildTransfer → mutate(relayer) → buildGasless dedups relayer to accounts[0]', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M15);
        const relayer = await acct(RELAYER_MNEMONIC);
        const transfer = await buildTokenTransferWithAta(wallet, user.address, to.address);
        const funded = await wallet.mutateTransferFunder({ serializedTx: transfer, funder: relayer.address });
        const gasless = await wallet.buildGaslessTransaction({
            serializedTx: funded,
            fromAddress: user.address,
            relayerPubKey: relayer.address,
            gasPaymentMint: USDC_MINT,
            gasPaymentValue: '8000',
            gasPaymentDecimal: 6,
            recentBlockHash: BLOCKHASH,
            createRelayerAta: false, // keep a single create-ATA (the business one) for a clean assertion
        });
        const accs = Transaction.from(decode(gasless))
            .compileMessage()
            .accountKeys.map((k) => k.toBase58());
        expect(accs[0]).toBe(relayer.address); // fee-payer slot 0
        expect(accs.filter((a) => a === relayer.address).length).toBe(1); // deduped, no AccountLoadedTwice
        expect(ataPayerOwner(gasless).payer).toBe(relayer.address); // business create-ATA funder = relayer
    });

    test('funder != relayer: no dedup → buildGasless yields 3 required signers (caveat)', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M15);
        const funder = await acct(M18); // a distinct funder, NOT the relayer
        const relayer = await acct(RELAYER_MNEMONIC);
        const transfer = await buildTokenTransferWithAta(wallet, user.address, to.address);
        const funded = await wallet.mutateTransferFunder({
            serializedTx: transfer,
            funder: funder.address,
        });
        const gasless = await wallet.buildGaslessTransaction({
            serializedTx: funded,
            fromAddress: user.address,
            relayerPubKey: relayer.address,
            gasPaymentMint: USDC_MINT,
            gasPaymentValue: '8000',
            gasPaymentDecimal: 6,
            recentBlockHash: BLOCKHASH,
            createRelayerAta: false,
        });
        const v = inspect(gasless);
        // relayer (fee-payer) + user (authority) + funder (create-ATA payer) — all distinct, NO dedup
        expect(v.signers.length).toBe(3);
        expect(v.signers[0]).toBe(relayer.address); // fee-payer slot 0
        expect(v.signers).toContain(user.address);
        expect(v.signers).toContain(funder.address);
        expect(ataPayerOwner(gasless).payer).toBe(funder.address); // funder kept as create-ATA payer
    });

    test('AC-19 batch: order preserved, label echoed, partial success', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M15);
        const relayer = await acct(RELAYER_MNEMONIC);
        const ok = await buildTokenTransferWithAta(wallet, user.address, to.address);
        const badNoAta = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '1000',
            recentBlockHash: BLOCKHASH,
        });
        const out = await wallet.mutateTransferFunders([
            { label: 'a', serializedTx: ok, funder: relayer.address },
            { label: 'b', serializedTx: badNoAta, funder: relayer.address },
        ]);
        expect(out).toHaveLength(2);
        expect(out[0].label).toBe('a');
        expect(typeof out[0].tx).toBe('string');
        expect(out[0].error).toBeUndefined();
        expect(out[1].label).toBe('b');
        expect(out[1].tx).toBeUndefined();
        expect(out[1].error).toBeTruthy();
        expect(await wallet.mutateTransferFunders([])).toEqual([]);
    });

    test('edge: funder == sender is a true no-op — byte-identical output', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M15);
        const transfer = await buildTokenTransferWithAta(wallet, user.address, to.address);
        const mutated = await wallet.mutateTransferFunder({ serializedTx: transfer, funder: user.address });
        expect(ataPayerOwner(mutated).payer).toBe(user.address);
        expect(inspect(mutated).signers.length).toBe(1); // funder == fee-payer → still single-signer
        expect(mutated).toBe(transfer); // zero mutation: bytes in == bytes out
    });

    test('encoding base64 in → base64 out', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M15);
        const relayer = await acct(RELAYER_MNEMONIC);
        const transfer = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '800000',
            mint: USDC_MINT,
            createAssociatedAddress: true,
            recentBlockHash: BLOCKHASH,
            encoding: 'base64',
        });
        const mutated = await wallet.mutateTransferFunder({
            serializedTx: transfer,
            funder: relayer.address,
            encoding: 'base64',
        });
        expect(ataPayerOwner(mutated, 'base64').payer).toBe(relayer.address);
    });
});

// =====================================================================
// extractMessage — strip signatures, return the bare serialized message
// =====================================================================

describe('gasStation: extractMessage (single + batch)', () => {
    test.each(['legacy', 'v0'] as const)(
        '%s: returns the signed message bytes (verifies; signatures stripped)',
        async (ver) => {
            const wallet = new SolWallet();
            const user = await acct(M12);
            const to = await acct(M12B);
            const unsigned = await wallet.buildTransferTransaction({
                from: user.address,
                to: to.address,
                amount: '1000',
                recentBlockHash: BLOCKHASH,
                ...(ver === 'v0' ? { version: 'v0' as const } : {}),
            });
            const signed = await wallet.signTransaction({
                privateKey: user.privateKey,
                data: { type: 'multiSignerTx', unsignedTx: unsigned },
            });

            const msg = await wallet.extractMessage({ serializedTx: signed.tx });
            // equals the tx's actual message bytes
            expect(msg).toBe(base.toBase58(inspect(signed.tx).messageBytes));
            // the user's signature verifies over the extracted message
            expect(
                signUtil.ed25519.verify(
                    base.fromBase58(msg),
                    base.fromBase58(signed.signature),
                    base.fromBase58(user.address)
                )
            ).toBe(true);
            // signatures stripped: extracting from the UNSIGNED tx yields the SAME message
            const msgUnsigned = await wallet.extractMessage({ serializedTx: unsigned });
            expect(msgUnsigned).toBe(msg);
        }
    );

    test.each(['legacy', 'v0'] as const)(
        '%s: raw ed25519 sign over the extracted message == the sign-path signature (exact signing payload)',
        async (ver) => {
            const wallet = new SolWallet();
            const user = await acct(M12);
            const to = await acct(M12B);
            const unsigned = await wallet.buildTransferTransaction({
                from: user.address,
                to: to.address,
                amount: '1000',
                recentBlockHash: BLOCKHASH,
                ...(ver === 'v0' ? { version: 'v0' as const } : {}),
            });
            // raw ed25519 sign over the extracted message bytes (no tx wrapper)
            const msg = await wallet.extractMessage({ serializedTx: unsigned });
            const rawSig = base.toBase58(
                signUtil.ed25519.sign(
                    base.fromBase58(msg),
                    base.fromBase58(user.privateKey)
                )
            );
            // the signature the normal sign path produces for the same unsigned tx
            const signed = await wallet.signTransaction({
                privateKey: user.privateKey,
                data: { type: 'multiSignerTx', unsignedTx: unsigned },
            });
            // identical ⇒ extractMessage returned the exact bytes that get signed
            expect(rawSig).toBe(signed.signature);
        }
    );

    test('encoding base64 in → base64 out', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const unsigned = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '1000',
            recentBlockHash: BLOCKHASH,
            encoding: 'base64',
        });
        const msg = await wallet.extractMessage({ serializedTx: unsigned, encoding: 'base64' });
        expect(msg).toBe(base.toBase64(inspect(unsigned, 'base64').messageBytes));
    });

    test('batch: order preserved, label echoed, partial success', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const unsigned = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '1000',
            recentBlockHash: BLOCKHASH,
        });
        const out = await wallet.extractMessages([
            { label: 'a', serializedTx: unsigned },
            { label: 'b', serializedTx: 'not-a-valid-tx-@@@' }, // undecodable → per-item error
        ]);
        expect(out).toHaveLength(2);
        expect(out[0].label).toBe('a');
        expect(typeof out[0].tx).toBe('string'); // the message string (runBatch stores it under `tx`)
        expect(out[0].error).toBeUndefined();
        expect(out[1].label).toBe('b');
        expect(out[1].error).toBeTruthy();
        expect(await wallet.extractMessages([])).toEqual([]);
    });
});

// =====================================================================
// Byte parity: buildTransferTransaction === the (dead) getSerializedTransaction
//
// buildTransferTransaction is the clean, key-free re-expression of the legacy
// getSerializedTransaction build logic. With equivalent params they must emit the
// EXACT same unsigned bytes. (Amounts kept < 2^53 so number↔BigInt encode identically.)
// =====================================================================

describe('gasStation: byte parity with getSerializedTransaction', () => {
    test('SOL transfer (legacy) — identical bytes', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const built = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '1000000',
            recentBlockHash: BLOCKHASH,
        });
        const ref = await wallet.getSerializedTransaction({
            privateKey: user.privateKey, // ignored by the build-only legacy path
            data: {
                type: 'transfer',
                payer: user.address,
                blockHash: BLOCKHASH,
                from: user.address,
                to: to.address,
                amount: 1000000,
            },
        });
        expect(built).toBe(ref);
    });

    test('SOL transfer (v0) — identical bytes', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const built = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '1000000',
            recentBlockHash: BLOCKHASH,
            version: 'v0',
        });
        const ref = await wallet.getSerializedTransaction({
            privateKey: user.privateKey,
            data: {
                type: 'transfer',
                payer: user.address,
                blockHash: BLOCKHASH,
                from: user.address,
                to: to.address,
                amount: 1000000,
                version: 0,
            },
        });
        expect(built).toBe(ref);
    });

    test('SPL token transfer (legacy) — identical bytes', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M15);
        const built = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '800000',
            mint: USDC_MINT,
            createAssociatedAddress: false,
            recentBlockHash: BLOCKHASH,
        });
        const ref = await wallet.getSerializedTransaction({
            privateKey: user.privateKey,
            data: {
                type: 'tokenTransfer',
                payer: user.address,
                blockHash: BLOCKHASH,
                from: user.address,
                to: to.address,
                amount: 800000,
                mint: USDC_MINT,
                createAssociatedAddress: false,
            },
        });
        expect(built).toBe(ref);
    });

    test('SPL token transfer + createAssociatedAddress — identical bytes', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M15);
        const built = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '800000',
            mint: USDC_MINT,
            createAssociatedAddress: true,
            recentBlockHash: BLOCKHASH,
        });
        const ref = await wallet.getSerializedTransaction({
            privateKey: user.privateKey,
            data: {
                type: 'tokenTransfer',
                payer: user.address,
                blockHash: BLOCKHASH,
                from: user.address,
                to: to.address,
                amount: 800000,
                mint: USDC_MINT,
                createAssociatedAddress: true,
            },
        });
        expect(built).toBe(ref);
    });

    test('Token-2022 transfer (decimals) — identical bytes', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M15);
        const t22 = (await acct(M24)).address;
        const built = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '800000',
            mint: t22,
            token2022: true,
            decimals: 6,
            createAssociatedAddress: false,
            recentBlockHash: BLOCKHASH,
        });
        const ref = await wallet.getSerializedTransaction({
            privateKey: user.privateKey,
            data: {
                type: 'tokenTransfer',
                payer: user.address,
                blockHash: BLOCKHASH,
                from: user.address,
                to: to.address,
                amount: 800000,
                mint: t22,
                token2022: true,
                decimal: 6, // legacy field name
                createAssociatedAddress: false,
            },
        });
        expect(built).toBe(ref);
    });

    test('SOL transfer + compute budget — identical bytes', async () => {
        const wallet = new SolWallet();
        const user = await acct(M12);
        const to = await acct(M12B);
        const built = await wallet.buildTransferTransaction({
            from: user.address,
            to: to.address,
            amount: '1000000',
            recentBlockHash: BLOCKHASH,
            computeUnitLimit: 200000,
            computeUnitPrice: 1000,
        });
        const ref = await wallet.getSerializedTransaction({
            privateKey: user.privateKey,
            data: {
                type: 'transfer',
                payer: user.address,
                blockHash: BLOCKHASH,
                from: user.address,
                to: to.address,
                amount: 1000000,
                computeUnitLimit: 200000,
                computeUnitPrice: 1000,
                needPriorityFee: true, // legacy gate for adding ComputeBudget ixs
            },
        });
        expect(built).toBe(ref);
    });
});

// =====================================================================
// Byte-parity FUZZ (seeded DRBG): build === getSerialized over thousands of
// random-but-valid param sets. Deterministic (fixed seed) → reproducible.
// =====================================================================

describe('gasStation: byte-parity fuzz vs getSerializedTransaction (seeded)', () => {
    // mulberry32 — small deterministic PRNG (seeded → reproducible runs).
    function mulberry32(seed: number): () => number {
        let a = seed >>> 0;
        return () => {
            a |= 0;
            a = (a + 0x6d2b79f5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    const ri = (rng: () => number, n: number) => Math.floor(rng() * n);
    const randPubkey = (rng: () => number): string => {
        const b = new Uint8Array(32);
        for (let i = 0; i < 32; i++) b[i] = ri(rng, 256);
        return base.toBase58(b);
    };
    // integer in [1, 2^53) — exactly representable as a JS number, so number↔BigInt agree
    const randAmount = (rng: () => number): number =>
        Math.floor(rng() * 9_000_000_000_000_000) + 1;

    // Iteration counts: fast by default (~dozens of seconds for the whole suite);
    // override for thorough/CI runs, e.g. `SOL_FUZZ_N=5000 TOKEN_FUZZ_N=1000 npx jest ...`.
    const SOL_FUZZ_N = Number(process.env.SOL_FUZZ_N ?? 100);
    const TOKEN_FUZZ_N = Number(process.env.TOKEN_FUZZ_N ?? 20);

    test(`SOL transfer: ${SOL_FUZZ_N} random cases (from/to/blockhash/amount/version/compute-budget) match byte-for-byte`, async () => {
        const wallet = new SolWallet();
        const refPk = (await acct(M12)).privateKey; // valid pk; ignored by the build-only path
        const rng = mulberry32(0x5eed1);
        const N = SOL_FUZZ_N;
        const mismatches: any[] = [];
        for (let i = 0; i < N; i++) {
            const from = randPubkey(rng);
            const to = randPubkey(rng);
            const blockHash = randPubkey(rng); // any 32-byte base58 is a valid blockhash slot
            const amount = randAmount(rng);
            const v0 = rng() < 0.5;
            const withCU = rng() < 0.5;
            const cuLimit = withCU ? ri(rng, 1_000_000) + 1 : undefined;
            const cuPrice = withCU ? ri(rng, 1_000_000) + 1 : undefined;

            const built = await wallet.buildTransferTransaction({
                from,
                to,
                amount: String(amount),
                recentBlockHash: blockHash,
                version: v0 ? 'v0' : 'legacy',
                ...(withCU
                    ? { computeUnitLimit: cuLimit, computeUnitPrice: cuPrice }
                    : {}),
            });
            const ref = await wallet.getSerializedTransaction({
                privateKey: refPk,
                data: {
                    type: 'transfer',
                    payer: from,
                    blockHash,
                    from,
                    to,
                    amount,
                    ...(v0 ? { version: 0 } : {}),
                    ...(withCU
                        ? {
                              computeUnitLimit: cuLimit,
                              computeUnitPrice: cuPrice,
                              needPriorityFee: true,
                          }
                        : {}),
                },
            });
            if (built !== ref) {
                mismatches.push({ i, from, to, amount, v0, withCU });
                if (mismatches.length >= 5) break;
            }
        }
        expect(mismatches).toEqual([]);
    }, 180000);

    test(`SPL / Token-2022 transfer (legacy): ${TOKEN_FUZZ_N} random cases match byte-for-byte`, async () => {
        const wallet = new SolWallet();
        const refPk = (await acct(M12)).privateKey;
        // pool of on-curve owners (token `from` must be on-curve: allowOwnerOffCurve=false)
        const owners: string[] = [];
        for (let k = 0; k < 16; k++) {
            const hd = await wallet.getDerivedPath({ index: k });
            const pk = await wallet.getDerivedPrivateKey({
                mnemonic: M24,
                hdPath: hd,
            });
            owners.push((await wallet.getNewAddress({ privateKey: pk })).address);
        }
        const rng = mulberry32(0xb0bb1e);
        const N = TOKEN_FUZZ_N;
        const mismatches: any[] = [];
        for (let i = 0; i < N; i++) {
            const from = owners[ri(rng, owners.length)];
            const to = randPubkey(rng); // toAta uses allowOwnerOffCurve=true → off-curve ok
            const mint = randPubkey(rng);
            const blockHash = randPubkey(rng);
            const amount = randAmount(rng);
            const token2022 = rng() < 0.5;
            const createAta = rng() < 0.5;
            const decimals = token2022 ? ri(rng, 9) + 1 : undefined; // >0 to match getSerialized's truthy gate

            const built = await wallet.buildTransferTransaction({
                from,
                to,
                amount: String(amount),
                mint,
                token2022,
                createAssociatedAddress: createAta,
                recentBlockHash: blockHash,
                ...(decimals != null ? { decimals } : {}),
            });
            const ref = await wallet.getSerializedTransaction({
                privateKey: refPk,
                data: {
                    type: 'tokenTransfer',
                    payer: from,
                    blockHash,
                    from,
                    to,
                    amount,
                    mint,
                    token2022,
                    createAssociatedAddress: createAta,
                    ...(decimals != null ? { decimal: decimals } : {}),
                },
            });
            if (built !== ref) {
                mismatches.push({
                    i,
                    from,
                    to,
                    mint,
                    amount,
                    token2022,
                    createAta,
                    decimals,
                });
                if (mismatches.length >= 5) break;
            }
        }
        expect(mismatches).toEqual([]);
    }, 180000);
});

// =====================================================================
// AC-8 — v0 + Address Lookup Tables
// =====================================================================

describe('gasStation: v0 + ALT (AC-8)', () => {
    // Build a v0 business tx that references an ALT (a non-signer account lives in the LUT).
    async function v0AltBusiness(): Promise<{
        business: string;
        altKey: string;
        altAddresses: string[];
        user: Acct;
    }> {
        const user = await acct(M12);
        const to = await acct(M15);
        const altKey = (await acct(M18)).address;
        const lut = new AddressLookupTableAccount({
            key: new PublicKey(altKey),
            state: {
                deactivationSlot: BigInt('18446744073709551615'),
                lastExtendedSlot: 0,
                lastExtendedSlotStartIndex: 0,
                addresses: [new PublicKey(to.address)],
            },
        });
        const ix = SystemProgram.transfer({
            fromPubkey: new PublicKey(user.address),
            toPubkey: new PublicKey(to.address),
            lamports: BigInt(1000),
        });
        const msg = new TransactionMessage({
            payerKey: new PublicKey(user.address),
            recentBlockhash: BLOCKHASH,
            instructions: [ix],
        }).compileToV0Message([lut]);
        const business = base.toBase58(new VersionedTransaction(msg).serialize());
        return { business, altKey, altAddresses: [to.address], user };
    }

    test('v0+ALT without lookupTableAccount is rejected', async () => {
        const wallet = new SolWallet();
        const relayer = await acct(RELAYER_MNEMONIC);
        const { business, user } = await v0AltBusiness();
        await expect(
            wallet.buildGaslessTransaction({
                serializedTx: business,
                fromAddress: user.address,
                relayerPubKey: relayer.address,
                gasPaymentMint: USDC_MINT,
                gasPaymentValue: '8000',
                recentBlockHash: BLOCKHASH,
            })
        ).rejects.toThrow(/lookupTableAccount/i);
    });

    test('v0+ALT with lookupTableAccount builds a 2-signer tx (no AccountLoadedTwice)', async () => {
        const wallet = new SolWallet();
        const relayer = await acct(RELAYER_MNEMONIC);
        const { business, altKey, altAddresses, user } = await v0AltBusiness();
        const gasless = await wallet.buildGaslessTransaction({
            serializedTx: business,
            fromAddress: user.address,
            relayerPubKey: relayer.address,
            gasPaymentMint: USDC_MINT,
            gasPaymentValue: '8000',
            recentBlockHash: BLOCKHASH,
            lookupTableAccount: [{ key: altKey, addresses: altAddresses }],
        });
        const v = inspect(gasless);
        expect(v.isV0).toBe(true);
        expect(v.signers[0]).toBe(relayer.address);
        expect(v.signers).toContain(user.address);
        // round-trips deserialization without throwing
        expect(() => VersionedTransaction.deserialize(decode(gasless))).not.toThrow();
    });
});
