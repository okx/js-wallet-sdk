import {
    pkToAddr,
    skToAddr,
    isValidAddr,
    MAINNET,
    TESTNET,
} from '../src/zcash';

describe('Address Creation', () => {
    test('create mainnet address from public key', () => {
        const publicKey = Buffer.from(
            '02aa7ef4b1958837763303a675dea8f63eaf264494072f086acdbc78d0decb0d0f',
            'hex'
        );
        const address = pkToAddr(publicKey, MAINNET.p2pkhPrefix);
        expect(address).toBe('t1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLM3');
    });

    test('create mainnet address from different public key', () => {
        const publicKey = Buffer.from(
            '03b0c0b0c0b0c0b0c0b0c0b0c0b0c0b0c0b0c0b0c0b0c0b0c0b0c0b0c0b0c0b0c0',
            'hex'
        );
        const address = pkToAddr(publicKey, MAINNET.p2pkhPrefix);
        expect(address).toBe('t1cQ6pChVBVndA7RZFGRzy6qStgY2ZuZzie');
    });

    test('private key to mainnet address', () => {
        const privateKey = Buffer.from(
            '458e7fb32f0f0f4b7df08b6eb1e269d59366920f5f800f907e7746b600cf516c',
            'hex'
        );
        const result = skToAddr(privateKey, MAINNET.p2pkhPrefix);
        expect(result.address).toBe('t1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLM3');
    });
});

describe('Address Validation', () => {
    test('validate valid mainnet address', () => {
        const result = isValidAddr(
            't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLM3',
            MAINNET
        );
        expect(result).toBe(true);
    });

    test('validate mainnet address with testnet prefix (should fail)', () => {
        const result = isValidAddr(
            't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLM3',
            TESTNET
        );
        expect(result).toBe(false);
    });

    test('validate testnet address with mainnet prefix (should fail)', () => {
        const result = isValidAddr(
            'tmUzzEDRjvE3QC8RBUFD7DTi5LLL4zAEvKW',
            MAINNET
        );
        expect(result).toBe(false);
    });

    test('validate invalid address format', () => {
        const result = isValidAddr('t1invalidaddress', MAINNET);
        expect(result).toBe(false);
    });

    test('validate empty string', () => {
        const result = isValidAddr('', MAINNET);
        expect(result).toBe(false);
    });

    test('validate address with wrong checksum', () => {
        // Valid address with one character changed
        const result = isValidAddr(
            't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLMX',
            MAINNET
        );
        expect(result).toBe(false);
    });

    test('validate valid testnet address', () => {
        const result = isValidAddr(
            'tmUzzEDRjvE3QC8RBUFD7DTi5LLL4zAEvKW',
            TESTNET
        );
        expect(result).toBe(true);
    });

    // Tests for non-transparent (shielded) addresses - should be rejected by current implementation
    describe('Shielded Address Validation (Expected to Fail)', () => {
        test('should reject Sapling mainnet addresses (zs prefix)', () => {
            // Example Sapling mainnet addresses
            const saplingMainnetAddresses = [
                'zs1z7rejlpsa98s2rrrfkwmaxu53e6urdennd5f9uj0jp4r8uk6mzx6j2t5kphmhmt0l4j3j8j8j8j',
                'zs1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq',
                'zs1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef12345678',
            ];

            saplingMainnetAddresses.forEach((address) => {
                const result = isValidAddr(address, MAINNET);
                expect(result).toBe(false);
            });
        });

        test('should reject Sapling testnet addresses (ztestsapling prefix)', () => {
            // Example Sapling testnet addresses
            const saplingTestnetAddresses = [
                'ztestsapling1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq',
                'ztestsapling1abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef123456',
            ];

            saplingTestnetAddresses.forEach((address) => {
                const result = isValidAddr(address, TESTNET);
                expect(result).toBe(false);
            });
        });

        test('should reject Sprout mainnet addresses (zc prefix)', () => {
            // Example Sprout mainnet addresses
            const sproutMainnetAddresses = [
                'zcBqWB0L1WgF7CCbTpkav8XCu6EJ8K4W4hgvtDx8dPJQgJp3MFz5ynKPJt3K3uJdGdDhZ2YFfDJgTjCpVrQ1nHq',
                'zcCqW8L1WgF7CCbTpkav8XCu6EJ8K4W4hgvtDx8dPJQgJp3MFz5ynKPJt3K3uJdGdDhZ2YFfDJgTjCpVrQ2nHq',
            ];

            sproutMainnetAddresses.forEach((address) => {
                const result = isValidAddr(address, MAINNET);
                expect(result).toBe(false);
            });
        });

        test('should reject Unified addresses (u prefix for mainnet)', () => {
            // Example Unified addresses (Orchard + Sapling)
            const unifiedMainnetAddresses = [
                'u1abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
                'u1l9mayn0teecqp9jfhv8fhjv0j59j8q3q2vqvv0j59j8q3q2vqvv0j59j8q3q2vqvv0j59j8q3q2v',
            ];

            unifiedMainnetAddresses.forEach((address) => {
                const result = isValidAddr(address, MAINNET);
                expect(result).toBe(false);
            });
        });

        test('should reject Unified testnet addresses (utest prefix)', () => {
            // Example Unified testnet addresses
            const unifiedTestnetAddresses = [
                'utest1abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef123456',
                'utest1l9mayn0teecqp9jfhv8fhjv0j59j8q3q2vqvv0j59j8q3q2vqvv0j59j8q3q2vqvv0j59j8q3',
            ];

            unifiedTestnetAddresses.forEach((address) => {
                const result = isValidAddr(address, TESTNET);
                expect(result).toBe(false);
            });
        });

        test('should reject mixed shielded address formats', () => {
            // Test various invalid/mixed format attempts
            const mixedAddresses = [
                'zs1', // Too short
                'zc', // Too short
                'u1', // Too short
                'ztestsapling1', // Too short
                'zs1invalidchars!@#$%^&*()', // Invalid characters
                'ZS1UPPERCASE1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef', // Wrong case
                'zs1_underscore_1234567890abcdef1234567890abcdef1234567890abcdef1234567890ab', // Invalid underscore
            ];

            mixedAddresses.forEach((address) => {
                const mainnetResult = isValidAddr(address, MAINNET);
                const testnetResult = isValidAddr(address, TESTNET);
                expect(mainnetResult).toBe(false);
                expect(testnetResult).toBe(false);
            });
        });

        test('should reject shielded addresses with wrong network context', () => {
            // Test Sapling addresses with wrong network
            const saplingMainnet =
                'zs1z7rejlpsa98s2rrrfkwmaxu53e6urdennd5f9uj0jp4r8uk6mzx6j2t5kphmhmt0l4j3j8j8j8j';
            const saplingTestnet =
                'ztestsapling1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq';

            // Sapling mainnet address tested against testnet network (should fail)
            expect(isValidAddr(saplingMainnet, TESTNET)).toBe(false);

            // Sapling testnet address tested against mainnet network (should fail)
            expect(isValidAddr(saplingTestnet, MAINNET)).toBe(false);

            // Unified addresses with wrong network
            const unifiedMainnet =
                'u1abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef123456';
            const unifiedTestnet =
                'utest1abcdef1234567890abcdef1234567890abcdef1234567890abcdef123456789012';

            expect(isValidAddr(unifiedMainnet, TESTNET)).toBe(false);
            expect(isValidAddr(unifiedTestnet, MAINNET)).toBe(false);
        });
    });

    // Additional edge cases for transparent address validation
    describe('Transparent Address Edge Cases', () => {
        test('should reject addresses with valid prefix but invalid length', () => {
            // Too short transparent addresses
            const shortAddresses = [
                't1',
                't1a',
                't1ab',
                't1abc',
                'tm',
                'tma',
                'tmab',
                'tmabc',
            ];

            shortAddresses.forEach((address) => {
                expect(isValidAddr(address, MAINNET)).toBe(false);
                expect(isValidAddr(address, TESTNET)).toBe(false);
            });
        });

        test('should reject addresses with transparent prefix but invalid base58', () => {
            // Addresses with invalid Base58 characters
            const invalidBase58Addresses = [
                't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLM0', // Contains '0' (invalid in Base58)
                't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLMO', // Contains 'O' (invalid in Base58)
                't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLMI', // Contains 'I' (invalid in Base58)
                't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLMl', // Contains 'l' (invalid in Base58)
            ];

            invalidBase58Addresses.forEach((address) => {
                expect(isValidAddr(address, MAINNET)).toBe(false);
                expect(isValidAddr(address, TESTNET)).toBe(false);
            });
        });

        test('should handle null and undefined inputs gracefully', () => {
            // Test null and undefined inputs
            expect(isValidAddr(null as any, MAINNET)).toBe(false);
            expect(isValidAddr(undefined as any, MAINNET)).toBe(false);
            expect(isValidAddr(null as any, TESTNET)).toBe(false);
            expect(isValidAddr(undefined as any, TESTNET)).toBe(false);
        });

        test('should reject non-string inputs', () => {
            // Test various non-string inputs
            const nonStringInputs = [
                123,
                456.789,
                true,
                false,
                {},
                [],
                Buffer.from('test'),
                new Date(),
            ];

            nonStringInputs.forEach((input) => {
                expect(isValidAddr(input as any, MAINNET)).toBe(false);
                expect(isValidAddr(input as any, TESTNET)).toBe(false);
            });
        });
    });
});

