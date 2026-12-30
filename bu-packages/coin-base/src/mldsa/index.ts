import { nativeSubtle } from './native';
import type { CryptoKey, CryptoKeyPair } from './native';
export const ALGORITHM = 'ML-DSA-44';
export const PUBLIC_KEY_SIZE = 1312;
export const SIGNATURE_SIZE = 2420;
export const PARAMETERS = {
    'ML-DSA-44': {
        publicKeySize: PUBLIC_KEY_SIZE,
        signatureSize: SIGNATURE_SIZE,
    },
    'ML-DSA-65': { publicKeySize: 1952, signatureSize: 3309 },
} as const;
export type Algorithm = keyof typeof PARAMETERS;

export function requireAlgorithm(value: string): Algorithm {
    if (value !== 'ML-DSA-44' && value !== 'ML-DSA-65') {
        throw new Error(`unsupported algorithm: ${value}`);
    }
    return value;
}

export async function generateKey(
    algorithm: Algorithm
): Promise<CryptoKeyPair> {
    // The native backend supplies secure randomness and non-extractable keys.
    return nativeSubtle().generateKey(requireAlgorithm(algorithm), false, [
        'sign',
        'verify',
    ]);
}

export async function exportPublicKey(key: CryptoKey): Promise<Buffer> {
    return Buffer.from(await nativeSubtle().exportKey('raw-public', key));
}

export async function sign(
    algorithm: Algorithm,
    privateKey: CryptoKey,
    message: Uint8Array,
    context: Uint8Array = new Uint8Array()
): Promise<Buffer> {
    requireAlgorithm(algorithm);
    if (privateKey.algorithm.name !== algorithm)
        throw new Error('algorithm does not match private key');
    if (context.length > 255)
        throw new Error('context must be at most 255 bytes');
    return Buffer.from(
        await nativeSubtle().sign(
            { name: algorithm, context: Buffer.from(context) },
            privateKey,
            Buffer.from(message)
        )
    );
}

export async function verify(
    algorithm: Algorithm,
    publicKey: Uint8Array,
    message: Uint8Array,
    context: Uint8Array,
    signature: Uint8Array
): Promise<boolean> {
    if (algorithm !== 'ML-DSA-44' && algorithm !== 'ML-DSA-65') return false;
    const sizes = PARAMETERS[algorithm];
    if (
        publicKey.length !== sizes.publicKeySize ||
        signature.length !== sizes.signatureSize ||
        context.length > 255
    ) {
        return false;
    }
    const key = await nativeSubtle().importKey(
        'raw-public',
        Buffer.from(publicKey),
        algorithm,
        false,
        ['verify']
    );
    return nativeSubtle().verify(
        { name: algorithm, context: Buffer.from(context) },
        key,
        Buffer.from(signature),
        Buffer.from(message)
    );
}

export type { CryptoKey, CryptoKeyPair } from './native';
export { deriveKey } from './derivation';
export { importPrivateKey } from './privateKey';
export type { PrivateKeyFormat } from './privateKey';
