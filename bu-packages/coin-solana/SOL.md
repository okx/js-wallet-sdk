# SOL.md — Solana Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-solana`.**
> Read this before writing any code, types, or tests for the Solana package.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | Ed25519 |
| Signature size | 64 bytes |
| Private key format | Base58-encoded **64-byte keypair** (bytes 0–31 = secret seed, bytes 32–63 = Ed25519 public key) |
| Public key format | 32 bytes, Base58-encoded (IS the address) |
| Address format | Base58 encoding of the 32-byte Ed25519 public key (max 44 chars) |

**CRITICAL**: The private key is a **64-byte** Base58 string — NOT a 32-byte raw seed.
- `checkPrivateKey(pk)` calls `base.fromBase58(pk)` and requires `length == 64`.
- `getNewAddress(pk)` derives the public key from the full 64-byte keypair via `signUtil.ed25519.publicKeyCreate(buf)`, then Base58-encodes it as the address.
- MUST NOT treat the private key as a 32-byte raw key or pass it to a 32-byte-only API.
- MUST NOT hash the public key (unlike Ethereum/Bitcoin). The raw Base58-encoded public key IS the address.

---

## 2. BIP44 Derivation Path

```
m/44'/501'/{index}'/0'
```

- SLIP44 coin type: **501**
- All levels after purpose are **hardened** (Ed25519 requires fully hardened paths)
- No change-level segment (path ends at `0'`, not `0'/0'`)
- `index` = 0-based account index

---

## 3. Amount Unit

- **Lamport**: 1 SOL = 1,000,000,000 lamports (10^9)
- All on-chain amounts are **integer lamports**
- `amount` in `SolSignParam` is typed as `number` (lamports) — never a SOL float
- Base fee: `n_signatures * 5,000 lamports`
- Prioritization fee: `ceil(cu_price_micro_lamports * cu_limit / 1_000_000)` lamports

---

## 4. Transaction Model

Solana is **account-based**. Transactions bundle one or more instructions that execute sequentially and commit atomically.

### 4.1 Transaction Formats

| Format | Description |
|--------|-------------|
| Legacy | `web3.Transaction` — flat account key list, no lookup tables |
| Versioned (v0) | `web3.VersionedTransaction` — supports Address Lookup Tables (ALTs) |
| Versioned (v1) | SIMD-0385 layout: byte-0 `0x81`, fixed header/config/address/instruction message, then trailing signatures without a shortvec prefix; `calcTxHash` validates and extracts the first trailing signature |

MUST NOT mix legacy and versioned instruction-building APIs. Use `api.signTransferVersionedTransaction` / `api.signTokenTransferVersionedTransaction` when `version === 0`.

### 4.2 Replay Protection

Every transaction message contains a `recentBlockhash` field, valid for approximately **150 slots**. For offline signing or long approval flows, use durable nonce transactions: the first instruction MUST be `SystemProgram.AdvanceNonceAccount`; the `recentBlockhash` field is replaced by the nonce account's current nonce value.

### 4.3 Fee Payer

The first account in the message is the fee payer. Fees are deducted in lamports on processing.

---

## 5. SignTxParams.data Shape

```typescript
export type TransactionType = 'transfer' | 'tokenTransfer' | 'mplTransfer';

export type SolSignParam = {
    type: TransactionType;         // REQUIRED: selects instruction set
    payer: string;                 // Base58 address — fee payer account
    blockHash: string;             // recent blockhash (Base58); required for all tx types
    from: string;                  // Base58 sender address
    to: string;                    // Base58 recipient address
    amount?: number;               // lamports (integer); required for transfer/tokenTransfer
    mint?: string;                 // Base58 mint address; required for tokenTransfer/mplTransfer
    createAssociatedAddress?: boolean; // required for tokenTransfer; creates ATA if true
    version?: number;              // 0 = versioned tx (VersionedTransaction); undefined = legacy
    tokenStandard?: number;        // TokenStandard enum from @metaplex-foundation; mplTransfer only
    token2022?: boolean;           // use TOKEN_2022_PROGRAM_ID instead of TOKEN_PROGRAM_ID
    decimal?: number;              // token decimals; used in tokenTransfer
    computeUnitLimit?: number;     // Compute Budget CU limit; prepended when needPriorityFee=true
    computeUnitPrice?: number;     // micro-lamports per CU; prepended when needPriorityFee=true
    needPriorityFee?: boolean;     // gates Compute Budget instruction injection in getSerializedTransaction
};

// calcTxHash extras
type Extra = {
    encoding?: 'base58' | 'base64';     // encoding of the signed tx input (default: 'base58')
    retEncoding?: 'base58' | 'base64';  // encoding of the returned hash (default: 'base58')
};
```

