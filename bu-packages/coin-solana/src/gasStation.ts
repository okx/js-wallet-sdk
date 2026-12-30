// Solana Gas Station logic (delegated from SolWallet). Build-only transfer + gasless wrap (no key),
// and the multi-signer sign as three decoupled stages: build payload -> raw ed25519 sign -> reassemble.
import { base } from '@okxweb3/coin-base';
import { signUtil } from '@okxweb3/crypto-lib';
import { spl } from './lib';
import {
    Transaction,
    VersionedTransaction,
    TransactionMessage,
    PublicKey,
    Keypair,
    SystemProgram,
    TransactionInstruction,
    AddressLookupTableAccount,
} from './lib/web3';
import { ComputeBudgetProgram } from './lib/web3/programs/compute-budget';
import { PACKET_DATA_SIZE } from './lib/web3/transaction/constants';
import {
    TOKEN_PROGRAM_ID,
    TOKEN_2022_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
} from './lib/spl';
import type {
    SolEncoding,
    LookupTableAccount,
    TransferBuildParams,
    GaslessBuildParams,
    MultiSignerSignParams,
    MutateTransferFunderParams,
    ExtractMessageParams,
    SolSignResult,
    SolBatchResult,
} from './types';

// ---------- shared helpers ----------

function decodeTx(blob: string, enc: SolEncoding): Uint8Array {
    return enc === 'base64' ? base.fromBase64(blob) : base.fromBase58(blob);
}

function encodeTx(bytes: Uint8Array | Buffer, enc: SolEncoding): string {
    return enc === 'base64' ? base.toBase64(bytes) : base.toBase58(bytes);
}

function isAllZero(b: Uint8Array): boolean {
    return b.every((x) => x === 0);
}

// version detection: legacy first, fall back to v0
function parseTx(bytes: Uint8Array): {
    tx: Transaction | VersionedTransaction;
    isV0: boolean;
} {
    try {
        return { tx: Transaction.from(bytes), isV0: false };
    } catch (e) {
        return { tx: VersionedTransaction.deserialize(bytes), isV0: true };
    }
}

// serialize an UNSIGNED tx (zeroed signature slots), legacy or v0, encoded per `enc`.
function serializeUnsigned(
    payer: string,
    blockHash: string,
    instructions: TransactionInstruction[],
    v0: boolean,
    enc: SolEncoding,
    luts: AddressLookupTableAccount[] = []
): string {
    if (v0) {
        const msg = new TransactionMessage({
            payerKey: new PublicKey(payer),
            recentBlockhash: blockHash,
            instructions,
        }).compileToV0Message(luts);
        return encodeTx(new VersionedTransaction(msg).serialize(), enc);
    }
    const tx = new Transaction({
        feePayer: new PublicKey(payer),
        blockhash: blockHash,
        lastValidBlockHeight: 0,
    });
    tx.add(...instructions);
    // Legacy Transaction.serialize defaults to requireAllSignatures/verifySignatures = true (it would
    // throw on an unsigned tx); opt out to emit the unsigned blob. (VersionedTransaction.serialize above
    // has no such option — it just encodes its zero-filled signature slots.)
    return encodeTx(
        tx.serialize({ requireAllSignatures: false, verifySignatures: false }),
        enc
    );
}

// SPL / Token-2022 transfer instructions (authority = `from`, so `from` becomes a required signer).
// Built with BigInt amounts (u64-safe). `createAta` prepends a create-ATA for the recipient.
async function tokenTransferIxs(
    from: string,
    to: string,
    mint: string,
    amount: bigint,
    createAta: boolean,
    token2022: boolean,
    decimals?: number
): Promise<TransactionInstruction[]> {
    const programId = token2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
    const mintPk = new PublicKey(mint);
    const fromPk = new PublicKey(from);
    const fromAta = await spl.getAssociatedTokenAddress(
        mintPk,
        fromPk,
        false,
        programId
    );
    const toAta = await spl.getAssociatedTokenAddress(
        mintPk,
        new PublicKey(to),
        true,
        programId
    );
    const ixs: TransactionInstruction[] = [];
    if (createAta) {
        ixs.push(
            spl.createAssociatedTokenAccountInstruction(
                fromPk,
                toAta,
                new PublicKey(to),
                mintPk,
                programId
            )
        );
    }
    if (token2022) {
        if (decimals == null) {
            throw new Error('Token-2022 transfer requires decimals');
        }
        ixs.push(
            spl.createTransferCheckedInstruction(
                fromAta,
                mintPk,
                toAta,
                fromPk,
                amount,
                decimals,
                [],
                programId
            )
        );
    } else {
        ixs.push(
            spl.createTransferInstruction(
                fromAta,
                toAta,
                fromPk,
                amount,
                [],
                programId
            )
        );
    }
    return ixs;
}

