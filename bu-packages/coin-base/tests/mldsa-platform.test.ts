import { nativeSubtle as nodeSubtle } from '../src/mldsa/platform';
import {
    nativeSubtle as browserSubtle,
    importExpandedPkcs8,
} from '../src/mldsa/platform.browser';

describe('ML-DSA platform selection', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    afterEach(() => {
        if (original) Object.defineProperty(globalThis, 'crypto', original);
        else Reflect.deleteProperty(globalThis, 'crypto');
    });

    test('browser uses the global provider, while Node uses its native module', () => {
        const subtle = { getPublicKey: jest.fn() };
        Object.defineProperty(globalThis, 'crypto', {
            configurable: true,
            value: { subtle },
        });
        expect(browserSubtle()).toBe(subtle);
        expect(nodeSubtle()).toBe(require('crypto').webcrypto.subtle);
        expect(nodeSubtle()).not.toBe(subtle);
    });

    test('default entry recognizes web and Worker runtimes, including process polyfills', () => {
        const subtle = { getPublicKey: jest.fn() };
        Object.defineProperty(globalThis, 'crypto', {
            configurable: true,
            value: { subtle },
        });
        const descriptor = Object.getOwnPropertyDescriptor(
            globalThis,
            'process'
        );
        for (const value of [undefined, { browser: true, versions: {} }]) {
            let selected;
            try {
                Object.defineProperty(globalThis, 'process', {
                    configurable: true,
                    value,
                });
                selected = nodeSubtle();
            } finally {
                Object.defineProperty(globalThis, 'process', descriptor!);
            }
            expect(selected).toBe(subtle);
        }
    });

    test('browser fails explicitly without a provider and never falls back to Node', () => {
        Object.defineProperty(globalThis, 'crypto', {
            configurable: true,
            value: undefined,
        });
        // Loading remains lazy even on an unsupported runtime.
        jest.isolateModules(() => {
            const platform = require('../src/mldsa/platform.browser');
            expect(() => platform.nativeSubtle()).toThrow(
                /browser native WebCrypto/
            );
        });
        expect(nodeSubtle()).toBe(require('crypto').webcrypto.subtle);
    });

    test('browser preserves native expanded-import capability errors', async () => {
        const error = Object.assign(new Error('unsupported key format'), {
            name: 'NotSupportedError',
        });
        const subtle = {
            getPublicKey: jest.fn(),
            importKey: jest.fn().mockRejectedValue(error),
        };
        Object.defineProperty(globalThis, 'crypto', {
            configurable: true,
            value: { subtle },
        });
        await expect(
            importExpandedPkcs8('ML-DSA-65', new Uint8Array())
        ).rejects.toBe(error);
        expect(subtle.importKey).toHaveBeenCalledWith(
            'pkcs8',
            new Uint8Array(),
            'ML-DSA-65',
            false,
            ['sign']
        );
    });
});
