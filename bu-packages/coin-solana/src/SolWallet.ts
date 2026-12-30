import {
    CalcTxHashParams,
    DerivePriKeyParams,
    GetDerivedPathParam,
    HardwareRawTransactionParam,
    NewAddressData,
    NewAddressParams,
    SignTxParams,
    ValidAddressParams,
    ValidSignedTransactionParams,
    BaseWallet,
    jsonStringifyUniform,
    CalcTxHashError,
    GenPrivateKeyError,
    GetHardwareRawTransactionError,
    GetHardwareSignedTransactionError,
    NewAddressError,
    SignTxError,
    ValidAddressError,
    validSignedTransactionError,
    InvalidPrivateKeyError,
    ValidPrivateKeyParams,
    ValidPrivateKeyData,
    SignCommonMsgParams,
    SignType,
    ValidAddressData,
} from '@okxweb3/coin-base';

type ValidAddressDataWithMsg = ValidAddressData & { msg: string };

import { base } from '@okxweb3/coin-base';
import { signUtil } from '@okxweb3/crypto-lib';
import { api, web3 } from './index';
import type { SignMessageExtra } from './api';
import { ComputeBudgetProgram } from './lib/web3/programs/compute-budget';
import { TokenStandard } from './lib/metaplex';
import * as gasStation from './gasStation';
import {
    decodeWireValue,
    isV1Transaction,
    parseV1Transaction,
    resolveWireEncoding,
} from './v1Transaction';
import type {
    TransferBuildParams,
    GaslessBuildParams,
    MultiSignerSignParams,
    MutateTransferFunderParams,
    ExtractMessageParams,
    SolBatchResult,
} from './types';

export type TransactionType = 'transfer' | 'tokenTransfer' | 'mplTransfer';
export type SolSignParam = {
    type: TransactionType;
    payer: string;
    blockHash: string;
    from: string;
    to: string;
    amount?: number;
    mint?: string;
    createAssociatedAddress?: boolean;
    version?: number;
    tokenStandard?: number;
    token2022?: boolean;
    decimal?: number;
    computeUnitLimit?: number;
    computeUnitPrice?: number;
    needPriorityFee?: boolean;
};
export type deserializeMessagesParams = {
    data: any[];
};

export type SolSignMessageParams = Omit<SignTxParams, 'data'> & {
    data: string;
    extra?: SignMessageExtra;
};

/** @deprecated Use SolSignMessageParams. */
export type SignTxParamsExtra = SolSignMessageParams;

type Extra = {
    encoding?: 'base58' | 'base64';
    retEncoding?: 'base58' | 'base64';
};
export type CalcTxHashParamsExtra = CalcTxHashParams & {
    extra?: Extra;
};

export class SolWallet extends BaseWallet {
    /**
     * Returns the Solana BIP44 HD derivation path for the given account index.
     *
     * @param param - Derivation path parameters
     * @param param.index - Account index (0-based); required
     * @returns BIP44 path string, e.g. "m/44'/501'/0'/0'"
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return `m/44'/501'/${param.index}'/0'`;
    }

    /**
     * Generates a random Ed25519 private key for Solana.
     *
     * @returns Base58-encoded 64-byte Ed25519 keypair (secret seed + public key)
     */
    async getRandomPrivateKey(): Promise<any> {
        try {
            return Promise.resolve(
                signUtil.ed25519.ed25519_getRandomPrivateKey(true, 'base58')
            );
        } catch (e) {
            return Promise.reject(GenPrivateKeyError);
        }
    }

    /**
     * Derives an Ed25519 private key from a mnemonic and HD path.
     *
     * @param param - Key derivation parameters
     * @param param.mnemonic - BIP39 mnemonic phrase
     * @param param.hdPath - BIP44 derivation path string, e.g. "m/44'/501'/0'/0'"
     * @returns Base58-encoded 64-byte Ed25519 keypair (secret seed + public key)
     */
    async getDerivedPrivateKey(param: DerivePriKeyParams): Promise<any> {
        try {
            const key = await signUtil.ed25519.ed25519_getDerivedPrivateKey(
                param.mnemonic,
                param.hdPath,
                true,
                'base58'
            );
            return Promise.resolve(key);
        } catch (e) {
            return Promise.reject(GenPrivateKeyError);
        }
    }

    checkPrivateKey(privateKey: string): boolean {
        const keyBytes = base.fromBase58(privateKey);
        return keyBytes.length == 64 && !keyBytes.every((byte) => byte === 0);
    }

