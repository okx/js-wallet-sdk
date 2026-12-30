import { strict as assert } from 'assert';
const { webcrypto } = require('crypto');
import {
    exportPublicKey,
    generateKey,
    sign,
    verify,
    PARAMETERS,
} from '../src/mldsa';
import type { Algorithm } from '../src/mldsa';

for (const algorithm of ['ML-DSA-44', 'ML-DSA-65'] as const) {
    describe('mldsa ' + algorithm, () => {
        test('generateKey/sign/verify + raw export, contexts, and invalid signatures', async () => {
            const keys = await generateKey(algorithm);
            assert.equal(keys.privateKey.extractable, false);
            await assert.rejects(
                webcrypto.subtle.exportKey('pkcs8', keys.privateKey)
            );
            const publicKey = await exportPublicKey(keys.publicKey);
            const other = await exportPublicKey(
                (
                    await generateKey(algorithm)
                ).publicKey
            );
            assert.equal(publicKey.length, PARAMETERS[algorithm].publicKeySize);
            for (const [message, context] of [
                [Buffer.alloc(0), Buffer.alloc(0)],
                [Buffer.from('Hello, 世界 👋'), Buffer.from('demo/v1')],
                [Buffer.from([0, 255, 128, 1]), Buffer.from([0, 255, 128])],
                [Buffer.alloc(4096, 255), Buffer.alloc(255, 1)],
            ]) {
                const signature = await sign(
                    algorithm,
                    keys.privateKey,
                    message,
                    context
                );
                assert.equal(
                    signature.length,
                    PARAMETERS[algorithm].signatureSize
                );
                assert.equal(
                    await verify(
                        algorithm,
                        publicKey,
                        message,
                        context,
                        signature
                    ),
                    true
                );
                assert.equal(
                    await verify(algorithm, other, message, context, signature),
                    false
                );
                assert.equal(
                    await verify(
                        algorithm,
                        publicKey,
                        Buffer.concat([message, Buffer.from([1])]),
                        context,
                        signature
                    ),
                    false
                );
                assert.equal(
                    await verify(
                        algorithm,
                        publicKey,
                        message,
                        Buffer.concat([context, Buffer.from([1])]),
                        signature
                    ),
                    false
                );
                assert.equal(
                    await verify(
                        algorithm,
                        publicKey.subarray(1),
                        message,
                        context,
                        signature
                    ),
                    false
                );
                assert.equal(
                    await verify(
                        algorithm,
                        publicKey,
                        message,
                        context,
                        signature.subarray(1)
                    ),
                    false
                );
                signature[0] ^= 1;
                assert.equal(
                    await verify(
                        algorithm,
                        publicKey,
                        message,
                        context,
                        signature
                    ),
                    false
                );
            }
            await assert.rejects(
                sign(
                    algorithm,
                    keys.privateKey,
                    Buffer.alloc(0),
                    Buffer.alloc(256)
                ),
                /255 bytes/
            );
        });
    });
}

describe('mldsa algorithm selection', () => {
    test('generateKey/sign/verify + explicit algorithms and parameter separation', async () => {
        const message = Buffer.from('algorithm separation');
        const context = Buffer.alloc(0);
        for (const algorithm of ['ML-DSA-44', 'ML-DSA-65'] as const) {
            const other = algorithm === 'ML-DSA-44' ? 'ML-DSA-65' : 'ML-DSA-44';
            const keys = await generateKey(algorithm);
            assert.equal(keys.privateKey.algorithm.name, algorithm);
            const signature = await sign(algorithm, keys.privateKey, message);
            const publicKey = await exportPublicKey(keys.publicKey);
            assert.equal(
                await verify(algorithm, publicKey, message, context, signature),
                true
            );
            assert.equal(
                await verify(other, publicKey, message, context, signature),
                false
            );
            await assert.rejects(
                sign(other, keys.privateKey, message),
                /algorithm does not match private key/
            );
            for (const invalid of [
                'unsupported',
                undefined,
            ] as unknown as Algorithm[]) {
                await assert.rejects(
                    generateKey(invalid),
                    /unsupported algorithm/
                );
                await assert.rejects(
                    sign(invalid, keys.privateKey, message),
                    /unsupported algorithm/
                );
                assert.equal(
                    await verify(invalid, publicKey, message, context, signature),
                    false
                );
            }
        }
    });
});
