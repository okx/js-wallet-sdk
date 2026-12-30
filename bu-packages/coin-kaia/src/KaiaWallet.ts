import {
    assertBufferLength,
    CalcTxHashParams,
    GetAddressParams,
    GetHardwareRawTransactionError,
    GetHardwareSignedTransactionError,
    GetMpcRawTransactionError,
    GetMpcTransactionError,
    HardwareRawTransactionParam,
    MpcMessageParam,
    MpcRawTransactionParam,
    MpcTransactionParam,
    NewAddressError,
    NewAddressParams,
    SignTxError,
    SignTxParams,
    ValidAddressParams,
    ValidPrivateKeyData,
    ValidPrivateKeyParams,
    validSignedTransactionError,
    ValidSignedTransactionParams,
    base,
    BigNumber,
    ValidAddressError,
} from '@okxweb3/coin-base';
import { EthWallet, keccak256 } from '@okxweb3/coin-ethereum';
import { getAddress } from '@ethersproject/address';
import { computeAddress } from '@ethersproject/transactions';
import { validPrivateKey } from './api';
import { Wallet } from './v6';
import { KlaytnTxFactory } from '@kaiachain/js-ext-core';

export type KaiaTxParams = {
    kaiaTxType?: number;
    senderRawTx?: string;
    from?: string;

    to: string;
    value: string;
    useValue?: boolean;
    nonce: number;
    contractAddress?: string;
    gasPrice: string;
    gasLimit: string;

    data?: string;
    humanReadable?: boolean;
    codeFormat?: any;
    key?: any;
    chainId: string;

    // Typed-Transaction features
    // 0: without chainId
    // 1：with chainId；
    // 2：EIP-1559 transaction
    type: number;
    feeRatio?: number;

    // EIP-2930; Type 1 & EIP-1559; Type 2
    //   accessList?: AccessListish;

    // EIP-1559; Type 2
    maxPriorityFeePerGas: string;
    maxFeePerGas: string;
};

export type EthTxParams = {
    from: string;
    to: string;
    value: string;
    useValue?: boolean;

    nonce: number;

    contractAddress?: string;
    gasPrice: string;
    gasLimit: string;

    data?: string;
    humanReadable?: boolean;
    codeFormat?: any;
    key?: any;
    chainId: string;

    // Typed-Transaction features
    // 0: without chainId
    // 1：with chainId；
    // 2：EIP-1559 transaction
    type: number;
    feeRatio?: number;

    // EIP-2930; Type 1 & EIP-1559; Type 2
    //   accessList?: AccessListish;

    // EIP-1559; Type 2
    maxPriorityFeePerGas: string;
    maxFeePerGas: string;
};

export class KaiaWallet extends EthWallet {
    /**
     * Derives a new Kaia address and public key from a private key.
     *
     * @param param - Address generation parameters
     * @param param.privateKey - Hex-encoded secp256k1 private key (32 bytes, with or without 0x prefix)
     * @returns Resolves to `{address: string, publicKey: string}` where address is the checksummed Kaia/EVM address and publicKey is the uncompressed public key hex string
     */
    async getNewAddress(param: NewAddressParams): Promise<any> {
        let pri = param.privateKey;
        let ok = validPrivateKey(pri);
        if (!ok) {
            throw new Error('invalid key');
        }
        try {
            const privateKey = base.fromHex(pri.toLowerCase());
            assertBufferLength(privateKey, 32);
            let wallet = new Wallet(pri);
            return Promise.resolve({
                address: await wallet.getAddress(),
                publicKey: wallet.signingKey.publicKey,
            });
        } catch (e) {}
        return Promise.reject(NewAddressError);
    }

