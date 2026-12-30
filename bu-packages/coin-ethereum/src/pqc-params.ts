import { mldsa } from '@okxweb3/coin-base';

/** EVM PQC has one fixed parameter set; callers do not negotiate algorithms. */
export const PQC_ALGORITHM = 'ML-DSA-65';
export const PQC_PUBLIC_KEY_SIZE =
    mldsa.PARAMETERS[PQC_ALGORITHM].publicKeySize;
export const PQC_SIGNATURE_SIZE = mldsa.PARAMETERS[PQC_ALGORITHM].signatureSize;
export const PQC_SEED_SIZE = 32;
export const PQC_EXPANDED_PRIVATE_KEY_SIZE = 4032;
export const PQC_XKO_ALGORITHM_ID = 65;

export function requirePQCParams(params: unknown): asserts params is object {
    if (!params || typeof params !== 'object' || Array.isArray(params)) {
        throw new TypeError('params must be an object');
    }
    if ('algorithm' in params) {
        throw new TypeError(
            'algorithm is fixed to ML-DSA-65; do not supply algorithm'
        );
    }
}
