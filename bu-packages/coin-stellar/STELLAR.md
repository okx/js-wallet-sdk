# STELLAR.md — Stellar Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-stellar`.**
> Read this before writing any code, types, or tests for the Stellar package.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | Ed25519 (RFC 8032) |
| Private key format | StrKey-encoded secret seed (`S...` prefix, base32 + CRC-16); 32 bytes raw |
| Public key format | StrKey-encoded public key (`G...` prefix, 56 chars); 32 bytes raw |
| Address format | Same as public key: `G...` (56 chars); muxed accounts `M...` (69 chars) |
| Signature size | 64 bytes |
| Signature hint | Last 4 bytes of the 32-byte public key (stored in `DecoratedSignature`) |
| Serialization | XDR (External Data Representation, RFC 4506) |
| Signing digest | `SHA-256(XDR_serialize(TransactionSignaturePayload))` |

**StrKey encoding** is custom base32 with CRC-16 checksum — NOT standard Base32, NOT Bitcoin base58.
`Keypair.fromSecret(privateKey)` accepts the `S...` StrKey; `k.rawSecretKey()` extracts the 32-byte seed.

---

## 2. BIP44 Derivation Path

```
m/44'/148'/{index}'
```

- SLIP44 coin type: **148**
- All three path levels are **hardened** (Ed25519 requires fully hardened paths per SLIP-0010)
- Reference: SEP-0005 (https://github.com/Lobstrco/stellar-protocol/blob/8cfe955ad6ecf4ce8763ee702eddd5fec882bc92/ecosystem/sep-0005.md)

---

## 3. Amount Unit

- **Stroop**: 1 XLM = 10,000,000 stroops (7 decimal places)
- The Stellar SDK's `Operation.payment()` takes amounts as **decimal strings** (e.g., `"1.5000000"`)
- `convertWithDecimals(rawAmount, decimals)` converts from internal integer form to the SDK's decimal string
- Minimum account balance: `(2 + num_subentries) * 0.5 XLM`; locked, cannot be spent
- Base fee: 100 stroops per operation (surge pricing may increase this)

---

## 4. Transaction Model

Account-based. A Stellar transaction contains **one or more operations** (not a single op):

| Operation type | `txParam.type` | Description |
|----------------|----------------|-------------|
| `'transfer'` | `transfer` | `Operation.payment()` for XLM or issued asset |
| `'changeTrust'` | `changeTrust` | `Operation.changeTrust()` to establish a trust line |

**Network passphrase** is baked into every signing payload. The SHA-256 of the passphrase is the `networkId`:
- Mainnet: `Public Global Stellar Network ; September 2015`
- Testnet: `Test SDF Network ; September 2015`

Sequence number: per-account, must be exactly `current_sequence + 1`. Fetch before signing.

---

## 5. SignTxParams.data Shape

```typescript
interface StellarTxParam {
    type: 'transfer' | 'changeTrust';
    source: string;           // G-address of the source account
    sequence: string;         // current account sequence number (string)
    fee: string;              // fee in stroops as string
    decimals: number;         // REQUIRED; used by convertWithDecimals
    memo?: string;            // optional text memo (≤28 bytes); Memo.text()
    networkPassphrase?: string; // defaults to... (SDK must supply one)

    // transfer only:
    toAddress?: string;       // G-address or M-address of recipient
    amount?: string;          // XLM amount (when no asset)
    asset?: {                 // non-XLM token
        assetName: string;    // e.g. 'USDC'
        issuer: string;       // G-address of the token issuer
        amount: string;
    };
    createAccount?: {         // createAccount operation (unused in current impl)
        accountAddress: string;
        startingBalance: string;
    };

    // changeTrust only:
    // asset.assetName + asset.issuer + asset.amount (trust line limit)

    // Preconditions (CAP-0021):
    timebounds?: { minTime?: Date|number|string; maxTime?: Date|number|string };
    ledgerbounds?: { minLedger?: number; maxLedger?: number };
    minAccountSequence?: string;
    minAccountSequenceAge?: number;
    minAccountSequenceLedgerGap?: number;
    extraSigners?: string[];
}
```

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getDerivedPath` | ✅ | `m/44'/148'/${index}'` |
| `getRandomPrivateKey` | ✅ | Returns `S...` StrKey secret; raw ed25519 random seed |
| `getDerivedPrivateKey` | ✅ | SLIP-0010 hardened; returns `S...` StrKey |
| `validPrivateKey` | ✅ | `Keypair.fromSecret()`; rejects all-zero raw key |
| `getNewAddress` | ✅ | Returns `{address: "G...", publicKey: hex}` |
| `getMuxedAddress` | ✅ | Encodes G-address + uint64 id into `M...` address |
| `validAddress` | ✅ | Accepts `G...` (Ed25519 pubkey) and `M...` (muxed) |
| `signTransaction` | ✅ | Builds XDR transaction; signs with `Keypair`; returns XDR base64 |
| `calcTxHash` | ✅ | `TransactionBuilder.fromXDR(tx, passphrase).hash()` → hex |
| `signCommonMsg` | ✅ | Ed25519, extracts raw seed via `k.rawSecretKey()` |
| `signMessage` | ❌ | Returns `NotImplementedError` (SEP-0043 not implemented) |
| `getMPCRawTransaction` | ❌ | Not implemented |
| `estimateFee` | ❌ | Not implemented |

---

## 7. Known Quirks

1. **XDR serialization — not JSON, not RLP**: ALL transaction fields are encoded in XDR. The `stellar-base` / `@stellar/stellar-base` library handles encoding. Constructing transactions manually without XDR will produce an unparseable payload.

2. **`decimals` field is REQUIRED**: If `txParam.decimals` is `0` or falsy, `signTransaction` rejects with `'missing decimals'`. Always supply `decimals` even for XLM (pass `7`).

3. **Trust lines must exist before receiving non-XLM assets**: Recipients who have not established a trust line for an issued asset (`Operation.changeTrust`) CANNOT receive that asset. The `changeTrust` tx type exists specifically to set this up. NEVER assume a trust line exists.

4. **Network passphrase provides cross-chain replay protection**: The passphrase string (not a numeric chain ID) is SHA-256 hashed into every signing payload as `networkId`. Signing with the wrong passphrase produces an invalid signature on the target network. Always pass the correct `networkPassphrase` in `StellarTxParam`.

5. **Sequence number is per-account and must be exact**: `current_account_sequence + 1`. Unlike nonce-based chains, the sequence must be fetched from the Stellar Horizon API (`/accounts/{address}`) immediately before building the transaction. Using a stale sequence causes rejection.

6. **`timebounds` defaults to `{minTime: 0, maxTime: 0}`**: When `txParam.timebounds` is omitted, the SDK defaults to `{ minTime: 0, maxTime: 0 }`, which means no time restriction. For production, set `maxTime` to a future Unix timestamp to limit validity window.

7. **Memo has strict type requirements**: Memo has five types: `none`, `text` (≤28 bytes UTF-8), `id` (uint64), `hash` (32 bytes), `return` (32 bytes). The SDK currently constructs `Memo.text(txParam.memo)` if `memo` is present, or `Memo.none()` otherwise. Non-text memo types require direct construction via `Memo.id()`, `Memo.hash()`, etc.

8. **`signMessage` is NOT implemented**: The method returns `NotImplementedError`. For personal message signing, `signCommonMsg` handles the common wallet signature flow via raw Ed25519. SEP-0043 message signing is pending.

9. **Muxed accounts share sequence space with the base G-address**: Two transactions from different muxed IDs of the same G-address share the same sequence number counter. The muxed ID is a routing hint; the ledger tracks sequence per G-address only.

---

## 8. Test Conventions

All tests follow `describe('module') > test('scenario')` (two levels only).

Standard test fixtures:
```typescript
const validPrivateKey = 'S<base32-secret>';       // S-prefix StrKey
const validAddress    = 'G<56-char-base32>';      // G-prefix StrKey
const issuerAddress   = 'G<56-char-base32>';
const networkPassphrase = 'Public Global Stellar Network ; September 2015';
```

Coverage required:
1. `getNewAddress`: returns `G...` address and hex public key
2. `validAddress`: `G...` accepted; `M...` muxed accepted; `S...` private key rejected
3. `signTransaction` type=`'transfer'` XLM: returns XDR base64 string
4. `signTransaction` type=`'transfer'` with asset: non-XLM payment with trust line context
5. `signTransaction` type=`'changeTrust'`: establishes trust line
6. `signTransaction` missing `decimals`: rejects with `'missing decimals'`
7. `calcTxHash`: consistent hex hash from XDR blob
8. `getMuxedAddress`: produces `M...` address from G-address + id

---

## 9. References

- Stellar docs: https://developers.stellar.org/docs
- SEP-0005 derivation: https://github.com/Lobstrco/stellar-protocol/blob/master/ecosystem/sep-0005.md
- XDR spec: https://github.com/stellar/stellar-core/blob/master/src/xdr/Stellar-transaction.x
- Network passphrases: mainnet `Public Global Stellar Network ; September 2015`
- StrKey encoding: https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0023.md
- SLIP44 coin type: 148
- Source: `bu-packages/coin-stellar/src/StellarWallet.ts`, `./lib`, `./utils`
