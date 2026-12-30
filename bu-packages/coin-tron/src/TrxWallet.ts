import {
    CalcTxHashParams,
    GetDerivedPathParam,
    NewAddressData,
    NewAddressParams,
    SignTxParams,
    TypedMessage,
    ValidAddressParams,
    VerifyMessageParams,
    GetAddressParams,
    MpcRawTransactionParam,
    MpcTransactionParam,
    HardwareRawTransactionParam,
    ValidSignedTransactionParams,
    MpcMessageParam,
    BaseWallet,
    CalcTxHashError,
    NewAddressError,
    SignMsgError,
    SignTxError,
    GetMpcTransactionError,
    GetMpcRawTransactionError,
    GetHardwareRawTransactionError,
    GetHardwareSignedTransactionError,
    GetHardWareMessageHashError,
    validSignedTransactionError,
    jsonStringifyUniform,
    ValidPrivateKeyData,
    ValidPrivateKeyParams,
    SignCommonMsgParams,
    buildCommonSignMsg,
    SignType,
    ValidAddressError,
    InvalidPrivateKeyError,
} from '@okxweb3/coin-base';
import { base } from '@okxweb3/coin-base';
import * as tron from './index';

export type TrxSignParam = {
    type: 'transfer' | 'assetTransfer' | 'tokenTransfer';
    data:
        | tron.TransferTransactionParams
        | tron.AssetTransferTransactionParams
        | tron.TokenTransferTransactionParams;
};

function checkPrivateKey(privateKey: string): boolean {
    if (!base.validateHexString(privateKey)) {
        return false;
    }
    const keyBytes = base.fromHex(privateKey.toLowerCase());
    return keyBytes.length == 32 && !keyBytes.every((byte) => byte === 0);
}

export class TrxWallet extends BaseWallet {
    /**
     * Returns the BIP44 HD derivation path for Tron (coin type 195).
     *
     * @param param - Derivation parameters
     * @param param.index - Account index (0-based); required
     * @returns BIP44 path string, e.g. "m/44'/195'/0'/0/0"
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return `m/44'/195'/0'/0/${param.index}`;
    }

    static toHexAddress(address: string): string {
        return tron.toHexAddress(address);
    }

    static toBase58Address(hexAddress: string): string {
        const data = base.fromHex(hexAddress);
        return base.toBase58Check(data);
    }

    /**
     * Derives the Tron address and public key from a secp256k1 private key.
     *
     * @param param - Address generation parameters
     * @param param.privateKey - 32-byte hex-encoded secp256k1 private key (with or without 0x/0X prefix)
     * @returns Object with shape `{address: string, publicKey: string}` where address is Base58Check
     *   (starts with 'T') and publicKey is the uncompressed 65-byte public key as a hex string
     */
    async getNewAddress(param: NewAddressParams): Promise<any> {
        try {
            if (!checkPrivateKey(param.privateKey)) {
                return Promise.reject(NewAddressError);
            }
            let pri = param.privateKey;
            if (param.privateKey.startsWith('0x')) {
                pri = base.stripHexPrefix(param.privateKey);
            }
            if (param.privateKey.startsWith('0X')) {
                pri = param.privateKey.substring(2);
            }
            // const privateKey = base.stripHexPrefix(param.privateKey);
            const privateKey = pri;
            const publicKey = tron.getPubKeyFromPriKey(
                base.fromHex(privateKey)
            );
            let address = tron.addressFromPrivate(privateKey);
            let data: NewAddressData = {
                address: address,
                publicKey: base.toHex(publicKey),
            };
            return Promise.resolve(data);
        } catch (e) {
            return Promise.reject(NewAddressError);
        }
    }

    /**
     * Validates a Tron secp256k1 private key.
     *
     * @param param - Validation parameters
     * @param param.privateKey - Hex-encoded private key to validate
     * @returns Object with shape `{isValid: boolean, privateKey: string}`
     */
    async validPrivateKey(param: ValidPrivateKeyParams): Promise<any> {
        let isValid = checkPrivateKey(param.privateKey);
        const data: ValidPrivateKeyData = {
            isValid: isValid,
            privateKey: param.privateKey,
        };
        return Promise.resolve(data);
    }

