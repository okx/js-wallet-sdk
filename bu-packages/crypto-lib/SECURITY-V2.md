# Crypto-lib 2.0.8 local candidate

This candidate retains MR !41's BIP32 boolean contract, P256 loader correctness,
Ed25519 local boundaries and strict DER parsing. It additionally bounds zero-S
DER serialization. No package has been published.

BIP32 adapters return `ecdsaVerify(...) === true`, with 64-byte signature and
32-byte digest boundaries. The underlying numeric status API remains compatible.
Truthy status leakage is a public interface defect; production authentication
bypass has not been established without consumer evidence.

P256 loaders use `y² = x³ + a*x + b`, validate recovered roots and field ranges,
and test parity after `fromRed()`. Compressed, uncompressed and parity-matching
hybrid encodings remain supported. These changes affect public-key loading,
validation and conversion. `signUtil.p256.verify` instead recovers a point and
compares bytes; the loader change does not establish key leakage or auth bypass.

Ed25519 checks signature/public-key lengths, byte validity, scalar range and
malformed decoding in the shared verifier. The existing non-cofactor equation
and point policy remain in place. Identity is still accepted; this is not a full
ZIP215 implementation. `S+n` is signature malleability, with an application
impact when signature bytes are used for uniqueness or cross-verifier policy.
Chain-specific identity, subgroup and encoding policy needs separate evidence.

Strict DER rejects negative or empty INTEGERs, redundant zeroes, non-minimal
lengths, truncation and trailing bytes. Zero integers remain legal encodings,
but ECDSA verification rejects zero r/s. `toDER()` preserves a single zero byte
and terminates for parsed and object zero scalars. MR !41 newly made zero-S DER
reachable; object zero-S serialization was already affected on the baseline.
An untrusted DER-to-serialization business path has not been found in the
available workspace. Ordinary `ec.verify` does not serialize the signature.

Unused protobufjs is removed after source, declarations and packed output checks.
Baseline production dependency versions are retained. Root overrides and large
toolchain upgrades from MR !41 are deferred. Removing stale workspace lock
descriptions is engineering cleanup, not evidence of an exploitable vulnerability.
Root lockfiles/overrides do not pin downstream package consumers.

See [ECDSA-MIGRATION.md](ECDSA-MIGRATION.md) for the independently reviewable
ECDSA change and release prerequisites. Supplemental pinned SDK consumer
regressions and the BN width follow-up are recorded in
[MR49-VALIDATION.md](MR49-VALIDATION.md). Historical production signatures,
deployed consumer versions, browsers and React Native remain outside the
verified evidence boundary. Identity/subgroup policy is still unresolved; the
follow-up does not change or claim to close that compatibility decision.
