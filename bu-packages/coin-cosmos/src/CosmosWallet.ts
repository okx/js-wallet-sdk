import {
    BaseWallet,
    buildCommonSignMsg,
    CalcTxHashError,
    CalcTxHashParams,
    GetAddressParams,
    GetDerivedPathParam,
    GetMpcRawTransactionError,
    GetMpcTransactionError,
    InvalidPrivateKeyError,
    jsonStringifyUniform,
    MpcMessageParam,
    MpcRawTransactionParam,
    MpcTransactionParam,
    NewAddressData,
    NewAddressError,
    NewAddressParams,
    SignCommonMsgParams,
    SignMsgError,
    SignTxError,
    SignTxParams,
    SignType,
    ValidAddressData,
    ValidAddressError,
    ValidAddressParams,
    ValidPrivateKeyData,
    ValidPrivateKeyParams,
    validSignedTransactionError,
    ValidSignedTransactionParams,
} from '@okxweb3/coin-base';
import { base } from '@okxweb3/coin-base';
import {
    addressFromPublic,
    AminoConverters,
    amount2Coin,
    amount2Coins,
    amount2StdFee,
    OsmosisRegistry,
    OsmosisAminoConverters,
    KavaRegistry,
    KavaAminoConverters,
    CosmWasmRegistry,
    CosmWasmAminoConverter,
    GeneratedType,
    getMPCSignedMessage,
    getMPCTransaction,
    getNewAddress,
    Height,
    private2Public,
    sendIBCToken,
    validateAddressRelaxed,
    sendToken,
    SignWithSignDoc,
    SignWithSignDocForINJ,
    SignWithSignDocForINJWithTx,
    SignWithSignDocWithTx,
    signWithStdSignDoc,
    signWithStdSignDocForINJ,
    signWithStdSignDocForINJWithTx,
    signWithStdSignDocWithTx,
    validateAddress,
    validSignedTransaction,
} from './';

export interface CosmosTransferParam {
    fromAddress: string;
    toAddress: string;
    demon: string;
    amount: number;
}

export interface CosmosIbcTransferParam extends CosmosTransferParam {
    sourcePort: string;
    sourceChannel: string;
    ibcTimeoutHeight?: Height;
    ibcTimeoutTimestamp?: number;
}

export type CosmosSignParam = {
    type: 'transfer' | 'ibcTransfer';
    chainId: string;
    sequence: number;
    accountNumber: number;
    feeDemon: string;
    feeAmount: number;
    gasLimit: number;
    memo: string;
    timeoutHeight?: number;
    data: any;
    publicKey?: string;
};

export interface SignMessageData {
    type: 'amino' | 'signDoc';
    data: string;
    prefix?: string;
    withTx?: boolean;
}

export abstract class CosmosWallet extends BaseWallet {
    abstract supportEthSign(): boolean;
    abstract getPrefix(): string;
    abstract getSlip44CoinType(): number;
    abstract getAminoConverters(): AminoConverters | undefined;
    abstract getExtraTypes():
        | ReadonlyArray<[string, GeneratedType]>
        | undefined;
    abstract pubKeyUrl(): string | undefined;

    /**
     * Derives the BIP44 HD path for this Cosmos-compatible chain.
     *
     * @param param - Derivation parameters
     * @param param.index - Account index (0-based); required
     * @returns BIP44 path string, e.g. "m/44'/118'/0'/0/0"
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return `m/44'/${this.getSlip44CoinType()}'/0'/0/${param.index}`;
    }

    /**
     * Derives a bech32 address and compressed public key from a hex-encoded private key.
     *
     * @param param - Address derivation parameters
     * @param param.privateKey - Hex-encoded secp256k1 private key (32 bytes, no 0x prefix required)
     * @param param.hrp - Optional bech32 human-readable prefix override (e.g. `'cosmos'`, `'osmo'`); defaults to chain-specific prefix
     * @returns Object with shape `{ address: string, publicKey: string }` where `address` is the bech32 address and `publicKey` is the hex-encoded compressed public key
     */
    async getNewAddress(param: NewAddressParams): Promise<any> {
        let ok = await this.checkPrivateKey(param.privateKey);
        if (!ok) {
            throw new Error('invalid key');
        }
        try {
            const prefix = param.hrp || this.getPrefix();
            let priv = param.privateKey;
            const privateKey = base.fromHex(priv.toLowerCase());
            const ethSign = this.supportEthSign();
            const publicKey = private2Public(privateKey, !ethSign);
            const address = getNewAddress(privateKey, prefix, ethSign);
            const data: NewAddressData = {
                address: address,
                publicKey: base.toHex(publicKey),
            };
            return Promise.resolve(data);
        } catch (e) {
            return Promise.reject(NewAddressError);
        }
    }
    async checkPrivateKey(privateKeyHex: string) {
        if (!base.validateHexString(privateKeyHex)) {
            return Promise.resolve(false);
        }
        const privateKey = base.fromHex(privateKeyHex.toLowerCase());
        return (
            privateKey.length == 32 && !privateKey.every((byte) => byte === 0)
        );
    }

