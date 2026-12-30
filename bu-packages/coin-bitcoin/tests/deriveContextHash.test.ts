import {
    BtcWallet,
    TBtcWallet,
    deriveContextHashFromMnemonic,
    deriveContextHashFromPrivateKey,
    networks,
    validateAppName,
    validateContext,
} from '../src';

const TEST_MNEMONIC =
    'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
// WIF of the m/73681862' IKM (391cdb922097ec9c96fc13cadb01d5745ccf31f5dbec3a38103440714779ec85)
const TEST_IKM_WIF = 'Ky8jKqx1KuZfBj7ehV2vyude6P6hYRr3Kof9YosSrn5HKXVuxcko';
// Connected pubkey from m/44'/0'/0'/0/0 on the test mnemonic (spec §4.2)
const TEST_CONNECTED_PUBKEY =
    '03aaeb52dd7494c361049de67cc680e83ebcbbbdbeb13637d92cd845f70308af5e';
// Spec §4.2 wallet-integration expected output
const SPEC_VECTOR_OUTPUT =
    'f82ced3be0e29591a7863ece03d65f79fb494fe0de7203549855f462455df008';

describe('deriveContextHash', () => {
    describe('spec §4.2 wallet integration vector (mnemonic path)', () => {
        test('test-app / mainnet / deadbeef / connected-pubkey → spec output', async () => {
            const result = await deriveContextHashFromMnemonic(
                TEST_MNEMONIC,
                'test-app',
                networks.bitcoin,
                'deadbeef',
                TEST_CONNECTED_PUBKEY
            );
            expect(result).toBe(SPEC_VECTOR_OUTPUT);
        });
    });

    describe('imported key path', () => {
        test('raw IKM + connected pubkey matches spec vector', () => {
            const result = deriveContextHashFromPrivateKey(
                TEST_IKM_WIF,
                'test-app',
                networks.bitcoin,
                'deadbeef',
                TEST_CONNECTED_PUBKEY
            );
            expect(result).toBe(SPEC_VECTOR_OUTPUT);
        });

        test('rejects invalid WIF', () => {
            expect(() =>
                deriveContextHashFromPrivateKey(
                    'notavalidwif',
                    'test-app',
                    networks.bitcoin,
                    'deadbeef',
                    TEST_CONNECTED_PUBKEY
                )
            ).toThrow();
        });

        test('rejects testnet WIF on mainnet network', () => {
            const testnetWif = 'cVeDtBFC49sCRwMixSKkqtFeimqvqT7CMhrttea6nbjPZvqXXvgn';
            expect(() =>
                deriveContextHashFromPrivateKey(
                    testnetWif,
                    'test-app',
                    networks.bitcoin,
                    'deadbeef',
                    TEST_CONNECTED_PUBKEY
                )
            ).toThrow();
        });

        test('rejects malformed publicKey', () => {
            expect(() =>
                deriveContextHashFromPrivateKey(
                    TEST_IKM_WIF,
                    'test-app',
                    networks.bitcoin,
                    'deadbeef',
                    'not-a-pubkey'
                )
            ).toThrow();
        });
    });

    describe('BtcWallet.deriveContextHash', () => {
        const wallet = new BtcWallet();

        test('mainnet wallet derives bitcoin-mainnet → spec vector', async () => {
            const result = await wallet.deriveContextHash({
                mnemonic: TEST_MNEMONIC,
                appName: 'test-app',
                context: 'deadbeef',
                publicKey: TEST_CONNECTED_PUBKEY,
            });
            expect(result).toBe(SPEC_VECTOR_OUTPUT);
        });

        test('canonicalNetworkOverride: TBtcWallet as bitcoin-testnet', async () => {
            const tWallet = new TBtcWallet();
            const asTestnet = await tWallet.deriveContextHash({
                mnemonic: TEST_MNEMONIC,
                appName: 'test-app',
                context: 'deadbeef',
                publicKey: TEST_CONNECTED_PUBKEY,
                canonicalNetworkOverride: 'bitcoin-testnet',
            });
            const asSignet = await tWallet.deriveContextHash({
                mnemonic: TEST_MNEMONIC,
                appName: 'test-app',
                context: 'deadbeef',
                publicKey: TEST_CONNECTED_PUBKEY,
            });
            expect(asTestnet).not.toBe(asSignet);
            const expected = await deriveContextHashFromMnemonic(
                TEST_MNEMONIC,
                'test-app',
                networks.testnet,
                'deadbeef',
                TEST_CONNECTED_PUBKEY,
                'bitcoin-testnet'
            );
            expect(asTestnet).toBe(expected);
        });

        test('rejects invalid canonicalNetworkOverride', async () => {
            await expect(
                wallet.deriveContextHash({
                    mnemonic: TEST_MNEMONIC,
                    appName: 'test-app',
                    context: 'deadbeef',
                    publicKey: TEST_CONNECTED_PUBKEY,
                    canonicalNetworkOverride: 'ethereum',
                })
            ).rejects.toBeDefined();
        });

        test('TBtcWallet default maps to bitcoin-signet → differs from mainnet', async () => {
            const tWallet = new TBtcWallet();
            const signet = await tWallet.deriveContextHash({
                mnemonic: TEST_MNEMONIC,
                appName: 'test-app',
                context: 'deadbeef',
                publicKey: TEST_CONNECTED_PUBKEY,
            });
            const mainnet = await wallet.deriveContextHash({
                mnemonic: TEST_MNEMONIC,
                appName: 'test-app',
                context: 'deadbeef',
                publicKey: TEST_CONNECTED_PUBKEY,
            });
            expect(signet).not.toBe(mainnet);
            expect(signet).toMatch(/^[0-9a-f]{64}$/);
            const expected = await deriveContextHashFromMnemonic(
                TEST_MNEMONIC,
                'test-app',
                networks.testnet,
                'deadbeef',
                TEST_CONNECTED_PUBKEY
            );
            expect(signet).toBe(expected);
        });

        test('imported key path via wallet', async () => {
            const result = await wallet.deriveContextHash({
                privateKey: TEST_IKM_WIF,
                appName: 'test-app',
                context: 'deadbeef',
                publicKey: TEST_CONNECTED_PUBKEY,
            });
            expect(result).toBe(SPEC_VECTOR_OUTPUT);
        });

        test('rejects when neither mnemonic nor privateKey', async () => {
            await expect(
                wallet.deriveContextHash({
                    appName: 'test-app',
                    context: 'deadbeef',
                    publicKey: TEST_CONNECTED_PUBKEY,
                })
            ).rejects.toBeDefined();
        });

        test('rejects invalid appName', async () => {
            await expect(
                wallet.deriveContextHash({
                    mnemonic: TEST_MNEMONIC,
                    appName: 'INVALID',
                    context: 'deadbeef',
                    publicKey: TEST_CONNECTED_PUBKEY,
                })
            ).rejects.toBeDefined();
        });

        test('rejects invalid context', async () => {
            await expect(
                wallet.deriveContextHash({
                    mnemonic: TEST_MNEMONIC,
                    appName: 'test-app',
                    context: '0xdead',
                    publicKey: TEST_CONNECTED_PUBKEY,
                })
            ).rejects.toBeDefined();
        });
    });

    describe('determinism', () => {
        test('same inputs produce identical output', async () => {
            const r1 = await deriveContextHashFromMnemonic(
                TEST_MNEMONIC,
                'test-app',
                networks.bitcoin,
                'deadbeef',
                TEST_CONNECTED_PUBKEY
            );
            const r2 = await deriveContextHashFromMnemonic(
                TEST_MNEMONIC,
                'test-app',
                networks.bitcoin,
                'deadbeef',
                TEST_CONNECTED_PUBKEY
            );
            expect(r1).toBe(r2);
        });
    });

    describe('domain separation', () => {
        test('different appName produces different output', async () => {
            const r1 = await deriveContextHashFromMnemonic(
                TEST_MNEMONIC,
                'app-a',
                networks.bitcoin,
                'deadbeef',
                TEST_CONNECTED_PUBKEY
            );
            const r2 = await deriveContextHashFromMnemonic(
                TEST_MNEMONIC,
                'app-b',
                networks.bitcoin,
                'deadbeef',
                TEST_CONNECTED_PUBKEY
            );
            expect(r1).not.toBe(r2);
        });

        test('different network produces different output', async () => {
            const r1 = await deriveContextHashFromMnemonic(
                TEST_MNEMONIC,
                'test-app',
                networks.bitcoin,
                'deadbeef',
                TEST_CONNECTED_PUBKEY
            );
            const r2 = await deriveContextHashFromMnemonic(
                TEST_MNEMONIC,
                'test-app',
                networks.testnet,
                'deadbeef',
                TEST_CONNECTED_PUBKEY
            );
            expect(r1).not.toBe(r2);
        });

        test('different context produces different output', async () => {
            const r1 = await deriveContextHashFromMnemonic(
                TEST_MNEMONIC,
                'test-app',
                networks.bitcoin,
                'deadbeef',
                TEST_CONNECTED_PUBKEY
            );
            const r2 = await deriveContextHashFromMnemonic(
                TEST_MNEMONIC,
                'test-app',
                networks.bitcoin,
                'cafebabe',
                TEST_CONNECTED_PUBKEY
            );
            expect(r1).not.toBe(r2);
        });

        test('different connected pubkey produces different output', async () => {
            const r1 = await deriveContextHashFromMnemonic(
                TEST_MNEMONIC,
                'test-app',
                networks.bitcoin,
                'deadbeef',
                TEST_CONNECTED_PUBKEY
            );
            const r2 = await deriveContextHashFromMnemonic(
                TEST_MNEMONIC,
                'test-app',
                networks.bitcoin,
                'deadbeef',
                '02' + TEST_CONNECTED_PUBKEY.slice(2)
            );
            expect(r1).not.toBe(r2);
        });
    });

    describe('output format', () => {
        test('returns 64-char lowercase hex', async () => {
            const result = await deriveContextHashFromMnemonic(
                TEST_MNEMONIC,
                'test-app',
                networks.bitcoin,
                'deadbeef',
                TEST_CONNECTED_PUBKEY
            );
            expect(result).toHaveLength(64);
            expect(result).toMatch(/^[0-9a-f]+$/);
        });
    });

    describe('validateAppName', () => {
        test('accepts valid names', () => {
            expect(() => validateAppName('a')).not.toThrow();
            expect(() => validateAppName('test-app')).not.toThrow();
            expect(() => validateAppName('babylon-vault')).not.toThrow();
            expect(() => validateAppName('abc123')).not.toThrow();
            expect(() => validateAppName('a'.repeat(64))).not.toThrow();
        });

        test('rejects empty', () => {
            expect(() => validateAppName('')).toThrow();
        });

        test('rejects too long (>64 bytes)', () => {
            expect(() => validateAppName('a'.repeat(65))).toThrow();
        });

        test('rejects uppercase', () => {
            expect(() => validateAppName('TestApp')).toThrow();
        });

        test('rejects spaces', () => {
            expect(() => validateAppName('test app')).toThrow();
        });

        test('rejects underscores', () => {
            expect(() => validateAppName('test_app')).toThrow();
        });

        test('rejects special characters', () => {
            expect(() => validateAppName('test@app')).toThrow();
        });

        test('rejects dots', () => {
            expect(() => validateAppName('test.app')).toThrow();
        });
    });

    describe('validateContext', () => {
        test('accepts valid contexts', () => {
            expect(() => validateContext('00')).not.toThrow();
            expect(() => validateContext('deadbeef')).not.toThrow();
            expect(() => validateContext('ab'.repeat(1024))).not.toThrow();
        });

        test('rejects empty', () => {
            expect(() => validateContext('')).toThrow();
        });

        test('rejects odd-length', () => {
            expect(() => validateContext('abc')).toThrow();
        });

        test('rejects uppercase hex', () => {
            expect(() => validateContext('DEADBEEF')).toThrow();
        });

        test('rejects 0x prefix', () => {
            expect(() => validateContext('0xdeadbeef')).toThrow();
        });

        test('rejects too long (>2048 hex chars)', () => {
            expect(() => validateContext('ab'.repeat(1025))).toThrow();
        });

        test('rejects non-hex characters', () => {
            expect(() => validateContext('ghijkl')).toThrow();
        });

        test('rejects mixed case', () => {
            expect(() => validateContext('DeAdBeEf')).toThrow();
        });
    });
});