    /**
     * Derives the Solana address and public key from a private key.
     *
     * @param param - Address generation parameters
     * @param param.privateKey - Base58-encoded 64-byte Ed25519 keypair
     * @returns Object with shape `{ address: string, publicKey: string }` where address is the Base58 public key and publicKey is its hex encoding
     */
    async getNewAddress(param: NewAddressParams): Promise<any> {
        try {
            if (!this.checkPrivateKey(param.privateKey)) {
                return Promise.reject(NewAddressError);
            }
            const address = api.getNewAddress(param.privateKey);
            let data: NewAddressData = {
                address: address,
                publicKey: base.toHex(base.fromBase58(address)),
            };
            return Promise.resolve(data);
        } catch (e) {
            return Promise.reject(NewAddressError);
        }
    }

    /**
     * Validates a Solana private key.
     *
     * @param param - Validation parameters
     * @param param.privateKey - Base58-encoded key to validate
     * @returns Object with shape `{ isValid: boolean, privateKey: string }`
     */
    async validPrivateKey(param: ValidPrivateKeyParams): Promise<any> {
        let isValid;
        try {
            isValid = this.checkPrivateKey(param.privateKey);
        } catch (e) {
            isValid = false;
        }
        const data: ValidPrivateKeyData = {
            isValid: isValid,
            privateKey: param.privateKey,
        };
        return Promise.resolve(data);
    }

    /**
     * Validates a Solana address (must be Base58 and decode to exactly 32 bytes).
     *
     * @param param - Validation parameters
     * @param param.address - Address string to validate
     * @returns Object with shape `{ isValid: boolean, address: string, msg: string }` where msg describes the validation failure when isValid is false
     */
    async validAddress(param: ValidAddressParams): Promise<any> {
        let isValid: boolean;
        try {
            const array = base.fromBase58(param.address);
            isValid = array.length == 32;
        } catch (e) {
            isValid = false;
        }

        let msg = '';
        if (!isValid) {
            msg =
                'Solana address should match ^[1-9A-HJ-NP-Za-km-z]+$ (base58) and decode to 32 bytes';
        }

        let data: ValidAddressDataWithMsg = {
            isValid: isValid,
            address: param.address,
            msg,
        };
        return Promise.resolve(data);
    }

    /**
     * Wallet-identity / ownership-proof signing (cross-chain `BaseWallet` primitive; ED25519 here).
     * Signs a **magic-hashed** (personal-sign-style prefixed) payload — either `message.text`, or a
     * constructed `<publicKey> + <walletId>` string — to prove control of the address (e.g. binding a
     * wallet to a `walletId`). It does NOT sign transactions.
     *
     * Legacy / awkward, and easily confused with {@link SolWallet.signMessage}. They are NOT the same:
     *   - `signCommonMsg` → **magic-hash** prefix over an identity/`walletId` payload (this method).
     *   - `signMessage`   → **raw** ed25519 over decoded bytes, no prefix.
     * Pick by which semantics you actually need; avoid adding new callers without checking. (Kept because
     * `signCommonMsg` is the shared wallet-identity mechanism across all chains.)
     *
     * @param params - Signing parameters
     * @param params.privateKey - Base58-encoded 64-byte Ed25519 keypair (bytes 0–31 = secret seed, bytes 32–63 = public key)
     * @param params.message - The message to sign; may be a string or a JSON-serialisable object
     * @returns Hex-encoded 64-byte Ed25519 signature string
     */
    async signCommonMsg(params: SignCommonMsgParams): Promise<any> {
        const buf = base.fromBase58(params.privateKey);
        return super.signCommonMsg({
            privateKey: params.privateKey,
            privateKeyHex: base.toHex(buf),
            message: params.message,
            signType: SignType.ED25519,
        });
    }