    /**
     * Validates a hex-encoded secp256k1 private key for this chain.
     *
     * @param param - Validation parameters
     * @param param.privateKey - Hex-encoded private key string to validate
     * @returns Object with shape `{ isValid: boolean, privateKey: string }` indicating whether the key is valid
     */
    async validPrivateKey(param: ValidPrivateKeyParams): Promise<any> {
        let isValid = await this.checkPrivateKey(param.privateKey);
        const data: ValidPrivateKeyData = {
            isValid: isValid,
            privateKey: param.privateKey,
        };
        return Promise.resolve(data);
    }

    /**
     * Validates a bech32 address against the chain-specific prefix.
     *
     * @param param - Validation parameters
     * @param param.address - Bech32 address string to validate
     * @param param.hrp - Optional bech32 human-readable prefix override; defaults to chain-specific prefix
     * @returns Object with shape `{ isValid: boolean, address: string }` indicating whether the address is valid
     */
    async validAddress(param: ValidAddressParams): Promise<any> {
        const prefix = param.hrp || this.getPrefix();
        return {
            isValid: validateAddress(param.address, prefix),
            address: param.address,
        };
    }

    /**
     * Signs a Cosmos transfer or IBC transfer transaction and returns a base64-encoded signed TxRaw.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded secp256k1 private key (32 bytes, no 0x prefix required)
     * @param param.data - CosmosSignParam containing transaction details
     * @param param.data.type - Transaction type: `'transfer'` for MsgSend, `'ibcTransfer'` for MsgTransfer
     * @param param.data.chainId - Chain identifier, e.g. `'cosmoshub-4'`, `'osmosis-1'`
     * @param param.data.sequence - Per-account nonce; must match the on-chain sequence number
     * @param param.data.accountNumber - Permanent account ID assigned at first funding
     * @param param.data.feeDemon - Fee token denomination, e.g. `'uatom'` (micro-ATOM)
     * @param param.data.feeAmount - Fee amount in feeDemon units (integer, e.g. `5000` uatom)
     * @param param.data.gasLimit - Gas limit for the transaction, e.g. `200000`
     * @param param.data.memo - Optional transaction memo string
     * @param param.data.data - Type-specific sub-params: `CosmosTransferParam` or `CosmosIbcTransferParam`
     * @param param.data.data.fromAddress - Sender bech32 address
     * @param param.data.data.toAddress - Recipient bech32 address (relaxed validation; accepts any Cosmos chain prefix for IBC)
     * @param param.data.data.demon - Transfer token denomination (note: field is `demon`, not `denom`)
     * @param param.data.data.amount - Transfer amount in demon units (integer)
     * @returns Base64-encoded signed TxRaw string ready for broadcast
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        try {
            const ethSign = this.supportEthSign();
            const pubKeyUrl = this.pubKeyUrl();
            const privateKey = (param.privateKey &&
                base.fromHex(param.privateKey)) as Buffer;
            const common = param.data as CosmosSignParam;

            if (common.type === 'transfer') {
                const transfer = common.data as CosmosTransferParam;

                if (!validateAddressRelaxed(transfer.toAddress)) {
                    return Promise.reject(ValidAddressError);
                }

                const amount = amount2Coins(transfer.demon, transfer.amount);
                const fee = amount2StdFee(
                    common.feeDemon,
                    common.feeAmount,
                    common.gasLimit
                );
                const result = await sendToken(
                    privateKey,
                    common.chainId,
                    common.sequence,
                    common.accountNumber,
                    transfer.fromAddress,
                    transfer.toAddress,
                    amount,
                    fee,
                    common.timeoutHeight,
                    common.memo,
                    ethSign,
                    common.publicKey,
                    pubKeyUrl
                );
                return Promise.resolve(result);
            } else if (common.type === 'ibcTransfer') {
                const transfer = common.data as CosmosIbcTransferParam;

                if (!validateAddressRelaxed(transfer.toAddress)) {
                    return Promise.reject(ValidAddressError);
                }

                const amount = amount2Coin(transfer.demon, transfer.amount);
                const fee = amount2StdFee(
                    common.feeDemon,
                    common.feeAmount,
                    common.gasLimit
                );
                const result = await sendIBCToken(
                    privateKey,
                    common.chainId,
                    common.sequence,
                    common.accountNumber,
                    transfer.fromAddress,
                    transfer.toAddress,
                    amount,
                    transfer.sourcePort,
                    transfer.sourceChannel,
                    fee,
                    common.timeoutHeight,
                    transfer.ibcTimeoutHeight,
                    transfer.ibcTimeoutTimestamp,
                    common.memo,
                    ethSign,
                    common.publicKey,
                    pubKeyUrl
                );
                return Promise.resolve(result);
            }

            return Promise.reject(SignTxError);
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    /**
     * Signs an arbitrary message payload using secp256k1 for Cosmos-compatible wallets.
     *
     * @param params - Signing parameters
     * @param params.privateKey - Hex-encoded secp256k1 private key (32 bytes, no 0x prefix required)
     * @param params.message - Arbitrary JSON-serializable message object to sign
     * @param params.hrp - Optional bech32 prefix override (defaults to chain-specific prefix, e.g. `'cosmos'`, `'sei'`)
     * @param params.signType - Signature algorithm; always forced to `SignType.Secp256k1` for Cosmos
     * @returns Hex-encoded signature string
     */
    async signCommonMsg(params: SignCommonMsgParams): Promise<any> {
        let hrp = params.hrp ? params.hrp : this.getPrefix();
        return super.signCommonMsg({
            privateKey: params.privateKey,
            message: params.message,
            hrp: hrp,
            signType: SignType.Secp256k1,
        });
    }

