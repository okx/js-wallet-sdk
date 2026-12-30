# EOS.md — EOS (Vaulta) Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-eos`.**
> Read this before writing any code, types, or tests for the EOS package.
> Note: EOS is rebranding to Vaulta ($A). The SDK reflects the current EOS structure.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | secp256k1 (K1, default) |
| Also supported | secp256r1 (R1) and WebAuthn (WA) |
| Signature format | 65-byte compact recoverable ECDSA (recovery ID + R + S) |
| Signing digest | `SHA-256(chain_id || serialized_transaction || cfd_hash)` |
| Private key format | WIF-like base58, or `PVT_K1_`-prefixed typed format |
| Public key format | Legacy `EOS` + base58 (33-byte compressed); or `PUB_K1_` typed |
| Key encoding | Only compressed public keys (no uncompressed) |
| Context-free data | If absent: 32 zero bytes used as `cfd_hash` |

**Canonical K1 signatures**: EOS requires stricter canonicalization than low-S alone. The `r` value must not have unnecessary leading zeros; if generated signature is non-canonical, re-sign with a new RFC 6979 counter increment until canonical.

---

## 2. BIP44 Derivation Path

```
m/44'/194'/0'/0/{index}       ← EOS
m/44'/14001'/0'/0/{index}     ← WAX (WaxWallet subclass)
```

- SLIP44 coin type: **194** (EOS)
- `getDerivedPrivateKey` goes through `super.getDerivedPrivateKey` then wraps with `privateKeyToLegacyString({type: KeyType.k1, data: ...})`
- Result is a WIF-like string usable directly with `stringToPrivateKey`

---

## 3. Amount Unit

- **4 decimal places**: 1 EOS = 10,000 base units (smallest is 0.0001 EOS)
- Amount format MUST be `"<value> <SYMBOL>"` with exactly the correct decimal places, e.g. `"1.0000 EOS"`
- `getAmountString(amount, precision?, symbol?)` formats numbers into the required asset string; defaults: `precision=4`, `symbol='EOS'`
- `getTokenAmountString(amount, precision, symbol)` for custom tokens (all params required)
- **WAX** uses `precision=8`, `symbol='WAX'` (overridden in `WaxWallet`)

---

## 4. Transaction Model

Account-based with **named accounts** (NOT public-key addresses):
- Account names: up to 12 chars, lowercase `a-z`, digits `1-5`, period `.`
- Accounts must be explicitly created on-chain; they cannot be derived from a key pair alone
- EOS transactions contain an **array of actions**, not a single operation

Resource model (no per-tx gas fee):
- **CPU**: computation time; must be staked or rented
- **NET**: network bandwidth; must be staked or rented
- **RAM**: persistent storage; purchased on-chain Bancor market
- If resources are insufficient, the transaction fails — no fee is deducted

Transaction type dispatch in `signTransaction`:

| `param.data.type` | Behavior |
|-------------------|----------|
| `1` | Create account (`createAccount`) |
| `2` | Sign serialized transaction (`signSerializedTransaction`) |
| _(default)_ | Token transfer (`transfer`) |

---

## 5. SignTxParams.data Shape

```typescript
// Transfer (default type)
{
    type?: undefined;           // omit or any non-1/non-2 value
    from: string;              // EOS account name
    to: string;                // EOS account name (validated via checkName)
    amount: string | number;   // raw number, formatted by getAmountString
    precision?: number;        // decimal places (default 4)
    symbol?: string;           // token symbol (default 'EOS')
    memo: string;
    contract?: string;         // token contract (default eosio.token)
    common: {
        expiration: string;    // ISO8601 or unix timestamp (NOT block number)
        ref_block_num: number; // lower 16 bits of recent block number (TAPOS)
        ref_block_prefix: number; // lower 32 bits of block ID (TAPOS)
        // privateKey injected by signTransaction: [param.privateKey]
    };
}

// Create account (type === 1)
{
    type: 1;
    creator: string;
    newAccount: string;
    pubKey: string;           // public key string for new account
    buyRam: { quantity: string | number; ... };
    delegate: { stakeNet: string | number; stakeCPU: string | number; ... };
    common: { /* same as above */ };
}

// Sign serialized (type === 2)
{
    type: 2;
    chainId: string;           // 32-byte hex chain ID
    serializedTransaction: Uint8Array | string;
    requiredKeys?: string[];   // if present, one private key per required key
}
```