function buildLuts(
    arr: LookupTableAccount[]
): AddressLookupTableAccount[] {
    return arr.map(
        (l) =>
            new AddressLookupTableAccount({
                key: new PublicKey(l.key),
                state: {
                    deactivationSlot: BigInt('18446744073709551615'), // u64 max = active
                    lastExtendedSlot: 0,
                    lastExtendedSlotStartIndex: 0,
                    addresses: l.addresses.map((a) => new PublicKey(a)),
                },
            })
    );
}

// ---------- transfer build (no key) ----------

export async function buildTransferTx(p: TransferBuildParams): Promise<string> {
    const enc = p.encoding ?? 'base58';
    const amount = BigInt(p.amount);
    const ixs: TransactionInstruction[] = [];
    if (p.computeUnitLimit != null) {
        ixs.push(
            ComputeBudgetProgram.setComputeUnitLimit({ units: p.computeUnitLimit })
        );
    }
    if (p.computeUnitPrice != null) {
        ixs.push(
            ComputeBudgetProgram.setComputeUnitPrice({
                microLamports: p.computeUnitPrice,
            })
        );
    }
    if (!p.mint) {
        ixs.push(
            SystemProgram.transfer({
                fromPubkey: new PublicKey(p.from),
                toPubkey: new PublicKey(p.to),
                lamports: amount,
            })
        );
    } else {
        ixs.push(
            ...(await tokenTransferIxs(
                p.from,
                p.to,
                p.mint,
                amount,
                !!p.createAssociatedAddress,
                !!p.token2022,
                p.decimals
            ))
        );
    }
    return serializeUnsigned(
        p.from,
        p.recentBlockHash,
        ixs,
        p.version === 'v0',
        enc
    );
}

// True if `ix` is an SPL Token / Token-2022 transfer whose destination account is `dest`. The SPL Token
// instruction layout is shared by both programs: Transfer (discriminator 3) = [source, dest, owner];
// TransferChecked (discriminator 12) = [source, mint, dest, owner]. Used to spot a gas payment already
// baked into the business tx.
function isTokenTransferTo(
    ix: TransactionInstruction,
    dest: PublicKey
): boolean {
    if (
        !ix.programId.equals(TOKEN_PROGRAM_ID) &&
        !ix.programId.equals(TOKEN_2022_PROGRAM_ID)
    ) {
        return false;
    }
    const tag = ix.data?.[0];
    const destIdx = tag === 3 ? 1 : tag === 12 ? 2 : -1; // Transfer / TransferChecked
    if (destIdx < 0) return false;
    return ix.keys[destIdx]?.pubkey.equals(dest) ?? false;
}

// ---------- gasless build (no key): wrap a business tx -> 2-signer gas-station tx ----------