    /**
     * Validates the private key then signs a Cosmos amino or signDoc message.
     * If `param.data.withTx` is `true`, returns an assembled TxRaw string; otherwise returns a raw signature.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded secp256k1 private key (32 bytes, no 0x prefix required)
     * @param param.data - SignMessageData describing the message to sign
     * @param param.data.type - Encoding of the message: `'amino'` (canonical Amino JSON / SIGN_MODE_LEGACY_AMINO_JSON) or `'signDoc'` (protobuf SignDoc / SIGN_MODE_DIRECT)
     * @param param.data.data - For `'amino'`: stringified StdSignDoc JSON. For `'signDoc'`: stringified JSON with `{chainId, accountNumber, body, authInfo}` fields
     * @param param.data.prefix - Optional bech32 prefix override used when `withTx` is `true` for amino path
     * @param param.data.withTx - If `true`, returns the fully assembled TxRaw (base64 string in a JSON wrapper). If `false` or absent, returns the raw base64 signature
     * @returns Raw base64 signature string, or a JSON-serialized TxRaw when `withTx` is `true`
     */
    async signMessage(param: SignTxParams): Promise<string> {
        if (!param.privateKey) {
            return Promise.reject(`${InvalidPrivateKeyError}: cannot be empty`);
        }
        const { isValid } = await this.validPrivateKey({
            privateKey: param.privateKey,
        });
        if (!isValid) {
            return Promise.reject(
                `${InvalidPrivateKeyError}: not valid private key`
            );
        }
        return this.signMessage0(param);
    }

