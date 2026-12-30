import {
    CalcTxHashParams,
    DerivePriKeyParams,
    GetDerivedPathParam,
    NewAddressParams,
    SignTxParams,
    ValidAddressParams,
    CalcTxHashError,
    NewAddressError,
    SignTxError,
    BaseWallet,
    base,
    assertBufferLength,
    ValidPrivateKeyParams,
    ValidPrivateKeyData,
    SignCommonMsgParams,
    buildCommonSignMsg,
    SignType,
    ValidAddressError,
    InvalidPrivateKeyError,
} from '@okxweb3/coin-base';
import { signUtil } from '@okxweb3/crypto-lib';
import {
    KeyType,
    TransferParam,
    CreateAccountParam,
    privateKeyDataSize,
    getTxId,
    toAssetString,
    createAccount,
    stringToPrivateKey,
    publicKeyToLegacyString,
    privateKeyToLegacyString,
    transfer,
    signSerializedTransaction,
    checkName,
} from './index';

export class EosWallet extends BaseWallet {
    getAmountString(
        amount: string | number,
        precision?: number,
        symbol?: string
    ) {
        precision = precision == null || undefined ? 4 : precision;
        symbol = symbol == null || undefined ? 'EOS' : symbol;
        return toAssetString(Number(amount), precision, symbol);
    }

    getTokenAmountString(
        amount: string | number,
        precision: number,
        symbol: string
    ) {
        return toAssetString(Number(amount), precision, symbol);
    }

    /**
     * Generates a random EOS private key in legacy WIF base58 format.
     *
     * @returns EOS legacy WIF-encoded secp256k1 private key string (e.g. "5J...")
     */
    async getRandomPrivateKey(): Promise<any> {
        return Promise.resolve(
            privateKeyToLegacyString({
                type: KeyType.k1,
                data: base.fromHex(await super.getRandomPrivateKey()),
            })
        );
    }

    /**
     * Derives an EOS private key from a mnemonic or seed using the given derivation parameters.
     *
     * @param param - Derivation parameters including mnemonic/seed and account index
     * @returns EOS legacy WIF-encoded secp256k1 private key string (e.g. "5J...")
     */
    async getDerivedPrivateKey(param: DerivePriKeyParams): Promise<any> {
        return Promise.resolve(
            privateKeyToLegacyString({
                type: KeyType.k1,
                data: base.fromHex(await super.getDerivedPrivateKey(param)),
            })
        );
    }

    /**
     * Returns the BIP44 HD derivation path for EOS at the given account index.
     *
     * @param param - Derivation path parameters
     * @param param.index - Account index (0-based); required
     * @returns BIP44 path string, e.g. "m/44'/194'/0'/0/0"
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return `m/44'/194'/0'/0/${param.index}`;
    }

    /**
     * Derives the EOS public key from a WIF-encoded private key.
     *
     * @param param - Address generation parameters
     * @param param.privateKey - EOS WIF-encoded secp256k1 private key (legacy base58 format, e.g. "5J...")
     * @returns Object with shape `{ address: string, publicKey: string }` where `address` is always `''`
     *   (EOS uses account names, not derived addresses) and `publicKey` is the legacy EOS public key string (e.g. "EOS6sWW...")
     */
    async getNewAddress(param: NewAddressParams): Promise<any> {
        try {
            const privateKey = stringToPrivateKey(param.privateKey);
            assertBufferLength(privateKey.data, privateKeyDataSize);
            const publicKey = signUtil.secp256k1.publicKeyCreate(
                privateKey.data,
                true
            );
            return Promise.resolve({
                address: '',
                publicKey: publicKeyToLegacyString({
                    type: KeyType.k1,
                    data: publicKey,
                }),
            });
        } catch (e) {}
        return Promise.reject(NewAddressError);
    }