### 5.1 Transaction Type Details

| `type` | Required fields (beyond payer/blockHash/from/to) | Program used |
|--------|--------------------------------------------------|--------------|
| `'transfer'` | `amount` | System Program |
| `'tokenTransfer'` | `amount`, `mint`, `createAssociatedAddress` | SPL Token (or Token-2022) |
| `'mplTransfer'` | `mint` | Token Metadata Program (Metaplex) |

### 5.2 Compute Budget Instructions

When `computeUnitLimit` AND `computeUnitPrice` are both present (checked in `signTransaction`):
```typescript
ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnitLimit })
ComputeBudgetProgram.setComputeUnitPrice({ microLamports: computeUnitPrice })
```
These are **prepended** (added first) to the transaction before the transfer instruction.

In `getSerializedTransaction`, injection is additionally gated by `needPriorityFee === true`.

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getNewAddress` | ✅ | Returns `{address: Base58, publicKey: hex}` |
| `validAddress` | ✅ | Base58-decode + length==32 check; returns `{isValid, address, msg}` |
| `validPrivateKey` | ✅ | `checkPrivateKey`: Base58-decode + length==64 + not-all-zeros |
| `getDerivedPath` | ✅ | `m/44'/501'/{index}'/0'` |
| `getRandomPrivateKey` | ✅ | Ed25519; returns Base58-encoded 64-byte keypair |
| `getDerivedPrivateKey` | ✅ | Ed25519 hardened derivation; returns Base58-encoded 64-byte keypair |
| `signTransaction` | ✅ | `transfer` / `tokenTransfer` / `mplTransfer`; legacy and v0 |
| `signMessage` | ✅ | Decodes one Base58/Base64 message string and signs the exact raw bytes; no prefix, hash, transaction extraction, object, or array input |
| `signCommonMsg` | ✅ | Ed25519, `SignType.ED25519`; converts Base58 key to hex before calling super |
| `calcTxHash` | ✅ | Auto-detects legacy, v0, and v1; input accepts Base58/Base64, v1 transaction IDs are always returned as Base58, and the existing legacy/v0 return-encoding option remains compatible |
| `getHardWareRawTransaction` | ✅ | Delegates to `signTransaction` |
| `getHardWareSignedTransaction` | ✅ | Calls `api.getHardwareTransaction(raw, pubKey, sig)` |
| `validSignedTransaction` | ✅ | Calls `api.validSignedTransaction(tx, version, skipCheckSign)` |
| `deserializeMessages` | ✅ | Calls `api.deserializeMessages` |
| `getSerializedTransaction` | ✅ | Returns Base58 unsigned tx (requireAllSignatures:false, verifySignatures:false) |
| `getMPCRawTransaction` | ❌ | Not implemented |
| `estimateFee` | ❌ | Not implemented |

---

## 7. Known Quirks

1. **64-byte keypair, not 32-byte seed.** `checkPrivateKey` asserts `fromBase58(pk).length == 64`. Passing a raw 32-byte seed will be rejected. `getNewAddress` calls `signUtil.ed25519.publicKeyCreate(buf)` on the full 64-byte buffer — it reads the first 32 bytes internally as the seed.

2. **Address IS the public key.** MUST NOT apply any hash (SHA-256, keccak, etc.) to the public key. `getNewAddress` returns `base.toBase58(publicKey)` directly. The returned `publicKey` field in `NewAddressData` is the hex form of that same 32-byte value.

3. **`recentBlockhash` expires in ~150 slots.** Transactions signed offline or held for manual approval will become invalid. For long-lived flows, the durable nonce path MUST use `AdvanceNonceAccount` as the first instruction — the runtime detects nonce transactions by the position of that instruction.

4. **Versioned (v0) and legacy are not interchangeable.** When `version === 0`, code must call the `signXxxVersionedTransaction` / `getSerializedXxxVersionedTransaction` variants that produce `VersionedTransaction`. MUST NOT pass `VersionedTransaction` objects to legacy `Transaction` APIs.

5. **Compute Budget instructions must be prepended.** `rawTransaction.add(modifyComputeUnits).add(addPriorityFee)` is called BEFORE the transfer instruction is appended. Reversing the order is not equivalent; the runtime uses instruction order for priority-fee attribution.

6. **`needPriorityFee` vs direct field check.** `signTransaction` injects Compute Budget instructions when `computeUnitLimit && computeUnitPrice` are truthy (no `needPriorityFee` check). `getSerializedTransaction` additionally requires `needPriorityFee === true`. Keep this behavioral difference in mind when refactoring.

7. **SPL Token vs Token-2022.** `token2022 === true` selects `TOKEN_2022_PROGRAM_ID` instead of `TOKEN_PROGRAM_ID`. ATA derivation also differs — always pass `token2022` through to `appendTokenTransferInstruction`.

8. **`mplTransfer` ignores the pre-built `rawTransaction`.** The `mplTransfer` branch immediately returns `api.signMplTransaction(...)` — it does not use the `rawTransaction` built earlier. Compute Budget injection for mplTransfer is done inside `signMplTransaction` via its `computeUnitLimit` and `computeUnitPrice` parameters.

9. **`tokenStandard` defaults to `ProgrammableNonFungible`.** If `tokenStandard` is omitted in `SolSignParam`, `signTransaction` substitutes `TokenStandard.ProgrammableNonFungible`. MUST NOT assume it defaults to `NonFungible` (0). `ProgrammableNonFungible` is a higher-numbered variant.

10. **`calcTxHash` returns the first signature, not a computed hash.** For v1, `0x81` is byte 0 of the entire decoded transaction. The signed message comes first and exactly `num_required_signatures * 64` signature bytes follow at the tail, with no signature-count shortvec. `calcTxHash` validates the SIMD-0385 message/signature boundary and returns the first trailing (fee-payer) signature; an all-zero first signature is rejected. Legacy and v0 continue through their existing deserializers.

11. **No chain-id field.** Solana has no EIP-155-style chain-id. Cross-cluster replay is prevented by the blockhash being cluster-specific. MUST NOT add a chain-id parameter.

---

## 8. Test Conventions

All tests follow `describe('module') > test('scenario')` (two levels, no nested describes).

Test file location: `bu-packages/coin-solana/tests/`

Standard fixtures:
```typescript
// 64-byte Base58 keypair (not a 32-byte seed)
const validPrivateKey = '<64-byte Base58 string>';
const validAddress    = '<32-byte Base58 address>';
```

Test coverage required:
1. `checkPrivateKey`: valid 64-byte key, 32-byte key (should reject), all-zeros (should reject)
2. `getNewAddress`: returns `{address, publicKey}` where address decodes to 32 bytes
3. `validAddress`: valid address, too-long string, non-Base58 input
4. `signTransaction` type=`'transfer'`: legacy and versioned (version=0)
5. `signTransaction` type=`'tokenTransfer'`: with/without `createAssociatedAddress`, token2022
6. `signTransaction` type=`'mplTransfer'`: with tokenStandard
7. Compute Budget: instructions prepended when `computeUnitLimit` and `computeUnitPrice` provided
8. `calcTxHash`: base58 and base64 encoding variants, signed v1 extraction, malformed/zero-signature v1 rejection
9. `signMessage`: Base58/Base64 byte signing, object/array rejection, invalid key rejection with `InvalidPrivateKeyError`

---

## 9. References

- Solana Docs: https://solana.com/docs
- SPL Token: https://spl.solana.com/token
- Compute Budget: https://solana.com/docs/core/fees/compute-budget
- Durable Nonces: https://solana.com/docs/core/transactions/durable-nonces
- Versioned Transactions: https://solana.com/docs/core/transactions/versioned-transactions
- SIMD-0385 Transaction V1: https://github.com/solana-foundation/solana-improvement-documents/blob/main/proposals/0385-transaction-v1.md
- Source: `bu-packages/coin-solana/src/SolWallet.ts`, `v1Transaction.ts`, `api.ts`