    /**
     * Internal signing dispatcher for standard Cosmos chains (non-INJ). Routes to amino or signDoc path.
     * Called by `signMessage` after key validation; also called by `getMPCRawMessage`.
     *
     * @param param - Signing parameters (same shape as `signMessage`)
     * @param param.privateKey - Hex-encoded secp256k1 private key (32 bytes)
     * @param param.data - SignMessageData; if `withTx` is `true`, delegates to `signMessageWithTx`
     * @returns Base64-encoded signature string, or TxRaw JSON string when `withTx` is `true`
     */
    async signMessage0(param: SignTxParams): Promise<string> {
        try {
            const ethSign = this.supportEthSign();
            let privateKey;
            if (param.privateKey) {
                privateKey = base.fromHex(param.privateKey);
            }
            const message = param.data as SignMessageData;
            if (message.withTx) {
                return await this.signMessageWithTx(param);
            }
            if (message.type == 'amino') {
                const result = await signWithStdSignDoc(
                    privateKey as Buffer,
                    message.data,
                    ethSign
                );
                return Promise.resolve(result);
            } else {
                const result = await SignWithSignDoc(
                    privateKey as Buffer,
                    message.data,
                    ethSign
                );
                return Promise.resolve(result);
            }
        } catch (e) {
            return Promise.reject(SignMsgError);
        }
    }

    /**
     * Signs a Cosmos amino or signDoc message and returns a fully assembled TxRaw (base64 in a JSON wrapper).
     * Used when the caller needs both the signature and the complete signed transaction.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded secp256k1 private key (32 bytes)
     * @param param.data - SignMessageData with `withTx` implicitly `true`
     * @param param.data.type - `'amino'` or `'signDoc'`
     * @param param.data.data - Stringified StdSignDoc (amino) or stringified SignDoc JSON (signDoc)
     * @param param.data.prefix - Optional bech32 prefix override for the amino path (falls back to `getPrefix()`)
     * @returns JSON string `{ tx: string, signature: string }` where `tx` is a base64-encoded signed TxRaw
     */
    async signMessageWithTx(param: SignTxParams): Promise<any> {
        try {
            const ethSign = this.supportEthSign();
            let privateKey;
            if (param.privateKey) {
                privateKey = base.fromHex(param.privateKey);
            }
            const message = param.data as SignMessageData;
            if (message.type == 'amino') {
                const prefix = message.prefix || this.getPrefix();
                const result = await signWithStdSignDocWithTx(
                    privateKey as Buffer,
                    message.data,
                    ethSign,
                    prefix,
                    this
                );
                return Promise.resolve(result);
            } else {
                const result = await SignWithSignDocWithTx(
                    privateKey as Buffer,
                    message.data,
                    ethSign
                );
                return Promise.resolve(result);
            }
        } catch (e) {
            return Promise.reject(SignMsgError);
        }
    }

    getAddressByPublicKey(param: GetAddressParams): Promise<string> {
        const prefix = param.hrp || this.getPrefix();
        return Promise.resolve(
            addressFromPublic(param.publicKey, prefix, this.supportEthSign())
        );
    }

    /**
     * Builds an unsigned MPC raw transaction containing the serialized signing document and its hash.
     *
     * @param param - MPC raw transaction parameters (same shape as `SignTxParams`)
     * @param param.privateKey - Hex-encoded secp256k1 private key (32 bytes)
     * @param param.data - CosmosSignParam describing the transfer or IBC transfer
     * @returns Object with shape `{ raw: string, hash: string }` where `raw` is the serialized signing doc and `hash` is its digest for MPC signing
     */
    async getMPCRawTransaction(param: MpcRawTransactionParam): Promise<any> {
        try {
            const mpcRaw = await this.signTransaction(param as SignTxParams);
            return Promise.resolve({
                raw: mpcRaw.doc,
                hash: mpcRaw.hash,
            });
        } catch (e) {
            return Promise.reject(GetMpcRawTransactionError);
        }
    }

    async getMPCTransaction(param: MpcTransactionParam): Promise<string> {
        try {
            const ethSign = this.supportEthSign();
            const signedTx = getMPCTransaction(
                param.raw,
                param.sigs as string,
                param.publicKey!,
                ethSign
            );
            return Promise.resolve(signedTx);
        } catch (e) {
            return Promise.reject(GetMpcTransactionError);
        }
    }

    /**
     * Builds the raw message hash for MPC message signing without assembling a full transaction.
     *
     * @param param - MPC raw transaction parameters (same shape as `SignTxParams`)
     * @param param.privateKey - Hex-encoded secp256k1 private key (32 bytes)
     * @param param.data - SignMessageData describing the amino or signDoc message to hash
     * @returns Object with shape `{ hash: string }` where `hash` is the base64-encoded message hash for MPC signing
     */
    async getMPCRawMessage(param: MpcRawTransactionParam): Promise<any> {
        try {
            const msgHash = await this.signMessage0(param as SignTxParams);
            return Promise.resolve({ hash: msgHash });
        } catch (e) {
            return Promise.reject(GetMpcRawTransactionError);
        }
    }

