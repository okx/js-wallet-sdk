import {
    BaseWallet,
    CalcTxHashParams,
    GenPrivateKeyError,
    GetDerivedPathParam,
    isHexStr,
    NewAddressError,
    NewAddressParams,
    SignCommonMsgParams,
    SignTxError,
    SignTxParams,
    SignType,
    ValidAddressParams,
    ValidPrivateKeyData,
    ValidPrivateKeyParams,
    VerifyMessageParams,
    InvalidPrivateKeyError,
} from '@okxweb3/coin-base';
import { base } from '@okxweb3/coin-base';
import { hashes, Wallet } from 'xrpl';
import {
    convertTxParam,
    createWallet,
    DerivePriKeyParams,
    isEd25519PrivateKey,
    isInValidAddress,
    SignMessageRequest,
    transferMsgPayload,
    VerifyMessageSig,
    XrpParam,
} from './common';
import {
    PREFIX_ED25519,
    PREFIX_SECP256K1,
    ZERO_SEED_ED25519,
    ZERO_SEED_SECP256,
} from './const';
import { sign, verify } from 'ripple-keypairs';

export class XrpWallet extends BaseWallet {
    /**
     * Returns the BIP44 derivation path for XRP at the given account index.
     *
     * @param param - Derivation parameters
     * @param param.index - Account index (0-based); required
     * @returns BIP44 path string, e.g. "m/44'/144'/0'/0/0"
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return `m/44'/144'/0'/0/${param.index}`;
    }

    /**
     * Generates a random XRP wallet and returns its hex-encoded private key.
     *
     * @returns Hex-encoded private key string (66 chars, prefixed with `00` for secp256k1 or `ED` for ed25519)
     */
    async getRandomPrivateKey(): Promise<any> {
        try {
            const w = Wallet.generate();
            return Promise.resolve(w.privateKey);
        } catch (e) {
            return Promise.reject(GenPrivateKeyError);
        }
    }

    /**
     * Derives an XRP private key from a mnemonic phrase and HD path using the xrpl `Wallet.fromMnemonic` method.
     *
     * @param param - Derivation parameters
     * @param param.mnemonic - BIP39 or RFC-1751 mnemonic phrase (minimum 12 words); required
     * @param param.hdPath - BIP44 derivation path string (e.g. "m/44'/144'/0'/0/0"); required
     * @param param.masterAddress - Optional master address to associate with the derived wallet
     * @param param.mnemonicEncoding - Optional encoding of the mnemonic: `'bip39'` or `'rfc1751'`
     * @param param.algorithm - Optional ECDSA algorithm override (`'ecdsa-secp256k1'` or `'ed25519'`)
     * @returns Hex-encoded private key string (66 chars, prefixed with `00` for secp256k1 or `ED` for ed25519)
     */
    async getDerivedPrivateKey(param: DerivePriKeyParams): Promise<any> {
        try {
            const words = param.mnemonic.split(' ');
            if (words.length < 12) {
                return Promise.reject(GenPrivateKeyError);
            }
            const w = Wallet.fromMnemonic(param.mnemonic, {
                derivationPath: param.hdPath,
                masterAddress: param.masterAddress,
                mnemonicEncoding: param.mnemonicEncoding,
                algorithm: param.algorithm,
            });
            return w.privateKey;
        } catch (e) {
            return Promise.reject(GenPrivateKeyError);
        }
    }

    /**
     * Validates an XRP private key (hex-encoded or base58 seed) and returns its validity status.
     *
     * @param param - Validation parameters
     * @param param.privateKey - Hex-encoded private key (66-char, prefixed `00` or `ED`) or Ripple base58 seed string; required
     * @returns Object `{ isValid: boolean, privateKey: string }` — `isValid` is true when the key is non-zero and properly prefixed
     */
    validPrivateKey(param: ValidPrivateKeyParams): Promise<any> {
        const data: ValidPrivateKeyData = {
            isValid: this.checkPrivateKey(param.privateKey),
            privateKey: param.privateKey,
        };
        return Promise.resolve(data);
    }

