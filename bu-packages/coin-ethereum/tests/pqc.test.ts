import { base, mldsa } from '@okxweb3/coin-base';
import { bip39 } from '@okxweb3/crypto-lib';
import type {
    DerivePriKeyParams,
    GetDerivedPathParam,
    SignTxParams,
    ValidPrivateKeyData,
    ValidPrivateKeyParams,
    VerifyMessageParams,
} from '@okxweb3/coin-base';
import {
    EthWallet,
    derivePQCPrivateKey,
    getDerivedPQCPath,
    validPQCPrivateKey,
    signPQCMessage,
    verifyPQCMessage,
    PQC_ALGORITHM,
    PQC_PUBLIC_KEY_SIZE,
    PQC_SIGNATURE_SIZE,
    PQC_SEED_SIZE,
    PQC_EXPANDED_PRIVATE_KEY_SIZE,
} from '../src';
import { importNativePQCPrivateKey } from '../src/pqc-wallet';
import { expandedXKO, newMnemonic, validatedPQCKey } from './pqc-helpers';

async function newPQCPrivateKey(): Promise<string> {
    return derivePQCPrivateKey({
        mnemonic: newMnemonic(),
        hdPath: await getDerivedPQCPath({ index: 0 }),
    });
}

const fromHex = (value: string) => Buffer.from(value.slice(2), 'hex');
const toHex = (value: Uint8Array) => `0x${Buffer.from(value).toString('hex')}`;
const changeByte = (value: string) => {
    const bytes = fromHex(value);
    bytes[0] ^= 1;
    return toHex(bytes);
};

