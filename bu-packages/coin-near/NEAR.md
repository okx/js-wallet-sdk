# NEAR.md — NEAR Protocol Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-near`.**
> Read this before writing any code, types, or tests for the NEAR package.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | Ed25519 (default); secp256k1 also supported by the protocol |
| Signature size | 64 bytes (Ed25519) |
| Private key format | `ed25519:<Base58(seed_32_bytes + pubkey_32_bytes)>` — 64-byte concatenation, Base58-encoded, with `ed25519:` prefix |
| Public key format | 32 bytes raw; string form `ed25519:<Base58>` |
| Address format | Named account (`alice.near`) OR 64-char lowercase hex implicit account |

**CRITICAL**: The stored private key string has the form `ed25519:<Base58>` where the Base58 payload decodes to 64 bytes: the first 32 bytes are the Ed25519 seed (private scalar), the last 32 bytes are the corresponding public key.

Key parsing rules enforced by `NearWallet`:
- Strip the `ed25519:` prefix, Base58-decode the remainder, slice `[0:32]` for the seed hex.
- `getAddress(seedHex)` derives the implicit (64-char hex) address from the seed.
- A raw 32-byte or 64-byte hex string is also accepted (hex path in `getNewAddress` / `validPrivateKey`).
- MUST NOT pass the full 64-byte payload as the signing key — only the 32-byte seed half is the private key.

---

## 2. BIP44 Derivation Path

```
m/44'/397'/{index}'
```

- SLIP44 coin type: **397**
- All levels are **hardened** (Ed25519 requires fully hardened paths)
- `getDerivedPath` returns `m/44'/397'/${index}'` — three segments only (no change or address level)
- Derivation produces a 32-byte hex private key; the wallet then appends the public key bytes and encodes as `ed25519:<Base58(seed+pubkey)>`

---

## 3. Amount Unit

- **yoctoNEAR**: 1 NEAR = 10^24 yoctoNEAR (24 decimal places)
- All on-chain amounts are passed as **decimal strings** in yoctoNEAR (e.g., `"1000000000000000000000000"` for 1 NEAR)
- `TransferParams.amount` is a yoctoNEAR string passed to `new BN(data.amount)` — MUST be an integer string
- Gas values (`depositGas`, `transferGas`) are also yoctoNEAR strings passed to `new BN(...)`
- MUST NOT use JavaScript `number` for amounts — values exceed `Number.MAX_SAFE_INTEGER`

---

## 4. Transaction Model

NEAR is **account-based**. Transactions are Borsh-serialized and contain an ordered list of actions targeting a single `receiver_id` (except `DAppTxs` which batches multiple transactions with different receivers).

### 4.1 Replay Protection

Two fields provide replay protection, both REQUIRED in every transaction:
- `nonce`: per-access-key integer, scoped to `(signer_id, public_key)`. MUST NOT use a per-account nonce.
- `blockHash`: 32-byte recent block hash, Base58-encoded, decoded via `base.fromBase58(data.blockHash)` before use.

### 4.2 Serialization

All transactions are Borsh-serialized using the `borsh` npm package with the package's local `SCHEMA`. `SignedTransaction.encode()` returns the Borsh-serialized bytes. The output is Base64-encoded for broadcast via `broadcast_tx_async` or `broadcast_tx_commit`.

### 4.3 Transaction Hash

`calcTxHash` decodes the Base64 signed tx, calls `SignedTransaction.decode(...)`, and computes `base.sha256(tx.transaction.encode())` — the SHA-256 of the Borsh-encoded unsigned transaction. Result is returned as Base58.

---

## 5. SignTxParams.data Shape

