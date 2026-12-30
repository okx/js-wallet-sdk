# ETH.md — Ethereum Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-ethereum`.**
> Read this before writing any code, types, or tests for the Ethereum package.

---

## 1. Cryptography

The secp256k1 rules in sections 1–9 describe the existing EVM address,
transaction, message and authorization interfaces. The independent PQC APIs
have the separate contract in section 10.

| Property | Value |
|----------|-------|
| Curve | secp256k1 |
| Hash (tx signing) | Keccak-256 |
| Private key format | 32-byte hex string (no `0x` prefix inside SDK internals) |
| Public key format | 65-byte uncompressed (04 prefix + 32-byte X + 32-byte Y) |
| Address format | `0x` + last 20 bytes of Keccak-256(pubkey[1:]), 40 hex chars |
| Address checksum | EIP-55 mixed-case (optional but must be accepted) |

**CRITICAL**: Sender address is NOT included in the serialized transaction. It is recovered from the signature (V, R, S) via secp256k1 ecrecover. Never pass `from` as a field in the RLP transaction body.

**CRITICAL**: Low-s enforcement (EIP-2 / Homestead). Any signature where `s > secp256k1n/2` is invalid. The library enforces this internally; do not bypass it.

---

## 2. BIP44 Derivation Path

```
m/44'/60'/0'/0/{index}
```

- SLIP44 coin type: **60**
- Only the last component is variable (account index)
- Standard non-hardened derivation at the index level

---

## 3. Amount Unit

- **wei**: 1 ETH = 10^18 wei. All on-chain amounts are in wei.
- Common intermediate: **gwei** = 10^9 wei (used for gas price display, not on-chain)
- All amount fields in `EthTxParams` are strings (hex or decimal); `convert2HexString` normalizes them to `0x`-prefixed hex via `BigNumber`
- MUST NOT use floating-point arithmetic for amounts; always use BigNumber or bigint

---

## 4. Transaction Model

Ethereum uses an **account-based** model (EOA + contract accounts). Each account has a sequential nonce. Transaction types are enumerated per EIP-2718.

### 4.1 Transaction Types

| Type | Byte | Name | Key Fee Fields | SDK `type` value |
|------|------|------|----------------|-----------------|
| Legacy (no EIP-155) | — | Legacy | `gasPrice`, `gasLimit` | `0` |
| Legacy (EIP-155) | — | Legacy w/ chain ID | `gasPrice`, `gasLimit` | `1` |
| Access List | `0x01` | EIP-2930 | `gasPrice`, `gasLimit`, `accessList` | `1` |
| Dynamic Fee | `0x02` | EIP-1559 | `maxFeePerGas`, `maxPriorityFeePerGas`, `gasLimit` | `2` |
| Set Code | `0x04` | EIP-7702 | `maxFeePerGas`, `maxPriorityFeePerGas`, `gasLimit`, `authorizationList` | `4` |

**SDK convention for `type` field:**
- `type=0`: legacy transaction WITHOUT chain ID in V (pre-EIP-155 format)
- `type=1`: legacy transaction WITH chain ID in V (EIP-155 format, V = chainId*2+35+{0,1})
- `type=2`: EIP-1559 dynamic fee
- `type=4`: EIP-7702 set-code (uses same fee fields as type 2 plus `authorizationList`)

### 4.2 Wire Format

- Legacy: `rlp([nonce, gasPrice, gasLimit, to, value, data, v, r, s])`
- Typed: `TypeByte || rlp([chainId, nonce, ...fields, signature_fields])`

### 4.3 EIP-155 V Encoding (legacy type 0/1)

```
v = {0 or 1} + CHAIN_ID * 2 + 35
```

For typed transactions (type 2, 4): V is `yParity` (0 or 1 only); chain_id is in the RLP prefix.

---

## 5. SignTxParams.data Shape

