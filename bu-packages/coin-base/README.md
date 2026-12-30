# @okxweb3/coin-base

Shared wallet interfaces and infrastructure for this monorepo. This package does not implement a wallet for every chain.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

The manifest names `@okxweb3/coin-base` version `2.0.8`, with `dist/index.js` and `dist/index.d.ts` entries. Its direct `@okxweb3/*` dependency is external `@okxweb3/crypto-lib`; that dependency has no source package in this checkout.

The entry re-exports `common`, `currency`, `error`, `wallet`, `wallet-identity` and `basic`, plus namespaces `base`, `abi`, `math` and numeric/serialization utilities such as `BN`, `BigNumber`, `Long` and protobuf. Deep implementation paths are not a substitute for the public entry.

## Inheritance boundary

[BaseWallet](src/wallet.ts) is abstract. `getNewAddress`, `validAddress` and `signTransaction` must be implemented by subclasses. Default secp256k1 key generation/derivation is not suitable for every chain's key format; Ed25519 and special-format wallets override it.

| Interface group | Default behavior / subclass responsibility |
| --- | --- |
| `getDerivedPrivateKey({ mnemonic, hdPath })` | BIP39/BIP32 V2, returns `0x` hex; `getDerivedPrivateKeyOld` is historical |
| `getDerivedPath`, `validPrivateKey`, message signing/verification/recovery | Default rejection with `NotImplementedError`; inspect overrides |
| MPC transaction/message methods | Default rejection; signature material and assembly are chain specific |
| Hardware methods | `getHardWareRawTransaction`, `getHardWareSignedTransaction`, `getHardWareMessageHash` default to rejection; capitalization matters |
| Hash, raw transaction, signed validation, fee estimation | Default rejection; presence in this class is not a capability guarantee |
| `signCommonMsg` | Platform common-message hashing and signing; not interchangeable with each chain's native message or transaction signing |

`signCommonMsg` defaults to secp256k1 and has explicit other algorithm branches; it may derive a public key via the subclass. Callers and subclasses must choose the correct key encoding and sign type. `SimpleWallet` is a test helper, not a production chain wallet.

## Minimal use

A TypeScript consuming-project example using a public numeric export (no key generation or signing). It requires the intended package to be resolvable in the prepared environment:

```typescript
import { BigNumber } from '@okxweb3/coin-base';

const wei = new BigNumber('1000000000000000000');
const text = wei.toFixed(0);
```

Use decimal integer strings for large amounts. The base package does not assign one currency unit to every chain. `NewAddressParams`, `SignTxParams`, `ValidAddressParams`, MPC and hardware types in [common.ts](src/common.ts) define shared envelopes; `data` must still match the chain implementation. Returned validation objects can echo a private key: do not log them wholesale. Rejections may be exported string constants rather than `Error` objects; handle both.

## Source and validation navigation

[Types and envelopes](src/common.ts) · [Currency mapping](src/currency.ts) · [Errors](src/error.ts) · [Wallet contracts](src/wallet.ts) · [Tests](tests) · [Internal context](../../CLAUDE.md)

From this package directory, existing `npm run build` runs the TypeScript build and `npm test` runs Jest. Installed dependencies and resolvable external crypto-lib are prerequisites; dependent packages need this package's `dist/` output. These commands and the example have only been statically checked in this documentation round, not executed.

## License

See [manifest](package.json) and [repository LICENSE](../../LICENSE). Do not infer downstream package licensing from this shared package.

## ML-DSA-44 and ML-DSA-65

The public `mldsa` namespace provides pure FIPS 204 key generation, randomized
signing, verification, raw public-key export, and deterministic derivation.
The same public API automatically selects the native backend: Node uses
`crypto.webcrypto.subtle`, while browsers and extension Workers use
`globalThis.crypto.subtle`. Node execution requires 24.8+; browser execution
requires native ML-DSA, `raw-seed`/`raw-public`, `getPublicKey()` and non-empty
context support (Chrome 155+ is the target). Importing the package does not
initialize ML-DSA. A browser-only build does not need Node 24.8 merely to
compile these APIs; its build tools still impose their own Node requirements.

