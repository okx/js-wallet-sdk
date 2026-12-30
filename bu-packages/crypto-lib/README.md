# @okxweb3/crypto-lib

`@okxweb3/crypto-lib` version 2.0.7 provides mnemonic/seed conversion, secp256k1
hierarchical derivation and signature primitives. See [package.json](package.json)
for identity, dependencies and entry files. It does not implement coin wallets,
address formats or transaction submission.

## Installation and imports

This is a source workspace package in a private root repository. No public
registry installation recipe is verified here. The old `@okxweb3/crypto-lib`
namespace is not established as interchangeable with this package.

With dependencies already provisioned, build from the repository root using
`npm run build --workspace=@okxweb3/crypto-lib`. npm workspace resolution must make
`@okxweb3/crypto-lib` available to the calling application, and build must produce
`dist/index.js` and `dist/index.d.ts`. No installation or build was performed
for this documentation revision. Do not import the private root container as
the library.

Each example below is an independent CommonJS JavaScript program for Node.
Save it as a `.cjs` file in an application that resolves the built package and
run `node <file>.cjs`. For TypeScript, equivalent named imports use
`'@okxweb3/crypto-lib'`. The public namespaces are `bip32`, `bip39`, `elliptic`,
`signUtil`, `ed25519` and `secp256k1` ([entry](src/index.ts)). `base` is not
exported; internal deep paths are not stable consumer imports documented here.

Neither manifest declares an `engines` requirement. Examples use `node:buffer`
and `node:crypto`; browser, React Native and bundler compatibility is unverified.

## Minimal examples by task

Provide disposable local test inputs through the named environment variables.
Do not put their values in source files, command history or logs. The examples
print only a byte count or verification result. They perform local cryptography,
not a chain-specific signing protocol.

### Validate a mnemonic and derive a public key

Provide `SDK_MNEMONIC` as a valid mnemonic in the current default English
wordlist. Optional `SDK_BIP39_PASSPHRASE` defaults to the empty BIP39 passphrase.
The path is illustrative; it does not imply a coin wallet is included.
The public key is a 33-byte compressed secp256k1 key.

```javascript
const { bip32, bip39 } = require('@okxweb3/crypto-lib');

async function main() {
  const mnemonic = process.env.SDK_MNEMONIC;
  if (!mnemonic || !bip39.validateMnemonic(mnemonic)) {
    throw new Error('SDK_MNEMONIC must be valid for the default wordlist');
  }
  const seed = await bip39.mnemonicToSeed(
    mnemonic, process.env.SDK_BIP39_PASSPHRASE
  );
  try {
    const child = bip32.fromSeed(seed).derivePath("m/0'/0");
    console.log('Compressed public key bytes:', child.publicKey.length);
  } finally {
    seed.fill(0);
  }
}

main().catch(() => {
  console.error('Derivation failed; check inputs and package setup');
  process.exitCode = 1;
});
```

`mnemonicToSeed` returns a Promise of a 64-byte Buffer and does not validate the
mnemonic itself. This example validates first. The implementation uses
PBKDF2-HMAC-SHA512, 2048 iterations and NFKD normalization. A promise does not
mean computation is offloaded to a worker. Clearing the seed Buffer does not
clear all copies, mnemonic strings or derived keys.

### Sign and verify a secp256k1 digest

Provide `SDK_SECP256K1_PRIVATE_KEY_HEX` as exactly 64 unprefixed hexadecimal
characters (32 bytes, integer in `[1, n)` for secp256k1). The example hashes
UTF-8 bytes once with SHA-256, then signs that 32-byte digest synchronously.

```javascript
const { Buffer } = require('node:buffer');
const { createHash } = require('node:crypto');
const { signUtil } = require('@okxweb3/crypto-lib');

try {
  const hex = process.env.SDK_SECP256K1_PRIVATE_KEY_HEX;
  if (!hex || !/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error('Expected a 32-byte private key in unprefixed hex');
  }
  const privateKey = Buffer.from(hex, 'hex');
  try {
    if (!signUtil.secp256k1.privateKeyVerify(privateKey)) {
      throw new Error('Private key outside secp256k1 range');
    }
    const digest = createHash('sha256')
      .update(Buffer.from('Local signature example', 'utf8')).digest();
    const publicKey = signUtil.secp256k1.publicKeyCreate(privateKey, true);
    const result = signUtil.secp256k1.sign(digest, privateKey);
    const signature = Buffer.from(result.signature);
    const valid = signUtil.secp256k1.verifyWithNoRecovery(
      digest, signature, publicKey
    );
    if (valid !== true) throw new Error('Signature verification failed');
    console.log('secp256k1 signature verified:', valid);
  } finally {
    privateKey.fill(0);
  }
} catch {
  console.error('secp256k1 example failed; check inputs and package setup');
  process.exitCode = 1;
}
```