    /**
     * Validates a secp256k1 private key for use on the Kaia network.
     *
     * @param param - Validation parameters
     * @param param.privateKey - Hex-encoded private key string to validate
     * @returns Resolves to `{isValid: boolean, privateKey: string}` indicating whether the key is a valid 32-byte secp256k1 scalar
     */
    async validPrivateKey(param: ValidPrivateKeyParams): Promise<any> {
        let isValid = validPrivateKey(param.privateKey);
        const data: ValidPrivateKeyData = {
            isValid: isValid,
            privateKey: param.privateKey,
        };
        return Promise.resolve(data);
    }

    /**
     * Validates a Kaia/EVM address using EIP-55 checksum rules.
     *
     * @param param - Validation parameters
     * @param param.address - Address string to validate (with or without 0x prefix)
     * @returns Resolves to `{isValid: boolean, address: string | undefined}` where address is the checksummed form if valid, or undefined if invalid
     */
    async validAddress(param: ValidAddressParams): Promise<any> {
        let isValid = false;
        let result;
        try {
            result = getAddress(param.address);
            isValid = true;
        } catch (e) {
            isValid = false;
        }

        return Promise.resolve({
            isValid: isValid,
            address: result,
        });
    }

    /**
     * Converts a numeric value (BigNumber, number, or string) to a 0x-prefixed hex string.
     *
     * @param data - The value to convert; accepts a BigNumber instance, a JS number, or a decimal/hex string
     * @returns 0x-prefixed hex string representation of the input value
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
     * Normalises a raw transaction parameter object into a typed KaiaTxParams struct, converting numeric fields to hex strings.
     *
     * @param data - Raw transaction parameter object; must contain at least gasPrice and gasLimit
     * @param data.kaiaTxType - Optional Kaia-native transaction type byte (e.g. 0x09 for FeeDelegatedValueTransfer)
     * @param data.senderRawTx - Optional RLP-encoded sender-signed raw transaction for fee-payer flows
     * @param data.from - Sender address (required for Kaia-native transaction types)
     * @param data.to - Recipient address (0x-prefixed, 20 bytes)
     * @param data.value - Transfer amount in kei; defaults to 0 if omitted
     * @param data.nonce - Account nonce
     * @param data.contractAddress - Optional contract address for smart-contract calls
     * @param data.gasPrice - Gas price in kei (required)
     * @param data.gasLimit - Gas limit (required)
     * @param data.data - Optional ABI-encoded call data or memo as a 0x-prefixed hex string
     * @param data.chainId - Network chain ID; defaults to 1 (Ethereum mainnet) if omitted
     * @param data.type - EVM transaction type: 0 = legacy, 1 = EIP-155, 2 = EIP-1559
     * @param data.maxPriorityFeePerGas - Max priority fee per gas in kei (EIP-1559); defaults to 0
     * @param data.maxFeePerGas - Max total fee per gas in kei (EIP-1559); defaults to 0
     * @param data.feeRatio - Optional partial fee-delegation ratio (1–99) representing the fee payer's share
     * @returns KaiaTxParams object with all numeric fields converted to 0x-prefixed hex strings
     */
    convert2KaiaTxParam(data: any): KaiaTxParams {
        if (!data.gasPrice || !data.gasLimit) {
            throw new Error('invalid parameter');
        }
        const param: KaiaTxParams = {
            kaiaTxType: data.kaiaTxType,
            senderRawTx: data.senderRawTx,
            from: data.from,
            to: data.to,
            // default: value = 0
            value: this.convert2HexString(data.value || 0),
            nonce: data.nonce,
            contractAddress: data.contractAddress,
            gasPrice: this.convert2HexString(data.gasPrice || 0),
            gasLimit: this.convert2HexString(data.gasLimit || 0),
            data: data.data,
            humanReadable: data.humanReadable,
            codeFormat: data.codeFormat,
            key: data.key,
            // default chainId: eth mainnet
            chainId: this.convert2HexString(data.chainId || 1),
            type: data.type || 0,
            maxPriorityFeePerGas: this.convert2HexString(
                data.maxPriorityFeePerGas || 0
            ),
            maxFeePerGas: this.convert2HexString(data.maxFeePerGas || 0),
            feeRatio: data.feeRatio,
        };
        return param;
    }

