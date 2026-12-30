import type { CryptoKey, NativeSubtle } from './native';

export function nativeSubtle(): NativeSubtle {
    // Structural typing avoids adding DOM globals to the whole Node SDK build.
    const subtle = (
        globalThis as unknown as { crypto?: { subtle?: NativeSubtle } }
    ).crypto?.subtle;
    if (typeof subtle?.getPublicKey !== 'function') {
        throw new Error(
            'ML-DSA requires browser native WebCrypto with ML-DSA and getPublicKey support (Chrome 155+)'
        );
    }
    return subtle;
}

export async function importExpandedPkcs8(
    algorithm: string,
    pkcs8: Uint8Array
): Promise<CryptoKey> {
    // Preserve native NotSupportedError when this browser cannot restore an
    // expanded-only key. Never substitute a synthetic key or a JS signer.
    return nativeSubtle().importKey('pkcs8', pkcs8, algorithm, false, ['sign']);
}
