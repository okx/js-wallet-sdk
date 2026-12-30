import {
    BaseWallet,
    buildCommonSignMsg,
    jsonStringifyUniform,
    SignCommonMsgParams,
    ValidPrivateKeyData,
    ValidPrivateKeyParams,
} from '@okxweb3/coin-base';
import {
    CalcTxHashParams,
    DerivePriKeyParams,
    GetDerivedPathParam,
    NewAddressData,
    NewAddressParams,
    SignTxParams,
    ValidAddressData,
    ValidAddressParams,
    base,
} from '@okxweb3/coin-base';
import {
    GenPrivateKeyError,
    NewAddressError,
    SignTxError,
    ValidAddressError,
    InvalidPrivateKeyError,
} from '@okxweb3/coin-base';
import { signUtil } from '@okxweb3/crypto-lib';
import {
    getNewAddress,
    pubKeyFromPrivateKey,
    getDerivedPrivateKey,
    checkPrivateKey,
    bech32AddressToHexAddress,
} from './account';
import {
    calcTxHash,
    transfer,
    calcMinAda,
    MultiAssetData,
    TxData,
    calcMinFee,
    MinFeeData,
    signTx,
    TxInput,
    getFilteredUtxos,
    getBalance,
    getTxFee,
    getNetworkId,
} from './transaction';
import { signData } from './message';

export class AdaWallet extends BaseWallet {
    /**
     * Returns the Cardano Shelley HD derivation path for the given account index.
     *
     * @param param - Derivation path parameters
     * @param param.index - Account index (0-based); required
     * @returns BIP44/CIP-1852 path string, e.g. "m/1852'/1815'/0'/0/0"
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return `m/1852'/1815'/${param.index}'/0/0`;
    }

    /**
     * Generates a random Ed25519 extended private key for Cardano.
     *
     * @returns Hex-encoded 64-byte Ed25519 extended private key string
     */
    async getRandomPrivateKey(): Promise<any> {
        try {
            return Promise.resolve(
                signUtil.ed25519.ed25519_getRandomPrivateKey(false, 'hex')
            );
        } catch (e) {
            return Promise.reject(GenPrivateKeyError);
        }
    }

    /**
     * Derives a Cardano private key from a mnemonic and HD path.
     *
     * @param param - Key derivation parameters
     * @param param.mnemonic - BIP39 mnemonic phrase (space-separated words); required
     * @param param.hdPath - CIP-1852 derivation path string, e.g. "m/1852'/1815'/0'/0/0"; required
     * @returns Hex-encoded Ed25519 extended private key string
     */
    async getDerivedPrivateKey(param: DerivePriKeyParams): Promise<any> {
        try {
            const key = await getDerivedPrivateKey(
                param.mnemonic,
                param.hdPath
            );
            return Promise.resolve(key);
        } catch (e) {
            return Promise.reject(GenPrivateKeyError);
        }
    }

    /**
     * Derives a Cardano Shelley address and public key from a private key.
     *
     * @param param - Address generation parameters
     * @param param.privateKey - Hex-encoded Ed25519 extended private key (128 hex chars / 64 bytes); required
     * @returns Object with `address` (Shelley bech32 address with HRP `addr`) and `publicKey` (hex-encoded Ed25519 public key)
     */
    async getNewAddress(param: NewAddressParams): Promise<any> {
        try {
            const address = await getNewAddress(param.privateKey);
            let data: NewAddressData = {
                address: address,
                publicKey: await pubKeyFromPrivateKey(param.privateKey),
            };
            return Promise.resolve(data);
        } catch (e) {
            return Promise.reject(NewAddressError);
        }
    }

