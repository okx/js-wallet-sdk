/** Native WebCrypto key metadata, compatible with older Node type declarations. */
export interface CryptoKey {
    readonly algorithm: { name: string };
    readonly extractable: boolean;
    readonly type: 'private' | 'public' | 'secret';
    // Match native DOM CryptoKey structurally, without requiring DOM lib types.
    readonly usages: string[];
}

export interface CryptoKeyPair {
    privateKey: CryptoKey;
    publicKey: CryptoKey;
}

/** Shared native WebCrypto surface; compatible with older Node declarations. */
export interface NativeSubtle {
    generateKey(
        algorithm: string,
        extractable: boolean,
        usages: string[]
    ): Promise<CryptoKeyPair>;
    exportKey(format: string, key: CryptoKey): Promise<ArrayBuffer>;
    importKey(
        format: string,
        data: Uint8Array,
        algorithm: string,
        extractable: boolean,
        usages: string[]
    ): Promise<CryptoKey>;
    getPublicKey(key: CryptoKey, usages: string[]): Promise<CryptoKey>;
    sign(
        algorithm: { name: string; context: Uint8Array },
        key: CryptoKey,
        message: Uint8Array
    ): Promise<ArrayBuffer>;
    verify(
        algorithm: { name: string; context: Uint8Array },
        key: CryptoKey,
        signature: Uint8Array,
        message: Uint8Array
    ): Promise<boolean>;
}

// Browser-aware bundlers replace platform.js through the package browser map.
// Both implementations resolve their backend only when an operation is called.
export { nativeSubtle, importExpandedPkcs8 } from './platform';
