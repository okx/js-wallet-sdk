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

describe('CRYPTO-LIB-20261109-V2 regression', () => {
  test.each([true, false, 1, 2, 3])('both boolean adapters normalize underlying result %s', (result) => {
    const api = require('../src/bip32/api');
    const pub = Buffer.from(ec.g.encode(null, true));
    const node = bip32.fromPublicKey(pub, Buffer.alloc(32));
    const spy = jest.spyOn(api, 'ecdsaVerify').mockReturnValue(result);
    try {
      for (const value of [node.verify(Buffer.alloc(32), Buffer.alloc(64)),
        bip32.tinySecp256k1Interface.verify(Buffer.alloc(32), pub, Buffer.alloc(64))]) {
        expect(typeof value).toBe('boolean');
        expect(value).toBe(result === true);
      }
    } finally {
      spy.mockRestore();
    }
  });
  test('BIP32 boolean boundaries preserve underlying status codes', () => {
    const api = require('../src/bip32/api');
    const g = Buffer.from(ec.g.encode(null, true));
    const node = bip32.fromPublicKey(g, Buffer.alloc(32));
    const hash = Buffer.alloc(32);
    const signatures = [Buffer.alloc(64), Buffer.alloc(64, 255),
      Buffer.concat([Buffer.from(new BN(1).toArray('be', 32)), Buffer.from(ec.n.subn(1).toArray('be', 32))])];
    for (const signature of signatures) {
      expect([1, 3]).toContain(api.ecdsaVerify(signature, hash, g));
      expect(node.verify(hash, signature)).toBe(false);
      expect(typeof node.verify(hash, signature)).toBe('boolean');
      expect(bip32.tinySecp256k1Interface.verify(hash, g, signature)).toBe(false);
    }
    const positive = bip32.fromSeed(bytes('000102030405060708090a0b0c0d0e0f'));
    const valid = Buffer.from(positive.sign(hash));
    expect(positive.verify(hash, valid)).toBe(true);
    expect(api.ecdsaVerify(valid, hash, Buffer.alloc(33))).toBe(2);
    expect(bip32.tinySecp256k1Interface.verify(hash, Buffer.alloc(33), valid)).toBe(false);
    expect(positive.verify(Buffer.alloc(31), valid)).toBe(false);
    for (const size of [0, 63, 65]) expect(positive.verify(hash, Buffer.alloc(size))).toBe(false);
    const otherHash = Buffer.alloc(32, 1);
    expect(api.ecdsaVerify(valid, otherHash, positive.publicKey)).toBe(false);
    expect(positive.verify(otherHash, valid)).toBe(false);
  });

  test('Ed25519 RFC8032 across direct, KeyPair, object and signUtil entrances', () => {
    expect(signUtil.ed25519.verify(empty, edSig, edPub)).toBe(true);
    expect(ed.verify([], edSig.toString('hex'), edPub.toString('hex'))).toBe(true);
    expect(ed.keyFromPublic(Array.from(edPub)).verify([], Array.from(edSig))).toBe(true);
    expect(ed.verify([], ed.makeSignature(Array.from(edSig)), Array.from(edPub))).toBe(true);
    expect(signUtil.ed25519.verify(Buffer.from([1]), edSig, edPub)).toBe(false);
  });

  test('Ed25519 S range and malformed encodings fail closed', () => {
    const S = new BN(edSig.subarray(32), 'le');
    for (const scalar of [ed.curve.n, S.add(ed.curve.n)]) {
      const sig = Buffer.concat([edSig.subarray(0, 32), Buffer.from(scalar.toArray('le', 32))]);
      expect(signUtil.ed25519.verify(empty, sig, edPub)).toBe(false);
      expect(ed.verify([], Array.from(sig), Array.from(edPub))).toBe(false);
      expect(ed.keyFromPublic(Array.from(edPub)).verify([], Array.from(sig))).toBe(false);
      expect(ed.verify([], { R: Array.from(sig.subarray(0, 32)), S: scalar }, Array.from(edPub))).toBe(false);
    }
    for (const length of [0, 63, 65]) {
      expect(signUtil.ed25519.verify(empty, Buffer.alloc(length), edPub)).toBe(false);
    }
    for (const length of [0, 31, 33]) {
      expect(signUtil.ed25519.verify(empty, edSig, Buffer.alloc(length))).toBe(false);
    }
    expect(ed.verify([], [256, ...Array(63).fill(0)], Array.from(edPub))).toBe(false);
    expect(ed.verify([], null, null)).toBe(false);
    expect(ed.verify([], { R: Array(32).fill(0), S: new BN(-1) }, Array.from(edPub))).toBe(false);
  });

  test('legacy identity behavior remains explicit pending chain policy evidence', () => {
    const identity = Buffer.alloc(32); identity[0] = 1;
    const signature = Buffer.concat([identity, Buffer.alloc(32)]);
    expect(signUtil.ed25519.verify(Buffer.from('public input'), signature, identity)).toBe(true);
    // This is compatibility evidence, not proof of ownership or strict/ZIP215 acceptance.
    expect(ed.verify([], Array.from(signature), Array.from(identity))).toBe(true);
  });

  test('P256 SEC1 generator, hybrid parity and Node native cross-validation', () => {
    const p = new elliptic.ec('p256');
    const uncompressed = bytes('046b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c2964fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5');
    const compressed = bytes('036b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296');
    expect(Buffer.from(p.g.encode(null, false))).toEqual(uncompressed);
    expect(signUtil.p256.publicKeyVerify(uncompressed)).toBe(true);
    expect(signUtil.p256.publicKeyVerify(compressed)).toBe(true);
    expect(signUtil.p256.loadCompressedPublicKey(4, compressed.subarray(1))).toBeNull();
    expect(signUtil.p256.loadCompressedPublicKey(3, Buffer.alloc(31))).toBeNull();
    expect(signUtil.p256.loadUncompressedPublicKey(2, uncompressed.subarray(1, 33), uncompressed.subarray(33))).toBeNull();
    expect(signUtil.p256.publicKeyConvert(compressed, false)).toEqual(uncompressed);
    expect(signUtil.p256.publicKeyConvert(uncompressed, true)).toEqual(compressed);
    expect(Buffer.from(ECDH.convertKey(compressed, 'prime256v1', undefined, undefined, 'uncompressed'))).toEqual(uncompressed);
    const hybrid = Buffer.from(uncompressed); hybrid[0] = 7;
    expect(signUtil.p256.publicKeyVerify(hybrid)).toBe(true);
    hybrid[0] = 6;
    expect(signUtil.p256.publicKeyVerify(hybrid)).toBe(false);
    const invalid = Buffer.alloc(33); invalid[0] = 2; invalid[32] = 1;
    expect(signUtil.p256.publicKeyVerify(invalid)).toBe(false);
    expect(() => ECDH.convertKey(invalid, 'prime256v1')).toThrow();
    const overflow = Buffer.concat([Buffer.from([2]), Buffer.from(p.curve.p.toArray('be', 32))]);
    expect(signUtil.p256.publicKeyVerify(overflow)).toBe(false);
    const yOverflow = Buffer.concat([uncompressed.subarray(0, 33), Buffer.from(p.curve.p.toArray('be', 32))]);
    expect(signUtil.p256.publicKeyVerify(yOverflow)).toBe(false);
    for (const length of [0, 32, 34, 64, 66]) expect(signUtil.p256.publicKeyVerify(Buffer.alloc(length))).toBe(false);
  });

  test.each([
    '3006020180020101', '3006020101020180', '30050200020101',
    '300702020001020101', '308106020101020101', '30820006020101020101',
    '309006020101020101', '300602010102010100', '3006020201020101',
    '3006020101020201', '3080', '30',
  ])('strict DER rejects %s at parse boundary', (hex) => {
    expect(() => new Signature(ec.curve, bytes(hex))).toThrow();
  });

  test('DER valid padding, zero scalar parsing and compact widths are distinct', () => {
    const positive = new Signature(ec.curve, bytes('300702020080020101'));
    expect(positive.r.toString(16)).toBe('80');
    expect(positive.toBytes()).toHaveLength(64);
    const zero = new Signature(ec.curve, bytes('3006020100020101'));
    expect(ec.verify(Buffer.alloc(32), zero, ec.g)).toBe(false);
    for (const curve of [signUtil.secp256k1, signUtil.p256]) {
      for (const length of [63, 65]) expect(curve.recover(Buffer.alloc(length), 0, Buffer.alloc(32), false)).toBeNull();
    }
    expect(signUtil.secp256k1.verifyWithNoRecovery(Buffer.alloc(32), Buffer.alloc(64), Buffer.alloc(33))).toBe(false);
  });

  test('BIP39 public vector, NFKD passphrase and V2 interface remain compatible', async () => {
    const mnemonic = 'abandon '.repeat(11) + 'about';
    expect(bip39.entropyToMnemonic(Buffer.alloc(16))).toBe(mnemonic);
    expect(bip39.mnemonicToSeedSync(mnemonic, 'TREZOR').toString('hex')).toBe('c55257c360c07c72029aebc1b53c05ed0362ada38ead3e3e9efa3708e53495531f09a6987599d18264c1e1c92f2cf141630c7a3c4ab7c81b2f001698e7463b04');
    expect(await bip39.mnemonicToSeedV2(mnemonic, 'TREZOR')).toEqual(bip39.mnemonicToSeedSync(mnemonic, 'TREZOR'));
    expect(bip39.mnemonicToSeedSync(mnemonic, '\u00e9')).toEqual(bip39.mnemonicToSeedSync(mnemonic, 'e\u0301'));
    expect(bip39.validateMnemonic(' ' + mnemonic)).toBe(false);
    expect(bip39.validateMnemonic(mnemonic.replace(' ', '  '))).toBe(false);
  });
});