```typescript
export enum NearTypes {
    TransferNear  = 0,  // native NEAR transfer
    TransferToken = 1,  // FT (fungible token) transfer via ft_transfer
    DAppTx        = 2,  // single tx, one receiver, multiple actions
    DAppTxs       = 3,  // batch of txs, different receivers
    AddKey        = 4,  // add access key (FullAccess or FunctionCall)
    DelKey        = 5,  // delete access key
}

// type 0 — native NEAR transfer
export type TransferParams = {
    type: 0;
    from: string;        // signer account ID (falls back to derived address if empty)
    blockHash: string;   // recent block hash, Base58
    receiverId: string;  // recipient account ID
    nonce: number;       // per-access-key nonce
    amount: string;      // yoctoNEAR as decimal string
};

// type 1 — FT transfer (ft_transfer + optional storage_deposit)
export type TransferTokenParams = {
    type: 1;
    from: string;
    blockHash: string;
    receiverId: string;       // final token recipient
    contract: string;         // FT contract account ID
    nonce: number;
    amount: string;           // token amount as decimal string
    depositGas: string;       // gas for storage_deposit (yoctoNEAR string)
    transferGas: string;      // gas for ft_transfer (yoctoNEAR string)
    depositValue: string;     // NEAR deposit for storage_deposit (yoctoNEAR string)
    minTransferTokenValue: string; // minimum deposit for ft_transfer (yoctoNEAR string)
    shouldDeposit: boolean;   // if true, prepend storage_deposit action
};

// type 2 — DApp tx: one receiver, multiple actions (all functionCall)
export type DAppTxParams = {
    type: 2;
    from: string;
    blockHash: string;
    receiverId: string;
    nonce: number;
    actions: ActionParams[];
};

// type 3 — DApp batch: multiple transactions, different receivers
export type DAppTxsParams = {
    type: 3;
    from: string;
    blockHash: string;
    nonce: number;            // base nonce; each tx uses nonce + index
    transactions: TransactionParams[];
};

// type 4 — AddKey
export type AddKeyParamsSES = {
    type: 4;
    from: string;
    blockHash: string;
    nonce: number;
    receiverId: string;
    publicKey: string;             // Base58 public key to add
    accessKeyUseFull: boolean;     // true = FullAccess; false = FunctionCall
    accessKeyReceiverId: string;   // required if !accessKeyUseFull
    accessKeyMethodNames: string[]; // required if !accessKeyUseFull
    accessKeyAllowance: string;    // yoctoNEAR allowance; required if !accessKeyUseFull
};

// type 5 — DelKey
export type DelKeyParams = {
    type: 5;
    from: string;
    blockHash: string;
    nonce: number;
    receiverId: string;
    publicKey: string;  // Base58 public key to delete
};

// Shared action shape for DAppTx / DAppTxs
export type ActionParams = {
    methodName: string;
    deposit?: string;  // yoctoNEAR string
    args: any;         // JSON-serializable; stringified to Buffer internally
    gas?: string;      // yoctoNEAR string
};

// signMessage — NEP-413 off-chain message signing
export interface SignMessageParamsNEP {
    message: string;
    recipient: string;
    nonce: Buffer;        // MUST be exactly 32 bytes
    callbackUrl?: string;
    state?: string;
}
```

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getNewAddress` | ✅ | Returns `{address: 64-char hex, publicKey: hex}`; accepts `ed25519:` or raw hex key |
| `validAddress` | ✅ | Delegates to `validateAddress()`; handles named and implicit accounts |
| `validPrivateKey` | ✅ | Accepts hex (with/without `0x`) or `ed25519:` format |
| `getDerivedPath` | ✅ | `m/44'/397'/{index}'` |
| `getRandomPrivateKey` | ✅ | Returns `ed25519:<Base58(seed+pubkey)>` |
| `getDerivedPrivateKey` | ✅ | Returns `ed25519:<Base58(seed+pubkey)>` |
| `signTransaction` | ✅ | All 6 `NearTypes`; accepts canonical `ed25519:<Base58>` or 32/64-byte hex private keys with optional `0x`/`0X`; output is Base64-encoded Borsh `SignedTransaction` (or array for DAppTxs) |
| `signMessage` | ✅ | NEP-413; Borsh-encodes `MessagePayload`, SHA-256 hashes it, signs with Ed25519; returns Base64 |
| `signCommonMsg` | ✅ | Ed25519, `SignType.ED25519`; normalizes key from `ed25519:` or hex before calling super |
| `calcTxHash` | ✅ | SHA-256 of Borsh-encoded unsigned tx; returns Base58 |
| `getMPCRawTransaction` | ❌ | Not implemented |
| `getHardWareRawTransaction` | ❌ | Not implemented |
| `validSignedTransaction` | ❌ | Not implemented |
| `estimateFee` | ❌ | Not implemented |

---

## 7. Known Quirks

1. **Per-access-key nonce, NOT per-account.** Each `(signer_id, public_key)` pair has its own nonce. MUST NOT use a single account-level nonce. Passing the wrong nonce for a key results in `InvalidNonce` or `NonceTooLarge` on-chain.

2. **`DAppTxs` nonce auto-increments per transaction.** For batch transactions (`NearTypes.DAppTxs`), the nonce for the i-th transaction is `new BN(data.nonce).add(new BN(i)).toNumber()`. Callers must pass the nonce of the first access-key slot and let the wallet derive the rest.

3. **`ed25519:` prefix is required for standard key storage; raw hex is also accepted.** `getNewAddress` handles three input formats: `0x`-prefixed hex, bare hex, and `ed25519:<Base58>`. The canonical output of `getRandomPrivateKey` and `getDerivedPrivateKey` is always `ed25519:<Base58>`. MUST validate the prefix before splitting; `parts.length != 2 || parts[0] != 'ed25519'` triggers `NewAddressError`.