export async function buildGaslessTx(p: GaslessBuildParams): Promise<string> {
    if (!p.gasPaymentMint) {
        throw new Error('gasPaymentMint is required');
    }
    const enc = p.encoding ?? 'base58';
    const { tx, isV0 } = parseTx(decodeTx(p.serializedTx, enc));

    // decompile the business tx to resolved-PublicKey instructions (no indices)
    let businessIxs: TransactionInstruction[];
    let luts: AddressLookupTableAccount[] = [];
    if (isV0) {
        const vtx = tx as VersionedTransaction;
        const lookups = vtx.message.addressTableLookups ?? [];
        if (lookups.length > 0) {
            if (!p.lookupTableAccount || p.lookupTableAccount.length === 0) {
                throw new Error('v0+ALT input requires lookupTableAccount');
            }
            luts = buildLuts(p.lookupTableAccount);
            businessIxs = TransactionMessage.decompile(vtx.message, {
                addressLookupTableAccounts: luts,
            }).instructions;
        } else {
            businessIxs = TransactionMessage.decompile(vtx.message).instructions;
        }
    } else {
        businessIxs = (tx as Transaction).instructions;
    }

    // The gas payment lands in the relayer's ATA for `gasPaymentMint`. Compute it once (used by the
    // double-payment guard and the idempotent create below).
    const gasProgramId = p.gasPaymentToken2022
        ? TOKEN_2022_PROGRAM_ID
        : TOKEN_PROGRAM_ID;
    const gasMintPk = new PublicKey(p.gasPaymentMint);
    const relayerPk = new PublicKey(p.relayerPubKey);
    const relayerAta = await spl.getAssociatedTokenAddress(
        gasMintPk,
        relayerPk,
        true,
        gasProgramId
    );

    // Guard against a double gas charge: if the business tx ALREADY moves the gas-payment token into the
    // relayer's ATA (the caller may have baked it in, knowingly or not), appending our gas-payment
    // transfer would charge the user twice. Detect and fail early.
    if (businessIxs.some((ix) => isTokenTransferTo(ix, relayerAta))) {
        throw new Error(
            'business transaction already transfers the gas-payment token to the relayer; ' +
                'appending the gas payment would double-charge'
        );
    }

    // assemble: prepend fund-user (relayer->user), business ixs, append gas-payment (user->relayer)
    const ixs: TransactionInstruction[] = [];
    if (p.fundUserLamports && p.fundUserLamports > 0) {
        ixs.push(
            SystemProgram.transfer({
                fromPubkey: new PublicKey(p.relayerPubKey),
                toPubkey: new PublicKey(p.fromAddress),
                lamports: BigInt(p.fundUserLamports),
            })
        );
    }
    ixs.push(...businessIxs);
    // Gas payment goes to the relayer's ATA, which may not exist yet for this mint. By default prepend an
    // idempotent create (payer = relayer, the fee-payer slot 0) so it's created if missing and a no-op if
    // present — without it the transfer would fail whenever the relayer has no ATA for this mint. Callers
    // who know the ATA exists can set `createRelayerAta: false` to omit it and save tx size.
    if (p.createRelayerAta !== false) {
        ixs.push(
            spl.createAssociatedTokenAccountIdempotentInstruction(
                relayerPk,
                relayerAta,
                relayerPk,
                gasMintPk,
                gasProgramId
            )
        );
    }
    ixs.push(
        ...(await tokenTransferIxs(
            p.fromAddress,
            p.relayerPubKey,
            p.gasPaymentMint,
            BigInt(p.gasPaymentValue),
            false,
            !!p.gasPaymentToken2022,
            p.gasPaymentDecimal
        ))
    );

    // recompile with the relayer as fee payer (slot 0). The compiler rebuilds accountKeys and
    // recomputes every instruction's account indices from the PublicKeys (no manual index shift).
    return serializeUnsigned(
        p.relayerPubKey,
        p.recentBlockHash,
        ixs,
        isV0,
        enc,
        luts
    );
}

// ---------- funder mutation (no key): repoint a buildTransfer output's create-ATA payer ----------

