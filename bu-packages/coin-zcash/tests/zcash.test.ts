import { SignTxParams, SignTxError } from '@okxweb3/coin-base';
import { ZcashWallet, ZcashSignTxData } from '../src';

describe('Zcash Wallet Tests', () => {
    const mnemonic =
        'van menu shrimp palm artwork glow seminar bus useless hybrid phrase pole';
    const privateKey = 'L1f9vZx4j1bcaLSGHrwn8nNYhMQGrmrtW3nETLuU5kmZXpeypg6x';
    const wallet = new ZcashWallet();

    describe('getDerivedPath', () => {
        it('should return correct path for index 0', async () => {
            const hdPath = await wallet.getDerivedPath({ index: 0 });
            expect(hdPath).toBe("m/44'/133'/0'/0/0");
        });

        it('should return correct path for large index', async () => {
            const hdPath = await wallet.getDerivedPath({ index: 999 });
            expect(hdPath).toBe("m/44'/133'/0'/0/999");
        });
    });

    describe('getDerivedPrivateKey', () => {
        it('should derive private key from mnemonic at index 0', async () => {
            const hdPath = await wallet.getDerivedPath({ index: 0 });
            const privateKey = await wallet.getDerivedPrivateKey({
                mnemonic,
                hdPath,
            });
            expect(privateKey).toBe(
                'L1f9vZx4j1bcaLSGHrwn8nNYhMQGrmrtW3nETLuU5kmZXpeypg6x'
            );
        });

        it('should derive different private key for different index', async () => {
            const hdPath = await wallet.getDerivedPath({ index: 1 });
            const privateKey = await wallet.getDerivedPrivateKey({
                mnemonic,
                hdPath,
            });
            expect(privateKey).toBe(
                'KxunttaC6Ayy74xQnSF1R8tfHvvB3mDHuqaCeFtY69EZhT34rbkL'
            );
        });

        it('should reject invalid mnemonic', async () => {
            const hdPath = await wallet.getDerivedPath({ index: 0 });
            await expect(
                wallet.getDerivedPrivateKey({
                    mnemonic: 'invalid mnemonic phrase',
                    hdPath,
                })
            ).rejects.toBeDefined();
        });
    });

    describe('validPrivateKey', () => {
        it('should validate correct WIF private key', async () => {
            const result = await wallet.validPrivateKey({
                privateKey,
            });
            expect(result.isValid).toBe(true);
            expect(result.privateKey).toBe(
                'L1f9vZx4j1bcaLSGHrwn8nNYhMQGrmrtW3nETLuU5kmZXpeypg6x'
            );
        });

        it('should invalidate incorrect private key', async () => {
            const result = await wallet.validPrivateKey({
                privateKey: 'invalid_private_key',
            });
            expect(result.isValid).toBe(false);
        });

        it('should invalidate empty private key', async () => {
            const result = await wallet.validPrivateKey({
                privateKey: '',
            });
            expect(result.isValid).toBe(false);
        });
    });

    describe('getNewAddress', () => {
        it('should generate address from private key', async () => {
            const addressResult = await wallet.getNewAddress({ privateKey });
            expect(addressResult.address).toBe(
                't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk'
            );
            expect(addressResult.publicKey).toBe(
                '0287bc1df16dc52ce7ba4ae3e301aaf2a8c17e3eaba485c44a2b775b6f4356c55f'
            );
        });

        it('should generate different address for different private key', async () => {
            const hdPath = await wallet.getDerivedPath({ index: 1 });
            const privateKey = await wallet.getDerivedPrivateKey({
                mnemonic,
                hdPath,
            });
            const addressResult = await wallet.getNewAddress({ privateKey });
            expect(addressResult.address).toBe(
                't1JWqwc34wePwswAprv6KNJXhHNBpQF2oGt'
            );
            expect(addressResult.publicKey).toBe(
                '0279a666020c9b00431f1f72e6a4015e74fa63fbd71f98a1377e57e0b3bcba19f2'
            );
        });
    });

    describe('validAddress', () => {
        it('should validate correct mainnet address', async () => {
            const result = await wallet.validAddress({
                address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
            });
            expect(result.isValid).toBe(true);
            expect(result.address).toBe('t1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk');
        });

        it('should validate another correct mainnet address', async () => {
            const result = await wallet.validAddress({
                address: 't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLM3',
            });
            expect(result.isValid).toBe(true);
        });

        it('should invalidate incorrect address', async () => {
            const result = await wallet.validAddress({
                address: 'invalid_address',
            });
            expect(result.isValid).toBe(false);
        });

        it('should invalidate empty address', async () => {
            const result = await wallet.validAddress({
                address: '',
            });
            expect(result.isValid).toBe(false);
        });

        it('should invalidate address with wrong checksum', async () => {
            const result = await wallet.validAddress({
                address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEX',
            });
            expect(result.isValid).toBe(false);
        });

        it('should invalidate testnet address on mainnet wallet', async () => {
            const result = await wallet.validAddress({
                address: 'tmUzzEDRjvE3QC8RBUFD7DTi5LLL4zAEvKW',
            });
            expect(result.isValid).toBe(false);
        });
    });

    describe('signTransaction', () => {
        it('should sign v4 transaction', async () => {
            const sigData: ZcashSignTxData = {
                address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                inputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        txId: 'd9d081446e7a2b2493314e12a3aff06002365441d868daaa0c876fae98eb1f4c',
                        vOut: 1,
                        amount: 1361377,
                    },
                ],
                outputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        amount: 10000,
                    },
                ],
                consensusBranchId: '5437f330',
                version: 4,
            };

            const signParams: SignTxParams = {
                privateKey,
                data: sigData,
            };

            const signedTx = await wallet.signTransaction(signParams);
            expect(signedTx).toBe(
                '0400008085202f89014c1feb98ae6f870caada68d84154360260f0afa3124e3193242b7a6e4481d0d9010000006b483045022100a4546ff5748c4df746e6b73fb16317d9b51c5fe96a2691d31ec2104b015b4a1e02201f471a91ee94a9804e7453f6de887aed861af7691d7e438eb7598140c736bf5501210287bc1df16dc52ce7ba4ae3e301aaf2a8c17e3eaba485c44a2b775b6f4356c55fffffffff0210270000000000001976a914e9fe7acdd151fe9052da16ad4e00496a145b535d88acc1771400000000001976a914e9fe7acdd151fe9052da16ad4e00496a145b535d88ac00000000000000000000000000000000000000'
            );
        });

        it('should sign v5 transaction', async () => {
            const sigData: ZcashSignTxData = {
                address: 't1ZJ5ywdZgXiWVnbqUiX8SLdAkJ54DgUmtF',
                inputs: [
                    {
                        address: 't1ZJ5ywdZgXiWVnbqUiX8SLdAkJ54DgUmtF',
                        txId: '700ab92adcb2f157b60811e928f5db97621888bf5be8b6f0eb93f4a91228e8be',
                        vOut: 1,
                        amount: 1104177,
                    },
                ],
                outputs: [
                    {
                        address: 't1ZJ5ywdZgXiWVnbqUiX8SLdAkJ54DgUmtF',
                        amount: 10000,
                    },
                ],
                consensusBranchId: '5437f330',
                version: 5,
            };

            const signParams: SignTxParams = {
                privateKey,
                data: sigData,
            };

            const signedTx = await wallet.signTransaction(signParams);
            expect(signedTx).toBe(
                '050000800a27a72630f33754000000000000000001bee82812a9f493ebf0b6e85bbf88186297dbf528e91108b657f1b2dc2ab90a70010000006a4730440220163f28aae130e49a8747e3c8347da15f46886ef85224747061b0ad7b69dbcad902201e32e4d9de2e5a06b01db7ca66add6c3b2adaa0ad878dc79b3b06ebf32f80f5f01210287bc1df16dc52ce7ba4ae3e301aaf2a8c17e3eaba485c44a2b775b6f4356c55fffffffff0210270000000000001976a914a92b3917939fecdb74173b03488aa39ee13e900a88ac118b1000000000001976a914a92b3917939fecdb74173b03488aa39ee13e900a88ac000000'
            );
        });

        it('should treat 0x-prefixed consensusBranchId as equivalent to bare hex', async () => {
            const base: ZcashSignTxData = {
                address: 't1ZJ5ywdZgXiWVnbqUiX8SLdAkJ54DgUmtF',
                inputs: [
                    {
                        address: 't1ZJ5ywdZgXiWVnbqUiX8SLdAkJ54DgUmtF',
                        txId: '700ab92adcb2f157b60811e928f5db97621888bf5be8b6f0eb93f4a91228e8be',
                        vOut: 1,
                        amount: 1104177,
                    },
                ],
                outputs: [
                    {
                        address: 't1ZJ5ywdZgXiWVnbqUiX8SLdAkJ54DgUmtF',
                        amount: 10000,
                    },
                ],
                consensusBranchId: '5437f330',
                version: 5,
            };

            const bare = await wallet.signTransaction({
                privateKey,
                data: base,
            });
            const prefixed = await wallet.signTransaction({
                privateKey,
                data: { ...base, consensusBranchId: '0x5437f330' },
            });

            expect(prefixed).toBe(bare);
        });

        it('should sign transaction with multiple inputs', async () => {
            const sigData: ZcashSignTxData = {
                address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                inputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        txId: 'd9d081446e7a2b2493314e12a3aff06002365441d868daaa0c876fae98eb1f4c',
                        vOut: 0,
                        amount: 500000,
                    },
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        txId: 'a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456',
                        vOut: 1,
                        amount: 500000,
                    },
                ],
                outputs: [
                    {
                        address: 't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLM3',
                        amount: 800000,
                    },
                ],
                consensusBranchId: '5437f330',
                version: 5,
            };

            const signParams: SignTxParams = {
                privateKey,
                data: sigData,
            };

            const signedTx = await wallet.signTransaction(signParams);
            expect(signedTx).toBe(
                '050000800a27a72630f337540000000000000000024c1feb98ae6f870caada68d84154360260f0afa3124e3193242b7a6e4481d0d9000000006a4730440220360681948ef952d32b21e7e1ad5a5fa358757b26d4d9c84e21af0e471f8879970220047681d0b82db38dd78e2a6ca574de78706e7fda80d9233f86f88cc46cae9bb901210287bc1df16dc52ce7ba4ae3e301aaf2a8c17e3eaba485c44a2b775b6f4356c55fffffffff563412efcdab9078563412efcdab907856341290785634129078f6e5d4c3b2a1010000006b483045022100cb48c1b8d00f3868d719323513a72c5f55497cc6394290e7147b9b3d2e62c23b02201af88810551db976b13a238c28a21f9771eb4047f48858c60f752f180bb4556201210287bc1df16dc52ce7ba4ae3e301aaf2a8c17e3eaba485c44a2b775b6f4356c55fffffffff0200350c00000000001976a914d38fd878fe4f760d3039a7cbe5aa1638d226519388ac30e60200000000001976a914e9fe7acdd151fe9052da16ad4e00496a145b535d88ac000000'
            );
        });

        it('should reject transaction with insufficient funds', async () => {
            const sigData: ZcashSignTxData = {
                address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                inputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        txId: 'd9d081446e7a2b2493314e12a3aff06002365441d868daaa0c876fae98eb1f4c',
                        vOut: 1,
                        amount: 10000,
                    },
                ],
                outputs: [
                    {
                        address: 't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLM3',
                        amount: 10000,
                    },
                ],
                consensusBranchId: '5437f330',
                version: 5,
            };

            const signParams: SignTxParams = {
                privateKey,
                data: sigData,
            };

            await expect(
                wallet.signTransaction(signParams)
            ).rejects.toBeDefined();
        });

        it('should use the NU6.3 Ironwood default when consensusBranchId is omitted', async () => {
            const base = {
                address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                inputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        txId: 'd9d081446e7a2b2493314e12a3aff06002365441d868daaa0c876fae98eb1f4c',
                        vOut: 1,
                        amount: 1361377,
                    },
                ],
                outputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        amount: 10000,
                    },
                ],
                version: 5,
            };

            const omitted = await wallet.signTransaction({
                privateKey,
                data: base as ZcashSignTxData,
            });
            const explicit = await wallet.signTransaction({
                privateKey,
                data: {
                    ...base,
                    consensusBranchId: '37a5165b',
                } as ZcashSignTxData,
            });

            expect(omitted).toBe(explicit);
        });

        it('should use the NU6.3 Ironwood default when consensusBranchId is an empty string', async () => {
            const base = {
                address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                inputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        txId: 'd9d081446e7a2b2493314e12a3aff06002365441d868daaa0c876fae98eb1f4c',
                        vOut: 1,
                        amount: 1361377,
                    },
                ],
                outputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        amount: 10000,
                    },
                ],
                version: 5,
            };

            const empty = await wallet.signTransaction({
                privateKey,
                data: { ...base, consensusBranchId: '' } as ZcashSignTxData,
            });
            const explicit = await wallet.signTransaction({
                privateKey,
                data: {
                    ...base,
                    consensusBranchId: '37a5165b',
                } as ZcashSignTxData,
            });

            expect(empty).toBe(explicit);
        });

        it('should reject zero consensusBranchId', async () => {
            const base: ZcashSignTxData = {
                address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                inputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        txId: 'd9d081446e7a2b2493314e12a3aff06002365441d868daaa0c876fae98eb1f4c',
                        vOut: 1,
                        amount: 1361377,
                    },
                ],
                outputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        amount: 10000,
                    },
                ],
                consensusBranchId: '0',
                version: 5,
            };

            await expect(
                wallet.signTransaction({ privateKey, data: base })
            ).rejects.toEqual(SignTxError);

            await expect(
                wallet.signTransaction({
                    privateKey,
                    data: { ...base, consensusBranchId: '00000000' },
                })
            ).rejects.toEqual(SignTxError);
        });

        it('should reject malformed consensusBranchId', async () => {
            const base: ZcashSignTxData = {
                address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                inputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        txId: 'd9d081446e7a2b2493314e12a3aff06002365441d868daaa0c876fae98eb1f4c',
                        vOut: 1,
                        amount: 1361377,
                    },
                ],
                outputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        amount: 10000,
                    },
                ],
                consensusBranchId: 'zzzz',
                version: 5,
            };

            await expect(
                wallet.signTransaction({ privateKey, data: base })
            ).rejects.toEqual(SignTxError);

            await expect(
                wallet.signTransaction({
                    privateKey,
                    data: { ...base, consensusBranchId: '01c8e71055' },
                })
            ).rejects.toEqual(SignTxError);
        });
    });

    describe('estimateFee', () => {
        it('should estimate fee for v4 transaction', async () => {
            const sigData: ZcashSignTxData = {
                address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                inputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        txId: 'd9d081446e7a2b2493314e12a3aff06002365441d868daaa0c876fae98eb1f4c',
                        vOut: 1,
                        amount: 1361377,
                    },
                ],
                outputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        amount: 10000,
                    },
                ],
                consensusBranchId: '5437f330',
                version: 4,
            };

            const signParams: SignTxParams = {
                privateKey,
                data: sigData,
            };

            const fee = await wallet.estimateFee(signParams);
            expect(fee).toBe(10000);
        });

        it('should estimate fee for v5 transaction', async () => {
            const sigData: ZcashSignTxData = {
                address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                inputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        txId: 'd9d081446e7a2b2493314e12a3aff06002365441d868daaa0c876fae98eb1f4c',
                        vOut: 1,
                        amount: 1000000,
                    },
                ],
                outputs: [
                    {
                        address: 't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLM3',
                        amount: 500000,
                    },
                ],
                consensusBranchId: '5437f330',
                version: 5,
            };

            const signParams: SignTxParams = {
                privateKey,
                data: sigData,
            };

            const fee = await wallet.estimateFee(signParams);
            expect(fee).toBe(10000);
        });

        it('should estimate fee without consensusBranchId', async () => {
            const sigData = {
                address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                inputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        txId: 'd9d081446e7a2b2493314e12a3aff06002365441d868daaa0c876fae98eb1f4c',
                        vOut: 1,
                        amount: 1361377,
                    },
                ],
                outputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        amount: 10000,
                    },
                ],
                version: 5,
            } as ZcashSignTxData;

            const fee = await wallet.estimateFee({ privateKey, data: sigData });
            expect(fee).toBe(10000);
        });

        it('should estimate fee for transaction with multiple inputs', async () => {
            const sigData: ZcashSignTxData = {
                address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                inputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        txId: 'd9d081446e7a2b2493314e12a3aff06002365441d868daaa0c876fae98eb1f4c',
                        vOut: 0,
                        amount: 500000,
                    },
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        txId: 'a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456',
                        vOut: 1,
                        amount: 500000,
                    },
                ],
                outputs: [
                    {
                        address: 't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLM3',
                        amount: 800000,
                    },
                ],
                consensusBranchId: '5437f330',
                version: 5,
            };

            const signParams: SignTxParams = {
                privateKey,
                data: sigData,
            };

            const fee = await wallet.estimateFee(signParams);
            expect(fee).toBe(10000);
        });

        it('should use custom fee when specified', async () => {
            const sigData: ZcashSignTxData = {
                address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                inputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        txId: 'd9d081446e7a2b2493314e12a3aff06002365441d868daaa0c876fae98eb1f4c',
                        vOut: 1,
                        amount: 1361377,
                    },
                ],
                outputs: [
                    {
                        address: 't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLM3',
                        amount: 10000,
                    },
                ],
                consensusBranchId: '5437f330',
                version: 5,
                feeRate: 2,
            };

            const signParams: SignTxParams = {
                privateKey,
                data: sigData,
            };

            const estimatedFee = await wallet.estimateFee(signParams);
            expect(estimatedFee).toBe(20000);

            const signedTx = await wallet.signTransaction(signParams);
            expect(typeof signedTx).toBe('string');
            expect(signedTx.length).toBeGreaterThan(100);
        });

        it('should handle high custom fee scenarios', async () => {
            const sigData: ZcashSignTxData = {
                address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                inputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        txId: 'd9d081446e7a2b2493314e12a3aff06002365441d868daaa0c876fae98eb1f4c',
                        vOut: 1,
                        amount: 1000000,
                    },
                ],
                outputs: [
                    {
                        address: 't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLM3',
                        amount: 100000,
                    },
                ],
                consensusBranchId: '5437f330',
                version: 5,
                feeRate: 4,
            };

            const signParams: SignTxParams = {
                privateKey,
                data: sigData,
            };

            const estimatedFee = await wallet.estimateFee(signParams);
            expect(estimatedFee).toBe(40000);

            const signedTx = await wallet.signTransaction(signParams);
            expect(typeof signedTx).toBe('string');
        });

        it('should reject transaction with insufficient funds for custom fee', async () => {
            const sigData: ZcashSignTxData = {
                address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                inputs: [
                    {
                        address: 't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk',
                        txId: 'd9d081446e7a2b2493314e12a3aff06002365441d868daaa0c876fae98eb1f4c',
                        vOut: 1,
                        amount: 15000, // 低输入金额
                    },
                ],
                outputs: [
                    {
                        address: 't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLM3',
                        amount: 10000,
                    },
                ],
                consensusBranchId: '5437f330',
                version: 5,
                feeRate: 4,
            };

            const signParams: SignTxParams = {
                privateKey,
                data: sigData,
            };

            await expect(
                wallet.signTransaction(signParams)
            ).rejects.toBeDefined();
        });
    });

    describe('calcTxHash', () => {
        it('should calculate hash for v4 transaction', async () => {
            const rawTx =
                '0400008085202f890148e60ed0cc6bd78f15f7a227df4ef404123f7b3981ef9dbb62292f277ceea1a9010000006a473044022051156af894c67d3e1a5d7ad0d59d34c495ea8355a23972e3fbda338bbbb1c8ed02200393eea2259a0065008b177ae0055778bc0901d33cc827a03fb469ee34cc617501210390c4b83f8fd186808ae7bc97282c27788687695ad37ea9a1171a762d234b4f80ffffffff0210270000000000001976a914ab79d71fa0bf364e502eadbc6b7ab7a5dbed398688ac9ff51200000000001976a914a92b3917939fecdb74173b03488aa39ee13e900a88ac00000000000000000000000000000000000000';

            const hash = await wallet.calcTxHash({ data: rawTx });
            expect(hash).toBe(
                'ae2fc899950cda0683f0330edfb5eb21c45e39181904ed71fe50f214ecdfea30'
            );
        });

        it('should calculate hash for v5 transaction', async () => {
            const rawTx =
                '050000800a27a726f04dec4d0000000080841e0001563412efcdab9078563412efcdab907856341290785634129078f6e5d4c3b2a1000000006b4830450221009d15508fead74ebb96f6e038d7492721ed2c063d6cbe94524085cbbb3947ac3d02204639c08e2f955a72180338dfc911be265bd276d998d5b430c954d41926ac7111012102aa7ef4b1958837763303a675dea8f63eaf264494072f086acdbc78d0decb0d0fffffffff0280841e00000000001976a914cb36ca6c0c7c49433a1a061d595906ca53305f2488acb09f2d00000000001976a914d38fd878fe4f760d3039a7cbe5aa1638d226519388ac000000';

            const hash = await wallet.calcTxHash({ data: rawTx });
            expect(hash).toBe(
                '34b3920bae3c0de3525b4207034349a540e87b23ca191fc1ac05218ea90b129b'
            );
        });

        it('should reject invalid transaction data', async () => {
            await expect(
                wallet.calcTxHash({ data: 'invalid_tx_data' })
            ).rejects.toBeDefined();
        });
    });

    describe('signCommonMsg', () => {
        it('should sign common message with id', async () => {
            const message = { walletId: '123456789' };

            const sig = await wallet.signCommonMsg({
                privateKey,
                message,
            });
            expect(sig).toBe(
                '1b3daa3f251968346f94c416feb113febb4b89dea6f34e21c60832312272281a2d12a03639c93301d9b5d99ab9ec73faf10396d3b680d00666b6586a21f9c3e479'
            );
        });
    });

    describe('Full workflow', () => {
        it('should complete full address generation and transaction signing workflow', async () => {
            // Step 1: Get derived path
            const hdPath = await wallet.getDerivedPath({ index: 0 });
            expect(hdPath).toBe("m/44'/133'/0'/0/0");

            // Step 2: Derive private key
            const privateKeyWorkflow = await wallet.getDerivedPrivateKey({
                mnemonic,
                hdPath,
            });
            expect(privateKeyWorkflow).toBe(
                'L1f9vZx4j1bcaLSGHrwn8nNYhMQGrmrtW3nETLuU5kmZXpeypg6x'
            );

            // Step 3: Validate private key
            const validKey = await wallet.validPrivateKey({
                privateKey: privateKeyWorkflow,
            });
            expect(validKey.isValid).toBe(true);

            // Step 4: Generate address
            const addressResult = await wallet.getNewAddress({
                privateKey: privateKeyWorkflow,
            });
            expect(addressResult.address).toBe(
                't1fCrJbH747FhMLM2unn3n9PpQorBcjoWEk'
            );
            expect(addressResult.publicKey).toBe(
                '0287bc1df16dc52ce7ba4ae3e301aaf2a8c17e3eaba485c44a2b775b6f4356c55f'
            );

            // Step 5: Validate address
            const validAddr = await wallet.validAddress({
                address: addressResult.address,
            });
            expect(validAddr.isValid).toBe(true);

            // Step 6: Estimate fee
            const sigData: ZcashSignTxData = {
                address: addressResult.address,
                inputs: [
                    {
                        address: addressResult.address,
                        txId: 'd9d081446e7a2b2493314e12a3aff06002365441d868daaa0c876fae98eb1f4c',
                        vOut: 0,
                        amount: 100000,
                    },
                ],
                outputs: [
                    {
                        address: 't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLM3',
                        amount: 50000,
                    },
                ],
                consensusBranchId: '5437f330',
                version: 5,
            };

            const signParams: SignTxParams = {
                privateKey: privateKeyWorkflow,
                data: sigData,
            };

            const fee = await wallet.estimateFee(signParams);
            expect(fee).toBe(10000);

            // Step 7: Sign transaction
            const signedTx = await wallet.signTransaction(signParams);
            expect(signedTx).toBe(
                '050000800a27a72630f337540000000000000000014c1feb98ae6f870caada68d84154360260f0afa3124e3193242b7a6e4481d0d9000000006a47304402202143db4b76d2c8dae493e14a2ba0df3435d3b6314c0d3f7c8d3fc734491879fe022027aded755c0a0948c0367669ca8e1115ec450ec9515cb9f0c237cf83f16abee701210287bc1df16dc52ce7ba4ae3e301aaf2a8c17e3eaba485c44a2b775b6f4356c55fffffffff0250c30000000000001976a914d38fd878fe4f760d3039a7cbe5aa1638d226519388ac409c0000000000001976a914e9fe7acdd151fe9052da16ad4e00496a145b535d88ac000000'
            );

            // Step 8: Calculate transaction hash
            const txHash = await wallet.calcTxHash({ data: signedTx });
            expect(txHash).toBe(
                '9807779897f6a5e37071ef6d12b75486183aeb674f34a731e6408a9495b67887'
            );
        });
    });
});
