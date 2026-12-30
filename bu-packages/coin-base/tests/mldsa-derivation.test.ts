import { strict as assert } from 'assert';
import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { deriveKey } from '../src/mldsa';
import { exportPublicKey, sign, verify } from '../src/mldsa';
import type { Algorithm } from '../src/mldsa';

interface Vector {
    algorithm: Algorithm;
    path: string;
    publicKeySha256: string;
}
const {
    vectors,
}: { vectors: Vector[] } = require('./testdata/slip10-pr1968.json');

describe('mldsa derivation', () => {
    test('deriveKey + snapshots the path before asynchronous work', async () => {
        const seed = Uint8Array.from({ length: 16 }, (_, i) => i);
        for (const algorithm of ['ML-DSA-44', 'ML-DSA-65'] as const) {
            const path = [0x80000000];
            const pending = deriveKey(algorithm, seed, path);
            path[0] = 0x80000001;

            const actual = await pending;
            const expected = await deriveKey(algorithm, seed, [0x80000000]);
            assert.deepEqual(
                await exportPublicKey(actual.publicKey),
                await exportPublicKey(expected.publicKey)
            );
        }
    });

    test('deriveKey + matches all pinned PR #1968 public-key vectors', async () => {
        assert.equal(vectors.length, 12);
        const input = Uint8Array.from({ length: 16 }, (_, i) => i); // Published vector 1, never a real wallet input.
        for (const vector of vectors) {
            // Fixture paths are trusted public metadata; the SDK accepts indices.
            const indices = vector.path
                .split('/')
                .slice(1)
                .map((part) => Number(part.slice(0, -1)) + 0x80000000);
            const keys = await deriveKey(vector.algorithm, input, indices);
            const publicKey = await exportPublicKey(keys.publicKey);
            assert.equal(
                createHash('sha256').update(publicKey).digest('hex'),
                vector.publicKeySha256,
                `${vector.algorithm} ${vector.path}`
            );
            assert.equal(keys.privateKey.extractable, false);
        }
    });

    test('deriveKey + repeatable public keys and private-key signing behavior', async () => {
        const seed = randomBytes(64);
        const original = Buffer.from(seed);
        const indices = [0xffffffff, 0x80000000] as const;
        try {
            for (const algorithm of ['ML-DSA-44', 'ML-DSA-65'] as const) {
                const first = await deriveKey(algorithm, seed, indices);
                const second = await deriveKey(algorithm, seed, indices);
                assert.deepEqual(
                    await exportPublicKey(first.publicKey),
                    await exportPublicKey(second.publicKey)
                );
                const message = Buffer.from('derived key challenge');
                const context = Buffer.from([0, 255, 1]);
                const signature = await sign(
                    algorithm,
                    first.privateKey,
                    message,
                    context
                );
                assert.equal(
                    await verify(
                        algorithm,
                        await exportPublicKey(second.publicKey),
                        message,
                        context,
                        signature
                    ),
                    true
                );
                const secondSignature = await sign(
                    algorithm,
                    second.privateKey,
                    message,
                    context
                );
                assert.equal(
                    await verify(
                        algorithm,
                        await exportPublicKey(first.publicKey),
                        message,
                        context,
                        secondSignature
                    ),
                    true
                );
                const other = await deriveKey(
                    algorithm,
                    seed,
                    [0xffffffff, 0x80000001]
                );
                assert.notDeepEqual(
                    await exportPublicKey(first.publicKey),
                    await exportPublicKey(other.publicKey)
                );
            }
            assert.deepEqual(indices, [0xffffffff, 0x80000000]);
            assert.ok(
                timingSafeEqual(seed, original),
                'derivation modified caller seed'
            );
        } finally {
            seed.fill(0);
            original.fill(0);
        }
    });

    test('deriveKey + validates seeds, hardened uint32 indices, depth and algorithms', async () => {
        const seed = randomBytes(32);
        try {
            for (const algorithm of ['ML-DSA-44', 'ML-DSA-65'] as const) {
                for (const size of [0, 15, 65]) {
                    await assert.rejects(
                        deriveKey(algorithm, Buffer.alloc(size), [])
                    );
                }
                for (const index of [
                    0,
                    0x7fffffff,
                    -1,
                    0x100000000,
                    0x80000000 + 0.5,
                    NaN,
                    Infinity,
                    '2147483648' as unknown as number,
                ]) {
                    await assert.rejects(
                        deriveKey(algorithm, seed, [index]),
                        /hardened uint32/
                    );
                }
                await assert.rejects(
                    deriveKey(algorithm, seed, new Array(256).fill(0x80000000)),
                    /255 hardened indices/
                );
                const keys = await deriveKey(
                    algorithm,
                    seed,
                    new Array(255).fill(0x80000000)
                );
                assert.equal(keys.privateKey.extractable, false);
            }
            await assert.rejects(
                deriveKey('unsupported' as Algorithm, seed, []),
                /unsupported algorithm/
            );
        } finally {
            seed.fill(0);
        }
    });
});