// Repoint ONLY the create-ATA payer (the funder) of a buildTransfer output to `p.funder`, leaving the
// transfer authority, fee-payer, owner, mint, amount, blockhash and version intact. Build-only, idempotent.
// Shape validation: the tx must contain exactly one Associated-Token-Account create instruction (reject 0 =
// native SOL / no createAssociatedAddress; reject 2+ = already buildGasless-wrapped). The new funder becomes
// a required signer (the ATA payer must sign), so the tx goes 1 -> 2 required signers; buildGasless later
// dedups it (relayer) into accounts[0].
export async function mutateTransferFunder(
    p: MutateTransferFunderParams
): Promise<string> {
    const enc = p.encoding ?? 'base58';
    const { tx, isV0 } = parseTx(decodeTx(p.serializedTx, enc));

    // decompile to resolved-PublicKey instructions; recover the fee payer + blockhash to preserve them.
    // (A buildTransfer output references no Address Lookup Tables, so decompile needs no LUT contents.)
    let ixs: TransactionInstruction[];
    let feePayer: string;
    let blockHash: string;
    if (isV0) {
        const vtx = tx as VersionedTransaction;
        ixs = TransactionMessage.decompile(vtx.message).instructions;
        feePayer = vtx.message.staticAccountKeys[0].toBase58();
        blockHash = vtx.message.recentBlockhash;
    } else {
        const ltx = tx as Transaction;
        ixs = ltx.instructions;
        feePayer = ltx.feePayer!.toBase58();
        blockHash = ltx.recentBlockhash!;
    }

    // shape validation: exactly one create-ATA instruction.
    const ataIxs = ixs.filter((ix) =>
        ix.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID)
    );
    if (ataIxs.length !== 1) {
        throw new Error(
            `mutateTransferFunder: expected exactly one create-ATA instruction, found ${ataIxs.length} ` +
                `(input must be a buildTransfer output built with createAssociatedAddress — not native SOL, ` +
                `and not an already-gasless-wrapped tx)`
        );
    }

    // repoint ONLY the create-ATA payer (account [0], the funder); keep signer/writable privileges.
    ataIxs[0].keys[0] = {
        pubkey: new PublicKey(p.funder),
        isSigner: true,
        isWritable: true,
    };

    // recompile preserving the original fee-payer / blockhash / version (no LUTs); serialize unsigned.
    return serializeUnsigned(feePayer, blockHash, ixs, isV0, enc);
}

// ---------- extract message (no key): strip signatures, return the bare signed-message bytes ----------

// COMPATIBILITY / INTEROP helper — NOT part of the normal sign flow, exposed for a rare use case: some
// callers (external / hardware / MPC signers, or verification tooling) need the *raw transaction message*
// — the exact bytes ed25519 signs over — instead of a signed or unsigned transaction. This makes that a
// first-class API so they don't have to reach into the tx internals themselves.
//
// NOTE for readers — do not confuse this with the other "message" APIs (different concepts entirely):
//   • signMessage()         — signs an arbitrary OFF-CHAIN message (wallet identity / personal-sign).
//   • deserializeMessages() — decodes message blobs (for display/inspection).
// extractMessage strips the signatures off a *transaction* and returns its serialized MESSAGE — the signed
// portion only (header + accountKeys + blockhash + instructions, plus v0 ALT lookups and the v0
// version-prefix byte). Accepts a signed, partially-signed, or unsigned tx (signatures are ignored).
// Output encoded per `enc`.
export async function extractMessage(p: ExtractMessageParams): Promise<string> {
    const enc = p.encoding ?? 'base58';
    const { tx, isV0 } = parseTx(decodeTx(p.serializedTx, enc));
    const messageBytes = isV0
        ? (tx as VersionedTransaction).message.serialize()
        : (tx as Transaction).serializeMessage();
    return encodeTx(messageBytes, enc);
}

// ---------- sign: 3 decoupled stages ----------

