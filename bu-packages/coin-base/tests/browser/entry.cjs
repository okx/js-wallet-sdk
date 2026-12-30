/**source: 用户要求在 !310 实现浏览器适配, summary: 在真实浏览器验证算法、派生、私钥格式与互操作，仅返回公开数据。 */
globalThis.Buffer = require('buffer/').Buffer;
// Deliberately consume the emitted package: esbuild must apply its browser map.
const mldsa = require('../../dist/mldsa');
const { ml_dsa44, ml_dsa65 } = require('@noble/post-quantum/ml-dsa.js');
const { vectors } = require('../testdata/slip10-pr1968.json');

function check(value, message) {
    if (!value) throw new Error(message);
}
const hex = (bytes) => Buffer.from(bytes).toString('hex');
const bytes = (value) => Buffer.from(value, 'hex');

async function run() {
    check(globalThis.isSecureContext, 'Browser tests need a secure context');
    const results = [];
    const samples = [];
    for (const [algorithm, implementation] of [
        ['ML-DSA-44', ml_dsa44],
        ['ML-DSA-65', ml_dsa65],
    ]) {
        const seed = crypto.getRandomValues(new Uint8Array(32));
        const expanded = implementation.keygen(seed);
        try {
            const restored = await mldsa.importPrivateKey(algorithm, seed);
            const publicKey = await mldsa.exportPublicKey(restored.publicKey);
            check(
                hex(publicKey) === hex(expanded.publicKey),
                'Seed public key mismatch'
            );
            const generated = await mldsa.generateKey(algorithm);
            check(
                !generated.privateKey.extractable,
                'Generated key is extractable'
            );
            check(
                !restored.privateKey.extractable,
                'Restored key is extractable'
            );
            let exportRejected = false;
            try {
                await crypto.subtle.exportKey('pkcs8', restored.privateKey);
            } catch {
                exportRejected = true;
            }
            check(exportRejected, 'Private key extraction must reject');
            for (const pair of [generated, restored]) {
                const raw = await mldsa.exportPublicKey(pair.publicKey);
                for (const size of [0, 1, 255]) {
                    const message = new Uint8Array([0, 255, 1, 128]);
                    const context = new Uint8Array(size).fill(1);
                    const signature = await mldsa.sign(
                        algorithm,
                        pair.privateKey,
                        message,
                        context
                    );
                    check(
                        signature.length ===
                            mldsa.PARAMETERS[algorithm].signatureSize,
                        'Signature length mismatch'
                    );
                    check(
                        await mldsa.verify(
                            algorithm,
                            raw,
                            message,
                            context,
                            signature
                        ),
                        'Native signature rejected'
                    );
                    check(
                        !(await mldsa.verify(
                            algorithm,
                            raw,
                            new Uint8Array([1]),
                            context,
                            signature
                        )),
                        'Tampered message accepted'
                    );
                    const wrongContext = new Uint8Array(size || 1).fill(2);
                    check(
                        !(await mldsa.verify(
                            algorithm,
                            raw,
                            message,
                            wrongContext,
                            signature
                        )),
                        'Wrong context accepted'
                    );
                    samples.push({
                        algorithm,
                        publicKey: hex(raw),
                        message: hex(message),
                        context: hex(context),
                        signature: hex(signature),
                    });
                }
            }
            let expandedSupport = 'supported';
            try {
                const pair = await mldsa.importPrivateKey(
                    algorithm,
                    expanded.secretKey,
                    'expanded'
                );
                check(
                    hex(await mldsa.exportPublicKey(pair.publicKey)) ===
                        hex(publicKey),
                    'Expanded public key mismatch'
                );
                const signature = await mldsa.sign(
                    algorithm,
                    pair.privateKey,
                    bytes('0102'),
                    bytes('03')
                );
                check(
                    await mldsa.verify(
                        algorithm,
                        publicKey,
                        bytes('0102'),
                        bytes('03'),
                        signature
                    ),
                    'Expanded signature rejected'
                );
            } catch (error) {
                if (error.name !== 'NotSupportedError') throw error;
                expandedSupport = 'unsupported (native NotSupportedError)';
            }
            results.push({
                algorithm,
                seed: 'passed',
                generated: 'passed',
                contexts: [0, 1, 255],
                expanded: expandedSupport,
            });
        } finally {
            seed.fill(0);
            expanded.secretKey.fill(0);
        }
    }
    for (const vector of vectors) {
        const seed = Uint8Array.from({ length: 16 }, (_, i) => i);
        try {
            const indices =
                vector.path === 'm'
                    ? []
                    : vector.path
                          .slice(2)
                          .split('/')
                          .map((x) => Number.parseInt(x, 10) + 0x80000000);
            const pair = await mldsa.deriveKey(vector.algorithm, seed, indices);
            const publicKey = await mldsa.exportPublicKey(pair.publicKey);
            const hash = await crypto.subtle.digest('SHA-256', publicKey);
            check(
                hex(new Uint8Array(hash)) === vector.publicKeySha256,
                'Derivation vector mismatch'
            );
        } finally {
            seed.fill(0);
        }
    }
    return { results, vectors: vectors.length, samples };
}

globalThis.__verifyNodeSamples = async (samples) => {
    for (const sample of samples) {
        check(
            await mldsa.verify(
                sample.algorithm,
                bytes(sample.publicKey),
                bytes(sample.message),
                bytes(sample.context),
                bytes(sample.signature)
            ),
            'Node signature rejected in browser'
        );
    }
    return samples.length;
};
// Capture failure immediately to avoid an unhandled rejection before the runner connects.
globalThis.__mldsaResult = run().then(
    (result) => ({ ok: true, result }),
    (error) => ({ ok: false, error: `${error.name}: ${error.message}` })
);
