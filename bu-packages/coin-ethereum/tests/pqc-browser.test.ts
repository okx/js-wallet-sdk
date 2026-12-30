/// <reference lib="dom" />
import { EthWallet } from '../src';
import { expandedXKO, newMnemonic, validatedPQCKey } from './pqc-helpers';

describe('pqc browser integration', () => {
    const nativeBrowser = process.env.PQC_BROWSER_TEST === '1';
    const browserTest =
        nativeBrowser || process.env.PQC_BROWSER_BUNDLE_TEST === '1'
            ? test
            : test.skip;
    browserTest(
        'browser bundle and optional native interoperability',
        async () => {
            const assert = require('assert').strict;
            const path = require('path');
            const fs = require('fs');
            const { build } = require('esbuild');
            const { polyfillNode } = require('esbuild-plugin-polyfill-node');
            const root = path.resolve(__dirname, '..');
            const bundle = await build({
                absWorkingDir: root,
                stdin: {
                    contents: `/**source: 用户测试整理请求, summary: 暴露浏览器联调入口及 polyfill 能力。*/
                import { EthWallet } from './dist/index.js';
                import * as cryptoPolyfill from 'crypto';
                globalThis.pqcTest = { wallet: new EthWallet(), polyfill: {
                    createHash: typeof cryptoPolyfill.createHash,
                    createHmac: typeof cryptoPolyfill.createHmac,
                    webcrypto: typeof cryptoPolyfill.webcrypto,
                    createPrivateKey: typeof cryptoPolyfill.createPrivateKey,
                    KeyObject: typeof cryptoPolyfill.KeyObject,
                }};`,
                    resolveDir: root,
                },
                platform: 'browser',
                define: { global: 'globalThis' },
                target: 'es2020',
                format: 'iife',
                bundle: true,
                write: false,
                metafile: true,
                logLevel: 'silent',
                plugins: [
                    {
                        name: 'client-crypto-polyfill',
                        setup(builder: any) {
                            builder.onResolve(
                                { filter: /^(?:node:)?crypto$/ },
                                () => ({
                                    path: require.resolve('crypto-browserify'),
                                })
                            );
                        },
                    },
                    polyfillNode(),
                ],
            });
            // esbuild resolves npm workspace symlinks to their actual package paths.
            const inputs = Object.keys(bundle.metafile.inputs).map((name) =>
                path.resolve(root, name).replace(/\\/g, '/')
            );
            const platformPath = (file: string) =>
                require.resolve(`@okxweb3/coin-base/dist/mldsa/${file}`).replace(/\\/g, '/');
            expect(inputs.includes(platformPath('platform.browser.js'))).toBe(true);
            expect(inputs.includes(platformPath('platform.js'))).toBe(false);
            expect(
                /require\(["'](?:node:)?crypto["']\)|createPrivateKey|toCryptoKey|\.webcrypto/.test(
                    fs.readFileSync(
                        path.join(root, 'dist/pqc-wallet.js'),
                        'utf8'
                    )
                )
            ).toBe(false);
            if (!nativeBrowser) return;

            const http = require('http');
            const {
                chromium,
            }: typeof import('playwright-core') = require('playwright-core');
            const code = bundle.outputFiles[0].text;
            const server = http.createServer((request: any, response: any) => {
                response.setHeader(
                    'Content-Type',
                    request.url === '/bundle.js'
                        ? 'application/javascript'
                        : 'text/html'
                );
                response.end(
                    request.url === '/bundle.js'
                        ? code
                        : '<!doctype html><script src="/bundle.js"></script>'
                );
            });
            await new Promise<void>((resolve) =>
                server.listen(0, '127.0.0.1', resolve)
            );
            let browser: import('playwright-core').Browser | undefined;
            try {
                browser = await chromium.launch(
                    process.env.PQC_BROWSER_EXECUTABLE
                        ? {
                              executablePath:
                                  process.env.PQC_BROWSER_EXECUTABLE,
                              headless: true,
                              timeout: 20000,
                          }
                        : { channel: 'chrome', headless: true, timeout: 20000 }
                );
                const page = await browser.newPage();
                await page.goto(`http://127.0.0.1:${server.address().port}`);
                const capabilities = await page.evaluate(async () => {
                    /**source: 用户测试整理请求, summary: 检查真实浏览器能力及旧 crypto polyfill 的缺失原生接口。*/
                    const state = (globalThis as any).pqcTest;
                    const subtle = globalThis.crypto?.subtle as any;
                    const keys = await subtle.generateKey('ML-DSA-65', false, [
                        'sign',
                        'verify',
                    ]);
                    return {
                        secureContext: isSecureContext,
                        getPublicKey: typeof subtle.getPublicKey,
                        algorithm: keys.privateKey.algorithm.name,
                        polyfill: state.polyfill,
                    };
                });
                expect(capabilities).toEqual({
                    secureContext: true,
                    getPublicKey: 'function',
                    algorithm: 'ML-DSA-65',
                    polyfill: {
                        createHash: 'function',
                        createHmac: 'function',
                        webcrypto: 'undefined',
                        createPrivateKey: 'undefined',
                        KeyObject: 'undefined',
                    },
                });
                const wallet = new EthWallet();
                const mnemonic = newMnemonic();
                const data = {
                    message: '0x000102ff',
                    context: '0x65766d2d7071632d7631',
                };
                const results = [];
                for (const index of [0, 7]) {
                    const hdPath = await wallet.getDerivedPQCPath({ index });
                    const privateKey = await wallet.derivePQCPrivateKey({
                        mnemonic,
                        hdPath,
                    });
                    const validation = await validatedPQCKey({ privateKey });
                    const nodeSignature = await wallet.signPQCMessage({
                        privateKey,
                        data,
                    });
                    const returned = await page.evaluate(
                        async ({
                            mnemonic,
                            hdPath,
                            expanded,
                            publicKey,
                            nodeSignature,
                            data,
                        }) => {
                            /**source: 用户测试整理请求, summary: 浏览器派生及两种格式签验签，并返回公开结果供 Node 反向验证。*/
                            const wallet = (globalThis as any).pqcTest.wallet;
                            const seed = await wallet.derivePQCPrivateKey({
                                mnemonic,
                                hdPath,
                            });
                            const output = [];
                            for (const [format, privateKey] of [
                                ['seed', seed],
                                ['expanded', expanded],
                            ]) {
                                try {
                                    const key = await wallet.validPQCPrivateKey(
                                        { privateKey }
                                    );
                                    if (!key.isValid)
                                        throw new Error('Key rejected');
                                    const signature =
                                        await wallet.signPQCMessage({
                                            privateKey,
                                            data,
                                        });
                                    const verifyData = {
                                        ...data,
                                        publicKey: key.publicKey,
                                    };
                                    output.push({
                                        format,
                                        supported: true,
                                        signature,
                                        samePublicKey:
                                            key.publicKey === publicKey,
                                        ownValid: await wallet.verifyPQCMessage(
                                            { signature, data: verifyData }
                                        ),
                                        nodeValid:
                                            await wallet.verifyPQCMessage({
                                                signature: nodeSignature,
                                                data: verifyData,
                                            }),
                                        wrongMessage:
                                            await wallet.verifyPQCMessage({
                                                signature,
                                                data: {
                                                    ...verifyData,
                                                    message: '0x00',
                                                },
                                            }),
                                        wrongContext:
                                            await wallet.verifyPQCMessage({
                                                signature,
                                                data: {
                                                    ...verifyData,
                                                    context: '0x00',
                                                },
                                            }),
                                    });
                                } catch (error) {
                                    output.push({
                                        format,
                                        supported: false,
                                        error: (error as Error).name,
                                    });
                                }
                            }
                            return output;
                        },
                        {
                            mnemonic,
                            hdPath,
                            expanded: expandedXKO(privateKey),
                            publicKey: validation.publicKey,
                            nodeSignature,
                            data,
                        }
                    );
                    for (const result of returned) {
                        if (!result.supported) {
                            results.push({
                                index,
                                format: result.format,
                                supported: false,
                                error: result.error,
                            });
                            assert.notEqual(
                                result.format,
                                'seed',
                                `Seed import failed: ${result.error}`
                            );
                            continue;
                        }
                        expect([
                            result.samePublicKey,
                            result.ownValid,
                            result.nodeValid,
                        ]).toEqual([true, true, true]);
                        expect([
                            result.wrongMessage,
                            result.wrongContext,
                        ]).toEqual([false, false]);
                        const verifyData = {
                            ...data,
                            publicKey: validation.publicKey,
                        };
                        expect(
                            await wallet.verifyPQCMessage({
                                signature: result.signature!,
                                data: verifyData,
                            })
                        ).toBe(true);
                        expect(
                            await wallet.verifyPQCMessage({
                                signature: result.signature!,
                                data: { ...verifyData, message: '0x00' },
                            })
                        ).toBe(false);
                        results.push({
                            index,
                            format: result.format,
                            supported: true,
                            publicKeyMatches: true,
                            bidirectionalVerification: true,
                            tamperingRejected: true,
                        });
                    }
                }
                console.log(
                    JSON.stringify({
                        browser: await browser.version(),
                        capabilities,
                        results,
                    })
                );
            } finally {
                await browser?.close();
                server.closeAllConnections();
                await new Promise<void>((resolve) => server.close(resolve));
            }
        },
        120000
    );
});