The signature is compact 64-byte big-endian `r || s`; `recovery` is separate,
not Ethereum `v` or a prefixed wire signature. Signing is canonical (low-S) by
default and adds no protocol-specific prefix. To verify with recovery use
`signUtil.secp256k1.verify(digest, signature, result.recovery, publicKey)`
with the same digest and byte inputs.

### Sign and verify Ed25519 message bytes

Provide `SDK_ED25519_SEED_HEX` as exactly 64 unprefixed hexadecimal characters,
a 32-byte Ed25519 seed. It is not a secp256k1 scalar or a 64-byte expanded
scalar. This example signs raw UTF-8 bytes, without an external prehash.

```javascript
const { Buffer } = require('node:buffer');
const { signUtil } = require('@okxweb3/crypto-lib');

try {
  const hex = process.env.SDK_ED25519_SEED_HEX;
  if (!hex || !/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error('Expected a 32-byte Ed25519 seed in unprefixed hex');
  }
  const seed = Buffer.from(hex, 'hex');
  try {
    const message = Buffer.from('Local Ed25519 example', 'utf8');
    const publicKey = signUtil.ed25519.publicKeyCreate(seed);
    const signature = signUtil.ed25519.sign(message, seed);
    const valid = signUtil.ed25519.verify(message, signature, publicKey);
    if (valid !== true) throw new Error('Signature verification failed');
    console.log('Ed25519 signature verified:', valid);
  } finally {
    seed.fill(0);
  }
} catch {
  console.error('Ed25519 example failed; check inputs and package setup');
  process.exitCode = 1;
}
```

The public key is 32 bytes and signature a 64-byte Uint8Array. Wrapper calls
are synchronous. Do not use `signUtil.ed25519.privateKeyVerify` as a general
seed validator: it checks a nonzero integer against the curve order rather
than validating arbitrary 32-byte seeds.

## Public API index

These formats apply to project wrappers, not universally to all namespaces.
Validate input lengths and encoding before calling.

| API | Task, input and result | Source |
| --- | --- | --- |
| `bip39.validateMnemonic(mnemonic, wordlist?)` | Sync string validation; returns boolean and catches entropy/checksum errors | [BIP39](src/bip39/index.ts) |
| `bip39.generateMnemonic(strength?, rng?, wordlist?)` | Sync; default 128 bits, 128–256 in steps of 32 through entropy validation; returns a secret string | [BIP39](src/bip39/index.ts) |
| `bip39.entropyToMnemonic / mnemonicToEntropy` | Sync; entropy Buffer or hex, 16–32 bytes in steps of 4; reverse returns hex; invalid entropy/words/checksum throw | [BIP39](src/bip39/index.ts) |
| `bip39.mnemonicToSeed / mnemonicToSeedSync` | Mnemonic and optional passphrase; Promise of 64-byte Buffer / synchronous Buffer; no mnemonic validation | [BIP39](src/bip39/index.ts) |
| `bip39.mnemonicToSeedV2` | Async MetaMask key-tree adapter using space-separated default-wordlist indices; do not assume identical normalization or validation | [BIP39](src/bip39/index.ts) |
| `bip39.wordlists / setDefaultWordlist / getDefaultWordlist` | Wordlists and global default selection; invalid language throws; selection affects later calls | [Wordlists](src/bip39/_wordlists.ts) |
| `bip32.fromSeed(seed, network?)` | Sync Buffer of 16–64 bytes; BIP32Interface with 33-byte public key and 32-byte chain code; invalid inputs throw | [BIP32](src/bip32/bip32.ts) |
| `bip32.fromPrivateKey / fromPublicKey` | Sync 32-byte scalar / 33-byte compressed key plus 32-byte chain code; returns node; rejects invalid input | [BIP32](src/bip32/bip32.ts) |
| `bip32.fromBase58`, node `toBase58 / neutered / derivePath` | Extended keys and derivation; private key absent on neutered nodes; hardened children require private key; invalid paths/network versions throw | [BIP32](src/bip32/bip32.ts) |
| `bip32.fromSeedV2(seed, hdPath)` | Sync Buffer and path; returns derived @scure/bip32 HDKey, not local BIP32Interface | [V2 adapter](src/bip32/bip32_v2.ts) |
| `signUtil.secp256k1.privateKeyVerify / publicKeyCreate` | Scalar range check without length enforcement / key plus explicit compression flag; public key Buffer is 33 or 65 bytes; creation is not validation | [Wrapper](src/signutil/secp256k1.ts) |
| `signUtil.secp256k1.sign` | Sync digest Buffer, key Buffer/Uint8Array, canonical default true; compact signature and recovery returned separately | [Wrapper](src/signutil/secp256k1.ts), [serialization](src/elliptic/ec/signature.js) |
| `signUtil.secp256k1.verifyWithNoRecovery / verify / recover` | Digest, compact signature and key; verify also takes recovery before key; recover takes signature, recovery, digest, compression, returns Buffer or null | [Wrapper](src/signutil/secp256k1.ts) |
| `signUtil.ed25519.publicKeyCreate / sign / verify` | Sync; 32-byte seed; sign also accepts 64 bytes and uses first 32; publicKeyCreate checks public half of 64-byte seed-plus-key; verify takes message, signature, key | [Ed25519](src/signutil/ed25519.ts) |
| `signUtil.ed25519.fromSeed / fromSecret` | Sync; fromSeed with 32 bytes returns publicKey and 64-byte seed-plus-key secretKey; fromSecret returns a 32-byte secretKey from first half, not full input | [Ed25519](src/signutil/ed25519.ts) |
| `signUtil.ed25519.ed25519_getDerivedPrivateKey` | Async mnemonic, hardened path, concatPub flag and hex/base58 encoding; secret string; uses mnemonicToSeedV2; invalid path rejects | [Derivation](src/signutil/ed25519.ts) |