    /**
     * Validates an EOS WIF-encoded private key.
     *
     * @param param - Validation parameters
     * @param param.privateKey - EOS WIF-encoded secp256k1 private key string to validate
     * @returns Object with shape `{ isValid: boolean, privateKey: string }` where `isValid` is `true`
     *   only if the key decodes to exactly 32 non-zero bytes
     */
    async validPrivateKey(param: ValidPrivateKeyParams): Promise<any> {
        let isValid;
        try {
            const privateKey = stringToPrivateKey(param.privateKey);
            isValid =
                privateKey.data.length == privateKeyDataSize &&
                !privateKey.data.every((byte) => byte === 0);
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
     * Validates an EOS account name.
     *
     * @param param - Validation parameters
     * @param param.address - EOS account name to validate (up to 12 chars, `[a-z1-5.]`)
     * @returns Object with shape `{ isValid: boolean, address?: string }` where `isValid` is `true`
     *   if the account name conforms to EOS naming rules
     */
    validAddress(param: ValidAddressParams): Promise<any> {
        try {
            const isValid = checkName(param.address);
            return Promise.resolve({
                isValid: isValid,
                address: param.address,
            });
        } catch (e) {
            return Promise.resolve({
                isValid: false,
            });
        }
    }

    /**
     * Signs an arbitrary message using secp256k1 on behalf of an EOS account.
     *
     * @param params - Signing parameters
     * @param params.privateKey - EOS WIF-encoded secp256k1 private key (legacy WIF base58 format, e.g. "5J...")
     * @param params.message - Arbitrary message payload (string or object); serialized via buildCommonSignMsg before hashing
     * @returns Comma-separated string: `"<signature_hex>,<compressed_public_key_hex>"`.
     *   Split on `','` to extract the 65-byte recoverable ECDSA signature (hex) and the 33-byte compressed public key (hex).
     */
    async signCommonMsg(params: SignCommonMsgParams): Promise<any> {
        let data;
        const privateKey = stringToPrivateKey(params.privateKey);
        const publicKey = signUtil.secp256k1.publicKeyCreate(
            privateKey.data,
            true
        );
        let publicKeyHex = base.toHex(publicKey);
        let sig = await super.signCommonMsg({
            privateKey: base.toHex(privateKey.data),
            publicKey: publicKeyHex,
            message: params.message,
            signType: SignType.Secp256k1,
        });
        return Promise.resolve(`${sig},${publicKeyHex}`);
    }

    /**
     * Signs an EOS transaction, dispatching to transfer, create-account, or pre-serialized signing based on `param.data.type`.
     *
     * @param param - Signing parameters
     * @param param.privateKey - EOS WIF-encoded secp256k1 private key (legacy WIF base58 format, e.g. "5K..." or "5J...")
     * @param param.data - Transaction data; shape depends on `type`:
     * @param param.data.type - Dispatch key: omit or any value other than `1`/`2` → token transfer;
     *   `1` → create account; `2` → sign pre-serialized transaction
     *
     * **Transfer (default, type !== 1 and type !== 2)**
     * @param param.data.from - Sender EOS account name (up to 12 chars, `[a-z1-5.]`)
     * @param param.data.to - Recipient EOS account name; validated via `checkName` before signing
     * @param param.data.amount - Raw token amount as a number or numeric string; formatted with `getAmountString`
     * @param param.data.precision - Decimal places for amount formatting (default `4`)
     * @param param.data.symbol - Token symbol (default `'EOS'`)
     * @param param.data.memo - Transfer memo string
     * @param param.data.contract - Token contract account (default `eosio.token`)
     * @param param.data.common - TAPOS and chain context
     * @param param.data.common.chainId - 32-byte hex chain ID (e.g. EOS mainnet: `"aca376f206b8fc25a6ed44dbdc66547c36c6c33e3a119ffbeaef943642f0e906"`)
     * @param param.data.common.expiration - Transaction expiry as Unix timestamp (seconds) or ISO8601 string; recommended `now + 60s`
     * @param param.data.common.ref_block_num - Lower 16 bits of a recent block number (TAPOS)
     * @param param.data.common.ref_block_prefix - Lower 32 bits of a recent block ID (TAPOS)
     *
     * **Create account (type === 1)**
     * @param param.data.creator - EOS account name of the creator; validated via `checkName`
     * @param param.data.newAccount - New EOS account name to create; validated via `checkName`
     * @param param.data.pubKey - Public key string assigned to the new account (e.g. `"EOS6sWWrSmaagPSxyvrqBKNd4Ta91PGbNVhG9oMK9kNwwzxpDuusu"`)
     * @param param.data.buyRam - RAM purchase params (`{ payer, receiver, quantity }`)
     * @param param.data.delegate - Bandwidth staking params (`{ from, receiver, stakeNet, stakeCPU, transfer }`)
     *
     * **Sign serialized (type === 2)**
     * @param param.data.chainId - 32-byte hex chain ID used in the signing digest
     * @param param.data.serializedTransaction - Hex-encoded or `Uint8Array` serialized transaction bytes
     * @param param.data.requiredKeys - Optional array of required public key strings; one copy of `privateKey` is injected per entry
     *
     * @returns
     * - **Transfer / create account**: JSON string of the signed EOS transaction (contains `signatures` array with `SIG_K1_...` entries)
     * - **Type 2**: `{ signatures: string[], serializedTransaction }` where each signature is a `SIG_K1_...` string
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        if (!param.privateKey) {
            return Promise.reject(InvalidPrivateKeyError);
        }
        try {
            const type = param.data.type;
            if (type === 1) {
                // create account
                const creatorValidation = await this.validAddress({
                    address: param.data.creator,
                });
                const newAccountValidation = await this.validAddress({
                    address: param.data.newAccount,
                });
                if (
                    !creatorValidation.isValid ||
                    !newAccountValidation.isValid
                ) {
                    return Promise.reject(ValidAddressError);
                }

                const createAccountParam: CreateAccountParam = {
                    creator: param.data.creator,
                    newAccount: param.data.newAccount,
                    pubKey: param.data.pubKey,
                    buyRam: {
                        ...param.data.buyRam,
                        quantity: this.getAmountString(
                            param.data.buyRam.quantity
                        ),
                    },
                    delegate: {
                        ...param.data.delegate,
                        stakeNet: this.getAmountString(
                            param.data.delegate.stakeNet
                        ),
                        stakeCPU: this.getAmountString(
                            param.data.delegate.stakeCPU
                        ),
                    },
                    common: {
                        ...param.data.common,
                        privateKey: [param.privateKey],
                    },
                };
                return Promise.resolve(createAccount(createAccountParam));
            } else if (type === 2) {
                let privateKeys: string[] = [];
                if (param.data.requiredKeys) {
                    for (let i = 0; i < param.data.requiredKeys.length; i++) {
                        privateKeys.push(param.privateKey);
                    }
                }
                if (privateKeys.length == 0) {
                    privateKeys.push(param.privateKey);
                }
                const signatures = signSerializedTransaction(
                    param.data.chainId,
                    privateKeys,
                    param.data.serializedTransaction
                );
                return Promise.resolve({
                    signatures: signatures,
                    serializedTransaction: param.data.serializedTransaction,
                });
            } else {
                // transfer
                // Validate to address
                const toValidation = await this.validAddress({
                    address: param.data.to,
                });
                if (!toValidation.isValid) {
                    return Promise.reject(ValidAddressError);
                }

                const transferParam: TransferParam = {
                    from: param.data.from,
                    to: param.data.to,
                    amount: this.getAmountString(
                        param.data.amount,
                        param.data.precision,
                        param.data.symbol
                    ),
                    memo: param.data.memo,
                    contract: param.data.contract,
                    common: {
                        ...param.data.common,
                        privateKey: [param.privateKey],
                    },
                };
                return Promise.resolve(transfer(transferParam));
            }
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    calcTxHash(param: CalcTxHashParams): Promise<string> {
        try {
            const tx =
                typeof param.data === 'string'
                    ? JSON.parse(param.data)
                    : param.data;
            return Promise.resolve(getTxId(tx));
        } catch (e) {
            return Promise.reject(CalcTxHashError);
        }
    }
}

export class WaxWallet extends EosWallet {
    getAmountString(
        amount: string | number,
        precision?: number,
        symbol?: string
    ) {
        precision = precision == null || undefined ? 8 : precision;
        symbol = symbol == null || undefined ? 'WAX' : symbol;
        return toAssetString(Number(amount), precision, symbol);
    }

    /**
     * Returns the BIP44 HD derivation path for WAX at the given account index.
     *
     * @param param - Derivation path parameters
     * @param param.index - Account index (0-based); required
     * @returns BIP44 path string, e.g. "m/44'/14001'/0'/0/0"
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return `m/44'/14001'/0'/0/${param.index}`;
    }
}
