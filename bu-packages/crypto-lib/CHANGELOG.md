
# Change Log

All notable changes to this project will be documented in this file.

# [2.0.7](https://github.com/okx/js-wallet-sdk) (2026-08-11)

Security hardening for signing, point validation, private-key handling, and debug output.

### ⚠️ BREAKING CHANGES

- **crypto-lib(elliptic): `options.k` nonce override removed.** `elliptic.ec(...).sign(msg, key, { k })`
  now ignores `k`; the nonce is always derived deterministically (RFC 6979 HMAC-DRBG).
- **crypto-lib(elliptic): weak curves P-192 / P-224 unregistered.** `new elliptic.ec('p192' | 'p224')`
  now throws `Unknown curve` (both fall below the 128-bit security floor).
- **crypto-lib(elliptic): `Point.fromJSON` now validates on-curve.** Deserializing an
  off-curve point throws `point not on curve` (top-level and precomputed sub-points).
- **crypto-lib(elliptic): `decodePoint` validates uncompressed points.** An off-curve
  `0x04`/`0x06`/`0x07` public key now throws `decodePoint: point not on curve` instead of
  yielding a point object.
- **crypto-lib(hash-to-curve): `_internal_pass` expand backdoor removed.** A non-`xmd`/`xof`
  expand mode now throws `expand must be "xmd" or "xof"`.

### Security

- **crypto-lib(elliptic): redact private material in debug output.** `KeyPair.inspect()`, the
  `util.inspect`/`console.log` custom hook and `toJSON()` (ec + eddsa) no longer dump the private
  scalar / seed (`<redacted>`). `getPrivate()` / `getSecret()` remain explicit, unchanged
  accessors.
- **crypto-lib(signutil): constant-time verify comparisons.** New `signutil/timing.ts:byteEqual`
  replaces short-circuiting comparisons in the secp256k1, P-256, and Ed25519 verification
  paths. `verify()` return values are unchanged.
- **crypto-lib(signutil): private-key buffer hygiene.** `secp256k1.sign` and `p256.sign`
  now zeroize their internal private-key copies in a `finally` block. Caller-owned buffers
  are never mutated.

### Dependencies

- Removed the unused `asmcrypto.js` dependency.
- Updated `bn.js` and `protobufjs` to their patched versions.

# [1.0.12](https://github.com/okx/js-wallet-sdk) (2025-6-12)
### Bug Fixes

- **crypto-lib:** fix eip712 hash

# [1.0.10](https://github.com/okx/js-wallet-sdk) (2025-01-09)
### Optimize

- **crypto-lib:** add ed25519 implement

# [1.0.6](https://github.com/okx/js-wallet-sdk) (2024-10-22)

### Bug Fixes

- **crypto-lib:** fix bip32 publicKey check

# [1.0.4](https://github.com/okx/js-wallet-sdk) (2024-08-20)

### New Feature

- **crypto-lib:** add validateHexString

# [1.0.3](https://github.com/okx/js-wallet-sdk) (2024-07-01)

### New Feature

- **crypto-lib:** Add ed25519MulBase

# [1.0.2](https://github.com/okx/js-wallet-sdk) (2024-05-21)

### New Feature

- **crypto-lib:** Remove dependency on crypto-js and jsrsasign ([1.0.2](https://github.com/okx/js-wallet-sdk))

# [1.0.1](https://github.com/okx/js-wallet-sdk) (2023-10-31)

### Bug Fixes

- **crypto-lib:** fromBech32 method add limit([4e20f89](https://github.com/okx/js-wallet-sdk/commit/4e20f8900e4cdb242ea2f526441f723a1bf84962))
