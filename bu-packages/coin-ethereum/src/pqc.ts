import { mldsa } from '@okxweb3/coin-base';
import type { SignTxParams, VerifyMessageParams } from '@okxweb3/coin-base';
import { importNativePQCPrivateKey } from './pqc-wallet';
import {
    PQC_ALGORITHM,
    PQC_PUBLIC_KEY_SIZE,
    PQC_SIGNATURE_SIZE,
    requirePQCParams,
} from './pqc-params';

export interface PQCMessageData {
    message: string;
    context?: string;
}

export interface PQCVerifyMessageData extends PQCMessageData {
    publicKey: string;
}

export interface SignPQCMessageParams extends SignTxParams {
    data: PQCMessageData;
}

export interface VerifyPQCMessageParams extends VerifyMessageParams {
    data: PQCVerifyMessageData;
}

function decodeHex(value: unknown, field: string): Buffer {
    if (
        typeof value !== 'string' ||
        !/^0x(?:[0-9a-fA-F]{2})*(?![\s\S])/.test(value)
    ) {
        throw new TypeError(
            `${field} must be hex with a lowercase 0x prefix and an even number of hex digits`
        );
    }
    return Buffer.from(value.slice(2), 'hex');
}

function decodeContext(context: unknown): Buffer {
    const bytes = decodeHex(context === undefined ? '0x' : context, 'context');
    if (bytes.length > 255) {
        throw new RangeError('context must contain at most 255 bytes');
    }
    return bytes;
}

function requireMessageData(params: object): void {
    // Do not silently ignore fields from the previous signing contract.
    if ('message' in params || 'context' in params || 'publicKey' in params) {
        throw new TypeError(
            'message, context and publicKey must be supplied in data'
        );
    }
}

/** Pure ML-DSA over data.message bytes, without EVM prefixes or prehashing. */
export async function signPQCMessage(
    params: SignPQCMessageParams
): Promise<string> {
    requirePQCParams(params);
    requireMessageData(params);
    requirePQCParams(params.data);
    const message = decodeHex(params.data.message, 'data.message');
    const context = decodeContext(params.data.context);
    const { privateKey } = await importNativePQCPrivateKey({
        privateKey: params.privateKey,
    });
    return `0x${(
        await mldsa.sign(PQC_ALGORITHM, privateKey, message, context)
    ).toString('hex')}`;
}

/** Valid encodings that fail verification return false; invalid calls reject. */
export async function verifyPQCMessage(
    params: VerifyPQCMessageParams
): Promise<boolean> {
    requirePQCParams(params);
    requireMessageData(params);
    requirePQCParams(params.data);
    if ('address' in params) {
        throw new TypeError(
            'PQC verification requires data.publicKey, not address'
        );
    }
    const publicKey = decodeHex(params.data.publicKey, 'data.publicKey');
    const message = decodeHex(params.data.message, 'data.message');
    const context = decodeContext(params.data.context);
    const signature = decodeHex(params.signature, 'signature');
    if (
        publicKey.length !== PQC_PUBLIC_KEY_SIZE ||
        signature.length !== PQC_SIGNATURE_SIZE
    ) {
        return false;
    }
    return mldsa.verify(PQC_ALGORITHM, publicKey, message, context, signature);
}