    /**
     * Assembles a fully signed Cosmos message from an MPC signature and returns it as a base64-encoded string.
     *
     * @param param - MPC message parameters
     * @param param.hash - The original message hash that was signed by MPC
     * @param param.sigs - MPC-generated signature (hex or base64 encoded)
     * @param param.publicKey - Hex-encoded compressed public key corresponding to the signing key
     * @returns Base64-encoded signed message string ready for broadcast
     */
    async getMPCSignedMessage(param: MpcMessageParam): Promise<any> {
        try {
            const ethSign = this.supportEthSign();
            return Promise.resolve(
                getMPCSignedMessage(
                    param.hash,
                    param.sigs as string,
                    param.publicKey!,
                    ethSign
                )
            );
        } catch (e) {
            return Promise.reject(GetMpcTransactionError);
        }
    }

    async calcTxHash(param: CalcTxHashParams): Promise<string> {
        try {
            const signedTx = base.fromBase64(param.data as string);
            const txHash = base.toHex(base.sha256(signedTx)).toUpperCase();
            return Promise.resolve(txHash);
        } catch (e) {
            return Promise.reject(CalcTxHashError);
        }
    }

    /**
     * Validates a signed Cosmos transaction by verifying its structure, chain ID, account number, and optionally the signature.
     *
     * @param param - Validation parameters
     * @param param.tx - Base64-encoded signed TxRaw string to validate
     * @param param.data - Supplementary validation data
     * @param param.data.chainId - Expected chain ID to verify against (e.g. `'cosmoshub-4'`)
     * @param param.data.accountNumber - Expected account number to verify against
     * @param param.data.skipCheckSign - If `true`, skips cryptographic signature verification; defaults to `false`
     * @returns JSON string representing the validation result object
     */
    async validSignedTransaction(
        param: ValidSignedTransactionParams
    ): Promise<any> {
        try {
            const skipCheckSign = param.data
                ? param.data.skipCheckSign
                : undefined;
            const ret = validSignedTransaction(
                param.tx,
                param.data.chainId,
                param.data.accountNumber,
                this.supportEthSign(),
                skipCheckSign || false
            );
            return Promise.resolve(jsonStringifyUniform(ret));
        } catch (e) {
            return Promise.reject(validSignedTransactionError);
        }
    }
}

export class CommonCosmosWallet extends CosmosWallet {
    getPrefix(): string {
        throw new Error('common.ts wallet must input prefix in param');
    }

    supportEthSign(): boolean {
        return false;
    }

    getAminoConverters(): AminoConverters | undefined {
        return {
            ...OsmosisAminoConverters,
            ...CosmWasmAminoConverter,
        };
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return [...OsmosisRegistry, ...CosmWasmRegistry];
    }

    getSlip44CoinType(): number {
        return 118;
    }

    pubKeyUrl(): string | undefined {
        return undefined;
    }
}

export class AtomWallet extends CosmosWallet {
    getPrefix(): string {
        return 'cosmos';
    }

    supportEthSign(): boolean {
        return false;
    }

    getAminoConverters(): AminoConverters | undefined {
        return undefined;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return undefined;
    }

    getSlip44CoinType(): number {
        return 118;
    }

    pubKeyUrl(): string | undefined {
        return undefined;
    }
}

export class OsmoWallet extends CosmosWallet {
    getPrefix(): string {
        return 'osmo';
    }

    supportEthSign(): boolean {
        return false;
    }

    getAminoConverters(): AminoConverters | undefined {
        return OsmosisAminoConverters;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return OsmosisRegistry;
    }

    getSlip44CoinType(): number {
        return 118;
    }

    pubKeyUrl(): string | undefined {
        return undefined;
    }
}

export class EvmosWallet extends CosmosWallet {
    getPrefix(): string {
        return 'evmos';
    }

    // evmos use ethermint
    supportEthSign(): boolean {
        return true;
    }

    getAminoConverters(): AminoConverters | undefined {
        return undefined;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return undefined;
    }

    getSlip44CoinType(): number {
        return 60;
    }

