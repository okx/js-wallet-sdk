import { SignTxParams, base, ValidAddressError } from '@okxweb3/coin-base';
import {
    PayV2Transaction,
    CoinRef,
    ValidDuringParams,
    SuiObjectRef,
    SuiSignData,
    SuiWallet,
    encodeSuiPrivateKey,
    Ed25519Keypair,
    RawSigner,
    tryDecodeSuiPrivateKey,
    SUI_GENESIS_MAINNET,
} from '../src';
import { buildPayV2Transaction } from '../src/transaction';
import { Inputs } from '../src/builder/Inputs';
import { TransactionBlock } from '../src/builder/TransactionBlock';
import { TransactionBlockDataBuilder } from '../src/builder/TransactionBlockData';
import { bcs } from '../src/types/sui-bcs';
import { builder } from '../src/builder/bcs';
import { TypeTagSerializer } from '../src/signers/txn-data-serializers/type-tag-serializer';

describe('SIP-58 Address Balance Transfer', () => {
    const wallet = new SuiWallet();
    const validPrivateKey =
        '31342f041c5b54358074b4579231c8a300be65e687dff020bc7779598b42897a';
    const validRecipient =
        '0x1f1bfbf2d571d4f15bf7803f81e43f10bcf78ef9473ba69ff3e4664477b54c40';

    // ====================== BCS Serialization ======================

    describe('BCS FundsWithdrawal serialization', () => {
        // Helper to create a FundsWithdrawal CallArg in the new format
        function mkFW(amount: bigint | string, typeTag: any, withdrawFrom: string = 'Sender') {
            return {
                FundsWithdrawal: {
                    reservation: { MaxAmountU64: String(amount) },
                    typeArg: { Balance: typeTag },
                    withdrawFrom: { [withdrawFrom]: null },
                },
            };
        }

        it('should serialize and deserialize FundsWithdrawal CallArg', () => {
            const typeTag = TypeTagSerializer.parseFromStr(
                '0x2::sui::SUI',
                true
            );
            const callArg = mkFW(BigInt('1000000000'), typeTag);

            const bytes = bcs.ser('CallArg', callArg).toBytes();
            expect(bytes.length).toBeGreaterThan(0);

            const deserialized = bcs.de('CallArg', bytes);
            expect(deserialized.FundsWithdrawal).toBeDefined();
            expect(deserialized.FundsWithdrawal.reservation.MaxAmountU64.toString()).toBe(
                '1000000000'
            );
        });

        it('should serialize FundsWithdrawal with custom coin type', () => {
            const typeTag = TypeTagSerializer.parseFromStr(
                '0x2::usdc::USDC',
                true
            );
            const callArg = mkFW(BigInt('500000'), typeTag);

            const bytes = bcs.ser('CallArg', callArg).toBytes();
            expect(bytes.length).toBeGreaterThan(0);

            const deserialized = bcs.de('CallArg', bytes);
            expect(deserialized.FundsWithdrawal).toBeDefined();
        });

        it('should serialize FundsWithdrawal with max u64 amount', () => {
            const typeTag = TypeTagSerializer.parseFromStr(
                '0x2::sui::SUI',
                true
            );
            const maxU64 = BigInt('18446744073709551615');
            const callArg = mkFW(maxU64, typeTag);

            const bytes = bcs.ser('CallArg', callArg).toBytes();
            const deserialized = bcs.de('CallArg', bytes);
            expect(deserialized.FundsWithdrawal.reservation.MaxAmountU64.toString()).toBe(
                maxU64.toString()
            );
        });

        it('should have FundsWithdrawal at enum index 2', () => {
            // Pure=0, Object=1, FundsWithdrawal=2 (ObjVec removed per SIP-58)
            const typeTag = TypeTagSerializer.parseFromStr(
                '0x2::sui::SUI',
                true
            );
            const callArg = mkFW(BigInt(100), typeTag);
            const bytes = bcs.ser('CallArg', callArg).toBytes();
            // First byte should be enum variant index 2
            expect(bytes[0]).toBe(2);
        });

        it('should serialize FundsWithdrawal with zero amount', () => {
            const typeTag = TypeTagSerializer.parseFromStr(
                '0x2::sui::SUI',
                true
            );
            const callArg = mkFW(BigInt(0), typeTag);

            const bytes = bcs.ser('CallArg', callArg).toBytes();
            const deserialized = bcs.de('CallArg', bytes);
            expect(deserialized.FundsWithdrawal.reservation.MaxAmountU64.toString()).toBe('0');
        });

        it('should serialize FundsWithdrawal with amount = 1 (minimum positive)', () => {
            const typeTag = TypeTagSerializer.parseFromStr(
                '0x2::sui::SUI',
                true
            );
            const callArg = mkFW(BigInt(1), typeTag);

            const bytes = bcs.ser('CallArg', callArg).toBytes();
            const deserialized = bcs.de('CallArg', bytes);
            expect(deserialized.FundsWithdrawal.reservation.MaxAmountU64.toString()).toBe('1');
        });

        it('should round-trip FundsWithdrawal with deserialized TypeTag struct fields', () => {
            const typeTag = TypeTagSerializer.parseFromStr(
                '0x2::usdc::USDC',
                true
            );
            const callArg = mkFW(BigInt('999'), typeTag);

            const bytes = bcs.ser('CallArg', callArg).toBytes();
            const deserialized = bcs.de('CallArg', bytes);
            const tag = deserialized.FundsWithdrawal.typeArg.Balance;
            expect(tag.struct).toBeDefined();
            expect(tag.struct.module).toBe('usdc');
            expect(tag.struct.name).toBe('USDC');
            expect(tag.struct.typeParams).toEqual([]);
        });

        it('should serialize FundsWithdrawal with generic coin type', () => {
            const typeTag = TypeTagSerializer.parseFromStr(
                '0x1::coin::Coin<0x2::sui::SUI>',
                true
            );
            const callArg = mkFW(BigInt('100'), typeTag);

            const bytes = bcs.ser('CallArg', callArg).toBytes();
            const deserialized = bcs.de('CallArg', bytes);
            expect(deserialized.FundsWithdrawal.typeArg.Balance.struct).toBeDefined();
            expect(
                deserialized.FundsWithdrawal.typeArg.Balance.struct.typeParams.length
            ).toBe(1);
        });

        it('should produce different bytes for different amounts', () => {
            const typeTag = TypeTagSerializer.parseFromStr(
                '0x2::sui::SUI',
                true
            );
            const bytes1 = bcs.ser('CallArg', mkFW(BigInt(100), typeTag)).toBytes();
            const bytes2 = bcs.ser('CallArg', mkFW(BigInt(200), typeTag)).toBytes();
            expect(Buffer.from(bytes1).equals(Buffer.from(bytes2))).toBe(
                false
            );
        });

        it('should produce different bytes for different coin types', () => {
            const suiTag = TypeTagSerializer.parseFromStr(
                '0x2::sui::SUI',
                true
            );
            const usdcTag = TypeTagSerializer.parseFromStr(
                '0x2::usdc::USDC',
                true
            );
            const bytes1 = bcs.ser('CallArg', mkFW(BigInt(100), suiTag)).toBytes();
            const bytes2 = bcs.ser('CallArg', mkFW(BigInt(100), usdcTag)).toBytes();
            expect(Buffer.from(bytes1).equals(Buffer.from(bytes2))).toBe(
                false
            );
        });

        it('should not collide with Pure or Object enum variants', () => {
            // Pure = index 0
            const pureBytes = bcs
                .ser('CallArg', { Pure: [1, 2, 3] })
                .toBytes();
            expect(pureBytes[0]).toBe(0);

            // Object = index 1
            const objBytes = bcs
                .ser('CallArg', {
                    Object: {
                        ImmOrOwned: {
                            objectId:
                                '0x0000000000000000000000000000000000000000000000000000000000000001',
                            version: '1',
                            digest: '11111111111111111111111',
                        },
                    },
                })
                .toBytes();
            expect(objBytes[0]).toBe(1);

            // FundsWithdrawal = index 2 (ObjVec removed per SIP-58)
            const typeTag = TypeTagSerializer.parseFromStr(
                '0x2::sui::SUI',
                true
            );
            const fwBytes = bcs.ser('CallArg', mkFW(BigInt(1), typeTag)).toBytes();
            expect(fwBytes[0]).toBe(2);
        });

        it('should serialize Sender and Sponsor withdrawFrom variants', () => {
            const typeTag = TypeTagSerializer.parseFromStr('0x2::sui::SUI', true);
            const senderBytes = bcs.ser('CallArg', mkFW(BigInt(1), typeTag, 'Sender')).toBytes();
            const sponsorBytes = bcs.ser('CallArg', mkFW(BigInt(1), typeTag, 'Sponsor')).toBytes();
            // Different withdrawFrom should produce different bytes
            expect(Buffer.from(senderBytes).equals(Buffer.from(sponsorBytes))).toBe(false);
        });
    });

    // ====================== FundsWithdrawal struct BCS ======================

    describe('BCS FundsWithdrawal struct (standalone)', () => {
        it('should serialize and deserialize FundsWithdrawal struct directly', () => {
            const typeTag = TypeTagSerializer.parseFromStr(
                '0x2::sui::SUI',
                true
            );
            const fw = {
                reservation: { MaxAmountU64: '42' },
                typeArg: { Balance: typeTag },
                withdrawFrom: { Sender: null },
            };

            const bytes = bcs.ser('FundsWithdrawal', fw).toBytes();
            const deserialized = bcs.de('FundsWithdrawal', bytes);
            expect(deserialized.reservation.MaxAmountU64.toString()).toBe('42');
            expect(deserialized.typeArg.Balance.struct).toBeDefined();
            expect(deserialized.withdrawFrom.Sender).toBeDefined();
        });

        it('should encode reservation as Reservation enum + U64 (8 bytes LE)', () => {
            const typeTag = TypeTagSerializer.parseFromStr(
                '0x2::sui::SUI',
                true
            );
            const fw = {
                reservation: { MaxAmountU64: '256' },
                typeArg: { Balance: typeTag },
                withdrawFrom: { Sender: null },
            };
            const bytes = bcs.ser('FundsWithdrawal', fw).toBytes();
            // byte 0: Reservation enum variant 0 (MaxAmountU64)
            expect(bytes[0]).toBe(0);
            // bytes 1-8: U64 LE; 256 = 0x100 -> byte 1=0, byte 2=1
            expect(bytes[1]).toBe(0);
            expect(bytes[2]).toBe(1);
        });
    });

    // ====================== Inputs.FundsWithdrawal factory ======================

    describe('Inputs.FundsWithdrawal factory', () => {
        it('should create FundsWithdrawalCallArg with bigint amount', () => {
            const result = Inputs.FundsWithdrawal(
                BigInt('1000000000'),
                '0x2::sui::SUI'
            );
            expect(result.FundsWithdrawal).toBeDefined();
            expect(result.FundsWithdrawal.reservation.MaxAmountU64).toBe('1000000000');
            expect(result.FundsWithdrawal.typeArg.Balance).toBeDefined();
            expect(result.FundsWithdrawal.withdrawFrom).toEqual({ Sender: null });
        });

        it('should create FundsWithdrawalCallArg with string amount', () => {
            const result = Inputs.FundsWithdrawal(
                '500000',
                '0x2::sui::SUI'
            );
            expect(result.FundsWithdrawal).toBeDefined();
            expect(result.FundsWithdrawal.reservation.MaxAmountU64).toBe('500000');
        });

        it('should parse custom coin type correctly', () => {
            const result = Inputs.FundsWithdrawal(
                '100',
                '0x2::usdc::USDC'
            );
            expect(result.FundsWithdrawal.typeArg.Balance).toHaveProperty('struct');
            const struct = (result.FundsWithdrawal.typeArg.Balance as any).struct;
            expect(struct.module).toBe('usdc');
            expect(struct.name).toBe('USDC');
        });

        it('should normalize address in coin type string', () => {
            const result = Inputs.FundsWithdrawal('100', '0x2::sui::SUI');
            const struct = (result.FundsWithdrawal.typeArg.Balance as any).struct;
            // normalizeSuiAddress pads 0x2 to full 64-char hex
            expect(struct.address).toMatch(/^0x0+2$/);
        });

        it('should store amount as string (no BigInt)', () => {
            const result = Inputs.FundsWithdrawal(
                BigInt('999999999999999999'),
                '0x2::sui::SUI'
            );
            expect(typeof result.FundsWithdrawal.reservation.MaxAmountU64).toBe('string');
            expect(result.FundsWithdrawal.reservation.MaxAmountU64).toBe('999999999999999999');
        });

        it('should handle zero amount', () => {
            const result = Inputs.FundsWithdrawal(BigInt(0), '0x2::sui::SUI');
            expect(result.FundsWithdrawal.reservation.MaxAmountU64).toBe('0');
        });

        it('should handle long-address coin type', () => {
            const longType =
                '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC';
            const result = Inputs.FundsWithdrawal('100', longType);
            const struct = (result.FundsWithdrawal.typeArg.Balance as any).struct;
            expect(struct.module).toBe('usdc');
            expect(struct.name).toBe('USDC');
        });

        it('should default to Sender for withdrawFrom', () => {
            const result = Inputs.FundsWithdrawal('100', '0x2::sui::SUI');
            expect(result.FundsWithdrawal.withdrawFrom).toEqual({ Sender: null });
        });

        it('should support Sponsor for withdrawFrom', () => {
            const result = Inputs.FundsWithdrawal('100', '0x2::sui::SUI', 'Sponsor');
            expect(result.FundsWithdrawal.withdrawFrom).toEqual({ Sponsor: null });
        });
    });

    // ====================== TransactionBlock.withdrawal() ======================

    describe('TransactionBlock.withdrawal()', () => {
        it('should create a withdrawal input', () => {
            const tx = new TransactionBlock();
            const input = tx.withdrawal(
                BigInt('1000000000'),
                '0x2::sui::SUI'
            );
            expect(input.kind).toBe('Input');
            expect(input.type).toBe('object');
            expect(input.index).toBe(0);
        });

        it('should create multiple withdrawal inputs', () => {
            const tx = new TransactionBlock();
            const input1 = tx.withdrawal(BigInt('1000'), '0x2::sui::SUI');
            const input2 = tx.withdrawal(BigInt('2000'), '0x2::usdc::USDC');
            expect(input1.index).toBe(0);
            expect(input2.index).toBe(1);
        });

        it('should NOT deduplicate withdrawal inputs (unlike object inputs)', () => {
            const tx = new TransactionBlock();
            const input1 = tx.withdrawal(BigInt('1000'), '0x2::sui::SUI');
            const input2 = tx.withdrawal(BigInt('1000'), '0x2::sui::SUI');
            // Each withdrawal should get its own input index
            expect(input1.index).toBe(0);
            expect(input2.index).toBe(1);
        });

        it('should store FundsWithdrawal value in blockData inputs', () => {
            const tx = new TransactionBlock();
            tx.withdrawal(BigInt('5000'), '0x2::sui::SUI');
            const snapshot = tx.blockData;
            expect(snapshot.inputs.length).toBe(1);
            expect(snapshot.inputs[0].type).toBe('object');
            const value = snapshot.inputs[0].value as any;
            expect(value.FundsWithdrawal).toBeDefined();
            expect(value.FundsWithdrawal.reservation.MaxAmountU64).toBe('5000');
        });

        it('should mix withdrawal with pure and object inputs', () => {
            const tx = new TransactionBlock();
            const withdrawal = tx.withdrawal(
                BigInt('1000'),
                '0x2::sui::SUI'
            );
            const pureInput = tx.pure(BigInt(500), 'u64');
            const objInput = tx.object(
                Inputs.ObjectRef({
                    objectId:
                        '0x0000000000000000000000000000000000000000000000000000000000000001',
                    version: '1',
                    digest: 'abc123',
                })
            );
            expect(withdrawal.index).toBe(0);
            expect(pureInput.index).toBe(1);
            expect(objInput.index).toBe(2);
        });

        it('should accept string amount', () => {
            const tx = new TransactionBlock();
            const input = tx.withdrawal('999', '0x2::sui::SUI');
            expect(input.kind).toBe('Input');
            expect(input.index).toBe(0);
        });
    });

    // ====================== payV2 signing — new unified interface ======================

    const mockCoin: CoinRef = {
        objectId: '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
        version: '1',
        digest: 'mockdigest123',
        balance: '1000000000',
    };

    const mockCoin2: CoinRef = {
        objectId: '0xfedcba0987654321fedcba0987654321fedcba0987654321fedcba0987654321',
        version: '3',
        digest: 'seconddigest789',
        balance: '500000000',
    };

    const sampleChain = SUI_GENESIS_MAINNET;

    const defaultExpiration = {
        validDuring: { minEpoch: 10, maxEpoch: 20, chain: sampleChain, nonce: 1 },
    };

    const replayProtectedExpiration = {
        validDuring: { minEpoch: 10, maxEpoch: 11, chain: SUI_GENESIS_MAINNET, nonce: 1 },
    };

    // Helper: build a SUI payV2 txData
    function suiTx(overrides: Partial<PayV2Transaction> & { amount: string }): PayV2Transaction {
        return {
            recipient: validRecipient,
            gasBudget: '5000000',
            gasPrice: '1000',
            expiration: defaultExpiration,
            ...overrides,
        };
    }

    describe('payV2 — coins only (SUI)', () => {
        it('should split from gas coin and send as balance', async () => {
            // coin 1B, bal 0 → gas from coin, split send amount from gas coin
            const txData = suiTx({
                amount: '100000000',
                inputCoins: [mockCoin],
                addressBalance: '0',
            });

            const result = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });
            expect(result).toBeDefined();

            const txBytes = base.fromBase64(result.transactionBlockBytes);
            const decoded = builder.de('TransactionData', txBytes);
            const pt = decoded.V1.kind.ProgrammableTransaction;
            // SplitCoins(send) + send_funds(recv) + SplitCoins(remainder) + send_funds(self)
            expect(pt.transactions.filter((t: any) => t.kind === 'SplitCoins').length).toBe(2);
            expect(pt.transactions.filter((t: any) => t.kind === 'MoveCall').length).toBe(2);
            // Gas from coin (non-empty payment)
            expect(decoded.V1.gasData.payment.length).toBe(1);
        });

        it('should use multiple coins as gas payment', async () => {
            const txData = suiTx({
                amount: '100000000',
                inputCoins: [mockCoin, mockCoin2],
                addressBalance: '0',
            });

            const result = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });

            const txBytes = base.fromBase64(result.transactionBlockBytes);
            const decoded = builder.de('TransactionData', txBytes);
            const pt = decoded.V1.kind.ProgrammableTransaction;
            // All coins in gasPayment (chain merges), SplitCoins(tx.gas) + into_balance + send_funds
            expect(pt.transactions.some((t: any) => t.kind === 'MergeCoins')).toBe(false);
            expect(pt.transactions.some((t: any) => t.kind === 'SplitCoins')).toBe(true);
            // Both coins as gas payment
            expect(decoded.V1.gasData.payment.length).toBe(2);
        });

    });

    describe('payV2 — balance only (SUI)', () => {
        it('should use balance when balance covers amount + gas and no coins', async () => {
            // bal 1B >= 100M + 5M, no coins → balance only
            // Requires ValidDuring since no owned objects
            const txData = suiTx({
                amount: '100000000',
                addressBalance: '1000000000',
                expiration: replayProtectedExpiration,
            });

            const result = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });
            expect(result).toBeDefined();

            const txBytes = base.fromBase64(result.transactionBlockBytes);
            const decoded = builder.de('TransactionData', txBytes);
            const pt = decoded.V1.kind.ProgrammableTransaction;
            // Balance only: has FundsWithdrawal, no SplitCoins
            expect(pt.inputs.some((inp: any) => inp.FundsWithdrawal !== undefined)).toBe(true);
            expect(pt.transactions.some((t: any) => t.kind === 'SplitCoins')).toBe(false);
            // withdrawal_split + redeem_funds + send_funds = 3 MoveCall
            expect(pt.transactions.filter((t: any) => t.kind === 'MoveCall').length).toBe(3);
            // Empty gas payment (gas from balance)
            expect(decoded.V1.gasData.payment).toEqual([]);
        });

        it('should reject an epoch window that cannot protect a balance-only transaction', async () => {
            const txData = suiTx({ amount: '100000000', addressBalance: '1000000000' });
            await expect(buildPayV2Transaction(txData, validRecipient).build())
                .rejects.toThrow(/expiration.*address.balance gas/i);
        });

        it('should reject without ValidDuring expiration', async () => {
            // expiration is required — passing without it should fail at type level
            // but we test the runtime check in buildPayV2Transaction
            const txData = {
                recipient: validRecipient,
                amount: '100000000',
                addressBalance: '1000000000',
                gasBudget: '5000000',
                gasPrice: '1000',
            } as any;

            await expect(
                wallet.signTransaction({
                    privateKey: validPrivateKey,
                    data: { type: 'payV2', data: txData },
                })
            ).rejects.toBeTruthy();
        });
    });

    describe('payV2 — coins + balance (SUI)', () => {
        it('should use coins with balance shortfall', async () => {
            // coin 500M + bal 500M, send 800M, gas 5M
            // bal covers gas (500M >= 5M), sendBal = 495M < 800M → Path 2
            // coins (500M) + shortfall (300M from bal) via redeem_funds
            const txData = suiTx({
                amount: '800000000',
                inputCoins: [{ ...mockCoin, balance: '500000000' }],
                addressBalance: '500000000',
            });

            const result = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });
            expect(result).toBeDefined();

            const txBytes = base.fromBase64(result.transactionBlockBytes);
            const decoded = builder.de('TransactionData', txBytes);
            const pt = decoded.V1.kind.ProgrammableTransaction;
            // Path 2: redeem_funds(shortfall) + MergeCoins + SplitCoins + into_balance + send_funds + send_funds(self)
            expect(pt.transactions.some((t: any) => t.kind === 'SplitCoins')).toBe(true);
            expect(pt.inputs.some((inp: any) => inp.FundsWithdrawal !== undefined)).toBe(true);
            // Gas from balance (empty payment)
            expect(decoded.V1.gasData.payment).toEqual([]);
        });
    });

    describe('payV2 — validation', () => {
        it('should produce real commands for zero amount gas estimation', async () => {
            const txData = suiTx({
                amount: '0',
                inputCoins: [mockCoin],
            });

            const result = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });
            expect(result).toBeDefined();

            const txBytes = base.fromBase64(result.transactionBlockBytes);
            const decoded = builder.de('TransactionData', txBytes);
            const pt = decoded.V1.kind.ProgrammableTransaction;
            // Should have real commands (not empty PTB) for accurate gas estimation
            expect(pt.transactions.length).toBeGreaterThan(0);
            expect(pt.transactions.some((t: any) => t.kind === 'MoveCall')).toBe(true);
        });

        it('should reject insufficient funds', async () => {
            // coin 100M + bal 50M = 150M < 200M + 5M
            const txData = suiTx({
                amount: '200000000',
                inputCoins: [{ ...mockCoin, balance: '100000000' }],
                addressBalance: '50000000',
            });

            await expect(
                wallet.signTransaction({
                    privateKey: validPrivateKey,
                    data: { type: 'payV2', data: txData },
                })
            ).rejects.toBeTruthy();
        });

        it('should reject invalid recipient', async () => {
            const txData: PayV2Transaction = {
                recipient: 'invalid_address',
                amount: '100000000',
                inputCoins: [mockCoin],
                gasBudget: '5000000',
                gasPrice: '1000',
                expiration: defaultExpiration,
            };

            await expect(
                wallet.signTransaction({
                    privateKey: validPrivateKey,
                    data: { type: 'payV2', data: txData },
                })
            ).rejects.toBeTruthy();
        });

        it('should reject empty private key', async () => {
            const txData = suiTx({
                amount: '100000000',
                inputCoins: [mockCoin],
            });

            await expect(
                wallet.signTransaction({
                    privateKey: '',
                    data: { type: 'payV2', data: txData },
                })
            ).rejects.toBeTruthy();
        });
    });

    describe('payV2 — edge cases (SUI)', () => {
        it('should handle exact coin amount (zero remainder)', async () => {
            // coin 105M = amount 100M + gas 5M → exact, no remainder
            const txData = suiTx({
                amount: '100000000',
                inputCoins: [{ ...mockCoin, balance: '105000000' }],
                addressBalance: '0',
            });

            const result = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });
            expect(result).toBeDefined();
        });

        it('should use coinsend when gasFromCoin even if bal covers amount', async () => {
            // bal 3M < gasBudget 5M → gasFromCoin; coin-first send priority → coinsend from gas coin
            const txData = suiTx({
                amount: '2000000',
                inputCoins: [{ ...mockCoin, balance: '10000000' }],
                addressBalance: '3000000',
            });

            const result = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });
            const txBytes = base.fromBase64(result.transactionBlockBytes);
            const decoded = builder.de('TransactionData', txBytes);
            const pt = decoded.V1.kind.ProgrammableTransaction;
            // coinsend: SplitCoins from gas coin, send_funds via coin path
            expect(pt.transactions.some((t: any) => t.kind === 'SplitCoins')).toBe(true);
            expect(pt.transactions.filter((t: any) => t.kind === 'MoveCall').length).toBe(2);
            // Gas from coins
            expect(decoded.V1.gasData.payment.length).toBe(1);
        });

        it('should reject when neither bal nor coins cover gas', async () => {
            const txData = suiTx({
                amount: '1000000',
                inputCoins: [{ ...mockCoin, balance: '1000000' }],
                addressBalance: '1000000',
            });

            await expect(
                wallet.signTransaction({
                    privateKey: validPrivateKey,
                    data: { type: 'payV2', data: txData },
                })
            ).rejects.toBeTruthy();
        });
    });

    describe('payV2 — coinsend with remainder (SUI)', () => {
        it('should send partial coin and deposit remainder to self', async () => {
            // coin 1B, bal 100M (covers gas), send 200M → coinsend, remainder 800M to self
            const txData = suiTx({
                amount: '200000000',
                inputCoins: [mockCoin],
                addressBalance: '100000000',
            });

            const result = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });
            const txBytes = base.fromBase64(result.transactionBlockBytes);
            const decoded = builder.de('TransactionData', txBytes);
            const pt = decoded.V1.kind.ProgrammableTransaction;
            // coinsend: SplitCoins + send_funds(recipient) + send_funds(self)
            expect(pt.transactions.some((t: any) => t.kind === 'SplitCoins')).toBe(true);
            expect(pt.transactions.filter((t: any) => t.kind === 'MoveCall').length).toBe(2);
            // Gas from balance (empty payment)
            expect(decoded.V1.gasData.payment).toEqual([]);
        });
    });

    describe('payV2 — gasCoinSend + balsend shortfall (SUI)', () => {
        it('should split from gas coin and use balance for shortfall', async () => {
            // coins 10M (all to gas), bal 3M (< gasBudget 5M → gasFromCoin)
            // availCoinVal = 10M - 5M = 5M, availBal = 3M, send 7M
            // gasCoinSend(5M) + balsend(2M)
            const smallCoin: CoinRef = {
                objectId: '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
                version: '1',
                digest: 'mockdigest123',
                balance: '10000000',
            };
            const txData = suiTx({
                amount: '7000000',
                inputCoins: [smallCoin],
                addressBalance: '3000000',
            });

            const result = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });
            const txBytes = base.fromBase64(result.transactionBlockBytes);
            const decoded = builder.de('TransactionData', txBytes);
            const pt = decoded.V1.kind.ProgrammableTransaction;
            // gasCoinSend + balsend: SplitCoins(gas) + into_balance + send_funds + withdrawal_split + redeem + send_funds
            expect(pt.transactions.some((t: any) => t.kind === 'SplitCoins')).toBe(true);
            expect(pt.inputs.some((inp: any) => inp.FundsWithdrawal !== undefined)).toBe(true);
            // Gas from coin
            expect(decoded.V1.gasData.payment.length).toBe(1);
        });
    });

    describe('payV2 — gasless', () => {
        it('should send gasless from token balance only', async () => {
            const txData: PayV2Transaction = {
                recipient: validRecipient,
                amount: '500000',
                coinType: '0x2::usdc::USDC',
                tokenBalance: '5000000',
                gasBudget: '0',
                gasPrice: '0',
                expiration: replayProtectedExpiration,
            };

            const result = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });
            const txBytes = base.fromBase64(result.transactionBlockBytes);
            const decoded = builder.de('TransactionData', txBytes);
            // Gas: zero price/budget, empty payment
            expect(decoded.V1.gasData.price).toBe('0');
            expect(decoded.V1.gasData.budget).toBe('0');
            expect(decoded.V1.gasData.payment).toEqual([]);
            // balsend path: FundsWithdrawal
            const pt = decoded.V1.kind.ProgrammableTransaction;
            expect(pt.inputs.some((inp: any) => inp.FundsWithdrawal !== undefined)).toBe(true);
        });

        it('should send gasless from token coins', async () => {
            const usdcCoin: CoinRef = {
                objectId: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                version: '1',
                digest: 'usdcdigest1',
                balance: '5000000',
            };
            const txData: PayV2Transaction = {
                recipient: validRecipient,
                amount: '1000000',
                coinType: '0x2::usdc::USDC',
                tokenCoins: [usdcCoin],
                gasBudget: '0',
                gasPrice: '0',
                expiration: defaultExpiration,
            };

            const result = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });
            const txBytes = base.fromBase64(result.transactionBlockBytes);
            const decoded = builder.de('TransactionData', txBytes);
            const pt = decoded.V1.kind.ProgrammableTransaction;
            // coinsend: SplitCoins + into_balance + send_funds(recipient) + send_funds(self)
            expect(pt.transactions.some((t: any) => t.kind === 'SplitCoins')).toBe(true);
            expect(decoded.V1.gasData.payment).toEqual([]);
            expect(decoded.V1.gasData.price).toBe('0');
        });
    });

    describe('payV2 — non-SUI token', () => {
        const usdcCoin: CoinRef = {
            objectId: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            version: '1',
            digest: 'usdcdigest1',
            balance: '5000000',
        };

        it('should send token coins with SUI coin for gas', async () => {
            const txData: PayV2Transaction = {
                recipient: validRecipient,
                amount: '1000000',
                coinType: '0x2::usdc::USDC',
                inputCoins: [mockCoin], // SUI for gas
                tokenCoins: [usdcCoin], // USDC for send
                gasBudget: '5000000',
                gasPrice: '1000',
                expiration: defaultExpiration,
            };

            const result = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });
            expect(result).toBeDefined();

            const txBytes = base.fromBase64(result.transactionBlockBytes);
            const decoded = builder.de('TransactionData', txBytes);
            const pt = decoded.V1.kind.ProgrammableTransaction;
            // Token coins as object inputs, SplitCoins + into_balance + send_funds + send_funds(self)
            expect(pt.inputs.some((inp: any) => inp.Object !== undefined)).toBe(true);
            expect(pt.transactions.some((t: any) => t.kind === 'SplitCoins')).toBe(true);
            // Gas from SUI coin (non-empty payment)
            expect(decoded.V1.gasData.payment.length).toBe(1);
        });

        it('should send token using token balance with SUI balance for gas', async () => {
            const txData: PayV2Transaction = {
                recipient: validRecipient,
                amount: '1000000',
                coinType: '0x2::usdc::USDC',
                addressBalance: '100000000', // SUI for gas
                tokenBalance: '5000000', // USDC for send
                gasBudget: '5000000',
                gasPrice: '1000',
                expiration: replayProtectedExpiration,
            };

            const result = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });
            expect(result).toBeDefined();

            const txBytes = base.fromBase64(result.transactionBlockBytes);
            const decoded = builder.de('TransactionData', txBytes);
            // Gas from SUI balance (empty payment)
            expect(decoded.V1.gasData.payment).toEqual([]);
        });

        it('should reject token transfer with no SUI source for gas', async () => {
            const txData: PayV2Transaction = {
                recipient: validRecipient,
                amount: '1000000',
                coinType: '0x2::usdc::USDC',
                tokenCoins: [usdcCoin],
                gasBudget: '5000000',
                gasPrice: '1000',
                expiration: defaultExpiration,
            };

            await expect(
                wallet.signTransaction({
                    privateKey: validPrivateKey,
                    data: { type: 'payV2', data: txData },
                })
            ).rejects.toBeTruthy();
        });

        it('should reject token transfer with no token source', async () => {
            const txData: PayV2Transaction = {
                recipient: validRecipient,
                amount: '1000000',
                coinType: '0x2::usdc::USDC',
                inputCoins: [mockCoin], // SUI for gas only
                gasBudget: '5000000',
                gasPrice: '1000',
                expiration: defaultExpiration,
            };

            await expect(
                wallet.signTransaction({
                    privateKey: validPrivateKey,
                    data: { type: 'payV2', data: txData },
                })
            ).rejects.toBeTruthy();
        });

        it('should send token coins + balance shortfall', async () => {
            // USDC coin 3M + USDC bal 2M, send 4M → coinsend(3M) + balsend(1M)
            const txData: PayV2Transaction = {
                recipient: validRecipient,
                amount: '4000000',
                coinType: '0x2::usdc::USDC',
                addressBalance: '100000000', // SUI for gas
                tokenCoins: [{ ...usdcCoin, balance: '3000000' }],
                tokenBalance: '2000000',
                gasBudget: '5000000',
                gasPrice: '1000',
                expiration: defaultExpiration,
            };

            const result = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });
            const txBytes = base.fromBase64(result.transactionBlockBytes);
            const decoded = builder.de('TransactionData', txBytes);
            const pt = decoded.V1.kind.ProgrammableTransaction;
            // coinsend (SplitCoins + send_funds + send_funds) + balsend (FundsWithdrawal)
            expect(pt.transactions.some((t: any) => t.kind === 'SplitCoins')).toBe(true);
            expect(pt.inputs.some((inp: any) => inp.FundsWithdrawal !== undefined)).toBe(true);
        });

        it('should reject token insufficient funds', async () => {
            const txData: PayV2Transaction = {
                recipient: validRecipient,
                amount: '100000000',
                coinType: '0x2::usdc::USDC',
                addressBalance: '100000000',
                tokenCoins: [usdcCoin], // 5M
                tokenBalance: '2000000',
                gasBudget: '5000000',
                gasPrice: '1000',
                expiration: defaultExpiration,
            };

            await expect(
                wallet.signTransaction({
                    privateKey: validPrivateKey,
                    data: { type: 'payV2', data: txData },
                })
            ).rejects.toBeTruthy();
        });
    });

    describe('payV2 — gasless edge cases', () => {
        it('should reject gasless with insufficient token', async () => {
            const txData: PayV2Transaction = {
                recipient: validRecipient,
                amount: '100000000',
                coinType: '0x2::usdc::USDC',
                tokenBalance: '1000000',
                gasBudget: '0',
                gasPrice: '0',
                expiration: replayProtectedExpiration,
            };

            await expect(
                wallet.signTransaction({
                    privateKey: validPrivateKey,
                    data: { type: 'payV2', data: txData },
                })
            ).rejects.toBeTruthy();
        });
    });

    describe('payV2 — gasless epoch-window guard', () => {
        const sender = validRecipient;

        function gaslessTx(overrides: Partial<PayV2Transaction> = {}): PayV2Transaction {
            return {
                recipient: validRecipient,
                amount: '500000',
                coinType: '0x2::usdc::USDC',
                tokenBalance: '5000000',
                gasBudget: '0',
                gasPrice: '0',
                expiration: replayProtectedExpiration,
                ...overrides,
            };
        }

        test('any client coinType signs successfully (0x2::usdc::USDC)', () => {
            expect(() => buildPayV2Transaction(gaslessTx({ coinType: '0x2::usdc::USDC' }), sender)).not.toThrow();
        });

        test('any client coinType signs successfully (0xabc123::custom::TOKEN)', () => {
            expect(() => buildPayV2Transaction(gaslessTx({ coinType: '0xabc123::custom::TOKEN' }), sender)).not.toThrow();
        });

        test('any client coinType signs successfully (0xdeadbeef::foo::BAR)', () => {
            expect(() => buildPayV2Transaction(gaslessTx({ coinType: '0xdeadbeef::foo::BAR' }), sender)).not.toThrow();
        });

        test('rejects epoch window spanning 3 epochs (minEpoch 10, maxEpoch 12)', () => {
            const wideWindow = {
                validDuring: { minEpoch: 10, maxEpoch: 12, chain: SUI_GENESIS_MAINNET, nonce: 1 },
            };
            expect(() => buildPayV2Transaction(gaslessTx({ expiration: wideWindow }), sender)).toThrow(/at most 2 epochs/);
        });

        test('rejects when only maxEpoch is present without minEpoch', () => {
            const missingMin = {
                validDuring: { maxEpoch: 11, chain: SUI_GENESIS_MAINNET, nonce: 1 } as any,
            };
            expect(() => buildPayV2Transaction(gaslessTx({ expiration: missingMin }), sender)).toThrow(/minEpoch and maxEpoch/);
        });

        test('does not throw with tokenCoins and wide-window defaultExpiration (regression)', () => {
            const usdcCoin: CoinRef = {
                objectId: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                version: '1',
                digest: 'usdcdigest1',
                balance: '5000000',
            };
            const txWithCoins = gaslessTx({
                tokenCoins: [usdcCoin],
                tokenBalance: undefined,
                expiration: defaultExpiration,
            });
            expect(() => buildPayV2Transaction(txWithCoins, sender)).not.toThrow();
        });
    });

    describe('payV2 — key formats', () => {
        it('should produce identical results for hex and bech32 keys', async () => {
            const bech32Key = encodeSuiPrivateKey(validPrivateKey);
            const txData = suiTx({
                amount: '100000000',
                inputCoins: [mockCoin],
            });

            const resultHex = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });
            const resultBech32 = await wallet.signTransaction({
                privateKey: bech32Key,
                data: { type: 'payV2', data: txData },
            });
            expect(resultHex.transactionBlockBytes).toBe(resultBech32.transactionBlockBytes);
            expect(resultHex.signature).toBe(resultBech32.signature);
        });
    });

    describe('payV2 — deterministic output', () => {
        it('should produce identical signatures for same input', async () => {
            const txData = suiTx({
                amount: '100000000',
                inputCoins: [mockCoin],
            });

            const result1 = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });
            const result2 = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData },
            });
            expect(result1).toEqual(result2);
        });

        it('should produce different signatures for different amounts', async () => {
            const txData1 = suiTx({ amount: '100000000', inputCoins: [mockCoin] });
            const txData2 = suiTx({ amount: '200000000', inputCoins: [mockCoin] });

            const result1 = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData1 },
            });
            const result2 = await wallet.signTransaction({
                privateKey: validPrivateKey,
                data: { type: 'payV2', data: txData2 },
            });
            expect(result1.transactionBlockBytes).not.toBe(result2.transactionBlockBytes);
        });
    });

    // ====================== TypeTagSerializer (unchanged) ======================

    describe('TypeTagSerializer for SIP-58 coin types', () => {
        it('should parse 0x2::sui::SUI with address normalization', () => {
            const tag = TypeTagSerializer.parseFromStr('0x2::sui::SUI', true);
            expect(tag).toHaveProperty('struct');
            const struct = (tag as any).struct;
            expect(struct.name).toBe('SUI');
            expect(struct.module).toBe('sui');
            expect(struct.address.length).toBe(66);
        });

        it('should parse nested generic type', () => {
            const tag = TypeTagSerializer.parseFromStr('0x2::balance::Balance<0x2::sui::SUI>', true);
            expect(tag).toHaveProperty('struct');
            const struct = (tag as any).struct;
            expect(struct.name).toBe('Balance');
            expect(struct.typeParams[0].struct.name).toBe('SUI');
        });

        it('should throw on invalid type string', () => {
            expect(() => TypeTagSerializer.parseFromStr('invalid_type', true)).toThrow();
        });
    });

    // ====================== BCS ValidDuring serialization (unchanged) ======================

    describe('BCS ValidDuring serialization', () => {
        it('should round-trip ValidDuring with all Some fields', () => {
            const vd = {
                min_epoch: { Some: 10 }, max_epoch: { Some: 20 },
                min_timestamp_seconds: { Some: 1000 }, max_timestamp_seconds: { Some: 2000 },
                chain: sampleChain, nonce: 42,
            };
            const bytes = bcs.ser('ValidDuring', vd).toBytes();
            const deserialized = bcs.de('ValidDuring', bytes);
            expect(deserialized.min_epoch.Some.toString()).toBe('10');
            expect(deserialized.max_epoch.Some.toString()).toBe('20');
            expect(deserialized.nonce).toBe(42);
        });

        it('should round-trip ValidDuring with all None fields', () => {
            const vd = {
                min_epoch: { None: null }, max_epoch: { None: null },
                min_timestamp_seconds: { None: null }, max_timestamp_seconds: { None: null },
                chain: sampleChain, nonce: 0,
            };
            const bytes = bcs.ser('ValidDuring', vd).toBytes();
            const deserialized = bcs.de('ValidDuring', bytes);
            expect(deserialized.min_epoch).toHaveProperty('None');
            expect(deserialized.nonce).toBe(0);
        });

        it('should have ValidDuring at TransactionExpiration enum index 2', () => {
            const vd = {
                min_epoch: { None: null }, max_epoch: { None: null },
                min_timestamp_seconds: { None: null }, max_timestamp_seconds: { None: null },
                chain: sampleChain, nonce: 0,
            };
            const bytes = bcs.ser('TransactionExpiration', { ValidDuring: vd }).toBytes();
            expect(bytes[0]).toBe(2);
        });
    });
});
