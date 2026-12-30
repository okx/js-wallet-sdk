import { api, SolWallet, web3 } from '../src';
import {
    decodeWireValue,
    encodeWireValue,
    isV1Transaction,
    parseV1Transaction,
    SolanaWireEncoding,
} from '../src/v1Transaction';
import { base, CalcTxHashError } from '@okxweb3/coin-base';
import { signUtil } from '@okxweb3/crypto-lib';

const PRIVATE_KEY =
    '548yT115QRHH7Mpchg9JJ8YPX9RTKuan7oeB9ruMULDGhdqBmG18RBSv54Fpv2BvrC1yVpGdjzAPKHNYUwPBePK';
const BLOCK_HASH = '6t1qEvLH5uC9NMmMTPhaE9tAaWdk1qvBjqsKsKNPB7sX';
const RECIPIENT = '7NRmECq1R4tCtXNvmvDAuXmii3vN1J9DRZWhMCuuUnkM';

type TestInstruction = {
    programIndex: number;
    accountIndexes: number[];
    data: number[];
};

type V1FixtureOptions = {
    signatureCount?: number;
    readonlySignedCount?: number;
    readonlyUnsignedCount?: number;
    configMask?: number;
    configValues?: Buffer;
    addresses?: Buffer[];
    instructions?: TestInstruction[];
    signatures?: Buffer[];
};

type V1Fixture = {
    message: Buffer;
    transaction: Buffer;
    signatures: Buffer[];
    addressesOffset: number;
    configValuesOffset: number;
    instructionHeadersOffset: number;
    instructionPayloadsOffset: number;
};

function uniqueAddress(index: number): Buffer {
    const address = Buffer.alloc(32);
    address.writeUInt32LE(index + 1);
    return address;
}

function popcount(value: number): number {
    let count = 0;
    for (let bits = value >>> 0; bits; bits >>>= 1) {
        count += bits & 1;
    }
    return count;
}

function buildV1Fixture(options: V1FixtureOptions = {}): V1Fixture {
    // Deterministic SIMD-0385 fixture: the repository's bundled web3
    // implementation can build legacy/v0 transactions but not v1.
    const signatureCount = options.signatureCount ?? 1;
    const readonlySignedCount = options.readonlySignedCount ?? 0;
    const readonlyUnsignedCount = options.readonlyUnsignedCount ?? 1;
    const configMask = options.configMask ?? 0;
    const addresses =
        options.addresses ??
        Array.from(
            { length: signatureCount + readonlyUnsignedCount },
            (_, index) => uniqueAddress(index)
        );
    const instructions =
        options.instructions ??
        (addresses.length > 1
            ? [
                  {
                      programIndex: 1,
                      accountIndexes: [0],
                      data: [7, 8, 9],
                  },
              ]
            : []);
    const configValues =
        options.configValues ??
        Buffer.alloc(popcount(configMask) * 4, 0x5a);
    const signatures =
        options.signatures ??
        Array.from({ length: signatureCount }, (_, index) =>
            Buffer.alloc(64, index + 1)
        );

    const header = Buffer.alloc(42);
    header.set(
        [
            0x81,
            signatureCount,
            readonlySignedCount,
            readonlyUnsignedCount,
        ],
        0
    );
    header.writeUInt32LE(configMask >>> 0, 4);
    header.set(base.fromBase58(BLOCK_HASH), 8);
    header[40] = instructions.length;
    header[41] = addresses.length;

    const instructionHeaders = Buffer.concat(
        instructions.map((instruction) => {
            const value = Buffer.alloc(4);
            value[0] = instruction.programIndex;
            value[1] = instruction.accountIndexes.length;
            value.writeUInt16LE(instruction.data.length, 2);
            return value;
        })
    );
    const instructionPayloads = Buffer.concat(
        instructions.map((instruction) =>
            Buffer.from([...instruction.accountIndexes, ...instruction.data])
        )
    );

    const addressesOffset = header.length;
    const configValuesOffset =
        addressesOffset + addresses.reduce((sum, value) => sum + value.length, 0);
    const instructionHeadersOffset =
        configValuesOffset + configValues.length;
    const instructionPayloadsOffset =
        instructionHeadersOffset + instructionHeaders.length;
    const message = Buffer.concat([
        header,
        ...addresses,
        configValues,
        instructionHeaders,
        instructionPayloads,
    ]);

    return {
        message,
        transaction: Buffer.concat([message, ...signatures]),
        signatures,
        addressesOffset,
        configValuesOffset,
        instructionHeadersOffset,
        instructionPayloadsOffset,
    };
}