```typescript
export type EthTxParams = {
    // Recipient address (or contract address for token send with contractAddress set)
    to: string;

    // Transfer value in wei (hex or decimal string); set to "0x0" for token-only transfers
    value: string;
    // If false (default), value is forced to "0x0" when contractAddress is present
    useValue?: boolean;

    nonce: string;

    // Optional: ERC-20 or other contract address for token transfers.
    // When set, `to` becomes the token recipient and `toAddress` in RLP becomes contractAddress.
    contractAddress?: string;

    gasPrice: string;   // wei; used for type 0 and 1
    gasLimit: string;   // gas units

    // Raw calldata; automatically overridden for token transfers when contractAddress is set
    data?: string;

    chainId: string;

    // 0 = legacy no-chainId, 1 = legacy EIP-155, 2 = EIP-1559, 4 = EIP-7702
    type: number;

    // EIP-1559 / type 2 and type 4 only
    maxPriorityFeePerGas: string;  // wei
    maxFeePerGas: string;          // wei

    // EIP-7702 / type 4 only
    authorizationList: AuthorizationListItem[];
};
```

**Token transfer encoding** (automatic when `contractAddress` is set):
```
data = TOKEN_TRANSFER_FUNCTION_SIGNATURE          // '0xa9059cbb'
     + abi.RawEncode(['address', 'uint256'], [recipientAddress, value])
```
The `to` field in the signed RLP becomes `contractAddress`; the ETH `value` is forced to `0x0` (unless `useValue: true`).

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getDerivedPath` | ✅ | `m/44'/60'/0'/0/{index}` |
| `getNewAddress` | ✅ | Returns `{address, publicKey}` |
| `validPrivateKey` | ✅ | 32-byte hex check |
| `validAddress` | ✅ | Accepts lowercase AND EIP-55 checksummed |
| `signTransaction` | ✅ | Types 0, 1, 2, 4 |
| `signMessage` | ✅ | EIP-191 personal sign; typed data |
| `verifyMessage` | ✅ | ecRecover + address comparison |
| `ecRecover` | ✅ | Returns recovered address |
| `encrypt` / `decrypt` | ✅ | sigUtil NaCl encryption |
| `getEncryptionPublicKey` | ✅ | sigUtil |
| `getAddressByPublicKey` | ✅ | `publicToAddress` |
| `getMPCRawTransaction` | ✅ | Delegates to `signTransaction` |
| `getMPCTransaction` | ✅ | `getMPCTransaction(raw, sigs, pubKey)` |
| `getMPCRawMessage` | ✅ | Returns message hash |
| `getMPCSignedMessage` | ✅ | `getMPCSignedMessage(hash, sigs, pubKey)` |
| `getHardWareRawTransaction` | ✅ | Returns `serializeRaw` |
| `getHardWareSignedTransaction` | ✅ | `getSignedTransaction(raw, r, s, v)` |
| `calcTxHash` | ✅ | `TransactionFactory.fromSerializedData` → `.hash()` |
| `validSignedTransaction` | ✅ | `eth.validSignedTransaction(tx, chainId, pubKey)` |
| `signAuthorizationListItem` | ✅ | EIP-7702 auth item signing |
| `signAuthorizationListItemForRPC` | ✅ | Same + RPC hex normalization |

---

## 7. Known Quirks

1. **EIP-55 address validation MUST accept both forms.** `validAddress` returns `{isValid: true}` for both `0xAbCd...` (checksummed) and `0xabcd...` (lowercase). NEVER reject a checksummed address. The regex used is `^0x[0-9a-fA-F]{40}$`.

2. **`type=0` vs `type=1` for legacy.** In the SDK, `type=0` emits a legacy tx without chain ID in V (pure pre-EIP-155), and `type=1` emits legacy WITH EIP-155 chain ID encoded in V. Both share the same `gasPrice`/`gasLimit` code path — do not conflate with EIP-2930 (which is also `type=1` at the EIP-2718 level but handled identically here).

3. **ERC-20 token transfer: `contractAddress` controls routing.** When `contractAddress` is set, the ABI-encoded call (`0xa9059cbb` + recipient + amount) is built automatically. The `to` field in `EthTxParams` is the human recipient; `contractAddress` becomes the RLP `to`. NEVER pass token call data manually in `data` AND also set `contractAddress` — they will conflict.

