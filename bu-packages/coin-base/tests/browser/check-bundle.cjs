// A real browser remains a separate acceptance test. This verifies the emitted
// web artifact without Node globals, with Node WebCrypto as the injected engine.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { TextEncoder, TextDecoder } = require('node:util');
const { webcrypto } = require('node:crypto');
const bundle = require('./bundle.cjs');
const mldsa = require('../../dist/mldsa');

async function main() {
    const sandbox = vm.createContext({
        crypto: webcrypto,
        TextEncoder,
        TextDecoder,
        isSecureContext: true,
    });
    vm.runInContext(await bundle(), sandbox, { timeout: 30000 });
    const outcome = await sandbox.__mldsaResult;
    assert(outcome.ok, outcome.error);
    for (const sample of outcome.result.samples) {
        const fromHex = (x) => Buffer.from(x, 'hex');
        assert(
            await mldsa.verify(
                sample.algorithm,
                fromHex(sample.publicKey),
                fromHex(sample.message),
                fromHex(sample.context),
                fromHex(sample.signature)
            )
        );
    }
    const samples = [];
    for (const algorithm of ['ML-DSA-44', 'ML-DSA-65']) {
        const pair = await mldsa.generateKey(algorithm);
        const publicKey = await mldsa.exportPublicKey(pair.publicKey);
        const message = Buffer.from('native to isolated web bundle');
        const context = Buffer.from([0, 255]);
        const signature = await mldsa.sign(
            algorithm,
            pair.privateKey,
            message,
            context
        );
        samples.push({
            algorithm,
            publicKey: publicKey.toString('hex'),
            message: message.toString('hex'),
            context: context.toString('hex'),
            signature: signature.toString('hex'),
        });
    }
    assert.equal(await sandbox.__verifyNodeSamples(samples), 2);
    console.log(
        JSON.stringify(
            {
                environment:
                    'Isolated web bundle with Node WebCrypto; not a real browser',
                node: process.version,
                browserMapping: 'passed; Node crypto excluded',
                results: outcome.result.results,
                derivationVectors: outcome.result.vectors,
                signaturesVerifiedInNode: outcome.result.samples.length,
                signaturesVerifiedInWebBundle: samples.length,
            },
            null,
            2
        )
    );
}
main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
