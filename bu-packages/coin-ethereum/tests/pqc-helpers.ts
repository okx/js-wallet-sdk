import { randomBytes } from 'crypto';
import { base } from '@okxweb3/coin-base';
import { bip39 } from '@okxweb3/crypto-lib';
import { validPQCPrivateKey } from '../src';

export function newMnemonic(): string {
    const entropy = randomBytes(32);
    try {
        return bip39.entropyToMnemonic(entropy);
    } finally {
        entropy.fill(0);
    }
}

export async function validatedPQCKey(params: { privateKey: string }) {
    const validation = await validPQCPrivateKey(params);
    if (!validation.isValid) throw new Error('Expected a valid PQC test key');
    return validation;
}

/** Construct historical expanded XKO in memory, independently of production code. */
export function expandedXKO(privateKey: string): string {
    const noble: typeof import('@noble/post-quantum/ml-dsa.js') = require('@noble/post-quantum/ml-dsa.js');
    const raw = base.fromBase58Check(privateKey.slice(3));
    let secret: Uint8Array | undefined;
    let payload: Buffer | undefined;
    try {
        const keys = noble.ml_dsa65.keygen(raw.subarray(7));
        secret = keys.secretKey;
        payload = Buffer.concat([raw.subarray(0, 7), keys.secretKey]);
        payload[2] = 1;
        return `XKO${base.toBase58Check(payload)}`;
    } finally {
        raw.fill(0);
        secret?.fill(0);
        payload?.fill(0);
    }
}
