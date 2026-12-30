# KASPA.md — Kaspa Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-kaspa`.**
> Read this before writing any code, types, or tests for the Kaspa package.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | secp256k1 |
| Default algorithm | **Schnorr** (BIP-340-like, 64 bytes, 32-byte x-only pubkey) |
| Legacy algorithm | ECDSA (DER-encoded, variable length, 33-byte compressed pubkey) |
| Sighash function | Blake2b-256 with domain personalization key `"TransactionSigningHash"` (Schnorr) |
| ECDSA sighash | Double-SHA256 with domain key `"TransactionSigningHashECDSA"` |
| Private key format | 32-byte hex |
| Public key format (Schnorr) | 32-byte hex (x-only) |
| Public key format (ECDSA) | 33-byte hex (compressed, `02`/`03` prefix) |

**SigHash type** (1 byte): `0x01` = All (default), `0x02` = None, `0x04` = Single, `0x80` = AnyOneCanPay modifier.

The sighash commits to 18 fields per input, including the specific UTXO's `TransactionID`, `Index`, `ScriptPubKey`, and `Value` — binding the signature to exactly one UTXO.

---

## 2. BIP44 Derivation Path

```
m/44'/111111'/0'/0/{index}    ← Gen1 (current, active)
m/44'/972'/0'/0/{index}       ← Gen0 (deprecated, legacy wallets only)
```

- SLIP44 coin type: **111111** (Gen1, non-standard)
- `getDerivedPath` returns `m/44'/111111'/0'/0/${index}`
- Gen0 (coin type `972`) is deprecated; may be encountered in older wallets
- Multisig wallets use purpose `45'` instead of `44'`

---

## 3. Amount Unit

- **Sompi**: 1 KAS = 100,000,000 sompi (8 decimal places, same ratio as Bitcoin satoshi)
- Constant in source: `SOMPI_PER_KASPA = 100_000_000`
- Output values are unsigned 64-bit integers in sompi
- Fee is specified in `TxData.fee` as a string in sompi; the source uses `fee: string; // input count * 10000` as a comment, indicating per-input fee calculation

---

## 4. Transaction Model

UTXO-based (similar to Bitcoin but on a **blockDAG**):
- Multiple blocks can be produced simultaneously; GHOSTDAG orders them into a total order
- Transaction inputs reference specific UTXOs by `(transactionId, index)`
- No global nonce; replay protection is inherent (each UTXO spendable only once)
- Locktime values reference **DAA score** (not traditional block height)

**Key data types** (from `./transaction`):

```typescript
interface Input {
    txId: string;          // UTXO transaction ID (Blake2b hash)
    vOut: number;          // output index
    address: string;       // kaspa:... address of this UTXO
    amount: string | number; // sompi
}

interface Output {
    address: string;       // kaspa:... recipient address
    amount: string;        // sompi
}

interface TxData {
    inputs: Input[];
    outputs: Output[];
    address: string;       // change address (kaspa:...)
    fee: string;           // total fee in sompi
    dustSize?: string;     // minimum output amount in sompi
}
```

Signing domain separation key: `Buffer.from('TransactionSigningHash')` (from source).

---

## 5. SignTxParams.data Shape

`signTransaction` takes `param.data` as `TxData` directly (no type discriminator):

```typescript
// param.data shape:
{
    inputs: Input[];    // UTXOs to spend; each must have a valid kaspa: address
    outputs: Output[];  // recipient addresses and amounts in sompi
    address: string;    // change address (kaspa:...) — validated before signing
    fee: string;        // fee in sompi
    dustSize?: string;  // optional minimum output threshold
}
```

`calcTxHash` takes either a string (JSON-parsed to extract `.transaction`) or an object with `.transaction` key.

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getDerivedPath` | ✅ | `m/44'/111111'/0'/0/${index}` |
| `getNewAddress` | ✅ | Returns `{address: "kaspa:...", publicKey: hex}` |
| `validPrivateKey` | ✅ | `checkPrvKey(privateKey)` from `./address` |
| `validAddress` | ✅ | `validateAddress(address)` — checks `kaspa:` prefix and bech32 validity |
| `signTransaction` | ✅ | Validates all output and change addresses; calls `transfer(data, privateKey)` |
| `calcTxHash` | ✅ | Blake2b-256 of transaction fields; extracts `.transaction` from param |
| `signMessage` | ✅ | `signMessage(message, privateKey)` from `./transaction` |
| `signCommonMsg` | ❌ | Commented out; NOT implemented |
| `getMPCRawTransaction` | ❌ | Not implemented |
| `estimateFee` | ❌ | Not implemented |
| `getDerivedPrivateKey` | ❌ | Not overridden; relies on `BaseWallet` default |