    pubKeyUrl(): string | undefined {
        return undefined;
    }
}

export class AxelarWallet extends CosmosWallet {
    getPrefix(): string {
        return 'axelar';
    }

    supportEthSign(): boolean {
        return false;
    }

    getAminoConverters(): AminoConverters | undefined {
        return undefined;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return undefined;
    }

    getSlip44CoinType(): number {
        return 118;
    }

    pubKeyUrl(): string | undefined {
        return undefined;
    }
}

export class CronosWallet extends CosmosWallet {
    getPrefix(): string {
        return 'cro';
    }

    supportEthSign(): boolean {
        return false;
    }

    getAminoConverters(): AminoConverters | undefined {
        return undefined;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return undefined;
    }

    getSlip44CoinType(): number {
        return 394;
    }

    pubKeyUrl(): string | undefined {
        return undefined;
    }
}

export class IrisWallet extends CosmosWallet {
    getPrefix(): string {
        return 'iaa';
    }

    supportEthSign(): boolean {
        return false;
    }

    getAminoConverters(): AminoConverters | undefined {
        return undefined;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return undefined;
    }

    getSlip44CoinType(): number {
        return 118;
    }

    pubKeyUrl(): string | undefined {
        return undefined;
    }
}

export class JunoWallet extends CosmosWallet {
    getPrefix(): string {
        return 'juno';
    }

    supportEthSign(): boolean {
        return false;
    }

    getAminoConverters(): AminoConverters | undefined {
        return undefined;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return undefined;
    }

    getSlip44CoinType(): number {
        return 118;
    }

    pubKeyUrl(): string | undefined {
        return undefined;
    }
}

export class KavaWallet extends CosmosWallet {
    getPrefix(): string {
        return 'kava';
    }

    supportEthSign(): boolean {
        return false;
    }

    getAminoConverters(): AminoConverters | undefined {
        return KavaAminoConverters;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return KavaRegistry;
    }

    getSlip44CoinType(): number {
        return 459;
    }

    pubKeyUrl(): string | undefined {
        return undefined;
    }
}

export class KujiraWallet extends CosmosWallet {
    getPrefix(): string {
        return 'kujira';
    }

    supportEthSign(): boolean {
        return false;
    }

    getAminoConverters(): AminoConverters | undefined {
        return undefined;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return undefined;
    }

    getSlip44CoinType(): number {
        return 118;
    }

    pubKeyUrl(): string | undefined {
        return undefined;
    }
}

export class SecretWallet extends CosmosWallet {
    getPrefix(): string {
        return 'secret';
    }

    supportEthSign(): boolean {
        return false;
    }

    getAminoConverters(): AminoConverters | undefined {
        return undefined;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return undefined;
    }

    getSlip44CoinType(): number {
        return 529;
    }

    pubKeyUrl(): string | undefined {
        return undefined;
    }
}

export class StargazeWallet extends CosmosWallet {
    getPrefix(): string {
        return 'stars';
    }

    supportEthSign(): boolean {
        return false;
    }

    getAminoConverters(): AminoConverters | undefined {
        return undefined;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return undefined;
    }

    getSlip44CoinType(): number {
        return 118;
    }

    pubKeyUrl(): string | undefined {
        return undefined;
    }
}

export class TerraWallet extends CosmosWallet {
    getPrefix(): string {
        return 'terra';
    }

    supportEthSign(): boolean {
        return false;
    }

    getAminoConverters(): AminoConverters | undefined {
        return undefined;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return undefined;
    }

    getSlip44CoinType(): number {
        return 330;
    }

    pubKeyUrl(): string | undefined {
        return undefined;
    }
}

export class SeiWallet extends CosmosWallet {
    getPrefix(): string {
        return 'sei';
    }

    supportEthSign(): boolean {
        return false;
    }

    getAminoConverters(): AminoConverters | undefined {
        return CosmWasmAminoConverter;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return CosmWasmRegistry;
    }

    getSlip44CoinType(): number {
        return 118;
    }

    pubKeyUrl(): string | undefined {
        return undefined;
    }
}

export class DydxWallet extends CosmosWallet {
    getPrefix(): string {
        return 'dydx';
    }

    supportEthSign(): boolean {
        return false;
    }

    getAminoConverters(): AminoConverters | undefined {
        return undefined;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return undefined;
    }