    /**
     * Validates whether a string is a valid Tron address (Base58Check or hex format).
     *
     * @param param - Validation parameters
     * @param param.address - Address string to validate (Base58Check starting with 'T', or 21-byte hex with prefix 41)
     * @returns Object with shape `{isValid: boolean, address: string}`
     */
    async validAddress(param: ValidAddressParams): Promise<any> {
        let address = param.address;
        let isValid = false;
        try {
            isValid = tron.validateAddress(address);
        } catch (e) {}
        return Promise.resolve({
            isValid: isValid,
            address: address,
        });
    }

    /**
     * Signs a Tron transaction (TRX transfer, TRC-10 asset transfer, or TRC-20 token transfer)
     * by computing SHA-256 of the protobuf-serialized raw_data and applying secp256k1 ECDSA.
     *
     * @param param - Signing parameters
     * @param param.privateKey - 32-byte hex-encoded secp256k1 private key (no 0x prefix required, but accepted)
     * @param param.data - Transaction descriptor; see TrxSignParam for the full shape
     * @param param.data.type - Transaction type: 'transfer' | 'assetTransfer' | 'tokenTransfer'
     * @param param.data.data.toAddress - Recipient Base58Check address starting with 'T'
     * @param param.data.data.fromAddress - Sender Base58Check address starting with 'T' (owner)
     * @param param.data.data.amount - Transfer amount in sun (integer string; 1 TRX = 1,000,000 sun)
     * @param param.data.data.refBlockBytes - 2-byte block reference (hex string, replay protection)
     * @param param.data.data.refBlockHash - 8-byte block reference hash (hex string, replay protection)
     * @param param.data.data.expiration - Transaction expiration timestamp in Unix milliseconds
     * @param param.data.data.contractAddress - (tokenTransfer only) Base58Check TRC-20 contract address
     * @param param.data.data.feeLimit - (tokenTransfer only) Max energy fee in sun (e.g. 10000000 = 10 TRX)
     * @param param.data.data.assetName - (assetTransfer only) TRC-10 asset name as hex string
     * @returns Signed transaction as a hex-encoded protobuf string with signature[] populated
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        try {
            let privateKey = param.privateKey;
            let txParams = param.data as TrxSignParam;
            const validation = await this.validAddress({
                address: txParams.data.toAddress,
            });
            if (!validation.isValid) {
                return Promise.reject(ValidAddressError);
            }

            if (txParams.type === 'transfer') {
                const data = txParams.data as tron.TransferTransactionParams;
                const tx = tron.transfer(data, privateKey);
                return Promise.resolve(tx);
            } else if (txParams.type === 'assetTransfer') {
                const data =
                    txParams.data as tron.AssetTransferTransactionParams;
                const tx = tron.assetTransfer(data, privateKey);
                return Promise.resolve(tx);
            } else if (txParams.type === 'tokenTransfer') {
                const data =
                    txParams.data as tron.TokenTransferTransactionParams;
                const tx = tron.tokenTransfer(data, privateKey);
                return Promise.resolve(tx);
            } else {
                return Promise.reject(SignTxError);
            }
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    // async signCommonMsg(params: SignCommonMsgParams): Promise<any> {
    //     return super.signCommonMsg({privateKey:params.privateKey, message:params.message, signType:SignType.Secp256k1})
    // }

    /**
     * Signs a Tron message (hex digest, legacy transaction object, or protobuf raw_data) with secp256k1.
     *
     * @param param - Signing parameters
     * @param param.privateKey - 32-byte hex-encoded secp256k1 private key
     * @param param.data - Message descriptor
     * @param param.data.type - Message format: 'hex' | 'legacy' | 'protobuf' | 'v2'
     * @param param.data.message - The message payload:
     *   - 'hex': hex-encoded 32-byte hash (with or without 0x prefix)
     *   - 'legacy': JSON-stringified transaction object with a 'txID' field
     *   - 'protobuf': JSON-stringified object with a 'raw_data_hex' field
     *   - 'v2': arbitrary UTF-8 string
     * @returns 65-byte secp256k1 signature as a hex string (r:32 + s:32 + v:1)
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
        try {
            const message = base.stripHexPrefix(param.data.message);
            const signedMsg = tron.signMessage(
                param.data.type,
                message,
                param.privateKey,
                true
            );
            return Promise.resolve(signedMsg);
        } catch (e) {}
        return Promise.reject(SignMsgError);
    }

    /**
     * Signs a raw Tron transaction provided as a JSON-stringified protobuf message object.
     * The message must contain a 'raw_data_hex' field with the hex-encoded protobuf raw_data bytes.
     *
     * @param param - Signing parameters
     * @param param.privateKey - 32-byte hex-encoded secp256k1 private key
     * @param param.data - Message descriptor
     * @param param.data.message - JSON-stringified object with 'raw_data_hex' field
     *   (hex-encoded protobuf Transaction.raw bytes) and optionally 'raw_data' for human-readable fields
     * @returns Hex-encoded signed transaction string with the 65-byte signature appended
     */
    static signRawTransaction(param: SignTxParams): Promise<string> {
        try {
            const message = base.stripHexPrefix(param.data.message);
            const signedMsg = tron.signMessage2(message, param.privateKey);
            return Promise.resolve(signedMsg);
        } catch (e) {}
        return Promise.reject(SignMsgError);
    }

