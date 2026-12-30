import {
    BaseWallet,
    GetDerivedPathParam,
    NewAddressParams,
    ValidAddressParams,
    SignTxParams,
    NotImplementedError,
    ValidAddressData,
    secp256k1SignTest,
    GenPrivateKeyError,
    DerivePriKeyParams,
    base,
    ValidPrivateKeyParams,
    ValidPrivateKeyData,
    SignCommonMsgParams,
    buildCommonSignMsg,
    SignType,
    SignTxError,
    InvalidPrivateKeyError,
} from '@okxweb3/coin-base';
import { bip32, bip39 } from '@okxweb3/crypto-lib';
import {
    encrypt,
    decrypt,
    npubEncode,
    nsecFromPrvKey,
    decodeBytes,
    nsec,
    nostrHdp,
} from './nostrassets';
import * as crypto from 'crypto';
import { Event, getEventHash, getSignature } from './event';
import { getPublicKey } from './keys';

export enum nipOpType {
    NIP04_Encrypt = 1,
    NIP04_Decrypt = 2,
}

export class CryptTextParams {
    /**
     * Constructs a CryptTextParams instance.
     * @param type
     * @param pubkey
     * @param text
     */
    public constructor(
        public readonly type: nipOpType,
        public readonly pubkey: string,
        public readonly text: string
    ) {}
}

export interface CryptTextParamsSES {
    type: nipOpType;
    pubkey: string;
    text: string;
    isCryptText: boolean;
}

// @ts-ignore
if (typeof crypto !== 'undefined' && !crypto.subtle && crypto.webcrypto) {
    // @ts-ignore
    crypto.subtle = crypto.webcrypto.subtle;
}
export const NewAddressError = 'generate address error';
export type NewAddressData = {
    address: string;
    publicKey?: string;
};

export class NostrAssetsWallet extends BaseWallet {
    /**
     * Returns the BIP44 HD derivation path for Nostr Assets (coin type 1237).
     *
     * @param param - Derivation path parameters
     * @param param.index - Account index (0-based); required
     * @returns BIP44 path string, e.g. "m/44'/1237'/0'/0/0"
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return `m/44'/1237'/${param.index}'/0/0`;
    }

    /**
     * Derives a Nostr private key (nsec bech32) from a mnemonic and HD path.
     *
     * @param param - Derivation parameters
     * @param param.mnemonic - BIP-39 mnemonic phrase; required
     * @param param.hdPath - BIP44 HD path string (e.g. "m/44'/1237'/0'/0/0"); required
     * @returns nsec bech32-encoded secp256k1 private key string (e.g. "nsec1...")
     */
    getDerivedPrivateKey(param: DerivePriKeyParams): Promise<any> {
        return bip39
            .mnemonicToSeedV2(param.mnemonic)
            .then((masterSeed: Buffer) => {
                let childKey = bip32.fromSeedV2(masterSeed, param.hdPath);
                if (childKey.privateKey) {
                    return Promise.resolve(
                        nsecFromPrvKey(base.toHex(childKey.privateKey, false))
                    );
                } else {
                    return Promise.reject(GenPrivateKeyError);
                }
            })
            .catch((e) => {
                return Promise.reject(GenPrivateKeyError);
            });
    }

    /**
     * Generates a cryptographically random Nostr private key.
     *
     * @returns nsec bech32-encoded secp256k1 private key string (e.g. "nsec1...")
     */
    getRandomPrivateKey(): Promise<any> {
        try {
            while (true) {
                const privateKey = base.randomBytes(32);
                if (secp256k1SignTest(privateKey)) {
                    return Promise.resolve(
                        nsecFromPrvKey(base.toHex(privateKey, false))
                    );
                }
            }
        } catch (e) {}
        return Promise.reject(GenPrivateKeyError);
    }

    /**
     * Derives the Nostr npub address and raw public key from an nsec private key.
     *
     * @param param - Address generation parameters
     * @param param.privateKey - nsec bech32-encoded secp256k1 private key (e.g. "nsec1..."); required
     * @returns Object with shape `{ address: string, publicKey: string }` where address is the npub bech32 string and publicKey is the 32-byte hex x-only public key
     */
    async getNewAddress(param: NewAddressParams): Promise<any> {
        try {
            const [c, d] = base.fromBech32(param.privateKey);
            let valid = nsec == c;
            if (!valid) {
                return Promise.reject('invalid privateKey');
            }
            let pub = getPublicKey(base.toHex(d, false));
            const data: NewAddressData = {
                address: npubEncode(pub),
                publicKey: pub,
            };
            return Promise.resolve(data);
        } catch (e) {
            return Promise.reject(e);
        }
    }