    /**
     * Validates a Cardano private key by checking its format and length.
     *
     * @param param - Validation parameters
     * @param param.privateKey - Hex-encoded private key to validate; required
     * @returns Object with `isValid` (boolean) and `privateKey` (the input key echoed back)
     */
    async validPrivateKey(param: ValidPrivateKeyParams): Promise<any> {
        let isValid: boolean;
        try {
            isValid = await checkPrivateKey(param.privateKey);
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
     * Validates a Cardano Shelley bech32 address by checking its HRP and decoded data.
     *
     * @param param - Validation parameters
     * @param param.address - Bech32 address string to validate (expected HRP `addr`); required
     * @returns Object with `isValid` (boolean) and `address` (the input address echoed back)
     */
    async validAddress(param: ValidAddressParams): Promise<any> {
        let isValid: boolean;
        try {
            const [hrp, data] = base.fromBech32(param.address, false);
            isValid = hrp === 'addr' && data.length > 0;
        } catch (e) {
            isValid = false;
        }

        let data: ValidAddressData = {
            isValid: isValid,
            address: param.address,
        };
        return Promise.resolve(data);
    }

    /**
     * Signs a Cardano transaction using a private key, supporting both pre-built CBOR transactions (rawTx path) and transfer-path transactions built from UTXOs.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded Ed25519 extended private key (128 hex chars / 64 bytes); may also be set on param.data.privateKey for the rawTx path
     * @param param.data - Transaction data; shape depends on param.data.type
     * @param param.data.type - Set to `'rawTx'` to sign a pre-built CBOR transaction; omit to use the transfer (build-and-sign) path
     * @param param.data.tx - CBOR-encoded transaction hex (required when type === 'rawTx')
     * @param param.data.address - Recipient Shelley bech32 address (transfer path only; must have HRP `addr`)
     * @param param.data.changeAddress - Change Shelley bech32 address (transfer path only; must have HRP `addr`)
     * @param param.data.inputs - Array of UTXOs to spend; each has txId (hex), index (number), amount (lovelace string), and optional multiAsset
     * @param param.data.amount - Lovelace amount to send as a string (1 ADA = 1,000,000 lovelace); set to `'0'` in max mode
     * @param param.data.ttl - Transaction time-to-live as a slot number string; transactions without TTL never expire
     * @param param.data.max - When true, send the maximum available ADA after fees
     * @param param.data.multiAsset - Optional native tokens to include in the output
     * @returns For rawTx path: CBOR-encoded witness set hex string. For transfer path: base64-encoded signed transaction.
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        try {
            if (
                !param.privateKey &&
                !(param.data && (param.data as any).privateKey)
            ) {
                return Promise.reject(InvalidPrivateKeyError);
            }

            const data: TxData = param.data;

            if (data.type === 'rawTx') {
                return await signTx(
                    data.tx!,
                    data.privateKey || param.privateKey
                );
            } else {
                // Validate recipient address
                if (!data.address) {
                    return Promise.reject(ValidAddressError);
                }
                const recipientValidation = await this.validAddress({
                    address: data.address,
                });
                if (!recipientValidation.isValid) {
                    return Promise.reject(ValidAddressError);
                }

                // Validate change address
                if (!data.changeAddress) {
                    return Promise.reject(ValidAddressError);
                }
                const changeValidation = await this.validAddress({
                    address: data.changeAddress,
                });
                if (!changeValidation.isValid) {
                    return Promise.reject(ValidAddressError);
                }
                return await transfer(data, param.privateKey);
            }
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    async calcTxHash(param: CalcTxHashParams): Promise<string> {
        try {
            return await calcTxHash(param.data);
        } catch (e) {
            return Promise.reject(e);
        }
    }

    static async minAda(
        address: string,
        multiAsset?: MultiAssetData
    ): Promise<string> {
        try {
            return await calcMinAda(address, multiAsset);
        } catch (e) {
            return Promise.reject(e);
        }
    }

    static async minFee(param: SignTxParams): Promise<MinFeeData> {
        try {
            const data: TxData = param.data;
            return await calcMinFee(data);
        } catch (e) {
            return Promise.reject(e);
        }
    }

    /**
     * Signs a message according to CIP-8 (Cardano off-chain message signing) and returns a COSE_Sign1 structure.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded Ed25519 extended private key (128 hex chars / 64 bytes); may also be set on param.data.privateKey
     * @param param.data - Message signing data
     * @param param.data.address - Shelley bech32 address (HRP `addr`) bound to the signing key; included in the COSE header
     * @param param.data.message - Hex-encoded message bytes to sign (e.g. a Blake2b-256 hash)
     * @returns Object with `signature` (CBOR hex of the COSE_Sign1 structure) and `key` (CBOR hex of the COSE_Key)
     */
    async signMessage(param: SignTxParams): Promise<any> {
        const privateKey =
            (param.data && param.data.privateKey) || param.privateKey;

        if (!privateKey) {
            return Promise.reject(`${InvalidPrivateKeyError}: cannot be empty`);
        }

        const { isValid } = await this.validPrivateKey({ privateKey });
        if (!isValid) {
            return Promise.reject(
                `${InvalidPrivateKeyError}: not valid private key`
            );
        }

        try {
            return await signData(
                param.data.address,
                param.data.message,
                privateKey
            );
        } catch (e) {
            return Promise.reject(e);
        }
    }

    /**
     * Signs a common platform message (wallet identity or custom text) using CIP-8 with a magic hash prefix, and returns the COSE result serialized as a JSON string.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded Ed25519 extended private key (128 hex chars / 64 bytes)
     * @param param.message - Message descriptor object
     * @param param.message.text - If provided, this exact string is signed (no walletId used)
     * @param param.message.walletId - If text is absent, the message is built from the public key and this wallet identifier string
     * @returns JSON string containing the CIP-8 COSE_Sign1 structure (`{ signature: string, key: string }`)
     */
    async signCommonMsg(param: SignCommonMsgParams): Promise<any> {
        try {
            let data;
            const addr = await this.getNewAddress({
                privateKey: param.privateKey,
            });
            if (param.message.text) {
                data = param.message.text;
            } else {
                data = buildCommonSignMsg(
                    addr.publicKey,
                    param.message.walletId
                );
            }
            let hash = base.magicHash(data);
            return Promise.resolve(
                jsonStringifyUniform(
                    await signData(
                        addr.address,
                        base.toHex(hash),
                        param.privateKey
                    )
                )
            );
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    getFilteredUtxos = (txInputs: TxInput[], filterCbor?: string) => {
        return getFilteredUtxos(txInputs, filterCbor);
    };

    getBalance = (txInputs: TxInput[], filterCbor?: string) => {
        return getBalance(txInputs);
    };

    getNetworkId = (txCbor: string) => {
        return getNetworkId(txCbor);
    };

    getTxFee = (txCbor: string) => {
        return getTxFee(txCbor);
    };

    bech32AddressToHexAddress(address: string) {
        return bech32AddressToHexAddress(address);
    }
}