4. **`value` and `useValue` interaction.** For token transfers (when `contractAddress` is set), the ETH `value` in the RLP is forced to `0x0` UNLESS `useValue: true` is also set. For type-2 EIP-1559 token transfers, `value` is ALWAYS `0x0` regardless of `useValue` (the type-2 branch hard-codes `value = '0x0'`).

5. **EIP-7702 `authorizationList` items must be stripped of leading zeros.** `signAuthorizationListItem` uses `unpadBuffer`/`unpadBytes` for `r`, `s`, `chainId`, `nonce`. The RPC variant (`signAuthorizationListItemForRPC`) additionally normalizes `0x` to `0x0`. Do not pass pre-padded values.

6. **Low-s enforcement (EIP-2) is library-level.** The underlying `ecdsaSign` / ethereumjs-tx library normalizes `s` automatically. Do not add manual low-s checks on top — they are already applied.

7. **`convert2HexString` normalizes ALL numeric inputs.** Both `gasPrice` and `value` flow through `BigNumber` → `base.toBigIntHex`. NEVER pass raw decimal strings directly into `eth.signTransaction` — call `convert2TxParam` first.

8. **`ethers` v6 import discipline.** This package bundles its own ethereumjs stack; utility functions (`parseEther`, `formatUnits`) come from `'ethers'` top-level, NOT from `'ethers/lib/utils'` (v5 path). Mixing v5 and v6 import paths will cause runtime errors.

9. **`gasLimit` field name.** The EIP-1559 JSON-RPC spec uses `gas` as the RPC field name, but inside `EthTxParams` and the SDK it is always `gasLimit`. Do not rename it to `gas` in any internal SDK struct.

10. **MPC flow with empty `privateKey`.** `signMessage0` accepts an empty `privateKey` for MPC flows where signing is done externally. `signMessage` (the public method) REJECTS empty key. Use `signMessage0` directly only for MPC message hash extraction.

---

## 8. Test Conventions

All tests follow `describe('module') > test('scenario')` (two levels only).

Standard fixtures (use these exact values in new tests):
```typescript
const validPrivateKey = '<32-byte hex private key>';
const validAddress    = '0x<40 hex chars>';             // lowercase OR checksummed both valid
const tokenAddress    = '0x<ERC-20 contract address>';
```

Test coverage required:
1. `signTransaction` for each type: 0, 1, 2, 4 — verify serialized hex and hash
2. ERC-20 token transfer: confirm `data` begins with `0xa9059cbb`, `to` becomes contractAddress
3. `validAddress` accepts lowercase, EIP-55 checksummed, and rejects short/invalid addresses
4. `signAuthorizationListItem` + `signAuthorizationListItemForRPC`: verify no leading zeros in r/s
5. `calcTxHash`: deserialize raw tx, compare hash
6. `validSignedTransaction`: valid tx passes, tampered tx fails

---

## 9. References

- EIP-155: https://eips.ethereum.org/EIPS/eip-155
- EIP-1559: https://eips.ethereum.org/EIPS/eip-1559
- EIP-2718: https://eips.ethereum.org/EIPS/eip-2718
- EIP-2930: https://eips.ethereum.org/EIPS/eip-2930
- EIP-7702: https://eips.ethereum.org/EIPS/eip-7702
- EIP-2 (low-s): https://eips.ethereum.org/EIPS/eip-2
- EIP-55 (checksum): https://eips.ethereum.org/EIPS/eip-55
- Source: `bu-packages/coin-ethereum/src/EthWallet.ts`

## 10. Independent PQC Message Capability

The package root and EthWallet expose five asynchronous methods:
`getDerivedPQCPath`, `derivePQCPrivateKey`, `validPQCPrivateKey`,
`signPQCMessage` and `verifyPQCMessage`. BaseWallet and ECDSA behavior are unchanged.