    getSlip44CoinType(): number {
        return 118;
    }

    pubKeyUrl(): string | undefined {
        return undefined;
    }
}

export class InjectiveWallet extends CosmosWallet {
    getPrefix(): string {
        return 'inj';
    }

    supportEthSign(): boolean {
        return true;
    }

    getAminoConverters(): AminoConverters | undefined {
        return undefined;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return undefined;
    }

    getSlip44CoinType(): number {
        return 60;
    }

    pubKeyUrl(): string | undefined {
        return '/injective.crypto.v1beta1.ethsecp256k1.PubKey';
    }

    /**
     * Injective-specific signing dispatcher. Uses EIP-712 compatible hashing required by Injective's ethsecp256k1 authenticator.
     * Routes to `signWithStdSignDocForINJ` (amino) or `SignWithSignDocForINJ` (signDoc).
     * Never call the standard `signWithStdSignDoc` for INJ — it produces an incorrect signature.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded secp256k1 private key (32 bytes)
     * @param param.data - SignMessageData; if `withTx` is `true`, delegates to Injective's `signMessageWithTx`
     * @returns Base64-encoded signature string, or TxRaw JSON string when `withTx` is `true`
     */
    async signMessage0(param: SignTxParams): Promise<string> {
        try {
            const ethSign = this.supportEthSign();
            let privateKey;
            if (param.privateKey) {
                privateKey = base.fromHex(param.privateKey);
            }
            const message = param.data as SignMessageData;
            if (message.withTx) {
                return await this.signMessageWithTx(param);
            }
            if (message.type == 'amino') {
                const result = await signWithStdSignDocForINJ(
                    privateKey as Buffer,
                    message.data,
                    ethSign
                );
                return Promise.resolve(result);
            } else {
                const result = await SignWithSignDocForINJ(
                    privateKey as Buffer,
                    message.data,
                    ethSign
                );
                return Promise.resolve(result);
            }
        } catch (e) {
            return Promise.reject(SignMsgError);
        }
    }

    /**
     * Injective-specific method that signs a message and returns a fully assembled TxRaw.
     * Uses `signWithStdSignDocForINJWithTx` (amino) or `SignWithSignDocForINJWithTx` (signDoc).
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded secp256k1 private key (32 bytes)
     * @param param.data - SignMessageData with `withTx` implicitly `true`
     * @param param.data.type - `'amino'` or `'signDoc'`
     * @param param.data.data - Stringified StdSignDoc (amino) or stringified SignDoc JSON (signDoc)
     * @returns JSON string `{ tx: string, signature: string }` where `tx` is a base64-encoded signed TxRaw
     */
    async signMessageWithTx(param: SignTxParams): Promise<any> {
        try {
            const ethSign = this.supportEthSign();
            let privateKey;
            if (param.privateKey) {
                privateKey = base.fromHex(param.privateKey);
            }
            const message = param.data as SignMessageData;
            if (message.type == 'amino') {
                const result = await signWithStdSignDocForINJWithTx(
                    privateKey as Buffer,
                    message.data,
                    ethSign,
                    this
                );
                return Promise.resolve(result);
            } else {
                const result = await SignWithSignDocForINJWithTx(
                    privateKey as Buffer,
                    message.data,
                    ethSign
                );
                return Promise.resolve(result);
            }
        } catch (e) {
            return Promise.reject(SignMsgError);
        }
    }
}

export class InitiaWallet extends CosmosWallet {
    getPrefix(): string {
        return 'init';
    }

    // evmos use ethermint
    supportEthSign(): boolean {
        return true;
    }

    getAminoConverters(): AminoConverters | undefined {
        return undefined;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return undefined;
    }

    getSlip44CoinType(): number {
        return 60;
    }

    pubKeyUrl(): string | undefined {
        return '/initia.crypto.v1beta1.ethsecp256k1.PubKey';
    }
}

export class CelestiaWallet extends CosmosWallet {
    getPrefix(): string {
        return 'celestia';
    }

    supportEthSign(): boolean {
        return false;
    }

    getAminoConverters(): AminoConverters | undefined {
        return undefined;
    }

    getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined {
        return undefined;
    }

    getSlip44CoinType(): number {
        return 118;
    }

    pubKeyUrl(): string | undefined {
        return undefined;
    }
}
