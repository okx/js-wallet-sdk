import {
    assertBufferLength,
    BaseWallet,
    CalcTxHashParams,
    GetAddressParams,
    GetDerivedPathParam,
    GetHardwareRawTransactionError,
    GetHardwareSignedTransactionError,
    GetMpcRawTransactionError,
    GetMpcTransactionError,
    HardwareRawTransactionParam,
    jsonStringifyUniform,
    MpcMessageParam,
    MpcRawTransactionParam,
    MpcTransactionParam,
    NewAddressError,
    NewAddressParams,
    SignTxError,
    SignTxParams,
    TypedMessage,
    ValidAddressError,
    ValidAddressParams,
    ValidPrivateKeyData,
    ValidPrivateKeyParams,
    validSignedTransactionError,
    InvalidPrivateKeyError,
    ValidSignedTransactionParams,
    VerifyMessageParams,
} from '@okxweb3/coin-base';
import { base, BigNumber } from '@okxweb3/coin-base';
import { abi } from '@okxweb3/coin-base';
import * as eth from './index';
import {
    hexToBytes,
    unpadBytes,
    concatBytes,
    rlp as RLP,
} from './lib/sdk/ethereumjs-util';
import type { AuthorizationListItem } from './lib/sdk/ethereumjs-tx/types';
import { bytesToHex, unpadBuffer } from './index';
import { signPQCMessage, verifyPQCMessage } from './pqc';
import type { SignPQCMessageParams, VerifyPQCMessageParams } from './pqc';

import {
    getDerivedPQCPath,
    derivePQCPrivateKey,
    validPQCPrivateKey,
} from './pqc-wallet';
import type {
    PQCPathParams,
    DerivePQCPrivateKeyParams,
    PQCPrivateKeyValidation,
} from './pqc-wallet';

export type EthEncryptedData = eth.sigUtil.EthEncryptedData;

const TOKEN_TRANSFER_FUNCTION_SIGNATURE = '0xa9059cbb';

export type EthTxParams = {
    to: string;
    value: string;
    useValue?: boolean;

    nonce: string;

    contractAddress?: string;
    gasPrice: string;
    gasLimit: string;

    data?: string;
    chainId: string;

    // Typed-Transaction features
    // 0: without chainId
    // 1：with chainId；
    // 2：EIP-1559 transaction
    // 4: EIP-7702 set code
    type: number;

    // EIP-2930; Type 1 & EIP-1559; Type 2
    //   accessList?: AccessListish;

    // EIP-1559; Type 2
    maxPriorityFeePerGas: string;
    maxFeePerGas: string;

    // EIP-7702; Type 4
    authorizationList: AuthorizationListItem[];
};

export class EthWallet extends BaseWallet {
    async getDerivedPQCPath(params: PQCPathParams): Promise<string> {
        return getDerivedPQCPath(params);
    }

    async derivePQCPrivateKey(
        params: DerivePQCPrivateKeyParams
    ): Promise<string> {
        return derivePQCPrivateKey(params);
    }

    async validPQCPrivateKey(
        params: ValidPrivateKeyParams
    ): Promise<PQCPrivateKeyValidation> {
        return validPQCPrivateKey(params);
    }

    async signPQCMessage(params: SignPQCMessageParams): Promise<string> {
        return signPQCMessage(params);
    }

    async verifyPQCMessage(params: VerifyPQCMessageParams): Promise<boolean> {
        return verifyPQCMessage(params);
    }