    /**
     * Signs a Kaia transaction, dispatching to the correct path based on the presence of
     * kaiaTxType (Kaia-native types) or senderRawTx (fee-payer signing), and falling back
     * to EthWallet for standard EVM transactions.
     *
     * @param param - Signing parameters
     * @param param.privateKey - 0x-prefixed hex-encoded secp256k1 private key (32 bytes)
     * @param param.data - Transaction data; shape depends on the signing path:
     * @param param.data.kaiaTxType - (Kaia-native path) Kaia transaction type byte
     *   (e.g. 0x09 = FeeDelegatedValueTransfer, 0x11 = FeeDelegatedValueTransferMemo);
     *   omit for standard EVM transactions
     * @param param.data.senderRawTx - (Fee-payer path) Signed raw transaction from the sender;
     *   when present, all other data fields are ignored and the fee payer's signature is appended
     * @param param.data.from - Sender address (REQUIRED for all Kaia-native types)
     * @param param.data.to - Recipient address (0x-prefixed, 20 bytes)
     * @param param.data.value - Transfer amount in kei (1 KAIA = 10^18 kei) as a decimal or hex string
     * @param param.data.nonce - Account nonce as a number (not hex string)
     * @param param.data.gasPrice - Gas price in kei as a decimal or hex string
     * @param param.data.gasLimit - Gas limit as a decimal or hex string
     * @param param.data.chainId - Network chain ID (8217 for Kaia Mainnet, 1001 for Kairos Testnet)
     * @param param.data.type - EVM transaction type: 0 = legacy, 1 = EIP-155, 2 = EIP-1559
     * @param param.data.maxPriorityFeePerGas - (EIP-1559) Max priority fee per gas in kei
     * @param param.data.maxFeePerGas - (EIP-1559) Max total fee per gas in kei
     * @param param.data.feeRatio - (Partial fee delegation) Fee ratio 1–99 for the fee payer's share
     * @param param.data.data - (Optional) ABI-encoded call data or memo as a 0x-prefixed hex string
     * @returns 0x-prefixed RLP-encoded signed transaction hex string; for the fee-payer path,
     *   the returned tx includes both the sender's and fee payer's signatures
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        try {
            const privateKey = param.privateKey;
            if (privateKey) {
                assertBufferLength(base.fromHex(privateKey), 32);
            }

            if (param.data.senderRawTx) {
                const w = new Wallet(param.privateKey);
                return await w.signTransactionAsFeePayer(
                    param.data.senderRawTx
                );
            } else if (param.data.kaiaTxType) {
                const w = new Wallet(param.privateKey);
                const txParams = this.convert2KaiaTxParam(param.data);

                // Validate recipient address
                const validation = await this.validAddress({
                    address: txParams.to,
                });
                if (!validation.isValid) {
                    return Promise.reject(ValidAddressError);
                }

                if (txParams.contractAddress) {
                    const validation = await this.validAddress({
                        address: txParams.contractAddress,
                    });
                    if (!validation.isValid) {
                        return Promise.reject(ValidAddressError);
                    }
                }

                let tx = {
                    type: txParams.kaiaTxType, // fee delegated smart contract execution
                    chainId: txParams.chainId,
                    from: txParams.from,
                    nonce: txParams.nonce,
                    to: txParams.to,
                    data: txParams.data,
                    humanReadable: txParams.humanReadable,
                    codeFormat: txParams.codeFormat,
                    key: txParams.key,
                    value: txParams.value,
                    gasLimit: txParams.gasLimit,
                    gasPrice: txParams.gasPrice,
                    maxFeePerGas: txParams.maxFeePerGas,
                    maxPriorityFeePerGas: txParams.maxPriorityFeePerGas,
                    feeRatio: txParams.feeRatio,
                };
                let pTx = await w.populateTransaction(tx);
                return await w.signTransaction(pTx);
            } else {
                return super.signTransaction(param);
            }
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    getAddressByPublicKey(param: GetAddressParams): Promise<string> {
        return Promise.resolve(computeAddress(base.fromHex(param.publicKey)));
    }

    /**
     * Not supported on Kaia; always rejects with GetMpcRawTransactionError.
     *
     * @param param - MPC raw transaction parameters (unused)
     * @returns Always rejects with GetMpcRawTransactionError
     */
    async getMPCRawTransaction(param: MpcRawTransactionParam): Promise<any> {
        return Promise.reject(GetMpcRawTransactionError);
    }