// stage 1 — build the signing payload (serialized message bytes; NOT a hash — ed25519 hashes internally)
function buildSignPayload(
    unsignedTx: string,
    enc: SolEncoding,
    recentBlockHash?: string
): {
    tx: Transaction | VersionedTransaction;
    isV0: boolean;
    messageBytes: Uint8Array;
} {
    const bytes = decodeTx(unsignedTx, enc);
    // Reject an un-broadcastable tx at sign time, using its real serialized length (exact — not a build
    // estimate). Signature slots are fixed-width, so the unsigned length == the final broadcast length.
    // (The legacy serializer enforces this internally; v0's does not — so we check both here.)
    if (bytes.length > PACKET_DATA_SIZE) {
        throw new Error(
            `transaction is ${bytes.length} bytes, over Solana's ${PACKET_DATA_SIZE}-byte limit and cannot be broadcast`
        );
    }
    const { tx, isV0 } = parseTx(bytes);
    if (recentBlockHash) {
        const current = isV0
            ? (tx as VersionedTransaction).message.recentBlockhash
            : (tx as Transaction).recentBlockhash;
        if (recentBlockHash !== current) {
            const otherSigned = isV0
                ? (tx as VersionedTransaction).signatures.some(
                      (s) => !isAllZero(s)
                  )
                : (tx as Transaction).signatures.some(
                      (s) => s.signature != null
                  );
            if (otherSigned) {
                throw new Error(
                    'cannot override recentBlockHash: another slot is already signed'
                );
            }
            if (isV0) {
                (tx as VersionedTransaction).message.recentBlockhash =
                    recentBlockHash;
            } else {
                (tx as Transaction).recentBlockhash = recentBlockHash;
            }
        }
    }
    const messageBytes = isV0
        ? (tx as VersionedTransaction).message.serialize()
        : (tx as Transaction).serializeMessage();
    return { tx, isV0, messageBytes };
}

// stage 2 — the only crypto step: raw ed25519 over the message bytes (no tx knowledge, swappable)
function ed25519Sign(messageBytes: Uint8Array, secretKey: Uint8Array): Uint8Array {
    return signUtil.ed25519.sign(messageBytes, secretKey);
}

// stage 3 — write the signature into the matching slot, serialize, compute txHash iff fully signed
function assembleSignedTx(
    tx: Transaction | VersionedTransaction,
    isV0: boolean,
    signerPubkey: PublicKey,
    signature: Uint8Array,
    enc: SolEncoding
): SolSignResult {
    if (isV0) {
        const v = tx as VersionedTransaction;
        v.addSignature(signerPubkey, signature); // throws "...not required to sign..." if unknown
        const fully = v.signatures.every((s) => !isAllZero(s));
        const txHash = fully ? base.toBase58(v.signatures[0]) : '';
        return {
            tx: encodeTx(v.serialize(), enc),
            txHash,
            signature: base.toBase58(signature),
        };
    }
    const l = tx as Transaction;
    l.addSignature(signerPubkey, Buffer.from(signature)); // throws "unknown signer" if absent
    const sig0 = l.signatures[0]?.signature;
    const fully = l.signatures.every((s) => s.signature != null);
    const txHash = fully && sig0 ? base.toBase58(sig0) : '';
    return {
        tx: encodeTx(
            l.serialize({ requireAllSignatures: false, verifySignatures: false }),
            enc
        ),
        txHash,
        signature: base.toBase58(signature),
    };
}

export async function signMultiSignerTx(
    p: MultiSignerSignParams
): Promise<SolSignResult> {
    const enc = p.data.encoding ?? 'base58';
    const secretKey = base.fromBase58(p.privateKey);
    const pubkey = Keypair.fromSecretKey(secretKey).publicKey;
    const { tx, isV0, messageBytes } = buildSignPayload(
        p.data.unsignedTx,
        enc,
        p.data.recentBlockHash
    );
    const signature = ed25519Sign(messageBytes, secretKey);
    return assembleSignedTx(tx, isV0, pubkey, signature, enc);
}

// ---------- batch runner (positional; echoes `label`; partial success, never throws per item) ----------

export async function runBatch<T extends { label?: string }>(
    items: T[],
    fn: (item: T) => Promise<string | SolSignResult>
): Promise<SolBatchResult[]> {
    return Promise.all(
        items.map(async (item) => {
            const labelPart =
                item.label !== undefined ? { label: item.label } : {};
            try {
                const r = await fn(item);
                const payload =
                    typeof r === 'string'
                        ? { tx: r }
                        : { tx: r.tx, txHash: r.txHash, signature: r.signature };
                return { ...labelPart, ...payload };
            } catch (e) {
                return {
                    ...labelPart,
                    error: e instanceof Error ? e.message : String(e),
                };
            }
        })
    );
}
