import { base } from '@okxweb3/coin-base';

export type SolanaWireEncoding = 'base58' | 'base64';

export type ParsedV1Transaction = {
    message: Buffer;
    signatures: Buffer[];
    signerAddresses: Buffer[];
};

const V1_VERSION_BYTE = 0x81;
const V1_FIXED_HEADER_LENGTH = 42;
const V1_MAX_TRANSACTION_LENGTH = 4096;
const V1_MAX_SIGNATURES = 12;
const V1_MAX_ADDRESSES = 64;
const V1_MAX_INSTRUCTIONS = 64;
const V1_SUPPORTED_CONFIG_MASK = 0x1f;
const ED25519_SIGNATURE_LENGTH = 64;

export function resolveWireEncoding(encoding?: string): SolanaWireEncoding {
    const resolved = encoding ?? 'base58';
    if (resolved !== 'base58' && resolved !== 'base64') {
        throw new Error(
            'invalid encoding, only base58 and base64 are supported'
        );
    }
    return resolved;
}

export function decodeWireValue(
    value: string,
    encoding: SolanaWireEncoding
): Uint8Array {
    return encoding === 'base64'
        ? base.fromBase64(value)
        : base.fromBase58(value);
}

export function encodeWireValue(
    value: Uint8Array,
    encoding: SolanaWireEncoding
): string {
    return encoding === 'base64' ? base.toBase64(value) : base.toBase58(value);
}

export function isV1Transaction(serializedTransaction: Uint8Array): boolean {
    return serializedTransaction[0] === V1_VERSION_BYTE;
}

/**
 * Parse and sanitize a SIMD-0385 Solana v1 wire transaction.
 *
 * V1 places the complete signed message first and the fixed-size Ed25519
 * signatures last. Signature count comes from the legacy header; there is no
 * shortvec signature prefix.
 */
export function parseV1Transaction(
    serializedTransaction: Uint8Array
): ParsedV1Transaction {
    const transaction = Buffer.from(serializedTransaction);
    const invalid = (): never => {
        throw new Error('invalid v1 transaction');
    };

    if (
        transaction.length < V1_FIXED_HEADER_LENGTH ||
        transaction.length > V1_MAX_TRANSACTION_LENGTH ||
        !isV1Transaction(transaction)
    ) {
        invalid();
    }

    const signatureCount = transaction[1];
    const readonlySignedCount = transaction[2];
    const readonlyUnsignedCount = transaction[3];
    const instructionCount = transaction[40];
    const addressCount = transaction[41];
    if (
        signatureCount < 1 ||
        signatureCount > V1_MAX_SIGNATURES ||
        readonlySignedCount >= signatureCount ||
        addressCount < signatureCount + readonlyUnsignedCount ||
        addressCount > V1_MAX_ADDRESSES ||
        instructionCount > V1_MAX_INSTRUCTIONS
    ) {
        invalid();
    }

    const configMask = transaction.readUInt32LE(4);
    const priorityFeeMask = configMask & 0x03;
    if (
        (configMask & ~V1_SUPPORTED_CONFIG_MASK) !== 0 ||
        priorityFeeMask === 1 ||
        priorityFeeMask === 2
    ) {
        invalid();
    }

    let configCount = 0;
    for (let bits = configMask; bits; bits >>>= 1) {
        configCount += bits & 1;
    }

    const addressesOffset = V1_FIXED_HEADER_LENGTH;
    const configValuesOffset = addressesOffset + addressCount * 32;
    const instructionHeadersOffset = configValuesOffset + configCount * 4;
    const signaturesLength = signatureCount * ED25519_SIGNATURE_LENGTH;
    const messageEnd = transaction.length - signaturesLength;
    let cursor = instructionHeadersOffset + instructionCount * 4;
    if (messageEnd < 0 || cursor > messageEnd) {
        invalid();
    }

    const addresses: Buffer[] = [];
    const uniqueAddresses = new Set<string>();
    for (let i = 0; i < addressCount; i++) {
        const address = transaction.subarray(
            addressesOffset + i * 32,
            addressesOffset + (i + 1) * 32
        );
        if (address.length !== 32) {
            invalid();
        }
        const addressHex = address.toString('hex');
        if (uniqueAddresses.has(addressHex)) {
            invalid();
        }
        uniqueAddresses.add(addressHex);
        addresses.push(address);
    }

    for (let i = 0; i < instructionCount; i++) {
        const headerOffset = instructionHeadersOffset + i * 4;
        const programIndex = transaction[headerOffset];
        const instructionAccountCount = transaction[headerOffset + 1];
        const instructionDataLength = transaction.readUInt16LE(headerOffset + 2);
        if (
            programIndex >= addressCount ||
            cursor + instructionAccountCount + instructionDataLength >
                messageEnd
        ) {
            invalid();
        }
        for (let j = 0; j < instructionAccountCount; j++) {
            if (transaction[cursor + j] >= addressCount) {
                invalid();
            }
        }
        cursor += instructionAccountCount + instructionDataLength;
    }
    if (cursor !== messageEnd) {
        invalid();
    }

    const signatures = Array.from({ length: signatureCount }, (_, index) =>
        transaction.subarray(
            messageEnd + index * ED25519_SIGNATURE_LENGTH,
            messageEnd + (index + 1) * ED25519_SIGNATURE_LENGTH
        )
    );

    return {
        message: transaction.subarray(0, messageEnd),
        signatures,
        signerAddresses: addresses.slice(0, signatureCount),
    };
}
