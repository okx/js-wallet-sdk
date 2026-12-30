# Internal base module

This directory provides shared implementation helpers for `@okxweb3/crypto-lib`.
It is not a workspace package and is not exported as base by the
[public entry](../../index.ts). Consumers should use the
[package README](../../../README.md); internal deep paths are not stable
consumer imports documented here.

## Responsibilities and callers

[index.ts](index.ts) collects local helpers and selected @scure/base and
@noble/hashes exports. Current source callers are:

| Caller | Internal use |
| --- | --- |
| [BIP32](../../bip32/bip32.ts) | hash160 identifiers, HMAC-SHA512 derivation and SHA-256 Base58Check checksum |
| [BIP39](../../bip39/index.ts) | entropy randomness and SHA-256 checksum |
| [secp256k1](../../signutil/secp256k1.ts) | hex conversion of compact signature components |
| [Ed25519](../../signutil/ed25519.ts) | byte concatenation, hashes/HMAC, randomness and key encodings |

The historical README described migration to coin-base. That package is absent
from this checkout, so no local migration target or consumer import is asserted.

## Source navigation and constraints

| Source | Responsibility and behavior |
| --- | --- |
| [hex.ts](hex.ts), [helper.ts](helper.ts) | fromHex accepts 0x/0X, left-pads odd input, throws for invalid/empty text; toHex optionally adds a prefix. These rules do not validate fixed key length. helper.ts is used by hex.ts, not directly exported by the base barrel. |
| [base58.ts](base58.ts) | Base58 encoding returns string; decoding returns Uint8Array and delegates invalid-input handling to @scure/base. |
| [hash.ts](hash.ts) | Double SHA-256, hash160, Keccak, Blake2 and message framing. hash160 is RIPEMD160(SHA256(data)); Keccak-256 differs from SHA3-256; magicHash adds Bitcoin-style framing, not generic SHA-256. |
| [hmac.ts](hmac.ts) | HMAC-SHA256/HMAC-SHA512 return 32/64-byte Buffer. |
| [index.ts](index.ts) | Dependency exports, randomBytes, concatBytes and reverseBuffer. concatBytes takes two byte inputs; reverseBuffer mutates and returns the supplied Buffer. |

Return formats vary between Buffer, Uint8Array and string. Some helpers throw;
others delegate to dependencies. There is no uniform failure behavior or
validation of every caller's key length, curve and protocol.

[crypto.test.ts](../../../tests/crypto.test.ts) imports internal paths; this is
implementation evidence, not a public API contract. Its sensitive log patterns
should not be copied. The [local LICENSE](LICENSE) contains MIT text; see the
[package declaration discrepancy](../../../README.md#license-and-feedback).
This revision used static source checks; no SDK runtime test or build was run.
