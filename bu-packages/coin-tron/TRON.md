# TRON.md — Tron Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-tron`.**
> Read this before writing any code, types, or tests for the Tron package.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | secp256k1 (same as Ethereum) |
| Hash (tx signing) | SHA-256 (NOT Keccak-256) |
| Private key format | 32-byte hex string |
| Public key format | 65-byte uncompressed |
| Address format | Base58Check with `T` prefix (41-byte payload: `0x41` + 20-byte hash) |
| Address derivation | Last 20 bytes of Keccak-256(pubkey[1:]), then prepend `0x41`, Base58Check encode |

**CRITICAL**: Tron uses **Base58Check addresses starting with `T`** — NOT `0x` Ethereum-style hex addresses. NEVER pass an Ethereum-format address to Tron functions. NEVER pass a Tron address to Ethereum functions. The `validAddress` method rejects `0x`-prefixed addresses.

**CRITICAL**: Tron signs the SHA-256 hash of the serialized protobuf `raw_data`, not a Keccak-256 hash. Despite sharing secp256k1 with Ethereum, the hash algorithm is different.

---

## 2. BIP44 Derivation Path

```
m/44'/195'/0'/0/{index}
```

- SLIP44 coin type: **195** (Tron)
- Non-hardened at the index level

---

## 3. Amount Unit

- **sun**: 1 TRX = 1,000,000 sun (10^6); 6 decimal places
- All on-chain amounts in `TransferContract.amount` are integer sun values
- TRC-20 token amounts follow the token's own decimals (typically 6 or 18)
- MUST NOT use floating-point; use BigInt or BigNumber for sun arithmetic

---

## 4. Transaction Model

Tron uses an **account-based** model, but transaction serialization is **protobuf** — NOT Ethereum RLP.

### 4.1 Wire Format

```
protocol.Transaction {
    raw_data: Transaction.raw {
        contract:    [Contract]   // one or more contract calls
        expiration:  int64        // Unix ms; default ~60s after latest block
        timestamp:   int64        // creation timestamp (Unix ms)
        ref_block_bytes: bytes    // replay protection: block reference bytes
        ref_block_hash:  bytes    // replay protection: block reference hash
        fee_limit:   int64        // energy fee limit in sun (for TVM txs)
    }
    signature: [bytes]            // repeated; 65-byte signatures for multi-sig
}
```

**CRITICAL**: Protobuf serialization, NOT RLP. Do not use any RLP utilities on Tron transaction data.

### 4.2 Contract Types Implemented in SDK

| SDK `type` | Contract | Description |
|-----------|----------|-------------|
| `'transfer'` | `TransferContract` | TRX transfer: `owner_address`, `to_address`, `amount` (sun) |
| `'assetTransfer'` | `AssetTransferContract` | TRC-10 asset transfer |
| `'tokenTransfer'` | `TriggerSmartContract` | TRC-20 token transfer via ABI call |

### 4.3 Signing Flow

```
1. Construct raw_data (protobuf)
2. Serialize raw_data to bytes
3. SHA-256(serialized_raw_data) → 32-byte hash
4. secp256k1 ECDSA sign (deterministic k, low-s normalized)
5. 65-byte signature (r:32, s:32, v:1) appended to transaction.signature[]
```

### 4.4 Resource Model (Fees)

Tron does NOT use gas like Ethereum. Instead:

| Resource | Covers | What happens if insufficient |
|----------|--------|------------------------------|
| Bandwidth | Transaction byte size × price | TRX burned: `bytes × TRANSACTION_FEE` (1000 sun/byte default) |
| Energy | TVM execution (TRC-20 calls) | TRX burned: `energy × ENERGY_FEE` (100 sun/unit default) |

- Free bandwidth: 5000 units/day per account (for TRX transfers only)
- Accounts can stake TRX to obtain Bandwidth and Energy
- `fee_limit` field in `raw_data`: maximum TRX (in sun) allowed to burn for Energy; required for TVM calls