    checkPrivateKey(privateKey: string) {
        if (isHexStr(privateKey)) {
            // Either a 32-bit seed or a full 64-bit private key
            const keyBytes = base.fromHex(privateKey.toLowerCase());
            if (keyBytes.every((byte) => byte === 0)) {
                return false;
            }
            if (keyBytes.length == 33) {
                if (
                    !privateKey.toUpperCase().startsWith(PREFIX_ED25519) &&
                    !privateKey.toUpperCase().startsWith(PREFIX_SECP256K1)
                ) {
                    return false;
                }
                return keyBytes.slice(1).some((b) => b !== 0);
            }
            return false;
        } else {
            if (
                privateKey.toLowerCase() == ZERO_SEED_ED25519.toLowerCase() ||
                privateKey.toLowerCase() == ZERO_SEED_SECP256.toLowerCase()
            ) {
                return false;
            }
            try {
                const w = Wallet.fromSeed(privateKey);
                return !isInValidAddress(w.address);
            } catch (e) {
                return false;
            }
        }
    }

    /**
     * Derives the XRP classic address and public key from a private key or seed.
     *
     * @param param - Address generation parameters
     * @param param.privateKey - Hex-encoded private key (66-char, prefixed `00` for secp256k1 or `ED` for ed25519) or Ripple base58 seed string; required
     * @param param.addressType - Optional address type hint passed to `createWallet`
     * @returns Object `{ address: string, publicKey: string }` — `address` is the classic r-address; `publicKey` is the hex-encoded compressed public key
     */
    getNewAddress(param: NewAddressParams): Promise<any> {
        try {
            if (!this.checkPrivateKey(param.privateKey)) {
                return Promise.reject(NewAddressError);
            }
            const w = createWallet(param.privateKey, param.addressType);
            if (isInValidAddress(w.address)) {
                return Promise.reject(NewAddressError);
            }
            return Promise.resolve({
                address: w.address,
                publicKey: w.publicKey,
            });
        } catch (e) {
            return Promise.reject(NewAddressError);
        }
    }