describe('Current Implementation Limitations', () => {
    test('should document that shielded address support is not implemented', () => {
        // This test documents the current limitation that shielded addresses are not supported
        // When shielded address support is added, these tests should be updated

        const shieldedAddressExamples = {
            sapling: {
                mainnet:
                    'zs1z7rejlpsa98s2rrrfkwmaxu53e6urdennd5f9uj0jp4r8uk6mzx6j2t5kphmhmt0l4j3j8j8j8j',
                testnet:
                    'ztestsapling1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq',
            },
            sprout: {
                mainnet:
                    'zcBqWB0L1WgF7CCbTpkav8XCu6EJ8K4W4hgvtDx8dPJQgJp3MFz5ynKPJt3K3uJdGdDhZ2YFfDJgTjCpVrQ1nHq',
                testnet:
                    'ztCqW8L1WgF7CCbTpkav8XCu6EJ8K4W4hgvtDx8dPJQgJp3MFz5ynKPJt3K3uJdGdDhZ2YFfDJgTjCpVrQ2nHq',
            },
            unified: {
                mainnet:
                    'u1abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef123456',
                testnet:
                    'utest1abcdef1234567890abcdef1234567890abcdef1234567890abcdef123456789012',
            },
        };

        // Verify current implementation rejects all shielded addresses
        Object.values(shieldedAddressExamples).forEach((addressType) => {
            expect(isValidAddr(addressType.mainnet, MAINNET)).toBe(false);
            expect(isValidAddr(addressType.testnet, TESTNET)).toBe(false);
        });

        // This test serves as documentation that:
        // 1. Current implementation only supports transparent addresses (t1*/tm*)
        // 2. Shielded addresses (zs*, zc*, u*, ztestsapling*, utest*) are not supported
        // 3. When shielded support is added, these tests need to be updated
        expect(true).toBe(true); // Always passes - this is a documentation test
    });
});
