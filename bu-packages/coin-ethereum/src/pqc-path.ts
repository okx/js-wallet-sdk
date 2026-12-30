import { requirePQCParams } from './pqc-params';

/** The only variable part of the EVM PQC derivation path. */
export interface PQCPathParams {
    index: number;
}

const HARDENED = 0x80000000;
export const PQC_SUB_ROOT_COMPONENTS = Object.freeze([
    44, 60, 35699, 0,
] as const);
export const PQC_SUB_ROOT_PATH = `m/${PQC_SUB_ROOT_COMPONENTS.map(
    (n) => `${n}'`
).join('/')}`;

export function requireFixedPrefix(params: unknown): void {
    requirePQCParams(params);
    if ('account' in params || 'change' in params || 'indices' in params) {
        throw new TypeError(
            'PQC path prefix is fixed; account/change/indices cannot be overridden'
        );
    }
}

export function pathIndex(params: PQCPathParams): number {
    requireFixedPrefix(params);
    const index = params.index;
    if (
        typeof index !== 'number' ||
        !Number.isInteger(index) ||
        index < 0 ||
        index >= HARDENED
    ) {
        throw new RangeError(
            'index must be an integer from 0 through 2147483647'
        );
    }
    return index;
}

/** Only the canonical fixed-prefix leaf path is accepted at the wallet boundary. */
export function pathIndexFromHDPath(params: { hdPath: string }): number {
    requireFixedPrefix(params);
    if ('index' in params || 'masterSeed' in params || 'subRoot' in params) {
        throw new TypeError(
            'use mnemonic and hdPath instead of subRoot/masterSeed/index'
        );
    }
    if (typeof params.hdPath !== 'string') {
        throw new TypeError('hdPath must be a string');
    }
    const prefix = `${PQC_SUB_ROOT_PATH}/`;
    if (!params.hdPath.startsWith(prefix)) {
        throw new TypeError('hdPath must use the fixed PQC prefix');
    }
    const leaf = params.hdPath.slice(prefix.length);
    if (!/^(?:0|[1-9][0-9]*)'(?![\s\S])/.test(leaf)) {
        throw new TypeError(
            'hdPath must end with one canonical hardened index'
        );
    }
    return pathIndex({ index: Number(leaf.slice(0, -1)) });
}
