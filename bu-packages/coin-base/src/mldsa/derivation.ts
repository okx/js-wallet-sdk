import { hmacSHA512 } from '../base/hmac';
import { importPrivateKey } from './privateKey';
import type { CryptoKeyPair } from './native';
import { SLIP10Node } from '@metamask/key-tree';
import { requireAlgorithm } from './index';
import type { Algorithm } from './index';

/**
 * PR #1968 derivation using MetaMask SLIP-0010 and native FIPS 204 expansion.
 * Draft revision: https://github.com/tectonic-labs/slips/blob/62fb9f40b1cccc7bd905ce1a5afeb0e731448206/slip-0010.md
 * The caller prepares a 16–64 byte master seed and encoded hardened indices.
 * An empty index array derives the master key. Caller inputs are not modified.
 */
export async function deriveKey(
    algorithm: Algorithm,
    masterSeed: Uint8Array,
    indices: readonly number[]
): Promise<CryptoKeyPair> {
    requireAlgorithm(algorithm);
    if (masterSeed.length < 16 || masterSeed.length > 64) {
        throw new Error('SLIP-0010 master seed must contain 16 to 64 bytes');
    }
    const path = [...indices];
    if (path.length > 255)
        throw new Error('derivation must contain at most 255 hardened indices');
    for (const index of path) {
        if (
            !Number.isInteger(index) ||
            index < 0x80000000 ||
            index > 0xffffffff
        )
            throw new Error('every derivation index must be a hardened uint32');
    }
    const root = hmacSHA512(algorithm + ' seed', masterSeed);
    try {
        const master = await SLIP10Node.fromExtendedKey({
            // Reuse Ed25519's hardened SLIP-0010 seed derivation; the final
            // node seed is expanded into an ML-DSA key pair, not an Ed25519 key.
            curve: 'ed25519',
            depth: 0,
            index: 0,
            parentFingerprint: 0,
            privateKey: Uint8Array.from(root.subarray(0, 32)),
            chainCode: Uint8Array.from(root.subarray(32)),
        });
        const children = path.map(
            (index) => `slip10:${index - 0x80000000}'` as const
        );
        const node = children.length ? await master.derive(children) : master;
        // Only its 32-byte node seed is used; SDK Ed25519 public keys and
        // fingerprints are unrelated metadata and are never exported as ML-DSA.
        const seed = node.privateKeyBytes;
        if (!seed) throw new Error('HD SDK returned no private node seed');
        try {
            return await importPrivateKey(algorithm, seed);
        } finally {
            seed.fill(0);
        }
    } finally {
        root.fill(0);
    }
}