    /**
     * Derives the BIP44 HD path for Ethereum at the given account index.
     *
     * @param param - Derivation parameters
     * @param param.index - Account index (0-based); required
     * @returns BIP44 path string, e.g. "m/44'/60'/0'/0/0"
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return `m/44'/60'/0'/0/${param.index}`;
    }

    /**
     * Derives a new Ethereum address and public key from a private key.
     *
     * @param param - Address generation parameters
     * @param param.privateKey - 0x-prefixed hex-encoded secp256k1 private key (32 bytes)
     * @returns Object with `address` (0x-prefixed checksummed Ethereum address) and `publicKey` (0x-prefixed uncompressed public key hex)
     */
    async getNewAddress(param: NewAddressParams): Promise<any> {
        let pri = param.privateKey;
        let ok = eth.validPrivateKey(pri);
        if (!ok) {
            throw new Error('invalid key');
        }
        try {
            const privateKey = base.fromHex(pri.toLowerCase());
            assertBufferLength(privateKey, 32);
            return Promise.resolve(eth.getNewAddress(pri.toLowerCase()));
        } catch (e) {}
        return Promise.reject(NewAddressError);
    }

    /**
     * Validates an Ethereum private key.
     *
     * @param param - Validation parameters
     * @param param.privateKey - Hex-encoded private key string to validate
     * @returns Object with `isValid` (boolean) and `privateKey` (the input key echoed back)
     */
    async validPrivateKey(param: ValidPrivateKeyParams): Promise<any> {
        let isValid = eth.validPrivateKey(param.privateKey);
        const data: ValidPrivateKeyData = {
            isValid: isValid,
            privateKey: param.privateKey,
        };
        return Promise.resolve(data);
    }

    /**
     * Validates an Ethereum address.
     *
     * @param param - Validation parameters
     * @param param.address - Ethereum address string to validate (with or without 0x prefix)
     * @returns Object with `isValid` (boolean), `address` (checksummed form if valid), and `msg` (error description if invalid)
     */
    async validAddress(param: ValidAddressParams): Promise<any> {
        try {
            return Promise.resolve(eth.validAddress(param.address));
        } catch (e) {
            return Promise.resolve({
                isValid: false,
                msg: 'Eth address should match ^0x[0-9a-fA-F]{40}$',
            });
        }
    }

    /**
     * Converts a numeric value (number, string, or BigNumber) to a 0x-prefixed hex string.
     *
     * @param data - Value to convert; may be a JS number, decimal/hex string, or BigNumber instance
     * @returns 0x-prefixed hex string representation of the value
     */
    convert2HexString(data: any): string {
        let n: BigNumber;
        if (BigNumber.isBigNumber(data)) {
            n = data;
        } else {
            // number or string
            n = new BigNumber(data);
        }
        return base.toBigIntHex(n);
    }

    /**
     * Normalizes raw transaction fields into a typed `EthTxParams` object, converting all numeric fields to 0x-prefixed hex strings.
     *
     * @param data - Raw transaction parameter object with any combination of EthTxParams fields in number, string, or BigNumber form
     * @param data.to - Recipient address
     * @param data.value - Transfer value in wei; defaults to 0 if omitted
     * @param data.nonce - Account nonce
     * @param data.gasPrice - Gas price in wei; defaults to 0 if omitted
     * @param data.gasLimit - Gas limit; defaults to 0 if omitted
     * @param data.chainId - Chain ID; defaults to 1 (Ethereum mainnet) if omitted
     * @param data.type - Transaction type (0, 1, 2, or 4); defaults to 0 if omitted
     * @param data.maxPriorityFeePerGas - EIP-1559 priority fee per gas; defaults to 0 if omitted
     * @param data.maxFeePerGas - EIP-1559 max fee per gas; defaults to 0 if omitted
     * @param data.contractAddress - Optional ERC-20 contract address
     * @param data.authorizationList - Optional EIP-7702 authorization list; defaults to []
     * @param data.useValue - Whether to preserve value when sending tokens; defaults to false
     * @returns Normalized `EthTxParams` with all numeric fields as 0x-prefixed hex strings
     */
    convert2TxParam(data: any): EthTxParams {
        const param: EthTxParams = {
            to: data.to,
            // default: value = 0
            value: this.convert2HexString(data.value || 0),
            nonce: this.convert2HexString(data.nonce),
            contractAddress: data.contractAddress,
            gasPrice: this.convert2HexString(data.gasPrice || 0),
            gasLimit: this.convert2HexString(data.gasLimit || 0),
            data: data.data,
            // default chainId: eth mainnet
            chainId: this.convert2HexString(data.chainId || 1),
            type: data.type || 0,
            maxPriorityFeePerGas: this.convert2HexString(
                data.maxPriorityFeePerGas || 0
            ),
            maxFeePerGas: this.convert2HexString(data.maxFeePerGas || 0),
            authorizationList: data.authorizationList || [],
            useValue: data.useValue || false,
        };
        return param;
    }

