import {
    BaseWallet,
    CalcTxHashParams,
    DerivePriKeyParams,
    GenPrivateKeyError,
    GetDerivedPathParam,
    NewAddressParams,
    NotImplementedError,
    SignCommonMsgParams,
    SignTxError,
    SignTxParams,
    SignType,
    base,
    ValidAddressParams,
    ValidPrivateKeyData,
    ValidPrivateKeyParams,
    NewAddressError,
    ValidAddressError,
} from '@okxweb3/coin-base';
import {
    Account,
    Asset,
    decodeAddressToMuxedAccount,
    encodeMuxedAccount,
    encodeMuxedAccountToAddress,
    Keypair,
    Memo,
    Operation,
    StrKey,
    TransactionBuilder,
} from './lib';
import { signUtil } from '@okxweb3/crypto-lib';
import { convertWithDecimals } from './utils';

export type StellarTxParam = {
    type: 'transfer' | 'changeTrust';
    source: string;
    sequence: string;
    operations?: [];
    fee: string;
    memo?: string;
    asset?: {
        assetName: string;
        issuer: string;
        amount: string;
    };
    toAddress?: string;
    amount?: string;
    decimals: number;
    createAccount?: {
        accountAddress: string;
        startingBalance: string;
    };
    networkPassphrase?: string;
    // preconditions:
    timebounds?: {
        minTime?: Date | number | string;
        maxTime?: Date | number | string;
    };
    ledgerbounds?: {
        minLedger?: number;
        maxLedger?: number;
    };
    minAccountSequence?: string;
    minAccountSequenceAge?: number;
    minAccountSequenceLedgerGap?: number;
    extraSigners?: string[];
};

export type MuxedAddressParam = {
    address: string;
    id: string;
};

export class StellarWallet extends BaseWallet {
    //https://github.com/Lobstrco/stellar-protocol/blob/8cfe955ad6ecf4ce8763ee702eddd5fec882bc92/ecosystem/sep-0005.md?plain=1#L53
    /**
     * Returns the BIP44 HD derivation path for Stellar (SEP-0005).
     *
     * @param param - Derivation path parameters
     * @param param.index - Account index (0-based); required
     * @returns BIP44 path string, e.g. "m/44'/148'/0'"
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return `m/44'/148'/${param.index}'`;
    }

    /**
     * Generates a random Stellar private key encoded as a StrKey secret seed.
     *
     * @returns StrKey-encoded Ed25519 secret seed string (starts with 'S', 56 chars, base32 + CRC-16)
     */
    async getRandomPrivateKey(): Promise<any> {
        try {
            let pri = signUtil.ed25519.ed25519_getRandomPrivateKey(
                false,
                'hex'
            );
            return Promise.resolve(
                StrKey.encodeEd25519SecretSeed(base.fromHex(pri))
            );
        } catch (e) {
            return Promise.reject(GenPrivateKeyError);
        }
    }

    /**
     * Derives a Stellar private key from a mnemonic and HD path, encoded as a StrKey secret seed.
     *
     * @param param - Derivation parameters
     * @param param.mnemonic - BIP39 mnemonic phrase; required
     * @param param.hdPath - BIP44 derivation path string, e.g. "m/44'/148'/0'"; required
     * @returns StrKey-encoded Ed25519 secret seed string (starts with 'S', 56 chars, base32 + CRC-16)
     */
    async getDerivedPrivateKey(param: DerivePriKeyParams): Promise<any> {
        try {
            const key = await signUtil.ed25519.ed25519_getDerivedPrivateKey(
                param.mnemonic,
                param.hdPath,
                false,
                'hex'
            );
            return Promise.resolve(
                StrKey.encodeEd25519SecretSeed(base.fromHex(key))
            );
        } catch (e) {
            return Promise.reject(GenPrivateKeyError);
        }
    }

