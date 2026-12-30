import { nativeSubtle, importExpandedPkcs8 } from './native';
import type { CryptoKeyPair } from './native';
import { requireAlgorithm } from './index';
import type { Algorithm } from './index';

export type PrivateKeyFormat = 'seed' | 'expanded';

function der(tag: number, bytes: Uint8Array): Buffer {
    const length = bytes.length;
    return Buffer.concat([
        Buffer.from(
            length < 128
                ? [tag, length]
                : [tag, 0x82, length >>> 8, length & 255]
        ),
        bytes,
    ]);
}

function expandedPkcs8(algorithm: Algorithm, material: Uint8Array): Buffer {
    const oid = Buffer.from([
        0x60,
        0x86,
        0x48,
        1,
        0x65,
        3,
        4,
        3,
        algorithm === 'ML-DSA-44' ? 17 : 18,
    ]);
    const inner = der(4, material);
    const outer = der(4, inner);
    const body = Buffer.concat([
        Buffer.from([2, 1, 0]),
        der(0x30, der(6, oid)),
        outer,
    ]);
    try {
        return der(0x30, body);
    } finally {
        inner.fill(0);
        outer.fill(0);
        body.fill(0);
    }
}

/** Import raw FIPS 204 material; expanded-only support depends on the backend. */
export async function importPrivateKey(
    algorithm: Algorithm,
    material: Uint8Array,
    format: PrivateKeyFormat = 'seed'
): Promise<CryptoKeyPair> {
    requireAlgorithm(algorithm);
    if (format !== 'seed' && format !== 'expanded') {
        throw new TypeError('private key format must be seed or expanded');
    }
    const size =
        format === 'seed' ? 32 : algorithm === 'ML-DSA-44' ? 2560 : 4032;
    if (!(material instanceof Uint8Array) || material.length !== size) {
        throw new TypeError(
            `ML-DSA ${format} private key must contain ${size} bytes`
        );
    }
    const copy = Buffer.from(material);
    let pkcs8: Buffer | undefined;
    try {
        const subtle = nativeSubtle();
        if (format === 'expanded') pkcs8 = expandedPkcs8(algorithm, copy);
        const privateKey = pkcs8
            ? await importExpandedPkcs8(algorithm, pkcs8)
            : await subtle.importKey('raw-seed', copy, algorithm, false, [
                  'sign',
              ]);
        const publicKey = await subtle.getPublicKey(privateKey, ['verify']);
        return { privateKey, publicKey };
    } finally {
        copy.fill(0);
        pkcs8?.fill(0);
    }
}