    async verifyMessage(param: VerifyMessageParams): Promise<boolean> {
        let signature = param.signature;
        let message = param.data as TypedMessage;
        let address = param.address || '';
        return await this.ecRecover(message, signature).then(
            (recoveredAddress) => {
                return Promise.resolve(
                    !!recoveredAddress &&
                        address.toLowerCase() === recoveredAddress.toLowerCase()
                );
            }
        );
    }

    async ecRecover(message: TypedMessage, signature: string): Promise<string> {
        let address = tron.verifySignature(message.message, signature);
        return Promise.resolve(address || '');
    }

    getAddressByPublicKey(param: GetAddressParams): Promise<string> {
        return Promise.resolve(tron.addressFromPublic(param.publicKey));
    }

    /**
     * Returns the unsigned raw transaction bytes for MPC signing, equivalent to signTransaction without a private key.
     *
     * @param param - MPC raw transaction parameters (same shape as SignTxParams: privateKey may be empty, data contains TrxSignParam)
     * @returns Hex-encoded protobuf Transaction as a string (signature field empty, suitable for MPC hash extraction)
     */
    async getMPCRawTransaction(param: MpcRawTransactionParam): Promise<any> {
        try {
            return await this.signTransaction(param as SignTxParams);
        } catch (e) {
            return Promise.reject(GetMpcRawTransactionError);
        }
    }

    async getMPCTransaction(param: MpcTransactionParam): Promise<string> {
        try {
            const signedTx = tron.getMPCTransaction(
                param.raw,
                param.sigs as string,
                param.publicKey!
            );
            return Promise.resolve(signedTx);
        } catch (e) {
            return Promise.reject(GetMpcTransactionError);
        }
    }

    /**
     * Computes the unsigned message hash for MPC message signing.
     *
     * @param param - MPC raw message parameters
     * @param param.data - Message descriptor
     * @param param.data.type - Message format: 'hex' | 'legacy' | 'protobuf'
     * @param param.data.message - Message payload corresponding to the given type
     * @returns Object with shape `{hash: string}` where hash is the hex-encoded keccak256 or SHA-256 digest
     *   to be signed by the MPC service
     */
    async getMPCRawMessage(param: MpcRawTransactionParam): Promise<any> {
        try {
            const msgHash = tron.getUnsignedMessage(
                param.data.type,
                param.data.message,
                true
            );
            return Promise.resolve({ hash: msgHash });
        } catch (e) {
            return Promise.reject(GetMpcRawTransactionError);
        }
    }