    /**
     * Signs an Ethereum transaction (types 0, 1, 2, and 4) and returns the serialized hex string.
     *
     * @param param - Signing parameters
     * @param param.privateKey - 0x-prefixed hex-encoded secp256k1 private key (32 bytes)
     * @param param.data - Transaction parameters (EthTxParams shape); pass through `convert2TxParam` first to normalize numeric fields
     * @param param.data.to - Recipient address (`0x` + 40 hex chars); for token transfers this is the human recipient, not the contract
     * @param param.data.value - Transfer value in wei as a hex or decimal string; `convert2TxParam` normalizes to `0x`-prefixed hex
     * @param param.data.nonce - Account nonce as a hex or decimal string
     * @param param.data.gasPrice - Gas price in wei (used for type 0 and type 1 transactions)
     * @param param.data.gasLimit - Gas limit in gas units
     * @param param.data.chainId - Chain ID as a hex or decimal string (e.g. `'0x1'` for Ethereum mainnet)
     * @param param.data.type - Transaction type: `0` = legacy no-chainId, `1` = legacy EIP-155, `2` = EIP-1559, `4` = EIP-7702
     * @param param.data.maxFeePerGas - Maximum total fee per gas in wei (type 2 and 4 only)
     * @param param.data.maxPriorityFeePerGas - Maximum miner tip per gas in wei (type 2 and 4 only)
     * @param param.data.contractAddress - Optional ERC-20 contract address; when set, `to` becomes the token recipient and calldata is auto-generated
     * @param param.data.authorizationList - List of EIP-7702 authorization items (type 4 only)
     * @returns Serialized signed transaction as a `0x`-prefixed hex string
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        try {
            const privateKey = param.privateKey;
            if (privateKey) {
                assertBufferLength(base.fromHex(privateKey), 32);
            }

            const txParams = this.convert2TxParam(param.data);

            // Validate recipient address
            if (txParams.to) {
                const validation = await this.validAddress({
                    address: txParams.to,
                });
                if (!validation.isValid) {
                    return Promise.reject(ValidAddressError);
                }
            }

            // Validate contract address if present (for token transfers)
            if (txParams.contractAddress) {
                const validation = await this.validAddress({
                    address: txParams.contractAddress,
                });
                if (!validation.isValid) {
                    return Promise.reject(ValidAddressError);
                }
            }

            const chainId = txParams.chainId;
            const nonce = txParams.nonce;
            const type = txParams.type;

            if (type === 0 || type === 1) {
                const gasPrice = txParams.gasPrice;
                const tokenAddress = txParams.contractAddress;
                let toAddress = txParams.to;
                let value = txParams.value;
                let data: string | undefined;
                if (tokenAddress) {
                    data =
                        TOKEN_TRANSFER_FUNCTION_SIGNATURE +
                        Array.prototype.map
                            .call(
                                abi.RawEncode(
                                    ['address', 'uint256'],
                                    [toAddress, value]
                                ),
                                (x: number) => `00${x.toString(16)}`.slice(-2)
                            )
                            .join('');
                    if (!txParams.useValue) {
                        value = '0x0';
                    }
                    toAddress = tokenAddress;
                } else {
                    data = txParams.data;
                }
                const txData = {
                    nonce: nonce,
                    gasPrice: gasPrice,
                    gasLimit: txParams.gasLimit,
                    to: toAddress,
                    value: value,
                    data: data,
                    chainId: chainId,
                    type: type,
                };
                return Promise.resolve(eth.signTransaction(privateKey, txData));
            } else if (type === 2) {
                // EIP-1559 transaction fee
                const tokenAddress = txParams.contractAddress;
                let toAddress = txParams.to;
                let value = txParams.value;
                let data: string | undefined;
                if (tokenAddress) {
                    data =
                        TOKEN_TRANSFER_FUNCTION_SIGNATURE +
                        Array.prototype.map
                            .call(
                                abi.RawEncode(
                                    ['address', 'uint256'],
                                    [toAddress, value]
                                ),
                                (x: number) => `00${x.toString(16)}`.slice(-2)
                            )
                            .join('');
                    value = '0x0';
                    toAddress = tokenAddress;
                } else {
                    data = txParams.data;
                }
                const txData = {
                    nonce: nonce,
                    gasLimit: txParams.gasLimit,
                    to: toAddress,
                    value: value,
                    data: data,
                    chainId: chainId,
                    type: type,
                    maxPriorityFeePerGas: txParams.maxPriorityFeePerGas,
                    maxFeePerGas: txParams.maxFeePerGas,
                };
                return Promise.resolve(eth.signTransaction(privateKey, txData));
            } else if (type === 4) {
                // EIP-7702 set code
                const tokenAddress = txParams.contractAddress;
                let toAddress = txParams.to;
                let value = txParams.value;
                let data: string | undefined;
                if (tokenAddress) {
                    data =
                        TOKEN_TRANSFER_FUNCTION_SIGNATURE +
                        Array.prototype.map
                            .call(
                                abi.RawEncode(
                                    ['address', 'uint256'],
                                    [toAddress, value]
                                ),
                                (x: number) => `00${x.toString(16)}`.slice(-2)
                            )
                            .join('');
                    value = '0x0';
                    toAddress = tokenAddress;
                } else {
                    data = txParams.data;
                }
                const txData = {
                    nonce: nonce,
                    gasLimit: txParams.gasLimit,
                    to: toAddress,
                    value: value,
                    data: data,
                    chainId: chainId,
                    type: type,
                    maxPriorityFeePerGas: txParams.maxPriorityFeePerGas,
                    maxFeePerGas: txParams.maxFeePerGas,
                    authorizationList: txParams.authorizationList,
                };
                return Promise.resolve(eth.signTransaction(privateKey, txData));
            }
            return Promise.reject(SignTxError);
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    // async signCommonMsg(params: SignCommonMsgParams): Promise<any> {
    //     return super.signCommonMsg({privateKey:params.privateKey, message:params.message, signType:SignType.Secp256k1})
    // }

    /**
     * Signs an EIP-7702 authorization list item, authorizing a contract to act on behalf of an EOA.
     *
     * @param param - Signing parameters
     * @param param.privateKey - 0x-prefixed hex-encoded secp256k1 private key (32 bytes); must not be empty
     * @param param.data - Authorization item fields
     * @param param.data.chainId - Chain ID as a `0x`-prefixed hex string (`'0x'` means chain-agnostic, applies to all chains)
     * @param param.data.address - Contract address to authorize (`0x` + 40 hex chars); use zero address to clear code
     * @param param.data.nonce - Account nonce as a `0x`-prefixed hex string (`'0x'` for empty / zero nonce)
     * @returns Signed `AuthorizationListItem` with `chainId`, `address`, `nonce`, `yParity`, `r`, `s` fields; leading zeros are stripped from all fields except `address`
     */
    async signAuthorizationListItem(
        param: SignTxParams
    ): Promise<AuthorizationListItem> {
        if (!param.privateKey) {
            throw Error('privateKey is invalid');
        }
        const privateKey = base.fromHex(param.privateKey);
        assertBufferLength(base.fromHex(param.privateKey), 32);

        const { chainId, nonce, address } = param.data;

        const chainIdBytes = eth.unpadBytes(eth.hexToBytes(chainId));
        const nonceBytes =
            nonce !== undefined
                ? eth.unpadBytes(eth.hexToBytes(nonce))
                : new Uint8Array();

        // don't remove pre-zero of address
        const addressBytes = eth.hexToBytes(address);

        const rlpdMsg = RLP.encode([chainIdBytes, addressBytes, nonceBytes]);
        const msgToSign = eth.keccak256(
            concatBytes(new Uint8Array([5]), rlpdMsg)
        );
        const signed = eth.ecdsaSign(msgToSign, privateKey);

        // all values (except `address`) should be without pre-zero, see: validateNoLeadingZeroes()
        const auth: AuthorizationListItem = {
            chainId: bytesToHex(chainIdBytes),
            address: address,
            nonce: bytesToHex(nonceBytes),
            yParity: signed.v - 27 === 0 ? '0x' : '0x1',
            r: base.toHex(unpadBuffer(signed.r), true),
            s: base.toHex(unpadBuffer(signed.s), true),
        };

        return auth;
    }