    /**
     * Builds and signs a Solana transaction (SOL transfer, SPL token transfer, or Metaplex NFT transfer).
     *
     * @param param - Signing parameters
     * @param param.privateKey - Base58-encoded 64-byte Ed25519 keypair
     * @param param.data - Transaction details (SolSignParam)
     * @param param.data.type - Transaction type: 'transfer' | 'tokenTransfer' | 'mplTransfer'
     * @param param.data.payer - Base58 address of the fee payer account
     * @param param.data.blockHash - Recent blockhash (Base58); required for replay protection
     * @param param.data.from - Base58 sender address
     * @param param.data.to - Base58 recipient address
     * @param param.data.amount - Transfer amount in lamports (integer); required for 'transfer' and 'tokenTransfer'
     * @param param.data.mint - Base58 mint address; required for 'tokenTransfer' and 'mplTransfer'
     * @param param.data.createAssociatedAddress - Create the recipient ATA if it does not exist; required for 'tokenTransfer'
     * @param param.data.version - Set to 0 for versioned (v0) transaction; omit for legacy
     * @param param.data.tokenStandard - Metaplex TokenStandard enum value; defaults to ProgrammableNonFungible (4) for 'mplTransfer'
     * @param param.data.token2022 - Use Token-2022 program instead of the standard SPL Token program
     * @param param.data.decimal - Token decimals; used in 'tokenTransfer'
     * @param param.data.computeUnitLimit - Compute Budget CU limit; injected before the transfer instruction when both limit and price are provided
     * @param param.data.computeUnitPrice - Compute Budget price in micro-lamports per CU
     * @returns Base58-encoded signed transaction string
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        // Gas Station: multi-signer partial/full sign — handled before the legacy build-and-sign
        // dispatch so its specific error messages propagate (not collapsed into SignTxError).
        if (param.data?.type === 'multiSignerTx') {
            return gasStation.signMultiSignerTx(
                param as unknown as MultiSignerSignParams
            );
        }
        // Old path that should be deprecated, the above method covers SPL/Token2022 use case already
        try {
            const data: SolSignParam = param.data;
            const rawTransaction = api.createRawTransaction(
                data.payer,
                data.blockHash
            );
            if (data.computeUnitLimit && data.computeUnitPrice) {
                const modifyComputeUnits =
                    ComputeBudgetProgram.setComputeUnitLimit({
                        units: data.computeUnitLimit, // default: 200000 =0.2 * 10^6
                    });

                const addPriorityFee = ComputeBudgetProgram.setComputeUnitPrice(
                    {
                        microLamports: data.computeUnitPrice, // 1 = 1*10-6 lamport default: 0
                    }
                );
                rawTransaction.add(modifyComputeUnits).add(addPriorityFee);
            }
            const fromValidation = await this.validAddress({
                address: data.from,
            });
            const toValidation = await this.validAddress({ address: data.to });
            if (data.type === 'transfer') {
                if (!fromValidation.isValid || !toValidation.isValid) {
                    return Promise.reject(ValidAddressError);
                }
                if (data.amount == null) {
                    return Promise.reject(SignTxError);
                }

                if (data.version === 0) {
                    return api.signTransferVersionedTransaction(
                        param.data,
                        param.privateKey
                    );
                }
                await api.appendTransferInstruction(
                    rawTransaction,
                    data.from,
                    data.to,
                    data.amount
                );
            } else if (data.type === 'tokenTransfer') {
                if (!fromValidation.isValid || !toValidation.isValid) {
                    return Promise.reject(ValidAddressError);
                }
                if (
                    data.amount == null ||
                    data.mint == null ||
                    data.createAssociatedAddress == null
                ) {
                    return Promise.reject(SignTxError);
                }

                if (data.version === 0) {
                    return api.signTokenTransferVersionedTransaction(
                        param.data,
                        param.privateKey
                    );
                }
                await api.appendTokenTransferInstruction(
                    rawTransaction,
                    data.from,
                    data.to,
                    data.mint,
                    data.amount,
                    data.createAssociatedAddress,
                    data.token2022,
                    data.decimal
                );
            } else if (data.type === 'mplTransfer') {
                if (!fromValidation.isValid || !toValidation.isValid) {
                    return Promise.reject(ValidAddressError);
                }
                if (data.mint == null) {
                    return Promise.reject(SignTxError);
                }

                const tokenStandard: TokenStandard =
                    data.tokenStandard ?? TokenStandard.ProgrammableNonFungible;
                return await api.signMplTransaction(
                    data.payer,
                    data.from,
                    data.to,
                    data.mint,
                    data.blockHash,
                    param.privateKey,
                    tokenStandard,
                    data.computeUnitLimit,
                    data.computeUnitPrice
                );
            } else {
                return Promise.reject(SignTxError);
            }
            if (!param.privateKey) {
                return Promise.resolve(
                    base.toHex(
                        rawTransaction.serialize({ verifySignatures: false })
                    )
                );
            }
            const result = await api.signTransaction(
                rawTransaction,
                param.privateKey
            );
            return Promise.resolve(result);
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    /**
     * Raw ed25519 message signing. **Decodes** `param.data` (a base58/base64-encoded byte blob, per
     * `param.extra.encoding`; default base58) and signs the **raw bytes with no prefix / magic-hash**,
     * returning the signature in the same encoding. For signing arbitrary bytes a caller already encoded.
     *
     * Legacy / awkward, and easily confused with {@link SolWallet.signCommonMsg} (which magic-hashes an
     * identity/`walletId` payload). Footgun: `param.data` is **not plain text** — it's an *encoded byte
     * string* that gets decoded before signing. Avoid adding new callers unless you specifically need a
     * raw, unprefixed ed25519 signature over pre-encoded bytes.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Base58-encoded 64-byte Ed25519 keypair
     * @param param.data - The message to sign; a Base58-encoded string by default, or Base64-encoded when extra.encoding is 'base64'
     * @param param.extra - Optional encoding overrides
     * @param param.extra.encoding - Encoding of the input data: 'base58' (default) or 'base64'
     * @returns Signature string in the same encoding as the input (Base58 by default, Base64 when input is Base64)
     */
    async signMessage(param: SolSignMessageParams): Promise<string> {
        if (!param.privateKey) {
            return Promise.reject(`${InvalidPrivateKeyError}: cannot be empty`);
        }

        let isValidPK = false;
        try {
            isValidPK = this.checkPrivateKey(param.privateKey);
        } catch (e) {
            return Promise.reject(
                `${InvalidPrivateKeyError}: not a valid bs58 string`
            );
        }

        if (!isValidPK) {
            return Promise.reject(
                `${InvalidPrivateKeyError}: not valid bytes length`
            );
        }

        if (typeof param.data !== 'string') {
            return Promise.reject(
                'message data must be a base58 or base64 encoded string'
            );
        }

        try {
            const data = await api.signMessage(
                param.data,
                param.privateKey,
                param.extra
            );
            return Promise.resolve(data);
        } catch (e: unknown) {
            const errorMessage = e instanceof Error ? e.message : String(e);
            return Promise.reject(errorMessage);
        }
    }

