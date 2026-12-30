import { base } from '@okxweb3/coin-base';
import { bip32, bip39 } from '@okxweb3/crypto-lib';
import { sha256 } from '@noble/hashes/sha256';
import { hkdf } from '@noble/hashes/hkdf';
import { utf8ToBytes } from '@noble/hashes/utils';
import { privateKeyFromWIF } from './txBuild';
import * as networks from './bitcoinjs-lib/networks';
import type { Network } from './bitcoinjs-lib/networks';

const DERIVE_CONTEXT_HASH_PATH = "m/73681862'";
const DERIVE_CONTEXT_HASH_SALT = "derive-context-hash";
const APP_NAME_REGEX = /^[a-z0-9\-]+$/;
const CANONICAL_NETWORKS = [
    'bitcoin-mainnet',
    'bitcoin-testnet',
    'bitcoin-signet',
    'bitcoin-regtest',
];

// bitcoinjs-lib Network → spec canonical name (default). testnet maps to
// signet per OKX TBtcWallet convention (Babylon uses signet; testnet/signet
// share WIF/bech32 so Network alone can't distinguish — pick one).
// Callers needing 'bitcoin-testnet' pass canonicalNetworkOverride.
const NETWORK_TO_CANONICAL = new Map<Network, string>([
    [networks.bitcoin, 'bitcoin-mainnet'],
    [networks.testnet, 'bitcoin-signet'],
    [networks.regtest, 'bitcoin-regtest'],
]);

export function validateAppName(appName: string): void {
    if (!appName || appName.length === 0) {
        throw new Error('appName must not be empty');
    }
    if (Buffer.byteLength(appName, 'utf8') > 64) {
        throw new Error('appName must not exceed 64 bytes');
    }
    if (!APP_NAME_REGEX.test(appName)) {
        throw new Error('appName must match [a-z0-9\\-]');
    }
}

export function validateContext(context: string): void {
    if (!context || context.length === 0) {
        throw new Error('context must not be empty');
    }
    if (context.length % 2 !== 0) {
        throw new Error('context must be even-length hex');
    }
    if (context.length > 2048) {
        throw new Error('context must not exceed 2048 hex characters');
    }
    if (context.startsWith('0x')) {
        throw new Error('context must not have 0x prefix');
    }
    if (!/^[0-9a-f]+$/.test(context)) {
        throw new Error('context must be lowercase hex only');
    }
}

function resolveCanonicalName(network: Network, override?: string): string {
    if (override !== undefined) {
        if (!CANONICAL_NETWORKS.includes(override)) {
            throw new Error(
                `canonicalNetworkOverride must be one of ${CANONICAL_NETWORKS.join(', ')}`
            );
        }
        return override;
    }
    const name = NETWORK_TO_CANONICAL.get(network);
    if (!name) {
        throw new Error(
            'unsupported network: must be one of bitcoinjs-lib networks.bitcoin, networks.testnet, networks.regtest (or pass canonicalNetworkOverride)'
        );
    }
    return name;
}

function validatePublicKey(publicKey: string): Uint8Array {
    if (!/^[0-9a-fA-F]{66}$/.test(publicKey)) {
        throw new Error('publicKey must be 33-byte compressed SEC1 hex');
    }
    if (!publicKey.startsWith('02') && !publicKey.startsWith('03')) {
        throw new Error('publicKey must be compressed (0x02/0x03 prefix)');
    }
    return base.fromHex(publicKey);
}

function computeContextHash(
    ikm: Uint8Array,
    appName: string,
    canonicalName: string,
    connectedPubkey: Uint8Array,
    context: string
): string {
    const salt = utf8ToBytes(DERIVE_CONTEXT_HASH_SALT);
    const appNameHash = sha256(utf8ToBytes(appName));
    const networkHash = sha256(utf8ToBytes(canonicalName));
    const contextBytes = base.fromHex(context);

    const info = new Uint8Array(
        appNameHash.length +
        networkHash.length +
        connectedPubkey.length +
        contextBytes.length
    );
    let offset = 0;
    info.set(appNameHash, offset); offset += appNameHash.length;
    info.set(networkHash, offset); offset += networkHash.length;
    info.set(connectedPubkey, offset); offset += connectedPubkey.length;
    info.set(contextBytes, offset);

    const output = hkdf(sha256, ikm, salt, info, 32);
    return base.toHex(output);
}

// publicKey: required compressed SEC1 hex of the connected pubkey returned
// to the dApp. Cannot default — depends on the wallet's address type
// (BIP-44/49/84/86) plus account/index, all unknown here.
function deriveContextHashCore(
    ikm: Uint8Array,
    appName: string,
    network: Network,
    context: string,
    publicKey: string,
    canonicalNetworkOverride?: string
): string {
    validateAppName(appName);
    validateContext(context);
    if (ikm.length !== 32) {
        throw new Error('IKM must be 32 bytes');
    }
    const canonicalName = resolveCanonicalName(network, canonicalNetworkOverride);
    const connectedPubkey = validatePublicKey(publicKey);
    return computeContextHash(ikm, appName, canonicalName, connectedPubkey, context);
}

export async function deriveContextHashFromMnemonic(
    mnemonic: string,
    appName: string,
    network: Network,
    context: string,
    publicKey: string,
    canonicalNetworkOverride?: string
): Promise<string> {
    const seed = await bip39.mnemonicToSeedV2(mnemonic);
    const childKey = bip32.fromSeedV2(seed, DERIVE_CONTEXT_HASH_PATH);
    if (!childKey.privateKey) {
        throw new Error('BIP-32 derivation failed: no private key');
    }
    return deriveContextHashCore(
        new Uint8Array(childKey.privateKey),
        appName,
        network,
        context,
        publicKey,
        canonicalNetworkOverride
    );
}

export function deriveContextHashFromPrivateKey(
    privateKey: string,
    appName: string,
    network: Network,
    context: string,
    publicKey: string,
    canonicalNetworkOverride?: string
): string {
    const ikm = base.fromHex(privateKeyFromWIF(privateKey, network));
    return deriveContextHashCore(
        new Uint8Array(ikm),
        appName,
        network,
        context,
        publicKey,
        canonicalNetworkOverride
    );
}