4. **Address types: implicit vs. named.** Implicit accounts are exactly 64 lowercase hex characters (the Ed25519 public key). Named accounts (e.g., `alice.near`) are arbitrary human-readable strings. MUST NOT assume a fixed length for NEAR addresses, and MUST NOT reject named accounts as invalid.

5. **`blockHash` is a 32-byte recent block hash decoded via Base58.** It is NOT the transaction hash and NOT a nonce. It anchors the transaction to recent chain state. Decoding: `base.fromBase58(data.blockHash)` returns a `Uint8Array` of exactly 32 bytes.

6. **`SignedTransaction` output is Base64, not hex.** `signTransaction` returns `base.toBase64(signedTx.encode())` for all single-tx types. `DAppTxs` returns an array of Base64 strings. Broadcast requires Base64 input per NEAR RPC (`broadcast_tx_async` / `broadcast_tx_commit`).

7. **`TransferToken` sends to `contract`, not `receiverId`.** The tx `receiver_id` in the NEAR transaction is the FT **contract** account. The actual token recipient is encoded in the `ft_transfer` call args as `receiver_id`. Mixing these causes tokens to be lost.

8. **`shouldDeposit` prepends `storage_deposit` action.** When `shouldDeposit === true`, a `storage_deposit` action is pushed to `tx.actions` BEFORE the `ft_transfer` action. Action order is significant — reversing it will fail on-chain.

9. **NEP-413 `signMessage` nonce must be exactly 32 bytes.** `signMessage` reads `data.nonce` as a `Buffer` and asserts `nonceArray.length !== 32`. The `MessagePayload` tag is hardcoded to `2147484061` (NEP-413 spec). Borsh-serialize the payload, SHA-256 hash the bytes, then sign the hash — do not sign the raw message string.

10. **`AddKey` with `FunctionCall` permission requires three sub-fields.** If `accessKeyUseFull === false`, all of `accessKeyReceiverId`, `accessKeyMethodNames`, and `accessKeyAllowance` MUST be present. Missing any rejects with `SignTxError`. `accessKeyAllowance` is a yoctoNEAR string passed to `new BN(...)`.

11. **`calcTxHash` hashes the unsigned transaction body.** It decodes the Base64 input as `SignedTransaction`, then computes `base.sha256(tx.transaction.encode())` — the SHA-256 of the Borsh-encoded `Transaction` (not the `SignedTransaction`). The result is Base58-encoded.

12. **Signing private-key formats are normalized, but account IDs are not keys.** `signTransaction` accepts `ed25519:<Base58>` and equivalent 32/64-byte hex private keys with optional `0x`/`0X`. The first 32 bytes are used to derive the signer public key and implicit account ID. This does not make base58 a valid account-ID format: `from`, `receiverId`, and contract fields remain named or 64-character lowercase-hex NEAR account IDs.

---

## 8. Test Conventions

All tests follow `describe('module') > test('scenario')` (two levels, no nested describes).

Test file location: `bu-packages/coin-near/tests/`

Standard fixtures:
```typescript
// ed25519: prefix + Base58(32-byte seed + 32-byte pubkey)
const validPrivateKey = 'ed25519:<Base58 string>';
// 64-char lowercase hex implicit account
const implicitAddress = '0123456789abcdef...'; // 64 chars
// named account
const namedAddress    = 'alice.near';
```

Test coverage required:
1. `getNewAddress`: `ed25519:` key, raw hex key, invalid key (rejects with `NewAddressError`)
2. `validAddress`: implicit account, named account, invalid string
3. `signTransaction` type=`0` (TransferNear): correct Base64 output, invalid address rejects
4. `signTransaction` type=`1` (TransferToken): with and without `shouldDeposit`
5. `signTransaction` type=`2` (DAppTx): single receiver, multiple actions
6. `signTransaction` type=`3` (DAppTxs): nonce increments per tx; returns array
7. `signTransaction` type=`4` (AddKey): FullAccess and FunctionCallAccess paths
8. `signTransaction` type=`5` (DelKey)
9. `signMessage`: valid 32-byte nonce signs correctly; non-32-byte nonce rejects
10. `calcTxHash`: Base58 output from Base64 signed tx

---

## 9. References

- NEAR Docs: https://docs.near.org/
- Transactions: https://docs.near.org/protocol/transactions
- Access Keys: https://docs.near.org/protocol/access-keys
- Implicit Accounts: https://docs.near.org/integrations/implicit-accounts
- NEP-413 (sign message): https://github.com/near/NEPs/blob/master/neps/nep-0413.md
- Borsh: https://borsh.io/
- Source: `bu-packages/coin-near/src/NearWallet.ts`, `transaction.ts`, `nearlib.ts`
