/**source: 用户要求在 !310 实现浏览器适配, summary: 构建浏览器产物并使用隔离 Chrome 测试及双向验签，不访问用户浏览器资料。 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const bundle = require('./bundle.cjs');
const { chromium } = require('playwright-core');
const mldsa = require('../../dist/mldsa');

async function main() {
    const bundled = await bundle();
    console.log(
        'Browser bundle: platform mapping verified; Node crypto excluded'
    );

    const server = http.createServer((request, response) => {
        response.setHeader(
            'Content-Type',
            request.url === '/bundle.js' ? 'text/javascript' : 'text/html'
        );
        response.end(
            request.url === '/bundle.js'
                ? bundled
                : '<!doctype html><script src="/bundle.js"></script>'
        );
    });
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });
    const cache = path.resolve(__dirname, '../../../../node_modules/.cache');
    fs.mkdirSync(cache, { recursive: true });
    const profile = fs.mkdtempSync(path.join(cache, 'mldsa-browser-'));
    let browser;
    try {
        browser = await chromium.launchPersistentContext(profile, {
            ...(process.env.CHROME_PATH
                ? { executablePath: process.env.CHROME_PATH }
                : { channel: 'chrome' }),
            headless: true,
            timeout: 30000,
        });
        console.log('Isolated Chrome launched');
        const page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${server.address().port}/`);
        let timer;
        const outcome = await Promise.race([
            page.evaluate(async () => {
                /**source: 用户请求, summary: 读取隔离测试页的算法验证结果，仅含公开数据。 */
                return await globalThis.__mldsaResult;
            }),
            new Promise((_, reject) => {
                timer = setTimeout(
                    () =>
                        reject(new Error('Browser algorithm probes timed out')),
                    30000
                );
            }),
        ]).finally(() => clearTimeout(timer));
        assert(
            outcome?.ok,
            outcome?.error || 'Browser did not return a result'
        );
        const result = outcome.result;
        const fromHex = (x) => Buffer.from(x, 'hex');
        for (const sample of result.samples) {
            assert(
                await mldsa.verify(
                    sample.algorithm,
                    fromHex(sample.publicKey),
                    fromHex(sample.message),
                    fromHex(sample.context),
                    fromHex(sample.signature)
                ),
                'Browser signature rejected in Node'
            );
        }
        const samples = [];
        for (const algorithm of ['ML-DSA-44', 'ML-DSA-65']) {
            const pair = await mldsa.generateKey(algorithm);
            const publicKey = await mldsa.exportPublicKey(pair.publicKey);
            const message = Buffer.from('Node to browser ML-DSA');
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
        const verified = await page.evaluate(async (samples) => {
            /**source: 用户请求, summary: 在隔离浏览器中验证 Node 产生的公开签名。 */
            return await globalThis.__verifyNodeSamples(samples);
        }, samples);
        assert.equal(verified, 2);
        console.log(
            JSON.stringify(
                {
                    node: process.version,
                    browser: browser.browser().version(),
                    browserMapping: 'passed',
                    results: result.results,
                    derivationVectors: result.vectors,
                    browserSignaturesVerifiedInNode: result.samples.length,
                    nodeSignaturesVerifiedInBrowser: verified,
                },
                null,
                2
            )
        );
    } finally {
        await browser?.close();
        await new Promise((resolve) => server.close(resolve));
        fs.rmSync(profile, { recursive: true, force: true });
    }
}
main().catch((error) => {
    // Do not print browser console output or private material.
    console.error(error.message);
    process.exitCode = 1;
});