    /**
     * Signs an EIP-7702 authorization list item and normalizes the result for JSON-RPC submission.
     *
     * Identical to `signAuthorizationListItem` but additionally normalizes empty hex values (`'0x'` → `'0x0'`)
     * in `chainId`, `nonce`, `yParity`, `r`, and `s` so the result is valid as a JSON-RPC parameter.
     *
     * @param param - Signing parameters (same shape as `signAuthorizationListItem`)
     * @param param.privateKey - 0x-prefixed hex-encoded secp256k1 private key (32 bytes)
     * @param param.data.chainId - Chain ID as a `0x`-prefixed hex string
     * @param param.data.address - Contract address to authorize (`0x` + 40 hex chars)
     * @param param.data.nonce - Account nonce as a `0x`-prefixed hex string
     * @returns Signed `AuthorizationListItem` with all numeric fields normalized (no `'0x'` bare empty; use `'0x0'` instead)
     */
    // as JSON-RPC param, there should not be pre-zero in hex of nonce/yParity/r/s
    async signAuthorizationListItemForRPC(
        param: SignTxParams
    ): Promise<AuthorizationListItem> {
        const auth = await this.signAuthorizationListItem(param);
        return this.toRpcAuth(auth);
    }

    // remove pre-zero of hex string
    // 0x -> 0x0
    toRpcAuth(auth: AuthorizationListItem): AuthorizationListItem {
        const keys = ['chainId', 'nonce', 'yParity', 'r', 's'];
        const ret: AuthorizationListItem = { ...auth };
        for (const key of keys) {
            // @ts-ignore
            ret[key] = this.toRpcHex(ret[key]);
        }
        return ret;
    }