### Other public namespaces

- Top-level `secp256k1` and `ed25519` re-export @noble/secp256k1 1.7.1 and
  @noble/ed25519 1.7.3. They are not aliases for `signUtil` wrappers. Formats,
  options, argument order and sync/async calls follow those dependency versions;
  do not substitute them into the examples.
- [elliptic](src/elliptic/index.ts) exposes bundled `ec`, `eddsa`, `curve`,
  `curves` and `utils` as lower-level interfaces.
- [signUtil.p256](src/signutil/p256.ts) is P-256 ECDSA. Its sign returns compact
  `r || s` and recovery; verify recovers an **uncompressed** key and compares
  directly to supplied bytes. Do not copy secp256k1's compressed-key example.
- [signUtil.schnorr](src/signutil/schnorr/index.ts) exports separate secp256k1
  and Stark modules, hex utilities and SignatureType. Consult
  [secp256k1](src/signutil/schnorr/secp256k1.ts),
  [Stark](src/signutil/schnorr/stark.ts) and [tests](tests/schnorr.test.ts)
  for their respective contracts; these curve modules are not interchangeable.

## Limits and troubleshooting

- SignatureWithRecovery declares signature as Uint8Array, but local
  [toBytes()](src/elliptic/ec/signature.js) returns an ordinary number array.
  Use `Buffer.from(result.signature)` before passing to byte-array interfaces.
  This README does not change the type/runtime mismatch.
- BIP32 node verify is typed boolean but delegates to
  [ecdsaVerify](src/bip32/api.ts), which can return numeric failures: 1 for
  out-of-range signature values, 2 for invalid public key, 3 for high-S or zero
  values. Check `=== true`, not truthiness. The tinySecp256k1 adapter inherits
  that behavior; its invalid-point check can also return null.
- secp256k1 recover returns null for several invalid signatures/recovery
  failures; verifyWithNoRecovery throws for invalid public keys. Other malformed
  inputs can throw through libraries. Ed25519 publicKeyVerify delegates point
  decoding and is not a guaranteed no-throw validator. No uniform false-only
  failure behavior is promised.
- BIP32 defaults to Bitcoin network serialization. Ed25519's derivation helper
  only accepts hardened paths such as `m/0'/1'`; it is not secp256k1 BIP32.
  Validate mnemonic, wordlist and path first. V2 seed conversion compatibility
  needs separate verification; no performance claim is made here.
- A private node's toBase58 and toWIF export secrets. Do not log them, mnemonic,
  seed or key objects. Buffer clearing cannot guarantee complete secret erasure.
  Callers own protocol choice, key storage and log hygiene.
- For import failures check exact package name, workspace resolution and dist
  entry before trying internal deep imports.

## Development and verification

With existing dependencies available, run from the repository root:

```sh
npm run build --workspace=@okxweb3/crypto-lib
npm run test --workspace=@okxweb3/crypto-lib -- --runInBand
```

The package also defines build:main, clean, test:watch, test:coverage,
test:coverage:watch, test:ci and test:debug; see [scripts](package.json).
Build/clean write or remove artifacts; coverage scripts write reports.
prepublishOnly is a publishing hook, not a development check.

Existing evidence includes [BIP32](tests/bip32.test.ts),
[crypto](tests/crypto.test.ts), [signature](tests/signutil.test.ts) and
[Schnorr](tests/schnorr.test.ts) tests. Some use internal imports and some
crypto tests log sensitive test material; they are not consumer import/logging
examples.

All three examples passed Node syntax checks and were statically checked
against exports, signatures, input/output and async behavior for this revision.
Dependencies were absent: examples were not executed against the SDK, and
build/Jest tests were not run. No production or cross-runtime guarantee follows.

## License and feedback

The [package LICENSE](LICENSE) contains MIT text, while [package.json](package.json)
declares `MIT OR MPL 2.0`. Maintainer clarification is needed. See the
[root declarations](../../README.md#license-declarations) and
[contribution/security channels](../../README.md#upstream-contribution-and-security).
