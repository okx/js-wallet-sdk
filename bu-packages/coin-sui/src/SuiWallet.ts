import {
    CalcTxHashParams,
    DerivePriKeyParams,
    GetDerivedPathParam,
    NewAddressData,
    NewAddressParams,
    SignTxParams,
    ValidAddressData,
    ValidAddressParams,
    BaseWallet,
    CalcTxHashError,
    GenPrivateKeyError,
    NewAddressError,
    SignMsgError,
    base,
    SignTxError,
    ValidPrivateKeyParams,
    ValidPrivateKeyData,
    SignCommonMsgParams,
    SignType,
    InvalidPrivateKeyError,
    ValidAddressError,
} from '@okxweb3/coin-base';
import { signUtil } from '@okxweb3/crypto-lib';
import {
    SuiObjectRef,
    Ed25519Keypair,
    RawSigner,
    getAddressFromPrivate,
    TransactionBlock,
    TransactionBlockDataBuilder,
    encodeSuiPrivateKey,
    tryDecodeSuiPrivateKey,
    isValidSuiAddress,
} from './index';
import { buildPayV2Transaction, PayV2Transaction } from './transaction';

export {
    ValidDuringParams,
    CoinRef,
    PayV2Transaction,
    SUI_GENESIS_TESTNET,
    SUI_GENESIS_MAINNET,
    MIN_GAS_BUDGET,
} from './transaction';

export interface PaySuiTransaction {
    /**
     * use `provider.selectCoinSetWithCombinedBalanceGreaterThanOrEqual` to
     * derive a minimal set of coins with combined balance greater than or
     * equal to (sent amounts + gas budget).
     */
    inputCoins: SuiObjectRef[];
    recipient: string;
    amount: string;
    gasBudget: string;
    // gas price
    gasPrice: string;

    epoch?: number;
}

export const SUI_PRIVATE_KEY_PREFIX = 'suiprivkey';

export type SuiTransactionType = 'raw' | 'paySUI' | 'payV2';

export type SuiSignData = {
    type: SuiTransactionType;
    data: string | PaySuiTransaction | PayV2Transaction;
};


export class SuiWallet extends BaseWallet {
    /**
     * Derives the BIP44 HD path for Sui at the given account index.
     *
     * @param param - Derivation parameters
     * @param param.index - Account index (0-based); required
     * @returns BIP44 path string, e.g. "m/44'/784'/0'/0'/0'"
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return `m/44'/784'/${param.index}'/0'/0'`;
    }

    /**
     * Generates a random Ed25519 private key encoded in Sui Bech32 format.
     *
     * @returns Bech32-encoded Sui private key string prefixed with "suiprivkey"
     */
    async getRandomPrivateKey(): Promise<any> {
        try {
            const privateKeyHex = signUtil.ed25519.ed25519_getRandomPrivateKey(
                false,
                'hex'
            );
            return Promise.resolve(encodeSuiPrivateKey(privateKeyHex));
        } catch (e) {
            return Promise.reject(GenPrivateKeyError);
        }
    }

    /**
     * Derives an Ed25519 private key from a mnemonic and HD path, encoded in Sui Bech32 format.
     *
     * @param param - Derivation parameters
     * @param param.mnemonic - BIP39 mnemonic phrase; required
     * @param param.hdPath - BIP44 derivation path (e.g. "m/44'/784'/0'/0'/0'"); required
     * @returns Bech32-encoded Sui private key string prefixed with "suiprivkey"
     */
    async getDerivedPrivateKey(param: DerivePriKeyParams): Promise<any> {
        try {
            const privateKeyHex =
                await signUtil.ed25519.ed25519_getDerivedPrivateKey(
                    param.mnemonic,
                    param.hdPath,
                    false,
                    'hex'
                );
            return Promise.resolve(encodeSuiPrivateKey(privateKeyHex));
        } catch (e) {
            return Promise.reject(GenPrivateKeyError);
        }
    }