### 4.5 Replay Protection

- `ref_block_bytes` + `ref_block_hash`: bind transaction to a recent block; transactions referencing stale blocks are rejected
- `expiration`: transaction expires after this Unix millisecond timestamp (default ~60 seconds, max 24 hours)
- No Ethereum-style nonce field in protobuf transactions

---

## 5. SignTxParams.data Shape

```typescript
export type TrxSignParam = {
    type: 'transfer' | 'assetTransfer' | 'tokenTransfer';
    data:
        | TransferTransactionParams       // TRX native transfer
        | AssetTransferTransactionParams  // TRC-10
        | TokenTransferTransactionParams; // TRC-20
};

// TRX native transfer
interface TransferTransactionParams {
    toAddress: string;          // Base58Check 'T...' address
    fromAddress?: string;       // Base58Check 'T...' address (owner)
    amount: string;             // sun (integer string)
    // Fields from raw transaction provided by node (ref_block_bytes, ref_block_hash, expiration, etc.)
    [rawNodeFields: string]: any;
}

// TRC-20 token transfer
interface TokenTransferTransactionParams {
    toAddress: string;          // Base58Check 'T...' token recipient
    contractAddress: string;    // Base58Check 'T...' TRC-20 contract address
    amount: string;             // token units (respects token decimals)
    // Raw transaction fields from node
    [rawNodeFields: string]: any;
}
```

**Note**: Unlike Ethereum, Tron transactions require the raw transaction skeleton to be fetched from the node first (via `/wallet/createtransaction` or `/wallet/triggerconstantcontract`). The SDK signs the pre-constructed protobuf `raw_data` — it does NOT build the protobuf from scratch.

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getDerivedPath` | ✅ | `m/44'/195'/0'/0/{index}` |
| `getNewAddress` | ✅ | Returns `{address: 'T...', publicKey: hex}` |
| `validPrivateKey` | ✅ | 32-byte hex, non-zero check |
| `validAddress` | ✅ | `tron.validateAddress` — Base58Check T-prefix only |
| `signTransaction` | ✅ | `transfer`, `assetTransfer`, `tokenTransfer` |
| `signMessage` | ✅ | Tron message signing (`tron.signMessage`) |
| `verifyMessage` | ✅ | `tron.verifySignature` → recovers address |
| `ecRecover` | ✅ | Returns recovered Tron Base58Check address |
| `getAddressByPublicKey` | ✅ | `tron.addressFromPublic(pubKey)` |
| `getMPCRawTransaction` | ✅ | Delegates to `signTransaction` |
| `getMPCTransaction` | ✅ | `tron.getMPCTransaction(raw, sigs, pubKey)` |
| `getMPCRawMessage` | ✅ | `tron.getUnsignedMessage(type, msg, true)` |
| `getMPCSignedMessage` | ✅ | `tron.getMPCSignedMessage(hash, sigs, pubKey, type, msg)` |
| `calcTxHash` | ✅ | `tron.getTxIdBySignedTx(data)` if string; else sign+return hash |
| `getHardWareRawTransaction` | ✅ | Delegates to `signTransaction` |
| `getHardWareSignedTransaction` | ✅ | `tron.getHardwareTransaction(raw, sig)` |
| `getHardWareMessageHash` | ✅ | `tron.getUnsignedMessage(type, msg, true)` |
| `validSignedTransaction` | ✅ | `tron.validSignedTransaction(tx, pubKey)` |
| `signCommonMsg` | ❌ | Commented out |

---

## 7. Known Quirks

1. **Addresses are Base58Check, NEVER hex.** The `T`-prefix Base58Check address encodes a 41-byte payload (`0x41` + 20-byte hash). The internal hex representation uses the full 21-byte `41...` prefix. Use `TrxWallet.toHexAddress(base58addr)` and `TrxWallet.toBase58Address(hexAddr)` for conversions. NEVER pass a Tron address directly to Ethereum validation functions — they will reject it.