    // ---- Gas Station: build-only transfer (single + batch). No private key. ----
    async buildTransferTransaction(
        param: TransferBuildParams
    ): Promise<string> {
        return gasStation.buildTransferTx(param);
    }

    async buildTransferTransactions(
        params: TransferBuildParams[]
    ): Promise<SolBatchResult[]> {
        return gasStation.runBatch(params, gasStation.buildTransferTx);
    }

    // ---- Gas Station: wrap a business tx into an unsigned 2-signer gasless tx (single + batch). No key. ----
    async buildGaslessTransaction(param: GaslessBuildParams): Promise<string> {
        return gasStation.buildGaslessTx(param);
    }

    async buildGaslessTransactions(
        params: GaslessBuildParams[]
    ): Promise<SolBatchResult[]> {
        return gasStation.runBatch(params, gasStation.buildGaslessTx);
    }

    // ---- Gas Station: multi-signer sign, batch (single is signTransaction + type:'multiSignerTx'). ----
    async signTransactions(
        params: MultiSignerSignParams[]
    ): Promise<SolBatchResult[]> {
        return gasStation.runBatch(params, gasStation.signMultiSignerTx);
    }

    // ---- Gas Station: repoint the create-ATA funder of a buildTransfer output (single + batch). No key. ----
    async mutateTransferFunder(
        param: MutateTransferFunderParams
    ): Promise<string> {
        return gasStation.mutateTransferFunder(param);
    }

    async mutateTransferFunders(
        params: MutateTransferFunderParams[]
    ): Promise<SolBatchResult[]> {
        return gasStation.runBatch(params, gasStation.mutateTransferFunder);
    }

    // ---- Compatibility helper: strip signatures → bare serialized tx message (single + batch). No key. ----
    // For callers that need the raw signing payload (external/hardware/MPC signing, verification). NOT the
    // same as signMessage (off-chain personal-sign) or deserializeMessages — see gasStation.extractMessage.
    async extractMessage(param: ExtractMessageParams): Promise<string> {
        return gasStation.extractMessage(param);
    }

    async extractMessages(
        params: ExtractMessageParams[]
    ): Promise<SolBatchResult[]> {
        return gasStation.runBatch(params, gasStation.extractMessage);
    }