    /**
     * Derives the Sui address and public key from a private key.
     *
     * @param param - Address generation parameters
     * @param param.privateKey - Bech32-encoded Sui private key (suiprivkey1…) or hex-encoded Ed25519 private key; required
     * @returns Object with `address` (0x-prefixed Sui address) and `publicKey` (hex-encoded Ed25519 public key)
     */
    getNewAddress(param: NewAddressParams): Promise<any> {
        try {
            const address = getAddressFromPrivate(
                tryDecodeSuiPrivateKey(param.privateKey)
            );
            let data: NewAddressData = {
                address: address.address,
                publicKey: address.publicKey,
            };
            return Promise.resolve(data);
        } catch (e) {
            return Promise.reject(NewAddressError);
        }
    }

    /**
     * Validates whether a private key is a valid Sui private key.
     *
     * @param param - Validation parameters
     * @param param.privateKey - Bech32-encoded Sui private key (suiprivkey1…) or hex-encoded Ed25519 private key; required
     * @returns Object with `isValid` (boolean) and `privateKey` (the original input string)
     */
    async validPrivateKey(param: ValidPrivateKeyParams): Promise<any> {
        let isValid = true;
        try {
            tryDecodeSuiPrivateKey(param.privateKey);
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
     * Signs an arbitrary message with Ed25519 for Sui identity verification (e.g. wallet ownership proofs).
     *
     * @param params - Signing parameters
     * @param params.privateKey - Hex-encoded Ed25519 private key (32 bytes, 64 hex chars) or Bech32 `suiprivkey1…` string
     * @param params.message - Arbitrary message payload (e.g. `{ walletId: '123456789' }` or `{ text: 'Hello World' }`)
     * @param params.signType - Optional signing algorithm override; defaults to `SignType.ED25519`
     * @returns Base64-encoded Ed25519 signature string
     */
    async signCommonMsg(params: SignCommonMsgParams): Promise<any> {
        const pri = tryDecodeSuiPrivateKey(params.privateKey);
        return super.signCommonMsg({
            privateKey: params.privateKey,
            privateKeyHex: pri,
            message: params.message,
            signType: SignType.ED25519,
            chainName: 'sui',
        });
    }

    /**
     * Signs a Sui personal message (off-chain) with Ed25519.
     * The input must be a raw byte payload as `Uint8Array`; the result includes the intent-prefixed
     * Sui signature suitable for `sui_verifyPersonalMessage`.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded Ed25519 private key (32 bytes, 64 hex chars) or Bech32 `suiprivkey1…` string
     * @param param.data - Raw message bytes as `Uint8Array` (e.g. `base.toUtf8('hello world')`)
     * @returns Base64-encoded Sui personal-message signature string
     */
    async signMessage(param: SignTxParams): Promise<string> {
        if (!param.privateKey) {
            return Promise.reject(`${InvalidPrivateKeyError}: cannot be empty`);
        }

        const validResult = await this.validPrivateKey({
            privateKey: param.privateKey,
        });
        if (!validResult.isValid) {
            return Promise.reject(
                `${InvalidPrivateKeyError}: not valid private key`
            );
        }

        if (!(param.data instanceof Uint8Array)) {
            return Promise.reject(SignMsgError);
        }

        try {
            const message = param.data as Uint8Array;
            const keyPair = Ed25519Keypair.fromSeed(
                base.fromHex(tryDecodeSuiPrivateKey(param.privateKey))
            );
            const signer = new RawSigner(keyPair);
            return Promise.resolve(signer.signMessage({ message: message }));
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    /**
     * Builds and signs a Sui transaction block with Ed25519.
     *
     * Supports three transaction types via `param.data.type`:
     * - `'raw'`: Signs a pre-serialized `TransactionBlock` passed as a base64 string.
     * - `'paySUI'`: Legacy SUI transfer using explicit coin objects. Splits from the gas coin and
     *   transfers to recipient. Requires at least one entry in `inputCoins`.
     * - `'payV2'`: SIP-58 unified transfer with auto coin/balance resolution. Supports SUI and
     *   non-SUI token transfers, gasless (sponsored) mode, and dry-run (`amount='0'`).
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded Ed25519 private key (32 bytes, 64 hex chars) or Bech32 `suiprivkey1…` string
     * @param param.data - `SuiSignData` object with `type` and `data` fields
     * @param param.data.type - Transaction type: `'raw'` | `'paySUI'` | `'payV2'`
     * @param param.data.data - For `'raw'`: base64-encoded serialized `TransactionBlock` bytes.
     *   For `'paySUI'`: `PaySuiTransaction` with `inputCoins`, `recipient`, `amount` (MIST string),
     *   `gasBudget` (MIST string), `gasPrice` (MIST string), and optional `epoch`.
     *   For `'payV2'`: `PayV2Transaction` — see SUI.md §5 for the full field specification.
     * @returns `{ transactionBlockBytes: string, signature: string }` — both base64-encoded
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        try {
            if (!param.privateKey) {
                return Promise.reject(InvalidPrivateKeyError);
            }
            const data: SuiSignData = param.data;
            const keyPair = Ed25519Keypair.fromSeed(
                base.fromHex(tryDecodeSuiPrivateKey(param.privateKey))
            );
            const signer = new RawSigner(keyPair);
            switch (data.type) {
                case 'raw': {
                    const s = data.data as string;
                    const d = base.fromBase64(s);
                    return signer.signTransactionBlock({
                        transactionBlock: d,
                    });
                }
                case 'paySUI': {
                    const s = data.data as PaySuiTransaction;
                    if (!s.inputCoins || s.inputCoins.length === 0) {
                        return Promise.reject(SignTxError);
                    }
                    const validation = await this.validAddress({
                        address: s.recipient,
                    });
                    if (!validation.isValid) {
                        return Promise.reject(ValidAddressError);
                    }
                    const tx = new TransactionBlock();
                    tx.setGasPrice(BigInt(s.gasPrice));
                    tx.setGasBudget(BigInt(s.gasBudget));
                    if (s.epoch != null) {
                        tx.setExpiration({ Epoch: s.epoch });
                    }
                    tx.setGasPayment(s.inputCoins);
                    const sender = await signer.getAddress();
                    tx.setSender(sender);
                    const coin = tx.splitCoins(tx.gas, [
                        tx.pure(BigInt(s.amount)),
                    ]);
                    tx.transferObjects([coin], tx.pure(s.recipient));
                    const transactionBlock = await tx.build();
                    return signer.signTransactionBlock({
                        transactionBlock,
                    });
                }
                case 'payV2': {
                    const s = data.data as PayV2Transaction;
                    const validation = await this.validAddress({
                        address: s.recipient,
                    });
                    if (!validation.isValid) {
                        return Promise.reject(ValidAddressError);
                    }
                    const sender = await signer.getAddress();
                    const tx = buildPayV2Transaction(s, sender);
                    const transactionBlock = await tx.build();
                    return signer.signTransactionBlock({
                        transactionBlock,
                    });
                }
                default:
                    return Promise.reject(SignTxError);
            }
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    /**
     * Validates whether a string is a valid Sui address.
     *
     * @param param - Validation parameters
     * @param param.address - Sui address to validate (0x-prefixed 32-byte hex string); required
     * @returns Object with `isValid` (boolean) and `address` (the original input string)
     */
    validAddress(param: ValidAddressParams): Promise<any> {
        const isValid = isValidSuiAddress(param.address);

        let data: ValidAddressData = {
            isValid,
            address: param.address,
        };
        return Promise.resolve(data);
    }

    async calcTxHash(param: CalcTxHashParams): Promise<string> {
        try {
            const hash = TransactionBlockDataBuilder.getDigestFromBytes(
                base.fromBase64(param.data as string)
            );
            return Promise.resolve(hash);
        } catch (e) {
            return Promise.reject(CalcTxHashError);
        }
    }
}