function expectInvalidV1(transaction: Uint8Array): void {
    expect(() => parseV1Transaction(transaction)).toThrow(
        'invalid v1 transaction'
    );
}

describe('SolWallet v1 signing', () => {
    test.each(['base58', 'base64'] as const)(
        'calcTxHash extracts the first trailing signature from a %s v1 transaction',
        async (encoding) => {
            const fixture = buildV1Fixture();
            const wallet = new SolWallet();

            const hash = await wallet.calcTxHash({
                data: encodeWireValue(fixture.transaction, encoding),
                extra: { encoding },
            });

            expect(fixture.transaction[0]).toBe(0x81);
            expect(hash).toBe(base.toBase58(fixture.signatures[0]));
        }
    );

    test.each(['base58', 'base64'] as const)(
        'signMessage signs a bare v1 message supplied as %s',
        async (encoding) => {
            const fixture = buildV1Fixture();
            const wallet = new SolWallet();
            const signature = await wallet.signMessage({
                privateKey: PRIVATE_KEY,
                data: encodeWireValue(fixture.message, encoding),
                extra: { encoding },
            });
            const expected = signUtil.ed25519.sign(
                fixture.message,
                base.fromBase58(PRIVATE_KEY)
            );

            expect(decodeWireValue(signature, encoding)).toEqual(expected);
        }
    );

    test('calcTxHash extracts a real signature appended to a formal v1 message', async () => {
        const wallet = new SolWallet();
        const signerAddress = base.fromBase58(api.getNewAddress(PRIVATE_KEY));
        const fixture = buildV1Fixture({
            addresses: [Buffer.from(signerAddress), uniqueAddress(99)],
        });
        const signature = await wallet.signMessage({
            privateKey: PRIVATE_KEY,
            data: base.toBase58(fixture.message),
        });
        const signedTransaction = Buffer.concat([
            fixture.message,
            Buffer.from(base.fromBase58(signature)),
        ]);

        expect(parseV1Transaction(signedTransaction).message).toEqual(
            fixture.message
        );
        await expect(
            wallet.calcTxHash({ data: base.toBase58(signedTransaction) })
        ).resolves.toBe(signature);
    });

    test('parseV1Transaction returns the exact message, signatures, and signer addresses', () => {
        const fixture = buildV1Fixture({ signatureCount: 2 });
        const parsed = parseV1Transaction(fixture.transaction);

        expect(parsed.message).toEqual(fixture.message);
        expect(parsed.signatures).toEqual(fixture.signatures);
        expect(parsed.signerAddresses).toEqual([
            uniqueAddress(0),
            uniqueAddress(1),
        ]);
    });

    test('calcTxHash rejects an all-zero first v1 signature', async () => {
        const fixture = buildV1Fixture({
            signatures: [Buffer.alloc(64)],
        });

        await expect(
            new SolWallet().calcTxHash({
                data: base.toBase58(fixture.transaction),
            })
        ).rejects.toBe(CalcTxHashError);
    });

    test('calcTxHash returns the first signature for a multisig v1 transaction', async () => {
        const firstSignature = Buffer.alloc(64, 0x11);
        const secondSignature = Buffer.alloc(64, 0x22);
        const fixture = buildV1Fixture({
            signatureCount: 2,
            signatures: [firstSignature, secondSignature],
        });

        await expect(
            new SolWallet().calcTxHash({
                data: base.toBase58(fixture.transaction),
            })
        ).resolves.toBe(base.toBase58(firstSignature));
    });

    test('calcTxHash keeps v1 transaction IDs Base58 without expanding legacy retEncoding', async () => {
        const fixture = buildV1Fixture();

        await expect(
            new SolWallet().calcTxHash({
                data: base.toBase58(fixture.transaction),
                extra: {
                    encoding: 'base58',
                    retEncoding: 'base64',
                },
            })
        ).resolves.toBe(base.toBase58(fixture.signatures[0]));
    });

    test('parseV1Transaction rejects an invalid version byte', () => {
        const transaction = Buffer.from(buildV1Fixture().transaction);
        transaction[0] = 0x80;

        expect(isV1Transaction(transaction)).toBe(false);
        expectInvalidV1(transaction);
    });

    test('parseV1Transaction rejects a truncated header', () => {
        expectInvalidV1(Buffer.from([0x81, 1, 0]));
    });

    test('parseV1Transaction rejects a truncated address region', () => {
        const fixture = buildV1Fixture();
        const transaction = Buffer.concat([
            fixture.message.subarray(0, fixture.configValuesOffset - 1),
            ...fixture.signatures,
        ]);

        expectInvalidV1(transaction);
    });

    test('parseV1Transaction rejects truncated config values', () => {
        const fixture = buildV1Fixture({ configMask: 1 << 2 });
        const transaction = Buffer.concat([
            fixture.message.subarray(0, fixture.configValuesOffset + 3),
            ...fixture.signatures,
        ]);

        expectInvalidV1(transaction);
    });

    test('parseV1Transaction rejects a truncated instruction header', () => {
        const fixture = buildV1Fixture();
        const transaction = Buffer.concat([
            fixture.message.subarray(
                0,
                fixture.instructionHeadersOffset + 3
            ),
            ...fixture.signatures,
        ]);

        expectInvalidV1(transaction);
    });

    test('parseV1Transaction rejects a truncated instruction payload', () => {
        const fixture = buildV1Fixture();
        const transaction = Buffer.concat([
            fixture.message.subarray(0, fixture.message.length - 1),
            ...fixture.signatures,
        ]);

        expectInvalidV1(transaction);
    });

    test('parseV1Transaction rejects duplicate addresses', () => {
        const duplicate = uniqueAddress(0);
        const fixture = buildV1Fixture({
            addresses: [duplicate, Buffer.from(duplicate)],
        });

        expectInvalidV1(fixture.transaction);
    });

    test('parseV1Transaction rejects an out-of-range program index', () => {
        const fixture = buildV1Fixture({
            instructions: [
                {
                    programIndex: 2,
                    accountIndexes: [0],
                    data: [],
                },
            ],
        });

        expectInvalidV1(fixture.transaction);
    });

    test('parseV1Transaction rejects an out-of-range instruction account index', () => {
        const fixture = buildV1Fixture({
            instructions: [
                {
                    programIndex: 1,
                    accountIndexes: [2],
                    data: [],
                },
            ],
        });

        expectInvalidV1(fixture.transaction);
    });

    test('parseV1Transaction rejects unknown config mask bits', () => {
        expectInvalidV1(
            buildV1Fixture({ configMask: 1 << 5 }).transaction
        );
    });

    test.each([1, 2])(
        'parseV1Transaction rejects a partial priority-fee config mask %#',
        (configMask) => {
            expectInvalidV1(buildV1Fixture({ configMask }).transaction);
        }
    );

    test('parseV1Transaction rejects more than 12 signatures', () => {
        expectInvalidV1(
            buildV1Fixture({
                signatureCount: 13,
                readonlyUnsignedCount: 0,
                instructions: [],
            }).transaction
        );
    });

    test('parseV1Transaction rejects more than 64 addresses', () => {
        expectInvalidV1(
            buildV1Fixture({
                readonlyUnsignedCount: 0,
                addresses: Array.from({ length: 65 }, (_, index) =>
                    uniqueAddress(index)
                ),
                instructions: [],
            }).transaction
        );
    });

    test('parseV1Transaction rejects more than 64 instructions', () => {
        const instructions = Array.from({ length: 65 }, () => ({
            programIndex: 1,
            accountIndexes: [0],
            data: [],
        }));

        expectInvalidV1(buildV1Fixture({ instructions }).transaction);
    });

    test('parseV1Transaction rejects readonly header inconsistencies', () => {
        expectInvalidV1(
            buildV1Fixture({ readonlySignedCount: 1 }).transaction
        );
        expectInvalidV1(
            buildV1Fixture({
                readonlyUnsignedCount: 2,
                addresses: [uniqueAddress(0), uniqueAddress(1)],
            }).transaction
        );
    });

    test('parseV1Transaction rejects a zero signature count', () => {
        expectInvalidV1(
            buildV1Fixture({
                signatureCount: 0,
                readonlyUnsignedCount: 1,
                addresses: [uniqueAddress(0)],
                instructions: [],
                signatures: [],
            }).transaction
        );
    });

    test('parseV1Transaction rejects transactions larger than 4096 bytes', () => {
        const fixture = buildV1Fixture({
            instructions: [
                {
                    programIndex: 1,
                    accountIndexes: [0],
                    data: new Array(4000).fill(1),
                },
            ],
        });

        expect(fixture.transaction.length).toBeGreaterThan(4096);
        expectInvalidV1(fixture.transaction);
    });

    test('parseV1Transaction rejects data after the signature region', () => {
        const fixture = buildV1Fixture();
        const transaction = Buffer.concat([
            fixture.transaction,
            Buffer.from([0xff]),
        ]);

        expectInvalidV1(transaction);
    });

    test('calcTxHash preserves legacy transaction behavior', async () => {
        const signedLegacyTransaction =
            '5dWVhhoMzK6BUN3Sas7Erm7YnfACk61NXVrMcRz5V4sqgX3GcNPND5S8GJ8xFnsYSkr6PBqA8xfUc7rha7nsjghVXyrPRUTKGL1ka8xhUtnZZiz2hbe2LGgn1HmrkWx6ZG72wbB9QqCcFUUCXqfnjeLgp1Mr7TXMbZXEkoojgvfcveMHEkSuhRfT3A4hWM8qax9miagKvdqDpdpcSWrjot3QyLj1WprhUq3F9nHEa5djHyd8X6SZ6xVHiEpKGV9rbjGmmhK8i8RwQYk88NKbBBawKNCjkqTW4PhtDB2q4VF1ciJ1vQrytxFF7wSBFq6Vfiv3767ext26DhLioaNCt6E3HS2r2zgq9X8vCR3X2isZ';

        await expect(
            new SolWallet().calcTxHash({ data: signedLegacyTransaction })
        ).resolves.toBe(
            '3xY2UFP3DjsLzPSeJZBaBj5xNpCfp5TA8Vmy5iMPqnBrSpwM7HQqoC4v94GKaDXLiFaXsogmaXWqkwVQEEZyu83s'
        );
    });

    test('calcTxHash preserves v0 transaction behavior', async () => {
        const address = api.getNewAddress(PRIVATE_KEY);
        const signedV0 = await api.signTransferVersionedTransaction(
            {
                payer: address,
                blockHash: BLOCK_HASH,
                from: address,
                to: RECIPIENT,
                amount: 1,
            },
            PRIVATE_KEY
        );
        const transaction = web3.VersionedTransaction.deserialize(
            base.fromBase58(signedV0)
        );

        await expect(
            new SolWallet().calcTxHash({ data: signedV0 })
        ).resolves.toBe(base.toBase58(transaction.signatures[0]));
    });

    test.each(['base58', 'base64'] as SolanaWireEncoding[])(
        'signMessage preserves %s input and output encoding',
        async (encoding) => {
            const message = Buffer.from([0, 1, 2, 127, 128, 255]);
            const signature = await new SolWallet().signMessage({
                privateKey: PRIVATE_KEY,
                data: encodeWireValue(message, encoding),
                extra: { encoding },
            });
            const expected = signUtil.ed25519.sign(
                message,
                base.fromBase58(PRIVATE_KEY)
            );

            expect(decodeWireValue(signature, encoding)).toEqual(expected);
        }
    );

    test('signMessage rejects object and array data', async () => {
        const wallet = new SolWallet();
        const error = 'message data must be a base58 or base64 encoded string';

        await expect(
            wallet.signMessage({
                privateKey: PRIVATE_KEY,
                data: { transaction: 'encoded-message' },
            } as any)
        ).rejects.toBe(error);
        await expect(
            wallet.signMessage({
                privateKey: PRIVATE_KEY,
                data: ['encoded-message'],
            } as any)
        ).rejects.toBe(error);
    });
});