describe('pqc wallet message contract', () => {
    test('public method types + accept existing wallet parameter types', () => {
        const wallet = new EthWallet();
        // Compile-time checks: old wallet inputs and precise return types.
        const path: (p: GetDerivedPathParam) => Promise<string> =
            wallet.getDerivedPQCPath.bind(wallet);
        const derive: (p: DerivePriKeyParams) => Promise<string> =
            wallet.derivePQCPrivateKey.bind(wallet);
        const valid: (
            p: ValidPrivateKeyParams
        ) => Promise<ValidPrivateKeyData> =
            wallet.validPQCPrivateKey.bind(wallet);
        const sign: (p: SignTxParams) => Promise<string> =
            wallet.signPQCMessage.bind(wallet);
        const verify: (p: VerifyMessageParams) => Promise<boolean> =
            wallet.verifyPQCMessage.bind(wallet);
        expect(
            [path, derive, valid, sign, verify].every(
                (fn) => typeof fn === 'function'
            )
        ).toBe(true);
    });

    test('public API + constants and exactly five exported methods', async () => {
        expect([
            PQC_ALGORITHM,
            PQC_PUBLIC_KEY_SIZE,
            PQC_SIGNATURE_SIZE,
            PQC_SEED_SIZE,
            PQC_EXPANDED_PRIVATE_KEY_SIZE,
        ]).toEqual(['ML-DSA-65', 1952, 3309, 32, 4032]);
        const wallet = new EthWallet();
        const sdk = require('../src');
        for (const name of [
            'generatePQCKeyPair',
            'derivePQCKeyPair',
            'derivePQCSubRoot',
            'importPQCPrivateKey',
            'exportPQCPrivateKey',
            'isPQCPrivateKey',
            'importNativePQCPrivateKey',
            'encodePrivateKey',
        ]) {
            expect(sdk[name]).toBeUndefined();
            expect(
                (wallet as unknown as Record<string, unknown>)[name]
            ).toBeUndefined();
        }
        expect(
            Object.keys(sdk)
                .filter((name) => /PQC/.test(name))
                .sort()
        ).toEqual(
            [
                'PQC_ALGORITHM',
                'PQC_EXPANDED_PRIVATE_KEY_SIZE',
                'PQC_PUBLIC_KEY_SIZE',
                'PQC_SEED_SIZE',
                'PQC_SIGNATURE_SIZE',
                'derivePQCPrivateKey',
                'getDerivedPQCPath',
                'signPQCMessage',
                'validPQCPrivateKey',
                'verifyPQCMessage',
            ].sort()
        );
    });

    test('signPQCMessage/verifyPQCMessage + native interoperability, empty messages and exact bytes', async () => {
        const wallet = new EthWallet();
        const privateKey = await newPQCPrivateKey();
        const keys = await validatedPQCKey({ privateKey });
        const native = await importNativePQCPrivateKey({ privateKey });
        expect(native.privateKey.extractable).toBe(false);
        const { webcrypto } = require('crypto');
        await expect(
            webcrypto.subtle.exportKey('pkcs8', native.privateKey)
        ).rejects.toThrow();
        for (const message of ['0x', '0x0000ff8001', '0x00ABcdEF']) {
            for (const context of [
                undefined,
                '0x',
                '0x00414200',
                '0x' + 'AB'.repeat(255),
            ]) {
                const data = { message, context };
                const signature: string = await wallet.signPQCMessage({
                    privateKey,
                    data,
                });
                expect(signature.length).toBe(6620);
                expect(
                    await mldsa.verify(
                        'ML-DSA-65',
                        fromHex(keys.publicKey),
                        fromHex(message),
                        fromHex(context ?? '0x'),
                        fromHex(signature)
                    )
                ).toBe(true);
                const params = {
                    signature,
                    data: { ...data, publicKey: keys.publicKey },
                };
                expect(await verifyPQCMessage(params)).toBe(true);
                const nativeSignature = await mldsa.sign(
                    'ML-DSA-65',
                    native.privateKey,
                    fromHex(message),
                    fromHex(context ?? '0x')
                );
                expect(
                    await wallet.verifyPQCMessage({
                        ...params,
                        signature: toHex(nativeSignature),
                    })
                ).toBe(true);
            }
        }
    });

    test('verifyPQCMessage + tampering, wrong sizes and legacy ML-DSA-44 rejection', async () => {
        const privateKey = await newPQCPrivateKey();
        const { publicKey } = await validatedPQCKey({ privateKey });
        const data = { publicKey, message: '0x000102ff', context: '0x0001' };
        const signature = await signPQCMessage({ privateKey, data });
        for (const changes of [
            { message: changeByte(data.message) },
            { context: changeByte(data.context) },
            { publicKey: changeByte(publicKey) },
            { publicKey: '0x' },
            { publicKey: publicKey.slice(0, -2) },
            { publicKey: publicKey + '00' },
        ]) {
            expect(
                await verifyPQCMessage({
                    signature,
                    data: { ...data, ...changes },
                })
            ).toBe(false);
        }
        for (const value of [
            changeByte(signature),
            '0x',
            signature.slice(0, -2),
            signature + '00',
        ]) {
            expect(await verifyPQCMessage({ signature: value, data })).toBe(
                false
            );
        }
        expect(
            await verifyPQCMessage({
                signature: '0x' + signature.slice(2).toUpperCase(),
                data: {
                    ...data,
                    publicKey: '0x' + publicKey.slice(2).toUpperCase(),
                },
            })
        ).toBe(true);
        const legacy = await mldsa.generateKey('ML-DSA-44');
        const legacySignature = await mldsa.sign(
            'ML-DSA-44',
            legacy.privateKey,
            fromHex(data.message)
        );
        expect(
            await verifyPQCMessage({
                signature: toHex(legacySignature),
                data: {
                    ...data,
                    publicKey: toHex(
                        await mldsa.exportPublicKey(legacy.publicKey)
                    ),
                },
            })
        ).toBe(false);
        await expect(
            signPQCMessage({ privateKey: legacy.privateKey, data } as never)
        ).rejects.toThrow(/XKO/);
    });

    test('message parameters + strict hex, field types, context limits and no legacy field fallback', async () => {
        const privateKey = await newPQCPrivateKey();
        const { publicKey } = await validatedPQCKey({ privateKey });
        const data = { publicKey, message: '0x', context: '0x' };
        for (const value of [
            undefined,
            null,
            1,
            {},
            'hello',
            '',
            '00',
            '0X00',
            '0x0',
            '0xgg',
            '0x00\n',
            ' 0x00',
        ]) {
            for (const field of ['message', 'publicKey']) {
                await expect(
                    verifyPQCMessage({
                        signature: '0x',
                        data: { ...data, [field]: value },
                    } as never)
                ).rejects.toThrow(TypeError);
            }
            await expect(
                signPQCMessage({
                    privateKey,
                    data: { ...data, message: value },
                } as never)
            ).rejects.toThrow(TypeError);
            await expect(
                verifyPQCMessage({ data, signature: value } as never)
            ).rejects.toThrow(TypeError);
        }
        for (const context of [null, 1, '0x0', 'bad']) {
            await expect(
                signPQCMessage({
                    privateKey,
                    data: { ...data, context },
                } as never)
            ).rejects.toThrow(TypeError);
        }
        const oversized = { ...data, context: '0x' + '00'.repeat(256) };
        await expect(
            signPQCMessage({ privateKey, data: oversized })
        ).rejects.toThrow(RangeError);
        await expect(
            verifyPQCMessage({ signature: '0x', data: oversized })
        ).rejects.toThrow(RangeError);
        for (const value of [undefined, null, [], 1, '0x']) {
            await expect(
                signPQCMessage({ privateKey, data: value } as never)
            ).rejects.toThrow(TypeError);
            await expect(
                verifyPQCMessage({ signature: '0x', data: value } as never)
            ).rejects.toThrow(TypeError);
        }
        await expect(
            signPQCMessage({ privateKey, message: '0x' } as never)
        ).rejects.toThrow(/data/);
        await expect(
            verifyPQCMessage({
                signature: '0x',
                publicKey,
                message: '0x',
            } as never)
        ).rejects.toThrow(/data/);
        await expect(
            verifyPQCMessage({ signature: '0x', data, address: '0x' })
        ).rejects.toThrow(/publicKey/);
        for (const algorithm of ['ML-DSA-44', 'ML-DSA-65', undefined]) {
            await expect(
                signPQCMessage({ privateKey, data, algorithm } as never)
            ).rejects.toThrow(/fixed/);
            await expect(
                verifyPQCMessage({ signature: '0x', data, algorithm } as never)
            ).rejects.toThrow(/fixed/);
        }
        for (const value of [undefined, null, {}, '0x00']) {
            await expect(
                signPQCMessage({ privateKey: value, data } as never)
            ).rejects.toThrow(/XKO/);
        }
    });

    test('backend failures + propagate native errors instead of returning invalid keys', async () => {
        const privateKey = await newPQCPrivateKey();
        const { publicKey } = await validatedPQCKey({ privateKey });
        const data = { publicKey, message: '0x' };
        const error = new Error('Native backend unavailable');
        const signSpy = jest.spyOn(mldsa, 'sign').mockRejectedValue(error);
        const verifySpy = jest.spyOn(mldsa, 'verify').mockRejectedValue(error);
        try {
            await expect(signPQCMessage({ privateKey, data })).rejects.toBe(
                error
            );
            await expect(
                verifyPQCMessage({ data, signature: '0x' + '00'.repeat(3309) })
            ).rejects.toBe(error);
            expect((await validPQCPrivateKey({ privateKey })).isValid).toBe(
                true
            );
        } finally {
            signSpy.mockRestore();
            verifySpy.mockRestore();
        }
    });

    test('parameter objects + reject malformed calls', async () => {
        for (const value of [undefined, null, [], '0x', 1]) {
            await expect(signPQCMessage(value as never)).rejects.toThrow(
                TypeError
            );
            await expect(verifyPQCMessage(value as never)).rejects.toThrow(
                TypeError
            );
            await expect(validPQCPrivateKey(value as never)).rejects.toThrow(
                TypeError
            );
        }
    });
});