```typescript
import { mldsa } from '@okxweb3/coin-base';

const keys = await mldsa.generateKey('ML-DSA-65');
const message = Buffer.from('hello');
const context = Buffer.from('application/v1');
const signature = await mldsa.sign('ML-DSA-65', keys.privateKey, message, context);
const publicKey = await mldsa.exportPublicKey(keys.publicKey);
const valid = await mldsa.verify('ML-DSA-65', publicKey, message, context, signature);
```

Private keys are non-extractable native CryptoKeys. Contexts have at most 255
bytes. Public keys use raw FIPS 204 encoding (1312 bytes for ML-DSA-44, 1952 for
ML-DSA-65); signatures have 2420 or 3309 bytes respectively. Key generation, signing,
and verification require the algorithm as the first argument. Signing rejects an
algorithm that does not match the private key; verification never guesses it from
the key size.

`mldsa.deriveKey(algorithm, masterSeed, indices)` follows the proposed
[SLIP-0010 PR #1968](https://github.com/tectonic-labs/slips/blob/62fb9f40b1cccc7bd905ce1a5afeb0e731448206/slip-0010.md), pinned to the linked draft revision. It is not a finalized derivation standard. It adapts
the root HMAC label (`ML-DSA-44 seed` or `ML-DSA-65 seed`) and reuses MetaMask's
SLIP10Node for hardened child derivation. The directly declared key-tree 10.1.1
is the exact version already used by `@okxweb3/crypto-lib`; no additional HD SDK or
lattice implementation is introduced.

Master seeds contain 16–64 bytes. Indices are unsigned 32-bit integers with the
hardened bit already set (`0x80000000` through `0xffffffff`), with at most 255
entries. An empty array derives the master key. Use addition to encode the hardened
bit in JavaScript; bitwise OR produces a signed integer.

Mnemonic conversion and string-path parsing belong to the caller. Reuse the
existing `@okxweb3/crypto-lib` BIP39 converter, which applies NFKD normalization; callers
validate mnemonic words and checksum first. ML-DSA does not add wrappers for these
utilities. For a caller-owned raw signing seed, use the explicit
`mldsa.importPrivateKey(algorithm, seed)` API described below.

```typescript
import { bip39 } from '@okxweb3/crypto-lib';

const masterSeed = bip39.mnemonicToSeedSync(mnemonic, passphrase);
try {
    // m/44'/397'/0', with the hardened bit already set.
    const indices = [0x80000000 + 44, 0x80000000 + 397, 0x80000000];
    const keys = await mldsa.deriveKey('ML-DSA-65', masterSeed, indices);
} finally {
    masterSeed.fill(0);
}
```

Use Node 24.8+ to run the ML-DSA Jest tests along with the existing package suite:

```sh
npm run build:main --workspace @okxweb3/coin-base
npm test --workspace @okxweb3/coin-base -- --runInBand
```

Tests include all 12 public-key vectors from the pinned proposal, positive and
negative signing cases, repeatability, and hardened-index validation. The separate
interoperability harness tests CLI paths and BIP39 normalization in both languages.
Native WebCrypto ML-DSA is documented by Node as an API in active development;
these tests are not a cryptographic audit or a FIPS module certification.

### Automatic platform selection and browser builds

Callers use the same import and method signatures in both environments. The
default implementation recognizes Node through its runtime metadata, rather
than assuming that a global crypto object means a browser (modern Node has
one too). A browser process polyfill does not select the Node backend.

The package also declares a standard browser file map for the emitted ML-DSA
platform module. Browser-aware bundlers select it automatically and exclude
Node crypto/KeyObject code. No application source rewriting or custom crypto
alias is needed for ML-DSA. This does not remove the existing SDK's Buffer or
other non-ML-DSA polyfill requirements. The browser bundle test supplies Buffer
using the existing buffer package and rejects any Node crypto import.

### Importing portable private material

`mldsa.importPrivateKey(algorithm, material, format = 'seed')` returns the same
`{ privateKey, publicKey }` native CryptoKey pair as generateKey/deriveKey.
Private keys are non-extractable. Supported input forms are:

| Input | ML-DSA-44 | ML-DSA-65 | Node backend | Browser backend |
| --- | ---: | ---: | --- | --- |
| seed | 32 bytes | 32 bytes | Native raw-seed import | Native raw-seed import |
| expanded | 2560 bytes | 4032 bytes | KeyObject import and toCryptoKey | Native PKCS#8 import, if supported |

The function copies caller material before asynchronous work and clears its
own temporary byte buffers; it does not clear caller buffers. Node imports
expanded-only RFC 9881 PKCS#8 through createPrivateKey/toCryptoKey because some
Node releases reject it in subtle.importKey. Invalid expanded material rejects
with DataError. This uses public Node APIs and native signing, not a JS signer.

Browser support for the algorithm does not establish support for expanded-only
private keys. That operation delegates to browser WebCrypto and preserves its
NotSupportedError when unavailable. Do not promise recoverable expanded
backups without a successful export/import/signing round trip in the target
runtime. The EVM wrapper must retain XKO parsing and path policy, delegate raw
material import to this API, and validate recoverability before exporting an
expanded backup. XKO serialization and expanded-key generation remain outside
coin-base's production implementation.

### Platform verification

`npm test --workspace @okxweb3/coin-base -- --runInBand` checks Node algorithms,
private-key recovery and automatic runtime selection. Native operations in
these Node tests require Node 24.8+; this is separate from browser build needs.

`npm run test:browser:types --workspace @okxweb3/coin-base` checks that a native DOM
CryptoKey is accepted by the shared API, without adding DOM declarations to
the production Node TypeScript configuration.

`npm run test:browser:bundle --workspace @okxweb3/coin-base` builds the emitted web
artifact, asserts that the browser map excluded Node crypto, and runs it
without process/require in an isolated VM. Its injected engine is Node
WebCrypto, so this is a bundling/provider test, not proof of real Chrome support.
It checks all 12 pinned derivation vectors, both algorithms, 0/1/255-byte
contexts and bidirectional signature verification. The noble dependency used
to generate expanded interoperability material is development-only.

`npm run test:browser --workspace @okxweb3/coin-base` runs the same web artifact in
an isolated installed Chrome through Playwright, including bidirectional Node
interop. Set CHROME_PATH to an approved browser executable if needed. It
requires an environment where browser automation is permitted; do not disable
enterprise policies to run it. Popup/extension-worker integration and the
minimum browser release still require verification in the consuming plugin.

On the development machine, Chrome 159 refused remote debugging by enterprise
policy. Real-browser acceptance therefore remains unverified; no policy was
changed. VM results must not be reported as Chrome results.

Verification on 2026-12-16: the complete coin-base Jest suite passed on Node
24.8.0, 24.21.0 and 24.24.0, with 11 suites and 528 assertions on each runtime.
The isolated web artifact passed 12 derivation vectors, verified 12 signatures
in Node and two Node signatures in the web artifact. These counts exclude the
blocked real-Chrome test and are not plugin integration acceptance.

Browser platform references: [Chrome 155 release notes](https://chromestatus.com/release-notes/155)
and [Chrome's WebCrypto signatures guide](https://developer.chrome.com/docs/modern-web-guidance/guides/security/digital-signatures).
Node expanded conversion uses the public [KeyObject.toCryptoKey API](https://nodejs.org/download/release/v24.21.0/docs/api/crypto.html#keyobjecttocryptokeyalgorithm-extractable-keyusages).