    /**
     * Signs an XRP Ledger transaction and returns the serialized signed blob and transaction hash.
     *
     * @param param - Signing parameters
     * @param param.privateKey - 66-char hex-encoded secp256k1 private key (prefix `00`) or ed25519 private key (prefix `ED`), or a Ripple base58 seed string
     * @param param.data - XRP transaction object (ripple-lib / xrpl format)
     * @param param.data.type - Transaction type string (e.g. `'transfer'`, `'TrustSet'`)
     * @param param.data.base.account - Sender classic r-address
     * @param param.data.base.fee - Transaction fee in drops as a string (min `'12'`; `AccountDelete` requires `'2000000'`)
     * @param param.data.base.sequence - Account sequence number (starts at 1 on first funding, fetch from ledger before signing)
     * @param param.data.base.lastLedgerSequence - Expiry ledger index; strongly recommended to prevent indefinitely-valid transactions
     * @param param.data.data.amount - Amount in drops as a string integer (1 XRP = 1,000,000 drops), or an issued-currency object `{currency, issuer, value}`
     * @param param.data.data.destination - Recipient classic r-address or X-address (X-addresses are decoded automatically)
     * @param param.data.data.destinationTag - Optional uint32 tag; required when the destination account has `asfRequireDest` set
     * @returns Object `{ tx_blob: string, hash: string }` — `tx_blob` is the hex-encoded signed transaction; `hash` is the uppercase hex transaction ID
     */
    signTransaction(param: SignTxParams): Promise<any> {
        try {
            if (!param.privateKey) {
                return Promise.reject(InvalidPrivateKeyError);
            }
            const privateKey = param.privateKey;
            const w = createWallet(privateKey);
            const xrpParam = param.data as XrpParam;
            const tx = convertTxParam(xrpParam, w.address);
            return Promise.resolve(w.sign(tx));
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    /**
     * Validates an XRP address (classic r-address or mainnet X-address).
     *
     * @param param - Validation parameters
     * @param param.address - XRP address string to validate; classic addresses start with `r`, mainnet X-addresses start with `X`; required
     * @returns Object `{ isValid: boolean, address: string }` — `isValid` is false for testnet X-addresses (prefix `T`) and malformed addresses
     */
    validAddress(param: ValidAddressParams): Promise<any> {
        // Accept classic addresses (r prefix) and mainnet X-addresses (X prefix)
        // Reject testnet X-addresses (T prefix)
        // Note: 'r' addresses can be on both mainnet and testnet, but we accept them
        const hasValidPrefix =
            param.address.startsWith('r') || param.address.startsWith('X');
        const isValid = !isInValidAddress(param.address) && hasValidPrefix;

        return Promise.resolve({
            isValid,
            address: param.address,
        });
    }

    // get tx hash by raw transaction
    calcTxHash(param: CalcTxHashParams): Promise<string> {
        return Promise.resolve(hashes.hashSignedTx(param.data));
    }

    /**
     * Signs a structured message payload using the ripple-keypairs `sign()` primitive and returns the hex-encoded signature.
     *
     * @param param - Signing parameters
     * @param param.privateKey - 66-char hex-encoded secp256k1 private key (prefix `00`) or ed25519 private key (prefix `ED`), or a Ripple base58 seed string
     * @param param.data - Message object to sign
     * @param param.data.messageId - Unique identifier for the signing request
     * @param param.data.url - Origin URL of the request (may be empty string)
     * @param param.data.title - Human-readable title (may be empty string)
     * @param param.data.favicon - Favicon URL or null/undefined
     * @param param.data.message - The message content string to sign (may be empty string)
     * @returns Uppercase hex-encoded signature string produced by ripple-keypairs `sign()`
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
        const w = createWallet(param.privateKey);
        const msg = param.data as SignMessageRequest;
        return Promise.resolve(
            sign(transferMsgPayload(msg), w.privateKey).toString()
        );
    }

    verifyMessage(param: VerifyMessageParams): Promise<boolean> {
        const msg = param.data as VerifyMessageSig;
        return Promise.resolve(
            verify(
                transferMsgPayload(msg.message),
                param.signature,
                msg.publicKey
            )
        );
    }

    /**
     * Signs an arbitrary JSON message with either ed25519 or secp256k1 depending on the private key prefix, dispatching to the base class `signCommonMsg`.
     *
     * @param params - Signing parameters (SignCommonMsgParams)
     * @param params.privateKey - 66-char hex-encoded secp256k1 private key (prefix `00`) or ed25519 private key (prefix `ED`), or a Ripple base58 seed string; algorithm is detected automatically from the prefix
     * @param params.message - Arbitrary JSON-serializable object to sign
     * @param params.signType - Optional SignType override; if omitted the algorithm is derived from the key prefix (`ED` → SignType.ED25519, `00` → SignType.Secp256k1)
     * @returns Hex-encoded signature string
     */
    signCommonMsg(params: SignCommonMsgParams): Promise<any> {
        const w = createWallet(params.privateKey);
        if (w.privateKey.length != 66) {
            return Promise.reject('Invalid private key');
        }
        if (isEd25519PrivateKey(w.privateKey)) {
            return super.signCommonMsg({
                privateKey: w.privateKey,
                privateKeyHex: w.privateKey.slice(2),
                message: params.message,
                signType: SignType.ED25519,
            });
        } else {
            return super.signCommonMsg({
                privateKey: w.privateKey,
                privateKeyHex: w.privateKey.slice(2),
                message: params.message,
                signType: SignType.Secp256k1,
            });
        }
    }
}
