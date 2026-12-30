import { randomBytes } from 'crypto';
import { importPrivateKey, exportPublicKey, sign, verify } from '../src/mldsa';
import type { Algorithm, PrivateKeyFormat } from '../src/mldsa';
import { ml_dsa44, ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

for (const [algorithm, implementation] of [
    ['ML-DSA-44', ml_dsa44],
    ['ML-DSA-65', ml_dsa65],
] as const) {
    describe(`${algorithm} private-key import`, () => {
        test('seed and expanded restore genuine native keys with the same public key', async () => {
            const seed = randomBytes(32);
            const expanded = implementation.keygen(seed);
            try {
                const fromSeed = await importPrivateKey(algorithm, seed);
                const fromExpanded = await importPrivateKey(
                    algorithm,
                    expanded.secretKey,
                    'expanded'
                );
                for (const pair of [fromSeed, fromExpanded]) {
                    expect(pair.privateKey.extractable).toBe(false);
                    expect(
                        (await exportPublicKey(pair.publicKey)).equals(
                            Buffer.from(expanded.publicKey)
                        )
                    ).toBe(true);
                    await expect(
                        require('crypto').webcrypto.subtle.exportKey(
                            'pkcs8',
                            pair.privateKey
                        )
                    ).rejects.toThrow();
                    const message = Buffer.from('portable ML-DSA native key');
                    const context = Buffer.from([1, 255]);
                    const signature = await sign(
                        algorithm,
                        pair.privateKey,
                        message,
                        context
                    );
                    expect(
                        await verify(
                            algorithm,
                            expanded.publicKey,
                            message,
                            context,
                            signature
                        )
                    ).toBe(true);
                    expect(
                        await verify(
                            algorithm,
                            expanded.publicKey,
                            message,
                            Buffer.from([2]),
                            signature
                        )
                    ).toBe(false);
                    expect(
                        implementation.verify(
                            expanded.publicKey,
                            message,
                            signature,
                            context
                        )
                    ).toBe(true);
                }
                // A checksum or valid size alone cannot establish key consistency.
                expanded.secretKey[64] ^= 1;
                await expect(
                    importPrivateKey(algorithm, expanded.secretKey, 'expanded')
                ).rejects.toMatchObject({ name: 'DataError' });
            } finally {
                seed.fill(0);
                expanded.secretKey.fill(0);
            }
        });

        test('snapshots caller material before asynchronous work without clearing it', async () => {
            const material = randomBytes(32);
            const original = Buffer.from(material);
            try {
                const pending = importPrivateKey(algorithm, material);
                expect(material.equals(original)).toBe(true);
                material.fill(0);
                const actual = await pending;
                const expected = await importPrivateKey(algorithm, original);
                expect(
                    (await exportPublicKey(actual.publicKey)).equals(
                        await exportPublicKey(expected.publicKey)
                    )
                ).toBe(true);
            } finally {
                material.fill(0);
                original.fill(0);
            }
        });
    });
}

test('private-key import validates algorithm, representation and exact lengths', async () => {
    await expect(
        importPrivateKey('invalid' as Algorithm, new Uint8Array(32))
    ).rejects.toThrow(/algorithm/);
    await expect(
        importPrivateKey(
            'ML-DSA-65',
            new Uint8Array(32),
            'invalid' as PrivateKeyFormat
        )
    ).rejects.toThrow(/format/);
    for (const algorithm of ['ML-DSA-44', 'ML-DSA-65'] as const) {
        await expect(
            importPrivateKey(algorithm, new Uint8Array(31))
        ).rejects.toThrow(/32 bytes/);
        await expect(
            importPrivateKey(algorithm, new Uint8Array(32), 'expanded')
        ).rejects.toThrow(/bytes/);
    }
});