    toRpcHex(hex: string): string {
        const body = hex.slice(2);
        const trimmedBody = body.replace(/^0+/, '') || '0';
        return '0x' + trimmedBody;
    }

    /**
     * Signs an Ethereum message using the specified message type (ETH_SIGN, PERSONAL_SIGN, or EIP-712 typed data).
     *
     * @param param - Signing parameters
     * @param param.privateKey - 0x-prefixed hex-encoded secp256k1 private key (32 bytes); must not be empty or null
     * @param param.data - Message payload as a `TypedMessage` object
     * @param param.data.type - Message signing method: `MessageTypes.ETH_SIGN` (raw hash sign), `MessageTypes.PERSONAL_SIGN` (EIP-191 prefixed), `MessageTypes.TYPE_DATA_V1`, `MessageTypes.TYPE_DATA_V3`, or `MessageTypes.TYPE_DATA_V4`
     * @param param.data.message - The message to sign; for ETH_SIGN / PERSONAL_SIGN this is a `0x`-prefixed hex string; for TYPE_DATA_V* this is a JSON-serialized typed-data object
     * @returns `0x`-prefixed hex-encoded signature (65 bytes: r + s + v)
     */
    async signMessage(param: SignTxParams): Promise<string> {
        if (!param.privateKey) {
            return Promise.reject(`${InvalidPrivateKeyError}: cannot be empty`);
        }
        return this.signMessage0(param);
    }