Derivation takes `{ mnemonic, hdPath, passphrase? }` and returns a seed-form XKO
private-key string. Reuse existing BIP39 mnemonic generation/recovery; there is
no separate random-key entry, keypair derivation, public subroot or export API.
Validation takes shared `ValidPrivateKeyParams` and returns a discriminated
`PQCPrivateKeyValidation`: `{ isValid: true, privateKey, publicKey }` or
`{ isValid: false, privateKey }`. It performs complete native key validation,
not only envelope checks. Confirmed XKO envelope errors return false;
all native import/export failures propagate. The pinned base does not reliably
distinguish malformed expanded material from unsupported native formats, so
DataError alone must not be converted to isValid=false.
Native non-extractable CryptoKey handles remain internal.

Signing and verification use shared wallet outer parameter conventions with
typed data: `{ privateKey: string, data: { message: string, context?: string } }`
and `{ signature: string, data: { publicKey: string, message: string, context?: string } }`.
Their returns are Promise<string> and Promise<boolean>. Top-level address is
rejected because ML-DSA does not recover EOA addresses. Algorithm is fixed to
ML-DSA-65; explicit algorithm fields reject.

Message, context, public key and signature encode bytes as lowercase-0x-prefixed
even hex; digits may use either case. Empty messages are supported. Context
defaults to empty, with a 255-byte limit. Signing is pure ML-DSA, without
EIP-191 prefixes, additional hashes, EIP-712 encoding or chain IDs. Public
key/signature sizes are 1952/3309 bytes. Signatures are randomized. Invalid
parameters reject; normal signature mismatches or valid hex with wrong sizes
return false. Native failures propagate.

PQC requires Node 24.8+ or browser native ML-DSA with the necessary key formats.
Both seed and expanded import go through coin-base.mldsa.importPrivateKey;
Ethereum performs no direct Node WebCrypto/KeyObject private-key operations.
Package loading and legacy APIs remain lazy. The published coin-base dependency now requires
`^2.1.2`. Browser builds must honor its platform.browser.js
mapping. Actual browser/version/format compatibility must be measured separately;
React Native PQC remains outside this contract.

## 11. Fixed EVM PQC Paths and XKO Compatibility

`getDerivedPQCPath({ index })` requires a uint31 index and returns
`m/44'/60'/35699'/0'/index'`. All levels are hardened. Only this canonical
fixed-prefix path is accepted: no leading zeros, extra levels, non-hardened
leaves, account/change/indices overrides, or old subRoot/masterSeed/index
parameters in derivation. The SDK-local strategy and key identities remain
compatible; it does not claim a finalized EVM PQC standard.

The internal BIP39 / algorithm-separated SLIP-0010 derivation goes directly
to the leaf, without a public subroot or chain-code lifecycle. Temporary
master seed, HMAC root and final leaf buffers are cleared in finally blocks.
Passphrase defaults to empty and uses BIP39 NFKD normalization.

XKO remains Base58Check over version(1), algorithm(65), format(seed=0 or
expanded=1), coinType(60, u32be) and private material, with an XKO text prefix.
New derivation returns only the 32-byte seed representation. Existing 4032-byte
expanded XKO remains supported for complete validation, public-key extraction
and signing. ML-DSA-44 keys reject. Public conversion/export has been removed.
Noble is retained only as a development dependency for independent historical
expanded-key fixtures, not as a production backend.

Expanded recovery is delegated to base: Node uses KeyObject and browsers use
native PKCS#8 import. Ethereum retains XKO decoding and cleanup but no DER or
platform-specific import implementation. Ambiguous native errors are preserved. XKO checksum is
not authentication; validation success proves native key usability, not ownership.

See the [current guide and migration table](../../docs/coins/ethereum-pqc.md),
[README](README.md#independent-pqc-message-apis) and [tests](tests/pqc.test.ts).

Browser regression commands are documented in the integration guide. Bundle
checks do not establish native browser support. Local Chrome 159.0.8154.60
rejected remote debugging by administrator policy; no actual browser minimum,
extension or SES compatibility is claimed by this change.