    /**
     * Validates whether a private key is a well-formed nsec bech32 key.
     *
     * @param param - Validation parameters
     * @param param.privateKey - Private key string to validate; required
     * @returns Object with shape `{ isValid: boolean, privateKey: string }` where isValid is true only if the key decodes as an nsec bech32 string
     */
    async validPrivateKey(param: ValidPrivateKeyParams): Promise<any> {
        const [c] = base.fromBech32(param.privateKey);
        let isValid = nsec == c;
        const data: ValidPrivateKeyData = {
            isValid: isValid,
            privateKey: param.privateKey,
        };
        return Promise.resolve(data);
    }

    /**
     * Validates whether an address is a well-formed Nostr npub bech32 address.
     *
     * @param param - Validation parameters
     * @param param.address - Address string to validate; required
     * @returns Object with shape `{ isValid: boolean, address: string }` where isValid is true only if the address decodes as an npub bech32 string
     */
    async validAddress(param: ValidAddressParams): Promise<any> {
        var valid = false;
        try {
            const [c] = base.fromBech32(param.address);
            valid = nostrHdp == c;
        } catch (e) {
            // invalid address is reported via isValid
        }
        const data: ValidAddressData = {
            isValid: valid,
            address: param.address,
        };
        return Promise.resolve(data);
    }

    /**
     * Signs a common message with secp256k1 using the nsec bech32 private key.
     *
     * @param params - Signing parameters
     * @param params.privateKey - nsec bech32-encoded secp256k1 private key (e.g. "nsec1...")
     * @param params.message - Arbitrary message object or string to sign
     * @param params.signType - Optional signing algorithm override (defaults to Secp256k1)
     * @returns Hex-encoded Schnorr signature string (128 hex characters)
     */
    async signCommonMsg(params: SignCommonMsgParams): Promise<any> {
        const [, d] = base.fromBech32(params.privateKey);
        return super.signCommonMsg({
            privateKey: params.privateKey,
            privateKeyHex: base.toHex(d, false),
            message: params.message,
            signType: SignType.Secp256k1,
        });
    }

    /**
     * Signs a Nostr event (BIP-340 Schnorr) or performs NIP-04 encrypt/decrypt, depending on param.data.
     *
     * When param.data.isCryptText is true, routes to the NIP-04 encryption/decryption path.
     * Otherwise, treats param.data as a Nostr Event and computes pubkey, id, and sig in-place.
     *
     * @param param - Signing parameters
     * @param param.privateKey - nsec bech32-encoded secp256k1 private key (e.g. "nsec1...")
     * @param param.data - Either a Nostr Event object or a CryptTextParamsSES for NIP-04 operations
     * @param param.data.kind - (Event path) Nostr event kind (0=metadata, 1=text note, 4=encrypted DM, etc.)
     * @param param.data.content - (Event path) Event content string
     * @param param.data.tags - (Event path) 2D string array of event tags (e-tags, p-tags, etc.)
     * @param param.data.created_at - (Event path) Unix timestamp in seconds
     * @param param.data.pubkey - (Event path, optional) 32-byte hex x-only public key; auto-derived if absent
     * @param param.data.id - (Event path, optional) SHA-256 event hash hex; auto-computed if absent
     * @param param.data.isCryptText - (NIP-04 path) Must be true to enter the encrypt/decrypt path
     * @param param.data.type - (NIP-04 path) nipOpType.NIP04_Encrypt (1) or nipOpType.NIP04_Decrypt (2)
     * @param param.data.pubkey - (NIP-04 path) 32-byte hex x-only public key of the counterpart
     * @param param.data.text - (NIP-04 path) Plaintext to encrypt, or "<ciphertext>?iv=<iv>" to decrypt
     * @returns For event signing: the mutated Event object with pubkey, id, and sig populated.
     *          For NIP-04 encrypt: "<base64-ciphertext>?iv=<base64-iv>" string.
     *          For NIP-04 decrypt: the decrypted plaintext string.
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        try {
            if (!param.privateKey) {
                return Promise.reject(InvalidPrivateKeyError);
            }
            // Handle NIP-04 encryption/decryption operations
            if (
                Object.prototype.toString.call(param.data) ===
                    '[object Object]' &&
                param.data.isCryptText
            ) {
                const textParams = param.data as CryptTextParamsSES;
                switch (textParams.type) {
                    case nipOpType.NIP04_Decrypt:
                        return Promise.resolve(
                            await decrypt(
                                param.privateKey,
                                textParams.pubkey,
                                textParams.text
                            )
                        );
                    case nipOpType.NIP04_Encrypt:
                        return Promise.resolve(
                            await encrypt(
                                param.privateKey,
                                textParams.pubkey,
                                textParams.text
                            )
                        );
                    default:
                        return Promise.reject(NotImplementedError);
                }
            }

            // Handle event signing
            const prv = decodeBytes(nsec, param.privateKey);
            const event = param.data as Event;

            if (!event.pubkey) {
                event.pubkey = getPublicKey(prv);
            }
            if (!event.id) {
                event.id = getEventHash(event);
            }

            event.sig = getSignature(event, prv);
            return Promise.resolve(event);
        } catch (error) {
            return Promise.reject(SignTxError);
        }
    }
}