describe('pqc wallet paths and derivation', () => {
    test('getDerivedPQCPath + required index, fixed prefix and uint31 bounds', async () => {
        const wallet = new EthWallet();
        expect(await getDerivedPQCPath({ index: 0 })).toBe(
            "m/44'/60'/35699'/0'/0'"
        );
        expect(await wallet.getDerivedPQCPath({ index: 2147483647 })).toBe(
            "m/44'/60'/35699'/0'/2147483647'"
        );
        for (const index of [
            undefined,
            null,
            -1,
            0.5,
            2147483648,
            NaN,
            Infinity,
            '1',
        ]) {
            await expect(getDerivedPQCPath({ index } as never)).rejects.toThrow(
                RangeError
            );
        }
        for (const field of ['account', 'change', 'indices', 'algorithm']) {
            await expect(
                getDerivedPQCPath({ index: 0, [field]: 0 } as never)
            ).rejects.toThrow(TypeError);
        }
    });

    test('derivePQCPrivateKey + deterministic mnemonic/hdPath output matches published native derivation', async () => {
        const wallet = new EthWallet();
        const mnemonic = newMnemonic();
        const masterSeed = bip39.mnemonicToSeedSync(mnemonic);
        try {
            let previous: string | undefined;
            for (const index of [0, 7, 2147483647]) {
                const hdPath = await wallet.getDerivedPQCPath({ index });
                const params = { mnemonic, hdPath };
                const privateKey: string = await wallet.derivePQCPrivateKey(
                    params
                );
                expect(typeof privateKey).toBe('string');
                expect(privateKey === (await derivePQCPrivateKey(params))).toBe(
                    true
                );
                expect(previous === privateKey).toBe(false);
                previous = privateKey;
                const validation = await wallet.validPQCPrivateKey({
                    privateKey,
                });
                expect(validation.isValid).toBe(true);
                if (!validation.isValid) throw new Error('Expected valid key');
                const native = await mldsa.deriveKey(
                    'ML-DSA-65',
                    masterSeed,
                    [44, 60, 35699, 0, index].map((n) => n + 0x80000000)
                );
                expect(
                    validation.publicKey ===
                        `0x${(
                            await mldsa.exportPublicKey(native.publicKey)
                        ).toString('hex')}`
                ).toBe(true);
                const raw = base.fromBase58Check(privateKey.slice(3));
                try {
                    expect(Array.from(raw.subarray(0, 7))).toEqual([
                        1, 65, 0, 0, 0, 0, 60,
                    ]);
                    expect(raw.length - 7).toBe(32);
                    // Independently expand the seed encoded in XKO and compare public keys.
                    const noble: typeof import('@noble/post-quantum/ml-dsa.js') = require('@noble/post-quantum/ml-dsa.js');
                    const keys = noble.ml_dsa65.keygen(raw.subarray(7));
                    try {
                        expect(
                            validation.publicKey ===
                                `0x${Buffer.from(keys.publicKey).toString(
                                    'hex'
                                )}`
                        ).toBe(true);
                    } finally {
                        keys.secretKey.fill(0);
                    }
                } finally {
                    raw.fill(0);
                }
            }
        } finally {
            masterSeed.fill(0);
        }
    });

    test('derivePQCPrivateKey + optional passphrase, BIP39 NFKD and default empty passphrase', async () => {
        const mnemonic = newMnemonic();
        const hdPath = await getDerivedPQCPath({ index: 0 });
        const composed = '\u00e9';
        const first = await derivePQCPrivateKey({
            mnemonic,
            hdPath,
            passphrase: composed,
        });
        const second = await derivePQCPrivateKey({
            mnemonic,
            hdPath,
            passphrase: composed.normalize('NFKD'),
        });
        expect(first === second).toBe(true);
        const plain = await derivePQCPrivateKey({ mnemonic, hdPath });
        expect(plain === first).toBe(false);
        expect(
            plain ===
                (await derivePQCPrivateKey({
                    mnemonic,
                    hdPath,
                    passphrase: '',
                }))
        ).toBe(true);
        const seed = bip39.mnemonicToSeedSync(mnemonic, composed);
        try {
            const native = await mldsa.deriveKey(
                'ML-DSA-65',
                seed,
                [44, 60, 35699, 0, 0].map((n) => n + 0x80000000)
            );
            const validation = await validatedPQCKey({ privateKey: first });
            expect(
                validation.publicKey ===
                    `0x${(
                        await mldsa.exportPublicKey(native.publicKey)
                    ).toString('hex')}`
            ).toBe(true);
        } finally {
            seed.fill(0);
        }
    });

    test('derivation + rejects malformed paths, mnemonic and removed subroot/master-seed inputs', async () => {
        const mnemonic = newMnemonic();
        const prefix = "m/44'/60'/35699'/0'";
        for (const hdPath of [
            undefined,
            null,
            1,
            '',
            "m/44'/60'/0'/0/0",
            prefix,
            prefix + '/0',
            prefix + "/00'",
            prefix + "/-1'",
            prefix + "/1.5'",
            prefix + "/0'/0'",
            prefix + "/2147483648'",
            prefix + "/0'\n",
        ]) {
            await expect(
                derivePQCPrivateKey({ mnemonic, hdPath } as never)
            ).rejects.toThrow();
        }
        const hdPath = await getDerivedPQCPath({ index: 0 });
        for (const field of [
            'index',
            'masterSeed',
            'subRoot',
            'account',
            'change',
            'indices',
            'algorithm',
        ]) {
            await expect(
                derivePQCPrivateKey({ mnemonic, hdPath, [field]: 0 } as never)
            ).rejects.toThrow(TypeError);
        }
        await expect(
            derivePQCPrivateKey({ mnemonic: '', hdPath })
        ).rejects.toThrow(/mnemonic/);
        await expect(
            derivePQCPrivateKey({ mnemonic, hdPath, passphrase: 1 } as never)
        ).rejects.toThrow(/passphrase/);
        for (const value of [undefined, null, [], 'mnemonic']) {
            await expect(derivePQCPrivateKey(value as never)).rejects.toThrow(
                TypeError
            );
            await expect(getDerivedPQCPath(value as never)).rejects.toThrow(
                TypeError
            );
        }
    });
});