    /**
     * Assembles the final signed message from an MPC signature share.
     *
     * @param param - MPC signed message parameters
     * @param param.hash - Hex-encoded message hash that was signed by the MPC service
     * @param param.sigs - Hex-encoded 64-byte (r+s) MPC signature
     * @param param.publicKey - Hex-encoded uncompressed secp256k1 public key (used to recover v)
     * @param param.type - Message format: 'hex' | 'legacy' | 'protobuf'
     * @param param.message - Original message payload (required for 'legacy' and 'protobuf' types)
     * @returns For 'hex': 65-byte signature hex string (r+s+v); for 'legacy': JSON-stringified transaction
     *   with signature[] populated; for 'protobuf': hex-encoded signed protobuf Transaction
     */
    async getMPCSignedMessage(param: MpcMessageParam): Promise<any> {
        try {
            return Promise.resolve(
                tron.getMPCSignedMessage(
                    param.hash,
                    param.sigs as string,
                    param.publicKey!,
                    param.type! as any,
                    param.message
                )
            );
        } catch (e) {
            return Promise.reject(GetMpcTransactionError);
        }
    }

    async calcTxHash(param: CalcTxHashParams): Promise<string> {
        try {
            if (typeof param.data === 'string') {
                return Promise.resolve(tron.getTxIdBySignedTx(param.data));
            } else {
                const tx = await this.signTransaction(param as SignTxParams);
                return Promise.resolve(tx.hash);
            }
        } catch (e) {
            return Promise.reject(CalcTxHashError);
        }
    }

    /**
     * Returns the unsigned raw transaction bytes for hardware-wallet signing, equivalent to signTransaction without a private key.
     *
     * @param param - Signing parameters (same shape as SignTxParams; privateKey may be empty)
     * @returns Hex-encoded protobuf Transaction string (signature field empty, ready to be displayed on hardware device)
     */
    async getHardWareRawTransaction(param: SignTxParams): Promise<any> {
        try {
            return await this.signTransaction(param);
        } catch (e) {
            return Promise.reject(GetHardwareRawTransactionError);
        }
    }

    /**
     * Assembles a fully signed Tron transaction from a hardware wallet's DER/raw signature.
     *
     * @param param - Hardware signed transaction parameters
     * @param param.raw - Hex-encoded protobuf Transaction.raw bytes (returned by getHardWareRawTransaction)
     * @param param.sig - 65-byte secp256k1 signature hex string provided by the hardware device
     * @returns Hex-encoded signed protobuf Transaction string with signature[] populated, ready to broadcast
     */
    async getHardWareSignedTransaction(
        param: HardwareRawTransactionParam
    ): Promise<any> {
        try {
            const signedTx = tron.getHardwareTransaction(param.raw, param.sig!);
            return Promise.resolve(signedTx);
        } catch (e) {
            return Promise.reject(GetHardwareSignedTransactionError);
        }
    }

    /**
     * Computes the message hash to display and sign on a hardware device.
     *
     * @param param - Signing parameters
     * @param param.data - Message descriptor
     * @param param.data.type - Message format: 'hex' | 'legacy' | 'protobuf'
     * @param param.data.message - Message payload corresponding to the given type (0x prefix stripped automatically)
     * @returns Hex-encoded message hash string to present to the hardware wallet for signing
     */
    async getHardWareMessageHash(param: SignTxParams): Promise<any> {
        try {
            const message = base.stripHexPrefix(param.data.message);
            const signedMsg = tron.getUnsignedMessage(
                param.data.type,
                message,
                true
            );
            return Promise.resolve(signedMsg);
        } catch (e) {}
        return Promise.reject(GetHardWareMessageHashError);
    }

    /**
     * Verifies a signed Tron transaction and optionally checks it against a known public key.
     *
     * @param param - Validation parameters
     * @param param.tx - Hex-encoded signed protobuf Transaction string to verify
     * @param param.data - Optional object containing `publicKey` (hex-encoded secp256k1 public key) for
     *   signature verification; omit to skip public key check
     * @returns JSON-stringified decoded Transaction object if valid; rejects with validSignedTransactionError on failure
     */
    async validSignedTransaction(
        param: ValidSignedTransactionParams
    ): Promise<any> {
        try {
            const publicKey = param.data ? param.data.publicKey : undefined;
            const ret = tron.validSignedTransaction(param.tx, publicKey);
            return Promise.resolve(jsonStringifyUniform(ret));
        } catch (e) {
            return Promise.reject(validSignedTransactionError);
        }
    }
}