    /**
     * Not supported on Kaia; always rejects with GetMpcTransactionError.
     *
     * @param param - MPC transaction parameters (unused)
     * @returns Always rejects with GetMpcTransactionError
     */
    async getMPCTransaction(param: MpcTransactionParam): Promise<any> {
        return Promise.reject(GetMpcTransactionError);
    }

    /**
     * Not supported on Kaia; always rejects with GetMpcRawTransactionError.
     *
     * @param param - MPC raw transaction parameters (unused)
     * @returns Always rejects with GetMpcRawTransactionError
     */
    async getMPCRawMessage(param: MpcRawTransactionParam): Promise<any> {
        return Promise.reject(GetMpcRawTransactionError);
    }

    /**
     * Not supported on Kaia; always rejects with GetMpcTransactionError.
     *
     * @param param - MPC message parameters (unused)
     * @returns Always rejects with GetMpcTransactionError
     */
    async getMPCSignedMessage(param: MpcMessageParam): Promise<any> {
        return Promise.reject(GetMpcTransactionError);
    }

    /**
     * Not supported on Kaia; always rejects with GetHardwareRawTransactionError.
     *
     * @param param - Signing parameters (unused)
     * @returns Always rejects with GetHardwareRawTransactionError
     */
    async getHardWareRawTransaction(param: SignTxParams): Promise<any> {
        // try {
        //     const rawTx = await this.signTransaction(param as SignTxParams);
        //     return Promise.resolve(rawTx.serializeRaw);
        // } catch (e) {
        //     return Promise.reject(GetHardwareRawTransactionError);
        // }
        return Promise.reject(GetHardwareRawTransactionError);
    }

    // BTC does not need to implement this interface. Hardware wallets can directly generate and broadcast transactions.
    /**
     * Not supported on Kaia; always rejects with GetHardwareSignedTransactionError.
     *
     * @param param - Hardware raw transaction parameters containing v, r, s signature components (unused)
     * @returns Always rejects with GetHardwareSignedTransactionError
     */
    async getHardWareSignedTransaction(
        param: HardwareRawTransactionParam
    ): Promise<any> {
        // try {
        //     let klaytnTx = KlaytnTxFactory.fromRLP(param.raw)
        //     klaytnTx.addSenderSig([param.v!, param.r!, param.s!])
        //     return Promise.resolve(klaytnTx.txHashRLP());
        // } catch (e) {
        //     return Promise.reject(GetHardwareSignedTransactionError);
        // }
        return Promise.reject(GetHardwareSignedTransactionError);
    }

    async calcTxHash(param: CalcTxHashParams): Promise<string> {
        const signedTx = KlaytnTxFactory.fromRLP(param.data);
        let txHex = signedTx.txHashRLP();
        return Promise.resolve(
            base.toHex(keccak256(base.fromHex(txHex)), true)
        );
    }

    /**
     * Not supported on Kaia; always rejects with validSignedTransactionError.
     *
     * @param param - Signed transaction validation parameters (unused)
     * @returns Always rejects with validSignedTransactionError
     */
    async validSignedTransaction(
        param: ValidSignedTransactionParams
    ): Promise<any> {
        return Promise.reject(validSignedTransactionError);
    }
}