    /**
     * Deserializes an array of Base58-encoded versioned transaction messages and extracts compute budget parameters.
     *
     * @param param - Deserialization parameters
     * @param param.data - Array of Base58-encoded serialized transaction strings
     * @returns Array of objects with shape `{ deserialized: boolean, computeUnitLimit: string, computeUnitPrice: string }` for each input transaction
     */
    async deserializeMessages(param: deserializeMessagesParams): Promise<any> {
        try {
            const data = await api.deserializeMessages(param.data);
            return Promise.resolve(data);
        } catch (e) {
            return Promise.reject('deserializeMessages error');
        }
    }

    /**
     * Builds and returns a serialized (unsigned or partially signed) Solana transaction without broadcasting.
     *
     * @deprecated Builds an UNSIGNED transaction yet still takes a `privateKey` (`SignTxParams`) —
     * the key is **unused/vestigial** for the SOL / SPL / Token-2022 transfer paths. Prefer
     * {@link SolWallet.buildTransferTransaction} (clean, key-free `TransferBuildParams`; produces
     * byte-for-byte identical output — verified in `tests/gasStation.test.ts`). Use this **only** when you
     * need the `mplTransfer` (Metaplex NFT) functionality.
     *
     * @param param - Transaction parameters; same shape as signTransaction
     * @param param.privateKey - Optional Base58-encoded 64-byte Ed25519 keypair; if omitted the transaction is returned unsigned
     * @param param.data - Transaction details (SolSignParam); same fields as signTransaction
     * @returns Base58-encoded serialized transaction string (may be unsigned when privateKey is absent)
     */
    async getSerializedTransaction(param: SignTxParams): Promise<any> {
        try {
            const data: SolSignParam = param.data;
            const rawTransaction = api.createRawTransaction(
                data.payer,
                data.blockHash
            );
            if (
                data.needPriorityFee &&
                data.computeUnitLimit &&
                data.computeUnitPrice
            ) {
                const modifyComputeUnits =
                    ComputeBudgetProgram.setComputeUnitLimit({
                        units: data.computeUnitLimit, // default: 200000 =0.2 * 10^6
                    });

                const addPriorityFee = ComputeBudgetProgram.setComputeUnitPrice(
                    {
                        microLamports: data.computeUnitPrice, // 1 = 1*10-6 lamport default: 0
                    }
                );
                rawTransaction.add(modifyComputeUnits).add(addPriorityFee);
            }

            const fromValidation = await this.validAddress({
                address: data.from,
            });
            const toValidation = await this.validAddress({ address: data.to });

            if (data.type === 'transfer') {
                if (!fromValidation.isValid || !toValidation.isValid) {
                    return Promise.reject(ValidAddressError);
                }
                if (data.amount == null) {
                    return Promise.reject(SignTxError);
                }

                if (data.version === 0) {
                    return api.getSerializedTransferVersionedTransaction(
                        param.data,
                        param.privateKey
                    );
                }
                await api.appendTransferInstruction(
                    rawTransaction,
                    data.from,
                    data.to,
                    data.amount
                );
            } else if (data.type === 'tokenTransfer') {
                if (!fromValidation.isValid || !toValidation.isValid) {
                    return Promise.reject(ValidAddressError);
                }
                if (
                    data.amount == null ||
                    data.mint == null ||
                    data.createAssociatedAddress == null
                ) {
                    return Promise.reject(SignTxError);
                }

                if (data.version === 0) {
                    return api.getSerializedTokenTransferVersionedTransaction(
                        param.data,
                        param.privateKey
                    );
                }
                await api.appendTokenTransferInstruction(
                    rawTransaction,
                    data.from,
                    data.to,
                    data.mint,
                    data.amount,
                    data.createAssociatedAddress,
                    data.token2022,
                    data.decimal
                );
            } else if (data.type === 'mplTransfer') {
                if (!fromValidation.isValid || !toValidation.isValid) {
                    return Promise.reject(ValidAddressError);
                }
                if (data.mint == null) {
                    return Promise.reject(SignTxError);
                }

                const tokenStandard: TokenStandard =
                    data.tokenStandard ?? TokenStandard.ProgrammableNonFungible;
                if (data.needPriorityFee) {
                    return await api.getSerializedMplTransaction(
                        data.payer,
                        data.from,
                        data.to,
                        data.mint,
                        data.blockHash,
                        param.privateKey,
                        tokenStandard,
                        data.computeUnitLimit,
                        data.computeUnitPrice
                    );
                }
                return await api.getSerializedMplTransaction(
                    data.payer,
                    data.from,
                    data.to,
                    data.mint,
                    data.blockHash,
                    param.privateKey,
                    tokenStandard
                );
            } else {
                return Promise.reject(SignTxError);
            }
            const result = base.toBase58(
                rawTransaction.serialize({
                    requireAllSignatures: false,
                    verifySignatures: false,
                })
            );
            return Promise.resolve(result);
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    async calcTxHash(param: CalcTxHashParamsExtra): Promise<string> {
        try {
            const encodingValue = param.extra?.encoding ?? 'base58';
            if (
                encodingValue !== 'base58' &&
                encodingValue !== 'base64'
            ) {
                return Promise.reject(
                    'invalid encoding, only base58 and base64 are supported'
                );
            }
            const encoding = resolveWireEncoding(encodingValue);
            const signedTxBytes = decodeWireValue(
                param.data as string,
                encoding
            );

            let sigBytes: Uint8Array;
            if (isV1Transaction(signedTxBytes)) {
                const { signatures } = parseV1Transaction(signedTxBytes);
                sigBytes = signatures[0];
                if (sigBytes.every((byte) => byte === 0)) {
                    return Promise.reject(CalcTxHashError);
                }
                return Promise.resolve(base.toBase58(sigBytes));
            } else {
                let transaction;
                try {
                    transaction = web3.Transaction.from(signedTxBytes);
                } catch (e) {
                    transaction =
                        web3.VersionedTransaction.deserialize(signedTxBytes);
                }
                if (transaction.signature == null) {
                    return Promise.reject(CalcTxHashError);
                }
                sigBytes = transaction.signature as Uint8Array;
            }

            const retEncoding = param.extra?.retEncoding ?? 'base58';
            let result: string;
            if (retEncoding === 'base64') {
                result = base.toBase64(sigBytes);
            } else if (retEncoding === 'base58') {
                result = base.toBase58(sigBytes);
            } else {
                return Promise.reject(
                    'invalid retEncoding, only base58 and base64 are supported'
                );
            }
            return Promise.resolve(result);
        } catch (e) {
            return Promise.reject(CalcTxHashError);
        }
    }

    /**
     * Returns a raw (unsigned) serialized transaction suitable for hardware wallet signing flows.
     *
     * @param param - Transaction parameters; same shape as signTransaction
     * @returns Base58-encoded serialized transaction string (hex-encoded when no privateKey is provided)
     */
    async getHardWareRawTransaction(param: SignTxParams): Promise<any> {
        try {
            return await this.signTransaction(param);
        } catch (e) {
            return Promise.reject(GetHardwareRawTransactionError);
        }
    }

    /**
     * Attaches a hardware wallet signature to a raw transaction and returns the fully signed transaction.
     *
     * @param param - Hardware signing parameters
     * @param param.raw - Hex-encoded raw (unsigned) transaction bytes
     * @param param.pubKey - Hex-encoded 32-byte Ed25519 public key of the signer
     * @param param.sig - Hex-encoded 64-byte Ed25519 signature produced by the hardware device
     * @returns Base58-encoded signed transaction string
     */
    async getHardWareSignedTransaction(
        param: HardwareRawTransactionParam
    ): Promise<any> {
        try {
            const signedTx = await api.getHardwareTransaction(
                param.raw,
                param.pubKey!,
                param.sig!
            );
            return signedTx;
        } catch (e) {
            return Promise.reject(GetHardwareSignedTransactionError);
        }
    }

    /**
     * Validates the signature of a signed Solana transaction.
     *
     * @param param - Validation parameters
     * @param param.tx - Base58-encoded signed transaction string
     * @param param.data - Optional flags controlling validation behavior
     * @param param.data.version - Set to true to parse as a versioned (v0) transaction; false for legacy
     * @param param.data.skipCheckSign - Set to true to skip Ed25519 signature verification
     * @returns JSON string representation of the deserialized transaction object
     */
    async validSignedTransaction(
        param: ValidSignedTransactionParams
    ): Promise<any> {
        try {
            const version = param.data ? param.data.version : undefined;
            const skipCheckSign = param.data
                ? param.data.skipCheckSign
                : undefined;
            const ret = api.validSignedTransaction(
                param.tx,
                version || false,
                skipCheckSign || false
            );
            return Promise.resolve(jsonStringifyUniform(ret));
        } catch (e) {
            return Promise.reject(validSignedTransactionError);
        }
    }
}
