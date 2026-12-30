import type { CryptoKey, NativeSubtle } from './native';
import {
    nativeSubtle as browserSubtle,
    importExpandedPkcs8 as browserImportExpandedPkcs8,
} from './platform.browser';

function isNodeRuntime(): boolean {
    return (
        typeof process !== 'undefined' &&
        process.release?.name === 'node' &&
        typeof process.versions?.node === 'string'
    );
}

export function nativeSubtle(): NativeSubtle {
    // A global crypto object alone cannot distinguish browsers from modern Node.
    // process polyfills without Node's runtime metadata remain on the web path.
    if (!isNodeRuntime()) return browserSubtle();
    const subtle = require('crypto').webcrypto?.subtle;
    if (typeof subtle?.getPublicKey !== 'function') {
        throw new Error(
            'ML-DSA requires Node.js >=24.8 with native WebCrypto ML-DSA support'
        );
    }
    return subtle;
}

interface NativeKeyObject {
    toCryptoKey(
        algorithm: string,
        extractable: boolean,
        usages: string[]
    ): CryptoKey;
}

export async function importExpandedPkcs8(
    algorithm: string,
    pkcs8: Uint8Array
): Promise<CryptoKey> {
    if (!isNodeRuntime()) return browserImportExpandedPkcs8(algorithm, pkcs8);
    const { createPrivateKey } = require('crypto') as {
        createPrivateKey(options: {
            key: Uint8Array;
            format: 'der';
            type: 'pkcs8';
        }): NativeKeyObject;
    };
    let key: NativeKeyObject;
    try {
        // Some Node releases reject expanded-only PKCS#8 in subtle.importKey.
        // OpenSSL's KeyObject decoder validates it before public conversion.
        key = createPrivateKey({ key: pkcs8, format: 'der', type: 'pkcs8' });
    } catch {
        const error = new Error('Invalid ML-DSA expanded private key');
        error.name = 'DataError';
        throw error;
    }
    return key.toCryptoKey(algorithm, false, ['sign']);
}
