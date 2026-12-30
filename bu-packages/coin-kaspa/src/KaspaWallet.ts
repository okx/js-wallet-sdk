import {
    BaseWallet,
    GetDerivedPathParam,
    NewAddressParams,
    ValidAddressParams,
    SignTxParams,
    SignTxError,
    CalcTxHashParams,
    CalcTxHashError,
    ValidPrivateKeyParams,
    ValidPrivateKeyData,
    SignCommonMsgParams,
    buildCommonSignMsg,
    SignType,
    InvalidPrivateKeyError,
    ValidAddressError,
} from '@okxweb3/coin-base';
import {
    addressFromPrvKey,
    checkPrvKey,
    pubKeyFromPrvKey,
    validateAddress,
} from './address';
import { transfer, signMessage, calcTxHash } from './transaction';

export class KaspaWallet extends BaseWallet {
    /**
     * Derives the BIP44 HD path for Kaspa at the given account index.
     *
     * @param param - Derivation parameters
     * @param param.index - Account index (0-based); required
     * @returns BIP44 path string, e.g. "m/44'/111111'/0'/0/0"
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return `m/44'/111111'/0'/0/${param.index}`;
    }

    /**
     * Derives a Kaspa address and public key from a private key.
     *
     * @param param - Address derivation parameters
     * @param param.privateKey - 32-byte secp256k1 private key as hex (with or without 0x prefix)
     * @returns Object with `address` (kaspa: bech32 address string) and `publicKey` (compressed public key hex)
     */
    async getNewAddress(param: NewAddressParams): Promise<any> {
        return Promise.resolve({
            address: addressFromPrvKey(param.privateKey),
            publicKey: pubKeyFromPrvKey(param.privateKey),
        });
    }

    /**
     * Validates a Kaspa private key.
     *
     * @param param - Validation parameters
     * @param param.privateKey - Private key hex string to validate
     * @returns Object with `isValid` (boolean) and `privateKey` (the original key string)
     */
    async validPrivateKey(param: ValidPrivateKeyParams): Promise<any> {
        let isValid = checkPrvKey(param.privateKey);
        const data: ValidPrivateKeyData = {
            isValid: isValid,
            privateKey: param.privateKey,
        };
        return Promise.resolve(data);
    }

    /**
     * Validates a Kaspa address string.
     *
     * @param param - Validation parameters
     * @param param.address - kaspa: bech32 address string to validate
     * @returns Object with `isValid` (boolean) and `address` (the original address string)
     */
    async validAddress(param: ValidAddressParams): Promise<any> {
        return Promise.resolve({
            isValid: validateAddress(param.address),
            address: param.address,
        });
    }

    // async signCommonMsg(params: SignCommonMsgParams): Promise<any> {
    //     return super.signCommonMsg({privateKey:params.privateKey, message:params.message, signType:SignType.Secp256k1})
    // }

    /**
     * Signs a Kaspa UTXO transaction using Schnorr (secp256k1) with Blake2b-256 sighash.
     *
     * @param param - Signing parameters
     * @param param.privateKey - 32-byte secp256k1 private key as hex (with or without 0x prefix)
     * @param param.data - Transaction data (TxData)
     * @param param.data.inputs - UTXOs to spend; each must have a valid kaspa: address and amount in sompi
     * @param param.data.inputs[].txId - Blake2b transaction ID of the UTXO being spent
     * @param param.data.inputs[].vOut - Output index of the UTXO in the referenced transaction
     * @param param.data.inputs[].address - kaspa: address that owns this UTXO
     * @param param.data.inputs[].amount - UTXO value in sompi (1 KAS = 100,000,000 sompi)
     * @param param.data.outputs - Recipient addresses and amounts in sompi
     * @param param.data.outputs[].address - Recipient kaspa: address
     * @param param.data.outputs[].amount - Amount to send in sompi
     * @param param.data.address - Change address (kaspa:...) — validated before signing
     * @param param.data.fee - Total transaction fee in sompi; approximate formula: input count * 10000
     * @param param.data.dustSize - Optional minimum output amount in sompi
     * @returns Signed transaction as a JSON string
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        try {
            if (!param.privateKey) {
                return Promise.reject(InvalidPrivateKeyError);
            }
            const txData = param.data;

            // Validate all output addresses
            for (const output of txData.outputs) {
                const outputValidation = await this.validAddress({
                    address: output.address,
                });
                if (!outputValidation.isValid) {
                    return Promise.reject(ValidAddressError);
                }
            }

            // Validate change address
            const changeValidation = await this.validAddress({
                address: txData.address,
            });
            if (!changeValidation.isValid) {
                return Promise.reject(ValidAddressError);
            }

            return Promise.resolve(transfer(param.data, param.privateKey));
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    /**
     * Computes the Blake2b-256 transaction ID for a signed Kaspa transaction.
     *
     * @param param - Hash parameters
     * @param param.data - Either a JSON string or an object containing a `transaction` key with the signed transaction fields
     * @returns Transaction ID as a 64-character lowercase hex string
     */
    async calcTxHash(param: CalcTxHashParams): Promise<any> {
        try {
            if (typeof param.data === 'string') {
                return Promise.resolve(
                    calcTxHash(JSON.parse(param.data).transaction)
                );
            }
            return Promise.resolve(calcTxHash(param.data.transaction));
        } catch (e) {
            return Promise.reject(CalcTxHashError);
        }
    }

    /**
     * Signs an arbitrary message with a Kaspa private key using Schnorr (secp256k1).
     *
     * @param param - Signing parameters
     * @param param.privateKey - 32-byte secp256k1 private key as hex (with or without 0x prefix)
     * @param param.data - Message data
     * @param param.data.message - UTF-8 string message to sign
     * @returns 64-byte Schnorr signature as a 128-character lowercase hex string
     */
    async signMessage(param: SignTxParams): Promise<any> {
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
            return Promise.resolve(
                signMessage(param.data.message, param.privateKey)
            );
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }
}