describe('pqc wallet complete private-key validation', () => {
    test('validPQCPrivateKey + validates checksum/header/length and never returns publicKey for invalid keys', async () => {
        const privateKey = await newPQCPrivateKey();
        const corrupt =
            privateKey.slice(0, -1) + (privateKey.endsWith('1') ? '2' : '1');
        const invalid = async (key: string) => {
            const result = await validPQCPrivateKey({ privateKey: key });
            expect(result.isValid).toBe(false);
            expect(result.privateKey === key).toBe(true);
            expect('publicKey' in result).toBe(false);
            await expect(
                signPQCMessage({ privateKey: key, data: { message: '0x' } })
            ).rejects.toThrow();
        };
        for (const key of [
            '',
            'XKO',
            '0x00',
            'XKO' + '1'.repeat(6000),
            corrupt,
        ])
            await invalid(key);
        const raw = base.fromBase58Check(privateKey.slice(3));
        try {
            for (const [offset, value] of [
                [0, 2],
                [1, 87],
                [1, 44],
                [2, 9],
                [6, 61],
            ]) {
                const changed = Buffer.from(raw);
                try {
                    changed[offset] = value;
                    await invalid(`XKO${base.toBase58Check(changed)}`);
                } finally {
                    changed.fill(0);
                }
            }
            await invalid(`XKO${base.toBase58Check(raw.subarray(0, -1))}`);
        } finally {
            raw.fill(0);
        }
        for (const value of [undefined, null, 1, {}]) {
            await expect(
                validPQCPrivateKey({ privateKey: value } as never)
            ).rejects.toThrow(TypeError);
        }
        await expect(
            validPQCPrivateKey({ privateKey, algorithm: 'ML-DSA-65' } as never)
        ).rejects.toThrow(/fixed/);
    });

    test('validPQCPrivateKey + propagates ambiguous native rejection for inconsistent expanded material', async () => {
        const privateKey = await newPQCPrivateKey();
        const expanded = expandedXKO(privateKey);
        const raw = base.fromBase58Check(expanded.slice(3));
        try {
            raw[7 + 64] ^= 1;
            const inconsistent = `XKO${base.toBase58Check(raw)}`;
            await expect(
                validPQCPrivateKey({ privateKey: inconsistent })
            ).rejects.toMatchObject({ name: 'DataError' });
            await expect(
                signPQCMessage({
                    privateKey: inconsistent,
                    data: { message: '0x' },
                })
            ).rejects.toMatchObject({ name: 'DataError' });
        } finally {
            raw.fill(0);
        }
    });

    test('derive/validate/sign + native failures propagate unchanged and clear decoded material', async () => {
        const privateKey = await newPQCPrivateKey();
        const expanded = expandedXKO(privateKey);
        const seen: Uint8Array[] = [];
        for (const name of [
            'DataError',
            'NotSupportedError',
            'OperationError',
            'Error',
        ]) {
            const error = Object.assign(new Error('Native failure'), { name });
            const spy = jest
                .spyOn(mldsa, 'importPrivateKey')
                .mockImplementation(async (_algorithm, material) => {
                    seen.push(material);
                    throw error;
                });
            try {
                for (const key of [privateKey, expanded]) {
                    await expect(
                        validPQCPrivateKey({ privateKey: key })
                    ).rejects.toBe(error);
                    await expect(
                        signPQCMessage({
                            privateKey: key,
                            data: { message: '0x' },
                        })
                    ).rejects.toBe(error);
                }
                await expect(
                    derivePQCPrivateKey({
                        mnemonic: newMnemonic(),
                        hdPath: await getDerivedPQCPath({ index: 0 }),
                    })
                ).rejects.toBe(error);
            } finally {
                spy.mockRestore();
            }
        }
        expect(
            seen.every((material) => material.every((byte) => byte === 0))
        ).toBe(true);

        const original = mldsa.importPrivateKey;
        let material: Uint8Array | undefined;
        const importSpy = jest
            .spyOn(mldsa, 'importPrivateKey')
            .mockImplementation(async (algorithm, bytes, format) => {
                material = bytes;
                return original(algorithm, bytes, format);
            });
        const error = Object.assign(new Error('Public-key export failure'), {
            name: 'DataError',
        });
        const exportSpy = jest
            .spyOn(mldsa, 'exportPublicKey')
            .mockRejectedValue(error);
        try {
            await expect(validPQCPrivateKey({ privateKey })).rejects.toBe(
                error
            );
            expect(material?.every((byte) => byte === 0)).toBe(true);
        } finally {
            exportSpy.mockRestore();
            importSpy.mockRestore();
        }
    });

    test('derive/validate/sign + seed and expanded JSON requests use base import and clear material', async () => {
        const wallet = new EthWallet();
        const params = {
            mnemonic: newMnemonic(),
            hdPath: await getDerivedPQCPath({ index: 0 }),
        };
        const seed = await wallet.derivePQCPrivateKey(params);
        const expanded = expandedXKO(seed);
        const expected = await validatedPQCKey({ privateKey: seed });
        const original = mldsa.importPrivateKey;
        const seen: Uint8Array[] = [];
        const formats: string[] = [];
        const matches: boolean[] = [];
        const spy = jest
            .spyOn(mldsa, 'importPrivateKey')
            .mockImplementation(async (algorithm, material, format) => {
                const raw = base.fromBase58Check(
                    (format === 'expanded' ? expanded : seed).slice(3)
                );
                try {
                    matches.push(Buffer.from(material).equals(raw.subarray(7)));
                } finally {
                    raw.fill(0);
                }
                expect(algorithm).toBe('ML-DSA-65');
                seen.push(material);
                formats.push(format!);
                return original(algorithm, material, format);
            });
        try {
            for (const privateKey of [seed, expanded]) {
                const request: {
                    privateKey: string;
                    data: { message: string };
                } = JSON.parse(
                    JSON.stringify({ privateKey, data: { message: '0x0001' } })
                );
                const validation = await wallet.validPQCPrivateKey({
                    privateKey: request.privateKey,
                });
                expect(validation.isValid).toBe(true);
                if (!validation.isValid) throw new Error('Expected valid XKO');
                expect(validation.privateKey === privateKey).toBe(true);
                expect(validation.publicKey === expected.publicKey).toBe(true);
                const signature = await wallet.signPQCMessage(request);
                expect(
                    await wallet.verifyPQCMessage({
                        signature,
                        data: {
                            ...request.data,
                            publicKey: validation.publicKey,
                        },
                    })
                ).toBe(true);
            }
            expect(formats).toEqual(['seed', 'seed', 'expanded', 'expanded']);
            spy.mockClear();
            await wallet.derivePQCPrivateKey(params);
            expect(spy).toHaveBeenCalledTimes(1);
            expect(spy.mock.calls[0][2]).toBe('seed');
            expect(matches.every(Boolean)).toBe(true);
            expect(
                seen.every((material) => material.every((byte) => byte === 0))
            ).toBe(true);
        } finally {
            spy.mockRestore();
        }
    });

    test('expanded XKO + native non-extractable recovery does not require WebCrypto seedless PKCS#8', async () => {
        const { webcrypto } = require('crypto');
        const wallet = new EthWallet();
        const seed = await newPQCPrivateKey();
        const expected = await validatedPQCKey({ privateKey: seed });
        const expanded = expandedXKO(seed);
        const nativeImport = webcrypto.subtle.importKey.bind(webcrypto.subtle);
        const spy = jest
            .spyOn(webcrypto.subtle, 'importKey')
            .mockImplementation(async (...args: unknown[]) => {
                if (args[0] === 'pkcs8')
                    throw new Error('Seedless WebCrypto PKCS#8 is unavailable');
                return nativeImport(...args);
            });
        try {
            const restored = await importNativePQCPrivateKey({
                privateKey: expanded,
            });
            expect(restored.publicKey === expected.publicKey).toBe(true);
            expect(restored.privateKey.extractable).toBe(false);
            await expect(
                webcrypto.subtle.exportKey('pkcs8', restored.privateKey)
            ).rejects.toThrow();
            const data = { message: '0x0102', context: '0x00' };
            const signature = await wallet.signPQCMessage({
                privateKey: expanded,
                data,
            });
            expect(
                await wallet.verifyPQCMessage({
                    signature,
                    data: { ...data, publicKey: expected.publicKey },
                })
            ).toBe(true);
        } finally {
            spy.mockRestore();
        }
    });
});
