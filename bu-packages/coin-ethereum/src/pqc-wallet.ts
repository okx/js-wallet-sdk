import { base, mldsa } from '@okxweb3/coin-base';
import type { DerivePriKeyParams, ValidPrivateKeyParams } from '@okxweb3/coin-base';
import { bip39 } from '@okxweb3/crypto-lib';
import { SLIP10Node } from '@metamask/key-tree';
import {
    PQC_SUB_ROOT_COMPONENTS,
    PQC_SUB_ROOT_PATH,
    pathIndex,
    pathIndexFromHDPath,
} from './pqc-path';
import type { PQCPathParams } from './pqc-path';
export type { PQCPathParams } from './pqc-path';
import {
    PQC_ALGORITHM,
    PQC_SEED_SIZE,
    PQC_EXPANDED_PRIVATE_KEY_SIZE,
    PQC_XKO_ALGORITHM_ID,
    requirePQCParams,
} from './pqc-params';

type NativePrivateKey = mldsa.CryptoKey;
interface NativeKeyPair {
    algorithm: typeof PQC_ALGORITHM;
    privateKey: NativePrivateKey;
    publicKey: `0x${string}`;
}

const HEADER_SIZE = 7;
const COIN_TYPE = 60;

type PQCEncodedPrivateKey = `XKO${string}`;
type PQCPrivateKeyFormat = 'seed' | 'expanded';

export interface DerivePQCPrivateKeyParams extends DerivePriKeyParams {
    passphrase?: string;
}

export type PQCPrivateKeyValidation =
    | { isValid: true; privateKey: string; publicKey: string }
    | { isValid: false; privateKey: string };

/** Only confirmed XKO envelope errors are translated to isValid=false. */
class InvalidPQCPrivateKeyError extends TypeError {}

/** SDK-local v1 path policy; all five components are hardened. */
export async function getDerivedPQCPath(
    params: PQCPathParams
): Promise<string> {
    const index = pathIndex(params);
    return `${PQC_SUB_ROOT_PATH}/${index}'`;
}

function encodePrivateKey(
    format: PQCPrivateKeyFormat,
    material: Uint8Array
): PQCEncodedPrivateKey {
    const bytes = Buffer.alloc(HEADER_SIZE + material.length);
    bytes[0] = 1;
    bytes[1] = PQC_XKO_ALGORITHM_ID;
    bytes[2] = format === 'seed' ? 0 : 1;
    bytes.writeUInt32BE(COIN_TYPE, 3);
    bytes.set(material, HEADER_SIZE);
    try {
        return `XKO${base.toBase58Check(bytes)}`;
    } finally {
        bytes.fill(0);
    }
}

function decodePrivateKey(value: unknown): {
    format: PQCPrivateKeyFormat;
    material: Buffer;
} {
    // Bound parsing cost and never pass user key material into error text.
    if (
        typeof value !== 'string' ||
        !value.startsWith('XKO') ||
        value.length > 6000
    ) {
        throw new InvalidPQCPrivateKeyError(
            'privateKey must be an XKO private key'
        );
    }
    let bytes: Buffer;
    try {
        bytes = base.fromBase58Check(value.slice(3));
    } catch {
        throw new InvalidPQCPrivateKeyError(
            'privateKey has invalid XKO encoding or checksum'
        );
    }
    try {
        if (
            bytes.length < HEADER_SIZE ||
            bytes[0] !== 1 ||
            bytes[1] !== PQC_XKO_ALGORITHM_ID ||
            ![0, 1].includes(bytes[2]) ||
            bytes.readUInt32BE(3) !== COIN_TYPE
        ) {
            throw new InvalidPQCPrivateKeyError(
                'privateKey has an unsupported XKO header'
            );
        }
        const format = bytes[2] === 0 ? 'seed' : 'expanded';
        const length =
            format === 'seed' ? PQC_SEED_SIZE : PQC_EXPANDED_PRIVATE_KEY_SIZE;
        if (bytes.length !== HEADER_SIZE + length)
            throw new InvalidPQCPrivateKeyError(
                'privateKey has an invalid XKO payload size'
            );
        return {
            format,
            material: Buffer.from(bytes.subarray(HEADER_SIZE)),
        };
    } finally {
        bytes.fill(0);
    }
}

/** Restore a native non-extractable handle from either XKO private-key form. */
export async function importNativePQCPrivateKey(
    params: ValidPrivateKeyParams
): Promise<NativeKeyPair> {
    requirePQCParams(params);
    const decoded = decodePrivateKey(params.privateKey);
    try {
        const { privateKey, publicKey } = await mldsa.importPrivateKey(
            PQC_ALGORITHM,
            decoded.material,
            decoded.format
        );
        return {
            algorithm: PQC_ALGORITHM,
            privateKey,
            publicKey: `0x${(await mldsa.exportPublicKey(publicKey)).toString(
                'hex'
            )}`,
        };
    } finally {
        decoded.material.fill(0);
    }
}

/** Validate XKO and import through coin-base; ambiguous native errors propagate.
 * The pinned backend does not distinguish invalid material from unsupported formats.
 */
export async function validPQCPrivateKey(
    params: ValidPrivateKeyParams
): Promise<PQCPrivateKeyValidation> {
    requirePQCParams(params);
    const privateKey = params.privateKey;
    if (typeof privateKey !== 'string') {
        throw new TypeError('privateKey must be a string');
    }
    try {
        const keys = await importNativePQCPrivateKey({ privateKey });
        return { isValid: true, privateKey, publicKey: keys.publicKey };
    } catch (error) {
        if (error instanceof InvalidPQCPrivateKeyError) {
            return { isValid: false, privateKey };
        }
        throw error;
    }
}

/** BIP39 -> algorithm-separated SLIP-0010 -> fixed-prefix hardened leaf -> XKO. */
export async function derivePQCPrivateKey(
    params: DerivePQCPrivateKeyParams
): Promise<string> {
    const index = pathIndexFromHDPath(params);
    if (
        typeof params.mnemonic !== 'string' ||
        !bip39.validateMnemonic(params.mnemonic.normalize('NFKD'))
    ) {
        throw new TypeError('mnemonic must be a valid BIP39 mnemonic');
    }
    if (
        params.passphrase !== undefined &&
        typeof params.passphrase !== 'string'
    ) {
        throw new TypeError('passphrase must be a string');
    }
    const masterSeed = bip39.mnemonicToSeedSync(
        params.mnemonic,
        params.passphrase
    );
    let root: Buffer | undefined;
    let leaf: Uint8Array | undefined;
    try {
        root = base.hmacSHA512(PQC_ALGORITHM + ' seed', masterSeed);
        const master = await SLIP10Node.fromExtendedKey({
            curve: 'ed25519',
            depth: 0,
            index: 0,
            parentFingerprint: 0,
            privateKey: Uint8Array.from(root.subarray(0, 32)),
            chainCode: Uint8Array.from(root.subarray(32)),
        });
        const node = await master.derive(
            [...PQC_SUB_ROOT_COMPONENTS, index].map(
                (n) => `slip10:${n}'` as const
            )
        );
        leaf = node.privateKeyBytes;
        if (!leaf) throw new Error('HD derivation returned no private seed');
        const privateKey = encodePrivateKey('seed', leaf);
        await importNativePQCPrivateKey({ privateKey });
        return privateKey;
    } finally {
        masterSeed.fill(0);
        root?.fill(0);
        leaf?.fill(0);
    }
}
