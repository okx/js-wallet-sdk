/**
 * Constant-time byte comparison.
 *
 * Returns true iff the two byte arrays are equal. Unlike Buffer.equals() or a hand-rolled
 * short-circuiting loop, the running time does not leak how many leading bytes matched: every
 * byte pair is XOR-accumulated and only the final result is compared. Use it on every
 * comparison in a verification path, even when the compared values are public, to avoid
 * accidental timing side channels if those paths are later reused for secret-dependent data.
 *
 * Deliberately does not use node's crypto.timingSafeEqual: that pulls in a node builtin
 * (unavailable in browser/react-native bundles, where crypto-browserify does not implement it)
 * and throws on a length mismatch instead of returning false.
 *
 * The length check itself is not constant-time, which is fine: byte length is not secret.
 */
export function byteEqual(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) {
        return false;
    }
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
        diff |= a[i] ^ b[i];
    }
    return diff === 0;
}