    // Allow empty privateKey for MPC flow where signing happens elsewhere.
    async signMessage0(param: SignTxParams): Promise<string> {
        let privateKey;
        if (param.privateKey) {
            try {
                assertBufferLength(base.fromHex(param.privateKey), 32);
            } catch (e: any) {
                return Promise.reject(
                    `${InvalidPrivateKeyError}: ${e.message}`
                );
            }

            privateKey = base.fromHex(param.privateKey);
        }
        const data = param.data as TypedMessage;
        const t = data.type as eth.MessageTypes;
        const result = eth.signMessage(t, data.message, privateKey as Buffer);
        return Promise.resolve(result);
    }

    async verifyMessage(param: VerifyMessageParams): Promise<boolean> {
        const d = param.data as TypedMessage;
        const r = await this.ecRecover(d, param.signature);
        const address = param.address || '';
        return Promise.resolve(address.toLowerCase() === r.toLowerCase());
    }

    async ecRecover(message: TypedMessage, signature: string): Promise<string> {
        const t = message.type as eth.MessageTypes;
        const publicKey = eth.verifyMessage(
            t,
            message.message,
            base.fromHex(signature)
        );
        const address = base.toHex(eth.publicToAddress(publicKey), true);
        return Promise.resolve(address);
    }

    // publicKey base64 encode
    // data utf8 encode
    // version
    async encrypt(
        publicKey: string,
        data: string,
        version: string
    ): Promise<EthEncryptedData> {
        return Promise.resolve(
            eth.sigUtil.encrypt({
                publicKey: publicKey,
                data: data,
                version: version,
            })
        );
    }

    // encryptedData: EthEncryptedData;
    // privateKey hex
    async decrypt(
        encryptedData: EthEncryptedData,
        privateKey: string
    ): Promise<string> {
        return Promise.resolve(
            eth.sigUtil.decrypt({
                encryptedData: encryptedData as any,
                privateKey: base.stripHexPrefix(privateKey),
            })
        );
    }

    async getEncryptionPublicKey(privateKey: string): Promise<string> {
        return Promise.resolve(
            eth.sigUtil.getEncryptionPublicKey(base.stripHexPrefix(privateKey))
        );
    }

    getAddressByPublicKey(param: GetAddressParams): Promise<string> {
        return Promise.resolve(
            base.toHex(
                eth.publicToAddress(base.fromHex(param.publicKey), true),
                true
            )
        );
    }

    /**
     * Generates the unsigned raw transaction payload for MPC signing flows.
     *
     * @param param - MPC raw transaction parameters (same fields as `SignTxParams`)
     * @returns Object with `raw` (hex-encoded JSON of the unsigned tx data) and `hash` (0x-prefixed keccak256 message hash to be signed by MPC)
     */
    async getMPCRawTransaction(param: MpcRawTransactionParam): Promise<any> {
        try {
            const mpcRaw = await this.signTransaction(param as SignTxParams);
            return Promise.resolve({
                raw: mpcRaw.raw,
                hash: mpcRaw.hash,
            });
        } catch (e) {
            return Promise.reject(GetMpcRawTransactionError);
        }
    }

