// TODO: Replace with @okxweb3/crypto-lib once secp256k1.getPublicKey is available
import { secp256k1 } from '@okxweb3/crypto-lib';
import { base } from '@okxweb3/coin-base';
import { AddressType, Network } from './types';
import { SCRIPT_SIZE } from './script';

export function isValidAddr(address: string, network: Network): boolean {
    try {
        const addrb = base.fromBase58Check(address);
        const prefix = Buffer.from(addrb.slice(0, 2));
        const p2pkhPrefix = Buffer.from(network.p2pkhPrefix);
        const p2shPrefix = Buffer.from(network.p2shPrefix);

        return (
            prefix.compare(p2pkhPrefix) === 0 ||
            prefix.compare(p2shPrefix) === 0
        );
    } catch {
        return false;
    }
}

/**
 * Detect address type (P2PKH or P2SH) based on prefix
 * @param address Zcash transparent address
 * @param isMainnet Network flag
 * @returns Address type ('p2pkh' or 'p2sh')
 */
export function getAddressType(address: string, network: Network): AddressType {
    try {
        const addrb = base.fromBase58Check(address);
        const prefix = addrb.slice(0, 2);

        if (Buffer.from(prefix).compare(network.p2pkhPrefix) === 0) {
            return 'p2pkh';
        } else if (Buffer.from(prefix).compare(network.p2shPrefix) === 0) {
            return 'p2sh';
        }
        throw new Error('Unknown address type');
    } catch {
        throw new Error('Invalid address format');
    }
}

export function skToAddr(sk: Uint8Array, prefix: Uint8Array) {
    const pk = secp256k1.getPublicKey(sk, true);
    return {
        address: pkToAddr(pk, prefix),
        publicKey: Buffer.from(pk).toString('hex'),
    };
}

export function pkToAddr(pk: Uint8Array, prefix: Uint8Array) {
    const hash = base.sha256(pk);
    const pkh = base.ripemd160(hash);

    const addrb = Buffer.alloc(22);
    Buffer.from(prefix).copy(addrb);
    Buffer.from(pkh).copy(addrb, 2);
    const addr = base.toBase58Check(addrb);

    return addr;
}

/**
 * Convert P2PKH address to output script
 * OP_DUP OP_HASH160 <pubKeyHash> OP_EQUALVERIFY OP_CHECKSIG
 */
export function p2pkhAddressToScript(address: string): Buffer {
    const addrb = base.fromBase58Check(address);
    const pkh = Buffer.alloc(20);
    Buffer.from(addrb.slice(2)).copy(pkh);
    const script = Buffer.alloc(SCRIPT_SIZE.p2pkh);
    Buffer.from('1976a914', 'hex').copy(script);
    Buffer.from(pkh).copy(script, 4);
    Buffer.from('88ac', 'hex').copy(script, 24);
    return script;
}

/**
 * Convert P2SH address to output script
 * OP_HASH160 <scriptHash> OP_EQUAL
 */
export function p2shAddressToScript(address: string): Buffer {
    const addrb = base.fromBase58Check(address);
    const scriptHash = Buffer.alloc(20);
    Buffer.from(addrb.slice(2)).copy(scriptHash);
    const script = Buffer.alloc(SCRIPT_SIZE.p2sh);
    Buffer.from('17a914', 'hex').copy(script);
    Buffer.from(scriptHash).copy(script, 3);
    Buffer.from('87', 'hex').copy(script, 23);
    return script;
}

/**
 * Convert address to output script (auto-detect P2PKH or P2SH)
 * @param address Zcash transparent address
 * @param addressType Address type ('p2pkh' or 'p2sh')
 */
export function addressToScript(address: string, network: Network): Buffer {
    const addressType = getAddressType(address, network);
    if (addressType === 'p2sh') {
        return p2shAddressToScript(address);
    }
    return p2pkhAddressToScript(address);
}
