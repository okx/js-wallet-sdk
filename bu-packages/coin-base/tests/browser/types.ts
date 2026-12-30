import type { CryptoKey as SDKCryptoKey } from '../../src/mldsa';

// Native keys created outside the SDK must be accepted by its browser API.
export function acceptDOMCryptoKey(key: CryptoKey): SDKCryptoKey {
    return key;
}
