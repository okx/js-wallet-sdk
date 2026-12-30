import { elliptic } from '../src';

const BN = require('bn.js');

describe('ECDSA BN numerical width regression', () => {
  test.each(['secp256k1', 'p256', 'p521'])('%s preserves BN width across sign, verify and recover', (curve) => {
    const ec = new elliptic.ec(curve);
    const reference = curve === 'secp256k1'
      ? require('@noble/curves/secp256k1').secp256k1
      : require('@noble/curves/nist')[curve];
    const width = ec.n.byteLength();
    // Dedicated public test scalar, matching the existing ECDSA width tests.
    const scalar = Buffer.alloc(width); scalar[width - 1] = 1;

    for (const length of [width - 1, width, width + 1, width * 2]) {
      // No encoded leading zero: a BN retains numerical, not external, width.
      const digest = Buffer.alloc(length, 255);
      const value = new BN(digest);
      const expected = value.ushrn(Math.max(0, value.byteLength() * 8 - ec.n.bitLength()));
      const reduced = expected.cmp(ec.n) >= 0 ? expected.sub(ec.n) : expected;
      expect(ec._truncateToN(value, true).eq(expected)).toBe(true);
      expect(ec._truncateToN(value).eq(reduced)).toBe(true);
      expect(ec._truncateToN(value, true).eq(ec._truncateToN(digest, true))).toBe(true);

      const independent = reference.sign(digest, scalar, { lowS: false, prehash: false });
      const signature = ec.sign(value, '1');
      expect(signature.r.eq(new BN(independent.r.toString(16), 16))).toBe(true);
      expect(signature.s.eq(new BN(independent.s.toString(16), 16))).toBe(true);
      expect(ec.verify(value, {
        r: independent.r.toString(16), s: independent.s.toString(16),
      }, ec.g)).toBe(true);
      expect(ec.verify(digest, signature, ec.g)).toBe(true);
      expect(ec.recoverPubKey(value, signature, signature.recoveryParam).eq(ec.g)).toBe(true);
      expect(value.eq(new BN(digest))).toBe(true);
    }
  });
});
