import { spawnSync } from 'child_process';
import { elliptic } from '../src';
const BN = require('bn.js');
const Signature = require('../src/elliptic/ec/signature');
const ec = new elliptic.ec('secp256k1');

describe('DER zero scalar serialization', () => {
  test.each(['3006020101020100', '3006020100020100'])
  ('parsed %s re-encodes within a bounded child process', (hex) => {
    // A broken encoder must never block the Jest process itself.
    const script = `
      const Signature = require(${JSON.stringify(require.resolve('../src/elliptic/ec/signature'))});
      const EC = require(${JSON.stringify(require.resolve('../src/elliptic/ec'))});
      const ec = new EC('secp256k1');
      const signature = new Signature(ec.curve, Buffer.from(process.argv[1], 'hex'));
      process.stdout.write(signature.toDER('hex'));
    `;
    const result = spawnSync(process.execPath, ['-e', script, hex], { timeout: 3000, encoding: 'utf8' });
    expect(result.error).toBeUndefined();
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(hex);
    expect(ec.verify(Buffer.alloc(32), Buffer.from(hex, 'hex'), ec.g)).toBe(false);
  });

  test.each(['3006020101020101', '300802020080020200ff', '3006020100020101'])
  ('normal DER and necessary sign padding roundtrip %s', (hex) => {
    const signature = new Signature(ec.curve, Buffer.from(hex, 'hex'));
    expect(signature.toDER('hex')).toBe(hex);
    expect(signature.toBytes()).toHaveLength(64);
  });

  test('object zero scalars retain a single DER zero byte', () => {
    const signature = new Signature(ec.curve, { r: new BN(0), s: new BN(0) });
    expect(signature.toDER('hex')).toBe('3006020100020100');
    expect(signature.toBytes()).toEqual(Array(64).fill(0));
    expect(ec.verify(Buffer.alloc(32), signature, ec.g)).toBe(false);
  });
});