---

## 7. Known Quirks

1. **Schnorr signatures, NOT ECDSA by default**: Kaspa addresses of version `0x00` (P2PK Schnorr) use `OP_CHECKSIG` with 64-byte Schnorr signatures and 32-byte x-only public keys. ECDSA addresses (version `0x01`) use `OP_CHECKSIGECDSA`. The wallet generates Schnorr addresses by default. Passing a Schnorr address to an ECDSA signing routine produces an invalid signature.

2. **Blake2b-256 sighash with domain key**: The signing hash uses `Blake2b-256` keyed with the ASCII string `"TransactionSigningHash"` (from `TransactionSigningHashKey = Buffer.from('TransactionSigningHash')`). This is NOT double-SHA256 (Bitcoin). Do NOT substitute SHA-256 for the sighash computation.

3. **blockDAG ≠ blockchain**: Multiple blocks can exist at the same "height" simultaneously. GHOSTDAG establishes total ordering. Finality is measured by DAA score (12 hours / ~432,000 blocks post-Crescendo at 10 BPS). Do not use block height directly for locktime or confirmation tracking.

4. **Address format uses colon separator**: `kaspa:q...` (NOT `kaspa1q...` like Bitcoin's `bc1q...`). The human-readable part (HRP) is `kaspa` followed by a literal colon. Address validation must account for this colon-based Bech32 variant.

5. **All output and change addresses are validated before signing**: `signTransaction` iterates over all `txData.outputs` and also validates `txData.address` (the change address). If any address is invalid, the method rejects with `ValidAddressError`. This is stricter than many UTXO wallets.

6. **Fee is based on transaction mass, not byte count alone**: Mass = compute mass + transient storage mass + persistent storage mass (KIP-0009). The comment in source (`// input count * 10000`) hints at a common approximation, but the actual fee should be calculated using the mass formula. A too-low fee causes the transaction to be rejected by the mempool.

7. **`calcTxHash` parses the nested `.transaction` field**: The `calcTxHash` param can be either a JSON string (parsed to extract `.transaction`) or an object with a `.transaction` key. Do NOT pass a raw transaction object without the wrapper; the method will fail.

8. **`signCommonMsg` is commented out**: The method is explicitly disabled in source. Do not call it. Callers requiring common message signing must use `signMessage` instead.

9. **Post-Crescendo: 10 BPS changes timing**: After the Crescendo hardfork (May 5, 2025), block time is 100ms (10 blocks/second). Finality depth is now ~432,000 blocks for the same 12-hour security window. All maturity/confirmation counts scaled accordingly.

---

## 8. Test Conventions

All tests follow `describe('module') > test('scenario')` (two levels only).

Standard test fixtures:
```typescript
const validPrivateKey = '<32-byte-hex>';       // raw secp256k1 private key
const validAddress    = 'kaspa:q<bech32>';     // kaspa: prefix required
const changeAddress   = 'kaspa:q<bech32>';
```

Coverage required:
1. `getNewAddress`: returns `kaspa:...` address and hex public key
2. `validAddress`: `kaspa:...` accepted; `kaspatest:...` rejected on mainnet; invalid chars rejected
3. `signTransaction`: valid TxData returns signed transaction object
4. `signTransaction`: invalid output address rejects with `ValidAddressError`
5. `signTransaction`: invalid change address rejects with `ValidAddressError`
6. `calcTxHash`: hash from `{transaction: {...}}` wrapper object
7. `signMessage`: returns signed message string
8. `validPrivateKey`: all-zero key rejected; valid key accepted

---

## 9. References

- Kaspa docs: https://docs.kaspa.org/
- rusty-kaspa (Rust): https://github.com/kaspanet/rusty-kaspa
- BIP-143-like sighash spec: https://github.com/kaspanet/docs/blob/main/Specs/BIP143-like%20SigHashes.md
- GHOSTDAG consensus: https://wiki.kaspa.org/
- SLIP44 coin type: 111111 (Gen1); 972 (Gen0, deprecated)
- Crescendo hardfork: activated May 5, 2025 (DAA score 110,165,000)
- Source: `bu-packages/coin-kaspa/src/KaspaWallet.ts`, `./address`, `./transaction`