**`getNewAddress`** returns `{ address: '', publicKey: 'EOS...' }` — address is empty string because EOS has no address; the public key is the identifier.

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getDerivedPath` | ✅ | `m/44'/194'/0'/0/${index}` |
| `getRandomPrivateKey` | ✅ | Returns WIF-like K1 string via `privateKeyToLegacyString` |
| `getDerivedPrivateKey` | ✅ | BIP-32 child → K1 WIF-like string |
| `validPrivateKey` | ✅ | `stringToPrivateKey` + length check + non-zero |
| `getNewAddress` | ✅ | Returns `{address: '', publicKey: 'EOS...'}` |
| `validAddress` | ✅ | `checkName(address)` — validates EOS name format |
| `signTransaction` | ✅ | Types 1, 2, and default (transfer) |
| `signCommonMsg` | ✅ | secp256k1; appends publicKey hex to sig: `${sig},${pubKeyHex}` |
| `calcTxHash` | ✅ | `getTxId(tx)` from `./index` |
| `signMessage` | ❌ | Not implemented |
| `getMPCRawTransaction` | ❌ | Not implemented |
| `estimateFee` | ❌ | N/A (resource model, no gas fee) |

`WaxWallet` extends `EosWallet` with `precision=8`, `symbol='WAX'`, path `m/44'/14001'/0'/0/${index}`.

---

## 7. Known Quirks

1. **Address is empty string**: `getNewAddress` returns `{address: '', publicKey: 'EOS...'}`. EOS has no cryptographic address; the public key is used to set up an account via an on-chain transaction. Never treat the `address` field as a valid EOS account name — it is intentionally empty.

2. **Amount MUST include symbol suffix and correct decimal count**: `"1.0000 EOS"` is valid; `"1 EOS"`, `"1.0 EOS"`, and `"1.00000 EOS"` are all rejected by the `eosio.token` contract. Use `getAmountString()` to format; NEVER hardcode.

3. **Expiration is a Unix timestamp, not a block number**: Unlike XRP's `LastLedgerSequence` or Cardano's slot TTL, EOS `expiration` is a Unix timestamp (seconds). Default recommendation is `now + 60 seconds`; maximum is `now + 3600 seconds`.

4. **TAPOS binds transactions to a specific fork**: `ref_block_num` and `ref_block_prefix` must reference a recent block. This prevents the transaction from being valid on any fork that doesn't include that block. Always fetch fresh TAPOS values before signing.

5. **Chain ID is in the signing digest, not in the transaction body**: `signing_digest = SHA-256(chain_id || serialized_tx || cfd_hash)`. The chain ID does NOT appear in the serialized transaction or the transaction ID. Verifiers must know the chain ID out-of-band. Using the wrong chain ID produces valid-looking but unusable signatures.

6. **`signCommonMsg` appends public key to signature**: The return value is `"${sig},${pubKeyHex}"` — a comma-separated string. Callers must split on `','` to extract the signature and public key separately.

7. **K1 signatures require canonical form — may loop**: The K1 signing loop rejects non-canonical signatures and retries with a new RFC 6979 nonce counter until the `r` and `s` values satisfy EOS canonical constraints (beyond standard low-S). This is a consensus rule.

8. **Type 2 allows signing pre-serialized transactions**: If `param.data.type === 2`, the SDK calls `signSerializedTransaction(chainId, privateKeys, serializedTransaction)`. `requiredKeys` determines how many copies of `param.privateKey` are injected into the `privateKeys` array (one per required key). If `requiredKeys` is absent, a single private key is used.

---

## 8. Test Conventions

All tests follow `describe('module') > test('scenario')` (two levels only).

Standard test fixtures:
```typescript
const validPrivateKey = '<WIF-like-K1-string>';   // 'PVT_K1_...' or legacy WIF
const validAccountName = 'eosio.token';
const eosMainnetChainId = 'aca376f206b8fc25a6ed44dbdc66547c36c6c33e3a119ffbeaef943642f0e906';
```

Coverage required:
1. `getNewAddress`: returns empty address and `EOS...` public key
2. `validAddress`: valid 12-char account name accepted; numbers >5, uppercase, >12 chars rejected
3. `signTransaction` default (transfer): validates `to` address; returns signed transaction object
4. `signTransaction` type=2: returns `{signatures, serializedTransaction}`
5. `getAmountString`: formats `1` as `"1.0000 EOS"` for default params
6. `getTokenAmountString`: custom precision and symbol
7. `calcTxHash`: returns transaction hash from parsed JSON

---

## 9. References

- EOS docs: https://docs.eosnetwork.com/
- AntelopeIO (leap): https://github.com/AntelopeIO/leap
- EOS Mainnet chain ID: `aca376f206b8fc25a6ed44dbdc66547c36c6c33e3a119ffbeaef943642f0e906`
- SLIP44 coin type: 194 (EOS), 14001 (WAX)
- Vaulta token swap: $EOS → $A at 1:1 (began May 2025)
- Source: `bu-packages/coin-eos/src/EosWallet.ts`, `./index`, `./types`