2. **SHA-256, not Keccak-256.** The transaction hash is `SHA-256(protobuf_bytes)`. Using Keccak-256 (Ethereum default) will produce an invalid signature that nodes reject silently (wrong hash signed).

3. **Protobuf, not RLP.** Transaction serialization is Google Protocol Buffers. The `raw_data` bytes are protobuf-encoded. Do NOT apply any `rlp.encode` / `rlp.decode` to Tron data.

4. **No nonce field.** Tron protobuf transactions have no `nonce`. Replay protection is via `ref_block_bytes`/`ref_block_hash` (block reference) + `expiration` timestamp. Same-sender double-spend is prevented by the block reference invalidating old transactions when they reference a pruned block.

5. **TRC-20 transfers require an energy fee limit (`fee_limit`).** For `tokenTransfer` (TVM call via `TriggerSmartContract`), the `fee_limit` field must be set in `raw_data`. It specifies the maximum TRX (sun) allowed to burn for Energy. Omitting it causes node rejection. Typical value: 15,000,000 sun (15 TRX).

6. **`privateKey` may have `0x` or `0X` prefix.** `getNewAddress` explicitly strips `0x`/`0X` prefixes. Private key validation uses `base.validateHexString` which accepts either form. All internal functions then work with the unprefixed 64-char hex string.

7. **`calcTxHash` has a dual mode.** If `param.data` is a string, it calls `tron.getTxIdBySignedTx(data)` directly. If `param.data` is an object, it signs the transaction first then returns the hash. This dual behavior means callers must pass the correct type.

8. **Multi-sig via `signature[]` array.** The protobuf `Transaction.signature` is a `repeated bytes` field. Each 65-byte entry is one signer's signature. Protocol-level permissions (Owner, Active, etc.) with thresholds and weights are defined in the account model. Our SDK handles the single-signer case only.

9. **EVM JSON-RPC coexists but is separate.** TronGrid exposes an EVM JSON-RPC endpoint (`https://api.trongrid.io/jsonrpc`). This uses `0x`-prefixed hex addresses and EIP-155 chain ID `0x2b6653dc`. Do NOT mix the EVM JSON-RPC path with the native protobuf path — they are entirely separate APIs with different address formats and serialization.

10. **Transaction expiration is node-provided.** When building a transaction via `tron.transfer(...)`, the node returns a pre-built `raw_data` that includes `expiration`, `ref_block_bytes`, and `ref_block_hash`. The SDK signs this node-provided data without modifying expiration. Hardcoding expiration values is wrong — they must come from the node at tx creation time.

---

## 8. Test Conventions

All tests follow `describe('module') > test('scenario')` (two levels only).

Standard fixtures:
```typescript
const validPrivateKey  = '<32-byte hex, no 0x>';
const validTronAddress = 'T<Base58Check string>';   // e.g. 'TJRabPrwbZy45sbavfcjinPJC18kjpRTv8'
const invalidEthAddr   = '0x<40 hex>';              // must be REJECTED by validAddress
```

Test coverage required:
1. `getNewAddress`: address starts with `T`, publicKey is hex
2. `validAddress`: accepts `T...` Base58Check; rejects `0x...` Ethereum format
3. `signTransaction` with `type='transfer'`: verify protobuf output, not RLP
4. `signTransaction` with `type='tokenTransfer'`: verify ABI-encoded call in `data` field
5. `calcTxHash` both modes: string input and object input
6. Address conversion: `toHexAddress` ↔ `toBase58Address` round-trip

---

## 9. References

- TRON documentation: https://developers.tron.network/
- TRON GitHub (java-tron): https://github.com/tronprotocol/java-tron
- Tron.proto: https://github.com/tronprotocol/java-tron/blob/master/protocol/src/main/protos/core/Tron.proto
- Resource model: https://tronprotocol.github.io/documentation-en/mechanism-algorithm/resource/
- Source: `bu-packages/coin-tron/src/TrxWallet.ts`