    /**
     * Validates a Stellar StrKey-encoded private key (secret seed).
     *
     * @param param - Validation parameters
     * @param param.privateKey - StrKey-encoded Ed25519 secret seed to validate (starts with 'S')
     * @returns Object with shape {isValid: boolean, privateKey: string}; isValid is false if the key is malformed or all-zero
     */
    validPrivateKey(param: ValidPrivateKeyParams): Promise<any> {
        let isValid;
        try {
            let k = Keypair.fromSecret(param.privateKey);
            let rawKey = k.rawSecretKey();
            if (rawKey.every((byte) => byte === 0)) {
                isValid = false;
            } else {
                isValid = true;
            }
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
     * Derives the Stellar public address and raw public key from a StrKey-encoded secret seed.
     *
     * @param param - Address generation parameters
     * @param param.privateKey - StrKey-encoded Ed25519 secret seed (starts with 'S', 56 chars, base32 + CRC-16); required
     * @returns Object with shape {address: string, publicKey: string} where address is the G-address and publicKey is the hex-encoded raw public key
     */
    getNewAddress(param: NewAddressParams): Promise<any> {
        try {
            let k = Keypair.fromSecret(param.privateKey);
            let rawKey = k.rawSecretKey();
            if (rawKey.every((byte) => byte === 0)) {
                throw new Error('invalid key');
            }
            return Promise.resolve({
                address: k.publicKey(),
                publicKey: base.toHex(k.rawPublicKey()),
            });
        } catch (error) {
            return Promise.reject(NewAddressError);
        }
    }

    /**
     * Encodes a regular Stellar G-address into a muxed (M-address) account address with an embedded account ID.
     *
     * @param param - Muxed address parameters
     * @param param.address - Base Stellar G-address to be muxed; required
     * @param param.id - Numeric account ID string to embed in the muxed address; required
     * @returns Muxed M-address string
     */
    getMuxedAddress(param: MuxedAddressParam): Promise<any> {
        try {
            if (!param.address) {
                throw new Error('Missing address');
            }
            let muxedAcc = encodeMuxedAccount(param.address, param.id);
            return Promise.resolve(encodeMuxedAccountToAddress(muxedAcc));
        } catch (error) {
            return Promise.reject(NewAddressError);
        }
    }

    //https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0043.md
    /**
     * Signs a personal message on Stellar. Not implemented — SEP-0043 personal message signing is pending.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Stellar StrKey-encoded secret seed (starts with 'S', 56 chars, base32 + CRC-16)
     * @param param.data - Message payload (unused; method always rejects)
     * @returns Always rejects with NotImplementedError
     */
    signMessage(param: SignTxParams): Promise<string> {
        return Promise.reject(NotImplementedError);
    }

    calcTxHash(param: CalcTxHashParams): Promise<string> {
        const tx = TransactionBuilder.fromXDR(
            param.data.tx,
            param.data.networkPassphrase
        );
        return Promise.resolve(base.toHex(tx.hash()));
    }

    /**
     * Builds and signs a Stellar transaction (XDR envelope), returning a base64-encoded XDR string.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Stellar StrKey-encoded secret seed (starts with 'S', 56 chars, base32 + CRC-16)
     * @param param.data - Transaction parameters conforming to StellarTxParam
     * @param param.data.type - Operation type: 'transfer' (payment) or 'changeTrust' (trust line)
     * @param param.data.source - G-address of the source account
     * @param param.data.sequence - Current account sequence number as a string; the built transaction uses sequence + 1
     * @param param.data.fee - Transaction fee in stroops as a string (e.g. '100' = 100 stroops = 0.00001 XLM)
     * @param param.data.decimals - REQUIRED decimal places used to convert raw integer amounts (pass 7 for XLM)
     * @param param.data.networkPassphrase - Stellar network passphrase, e.g. 'Public Global Stellar Network ; September 2015'
     * @param param.data.toAddress - Recipient G-address or M-address (required for type='transfer')
     * @param param.data.amount - XLM amount as a raw integer string in stroops (e.g. '10000000' = 1 XLM); used when no asset is specified
     * @param param.data.asset - Non-XLM asset descriptor; amount is in the asset's raw integer units
     * @param param.data.asset.assetName - Asset code (e.g. 'USDC', 'USD')
     * @param param.data.asset.issuer - G-address of the asset issuer
     * @param param.data.asset.amount - Asset amount as a raw integer string; also used as the trust line limit for type='changeTrust'
     * @param param.data.memo - Optional text memo (UTF-8, max 28 bytes)
     * @param param.data.timebounds - Optional validity window; defaults to {minTime:0, maxTime:0} (no restriction)
     * @returns Base64-encoded XDR transaction envelope string
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        try {
            const txParam = param.data as StellarTxParam;
            let timebounds = txParam.timebounds
                ? txParam.timebounds
                : { minTime: 0, maxTime: 0 };

            const transactionBuilder = new TransactionBuilder(
                new Account(txParam.source, txParam.sequence),
                {
                    fee: txParam.fee,
                    timebounds: timebounds,
                    ledgerbounds: txParam.ledgerbounds,
                    minAccountSequence: txParam.minAccountSequence,
                    minAccountSequenceAge: txParam.minAccountSequenceAge,
                    minAccountSequenceLedgerGap:
                        txParam.minAccountSequenceLedgerGap,
                    extraSigners: txParam.extraSigners,
                    memo: txParam.memo ? Memo.text(txParam.memo) : Memo.none(),
                    networkPassphrase: txParam.networkPassphrase,
                }
            );
            if (!txParam.decimals) {
                return Promise.reject('missing decimals');
            }
            if (txParam.type === 'transfer') {
                if (!txParam.toAddress) {
                    return Promise.reject(ValidAddressError);
                }
                const validation = await this.validAddress({
                    address: txParam.toAddress,
                });
                if (!validation.isValid) {
                    return Promise.reject(ValidAddressError);
                }
                let op;
                if (txParam.asset) {
                    const asset = new Asset(
                        txParam.asset.assetName,
                        txParam.asset.issuer
                    );
                    op = Operation.payment({
                        destination: txParam.toAddress,
                        asset: asset,
                        amount: convertWithDecimals(
                            txParam.asset.amount,
                            txParam.decimals
                        ),
                    });
                } else {
                    if (!txParam.amount) {
                        return Promise.reject('missing amount');
                    }
                    op = Operation.payment({
                        destination: txParam.toAddress,
                        asset: Asset.native(),
                        amount: convertWithDecimals(
                            txParam.amount,
                            txParam.decimals
                        ),
                    });
                }
                transactionBuilder.addOperation(op);
            } else if (txParam.type === 'changeTrust') {
                if (!txParam.asset) {
                    return Promise.reject('missing asset');
                }
                const asset = new Asset(
                    txParam.asset.assetName,
                    txParam.asset.issuer
                );
                // Create trustline
                let op = Operation.changeTrust({
                    asset: asset,
                    limit: convertWithDecimals(
                        txParam.asset.amount,
                        txParam.decimals
                    ),
                });
                transactionBuilder.addOperation(op);
            } else {
                return Promise.reject('invalid tx type');
            }
            let transaction = transactionBuilder.build();
            if (param.privateKey) {
                let kp = Keypair.fromSecret(param.privateKey);
                transaction.sign(kp);
            }
            return Promise.resolve(transaction.toXDR());
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    /**
     * Signs an arbitrary message with the Ed25519 private key and returns a hex-encoded 64-byte signature.
     *
     * @param params - Signing parameters (SignCommonMsgParams)
     * @param params.privateKey - Stellar StrKey-encoded secret seed (starts with 'S', 56 chars, base32 + CRC-16)
     * @param params.message - Message to sign; may be a string or object (serialized before signing)
     * @param params.signType - Optional signing algorithm override; defaults to SignType.ED25519
     * @returns Hex-encoded Ed25519 signature (128 hex chars = 64 bytes)
     */
    async signCommonMsg(params: SignCommonMsgParams): Promise<any> {
        let k = Keypair.fromSecret(params.privateKey);
        return super.signCommonMsg({
            privateKey: params.privateKey,
            privateKeyHex: base.toHex(k.rawSecretKey()),
            message: params.message,
            signType: SignType.ED25519,
        });
    }

    /**
     * Validates a Stellar address, accepting both regular G-addresses and muxed M-addresses.
     *
     * @param param - Validation parameters
     * @param param.address - Stellar address string to validate (G-address or M-address)
     * @returns Object with shape {isValid: boolean, address: string}; isValid is true if the address decodes as a valid Ed25519 public key or muxed account
     */
    validAddress(param: ValidAddressParams): Promise<any> {
        let isValid: boolean;
        try {
            // Try to decode as Ed25519 public key (regular Stellar address)
            StrKey.decodeEd25519PublicKey(param.address);
            isValid = true;
        } catch (e) {
            try {
                // Try to decode as muxed account address
                decodeAddressToMuxedAccount(param.address);
                isValid = true;
            } catch (e) {
                isValid = false;
            }
        }

        return Promise.resolve({
            isValid: isValid,
            address: param.address,
        });
    }
}