    /**
     * Combines an unsigned raw transaction with an MPC signature to produce a signed, broadcast-ready transaction.
     *
     * @param param - MPC transaction parameters
     * @param param.raw - Hex-encoded JSON of the unsigned transaction data (as returned by `getMPCRawTransaction`)
     * @param param.sigs - Hex-encoded 64-byte compact signature (r || s) produced by the MPC signer
     * @param param.publicKey - 0x-prefixed hex-encoded uncompressed secp256k1 public key (used to recover v)
     * @returns 0x-prefixed hex-encoded RLP-serialized signed transaction ready for broadcast
     */
    async getMPCTransaction(param: MpcTransactionParam): Promise<any> {
        try {
            const signedTx = eth.getMPCTransaction(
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
     * Computes the message hash for an MPC message-signing flow.
     *
     * @param param - MPC raw message parameters (same fields as `SignTxParams`; `privateKey` may be empty)
     * @returns Object with `hash` (0x-prefixed hex-encoded message hash to be signed by MPC)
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
     * Combines a message hash with an MPC signature to produce a complete signed message.
     *
     * @param param - MPC message parameters
     * @param param.hash - 0x-prefixed hex-encoded message hash (as returned by `getMPCRawMessage`)
     * @param param.sigs - Hex-encoded 64-byte compact signature (r || s) produced by the MPC signer
     * @param param.publicKey - 0x-prefixed hex-encoded uncompressed secp256k1 public key (used to recover v)
     * @returns 0x-prefixed hex-encoded 65-byte signature (r + s + v)
     */
    async getMPCSignedMessage(param: MpcMessageParam): Promise<any> {
        try {
            return Promise.resolve(
                eth.getMPCSignedMessage(
                    param.hash,
                    param.sigs as string,
                    param.publicKey!
                )
            );
        } catch (e) {
            return Promise.reject(GetMpcTransactionError);
        }
    }

    /**
     * Generates the unsigned raw transaction bytes for hardware wallet signing flows.
     *
     * @param param - Signing parameters (same shape as `signTransaction`)
     * @returns 0x-prefixed hex-encoded RLP-serialized unsigned transaction (the `serializeRaw` field from the unsigned tx)
     */
    async getHardWareRawTransaction(param: SignTxParams): Promise<any> {
        try {
            const rawTx = await this.signTransaction(param as SignTxParams);
            return Promise.resolve(rawTx.serializeRaw);
        } catch (e) {
            return Promise.reject(GetHardwareRawTransactionError);
        }
    }

    // BTC does not need to implement this interface. Hardware wallets can directly generate and broadcast transactions.
    /**
     * Combines an unsigned raw transaction with a hardware wallet signature (r, s, v) to produce a signed transaction.
     *
     * @param param - Hardware raw transaction parameters
     * @param param.raw - 0x-prefixed hex-encoded RLP-serialized unsigned transaction (as returned by `getHardWareRawTransaction`)
     * @param param.r - 0x-prefixed hex-encoded r component of the ECDSA signature (32 bytes)
     * @param param.s - 0x-prefixed hex-encoded s component of the ECDSA signature (32 bytes)
     * @param param.v - 0x-prefixed hex-encoded v (recovery id / chain-adjusted parity) of the ECDSA signature
     * @returns 0x-prefixed hex-encoded RLP-serialized signed transaction ready for broadcast
     */
    async getHardWareSignedTransaction(
        param: HardwareRawTransactionParam
    ): Promise<any> {
        try {
            return eth.getSignedTransaction(
                param.raw,
                param.r!,
                param.s!,
                param.v!
            );
        } catch (e) {
            return Promise.reject(GetHardwareSignedTransactionError);
        }
    }

    async calcTxHash(param: CalcTxHashParams): Promise<string> {
        const serializedData = base.fromHex(param.data);
        const signedTx =
            eth.TransactionFactory.fromSerializedData(serializedData);
        return Promise.resolve(base.toHex(signedTx.hash(), true));
    }

    /**
     * Validates a signed Ethereum transaction and optionally verifies its signature against a public key.
     *
     * @param param - Validation parameters
     * @param param.tx - 0x-prefixed hex-encoded RLP-serialized signed transaction
     * @param param.data - Optional additional validation data
     * @param param.data.chainId - Optional chain ID to validate against; if omitted, chain ID is not checked
     * @param param.data.publicKey - Optional 0x-prefixed hex-encoded public key to verify the signature against
     * @returns JSON string of the deserialized transaction object if valid, or a JSON-stringified `Error` if signature verification fails
     */
    async validSignedTransaction(
        param: ValidSignedTransactionParams
    ): Promise<any> {
        try {
            const chainId = param.data ? param.data.chainId : undefined;
            const publicKey = param.data ? param.data.publicKey : undefined;
            const ret = eth.validSignedTransaction(
                param.tx,
                chainId,
                publicKey
            );
            return Promise.resolve(jsonStringifyUniform(ret));
        } catch (e) {
            return Promise.reject(validSignedTransactionError);
        }
    }
}
