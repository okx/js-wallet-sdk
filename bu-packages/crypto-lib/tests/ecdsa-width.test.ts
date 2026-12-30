import { bip32, bip39, elliptic, signUtil } from '../src';
import { createHash, createPublicKey, ECDH, verify as nodeVerify } from 'crypto';
const BN = require('bn.js');
const Signature = require('../src/elliptic/ec/signature');
const bytes = (hex: string) => Buffer.from(hex, 'hex');
const ec = new elliptic.ec('secp256k1');
const ed = new elliptic.eddsa('ed25519');
// RFC8032 section 7.1 TEST 1: public inputs only.
const edPub = bytes('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a');
const edSig = bytes('e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b');
const empty = Buffer.alloc(0);

describe('ECDSA width and migration regression', () => {
  test.each(['secp256k1', 'p256'])('%s independent signatures cover default and long encoded digests', (curve) => {
    const c = new elliptic.ec(curve);
    const reference = curve === 'p256' ? require('@noble/curves/nist').p256 :
      require('@noble/curves/secp256k1').secp256k1;
    const scalar = Buffer.alloc(32); scalar[31] = 1;
    const digests = [createHash('sha256').update('sample').digest(), Buffer.alloc(32, 0),
      Buffer.concat([Buffer.from([0]), Buffer.alloc(32, 255)]),
      Buffer.concat([Buffer.from([0]), Buffer.alloc(63, 255)])];
    for (const digest of digests) {
      const expected = reference.sign(digest, scalar, { lowS: false, prehash: false });
      for (const input of [digest, digest.toString('hex')]) {
        const actual = c.sign(input, '1');
        expect(actual.r.toString(16)).toBe(expected.r.toString(16));
        expect(actual.s.toString(16)).toBe(expected.s.toString(16));
        expect(c.verify(input, actual, c.g)).toBe(true);
        expect(c.recoverPubKey(input, actual, actual.recoveryParam).eq(c.g)).toBe(true);
      }
    }
    // A BN/number supplies a value, without external encoded width.
    const wide = Buffer.concat([Buffer.from([0]), Buffer.alloc(32, 255)]);
    expect(c._truncateToN(new BN(wide), true).eq(new BN(wide))).toBe(true);
    expect(c._truncateToN(1, true).eqn(1)).toBe(true);
    expect(() => c.sign(new BN(-1), '1')).toThrow();
    expect(() => c.sign([256], '1')).toThrow();
    const digest = digests[0];
    const forbiddenNonce = jest.fn(() => new BN(2));
    expect(c.sign(digest, '1', { k: forbiddenNonce }).toDER('hex')).toBe(c.sign(digest, '1').toDER('hex'));
    expect(forbiddenNonce).not.toHaveBeenCalled();
    expect(c.sign(digest, '1', { pers: '7265747279', persEnc: 'hex' }).toDER('hex'))
      .toBe(c.sign(digest, '1', { pers: 'retry', persEnc: 'utf8' }).toDER('hex'));
  });

  test.each<{ tcId: number; msg: string; privateKey: string; sig: string }>(require('./fixtures/p521-rfc6979-upstream.json').tests)
  ('P521 upstream SpecialK public fault vector $tcId has fixed expected DER', (vector) => {
    const c = new elliptic.ec('p521');
    const digest = createHash('sha512').update(bytes(vector.msg)).digest();
    const actual = c.sign(digest, vector.privateKey);
    expect(actual.toDER('hex')).toBe(vector.sig);
    expect(c.verify(digest, vector.sig, c.keyFromPrivate(vector.privateKey))).toBe(true);
  });
  test.each(['secp256k1', 'p256', 'p521'])('%s encoded digest width and recovery agree', (curve) => {
    const c = new elliptic.ec(curve);
    const width = c.n.byteLength();
    const message = Buffer.alloc(width + 1, 255); message[0] = 0;
    const shift = message.length * 8 - c.n.bitLength();
    const expected = new BN(message).ushrn(shift);
    expect(c._truncateToN(message, true).eq(expected)).toBe(true);
    expect(c._truncateToN(message.toString('hex'), true).eq(expected)).toBe(true);
    // Dedicated non-production test scalar. Never used for historical signature migration.
    const key = c.keyFromPrivate('1');
    const signature = c.sign(message, key);
    expect(c.verify(message, signature, key)).toBe(true);
    expect(c.verify(message.toString('hex'), signature.toDER('hex'), key)).toBe(true);
    expect(c.recoverPubKey(message, signature, signature.recoveryParam).eq(key.getPublic())).toBe(true);
    expect(c.recoverPubKey(message.toString('hex'), signature, signature.recoveryParam).eq(key.getPublic())).toBe(true);
  });

  test('P521 fixed-width candidate and independently maintained RFC6979 implementation', () => {
    const c = new elliptic.ec('p521');
    const candidate = Buffer.alloc(66, 255); candidate[0] = 0;
    expect(c._truncateToN(candidate, true).eq(new BN(candidate).ushrn(7))).toBe(true);
    const { p521 } = require('@noble/curves/nist');
    const digest = createHash('sha512').update('sample').digest();
    const scalar = Buffer.alloc(66); scalar[65] = 1;
    const reference = p521.sign(digest, scalar, { lowS: false, prehash: false });
    const actual = c.sign(digest, '1');
    expect(actual.r.toString(16)).toBe(reference.r.toString(16));
    expect(actual.s.toString(16)).toBe(reference.s.toString(16));
  });

  test('P256 signatures verify with Node and pers changes deterministic nonce', () => {
    const c = new elliptic.ec('p256');
    const message = Buffer.from('dedicated public test message');
    const digest = createHash('sha256').update(message).digest();
    const key = c.keyFromPrivate('1');
    const pub = Buffer.from(key.getPublic().encode(null, false));
    const spki = Buffer.concat([bytes('3059301306072a8648ce3d020106082a8648ce3d030107034200'), pub]);
    const signature = c.sign(digest, key);
    expect(nodeVerify('sha256', message, createPublicKey({ key: spki, format: 'der', type: 'spki' }), Buffer.from(signature.toDER()))).toBe(true);
    const eos = new elliptic.ec('secp256k1');
    const first = eos.sign(digest, '1', { canonical: true, pers: 'retry-0' });
    const second = eos.sign(digest, '1', { canonical: true, pers: 'retry-1' });
    expect(first.toDER('hex')).not.toBe(second.toDER('hex'));
    for (const sig of [first, second]) {
      expect(sig.s.cmp(eos.nh)).toBeLessThanOrEqual(0);
      expect(eos.verify(digest, sig, eos.keyFromPrivate('1'))).toBe(true);
      expect(eos.recoverPubKey(digest, sig, sig.recoveryParam).eq(eos.g)).toBe(true);
    }
  });

});
