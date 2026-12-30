# XRP.md — XRP Ledger Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-xrp`.**
> Read this before writing any code, types, or tests for the XRP package.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | secp256k1 (default) OR ed25519 |
| Hash (address derivation) | SHA-256 then RIPEMD-160 of compressed public key |
| Private key format | 66-char hex string with prefix: `00` (secp256k1) or `ED` (ed25519) |
| Public key format | 66-char hex string (33 bytes compressed), prefix `02`/`03` for secp256k1, `ED` for ed25519 |
| Address format | Ripple base58Check; classic `r`-prefix (25-35 chars); X-address starts with `X` (mainnet) or `T` (testnet) |

**Algorithm detection** — `isEd25519PrivateKey` checks whether the private key begins with `PREFIX_ED25519` (`ED`).
When calling low-level sign/verify after detection, the `0xED` prefix byte MUST be stripped (`.slice(2)`); failure produces an invalid signature.

**Private key prefixes (from `./const`):**
```
PREFIX_ED25519   = 'ED'
PREFIX_SECP256K1 = '00'
```

---

## 2. BIP44 Derivation Path

```
m/44'/144'/0'/0/{index}
```

- SLIP44 coin type: **144**
- `index` = 0-based account index (non-hardened)
- secp256k1 standard BIP-32 derivation; Ed25519 requires SLIP-0010 (hardened paths)

---

## 3. Amount Unit

- **Drop**: 1 XRP = 1,000,000 drops (6 decimals)
- All amounts passed to the XRP Ledger protocol are **integer strings** (e.g., `"1000000"`)
- NEVER use JavaScript `number` for amounts — values can exceed `Number.MAX_SAFE_INTEGER`
- Account base reserve: 1 XRP (1,000,000 drops) locked; spendable balance = `balance - base_reserve - (ownerCount * 200000)`

---

## 4. Transaction Model

Account-based, NOT UTXO. Each account has:
- A classic address (`r...`) derived from a public key
- A monotonically increasing **Sequence number** (starts at 1 on first funding)
- An XRP balance in drops
- An `ownerCount` affecting the reserve

Transaction types relevant to the signing service:

| TransactionType | Description |
|-----------------|-------------|
| `Payment` | Send XRP or issued tokens |
| `TrustSet` | Create or modify a trust line for issued tokens |
| `AccountSet` | Set account flags (e.g., RequireDest, DisableMaster) |
| `AccountDelete` | Delete account; special fee 2,000,000 drops |

---

## 5. SignTxParams.data Shape

```typescript
// XrpParam (from ./common)
interface XrpParam {
    TransactionType: string;   // e.g. 'Payment'
    Account: string;           // sender r-address
    Destination: string;       // recipient r-address or X-address
    Amount: string;            // drops as string integer
    Fee: string;               // drops as string integer (min 10 drops)
    Sequence: number;          // account sequence (fetched from ledger)
    LastLedgerSequence?: number; // expiry ledger index; STRONGLY recommended
    DestinationTag?: number;   // uint32; required for exchanges
    Memos?: Array<{Memo: {MemoData?: string; MemoType?: string; MemoFormat?: string}}>;
    Flags?: number;
    // ... other per-type fields
}
```

**convertTxParam** normalizes XrpParam before passing to `wallet.sign()`.
**createWallet(privateKey, addressType?)** constructs an xrpl `Wallet` from either format.

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getDerivedPath` | ✅ | `m/44'/144'/0'/0/${index}` |
| `getRandomPrivateKey` | ✅ | Via `Wallet.generate()`, returns prefixed hex |
| `getDerivedPrivateKey` | ✅ | Via `Wallet.fromMnemonic()` with hdPath |
| `validPrivateKey` | ✅ | Checks prefix (`ED`/`00`) and non-zero bytes |
| `getNewAddress` | ✅ | Returns `{address: "r...", publicKey: "..."}` |
| `signTransaction` | ✅ | Creates `Wallet`, calls `wallet.sign(tx)` |
| `validAddress` | ✅ | Accepts `r...` and `X...`; rejects `T...` testnet |
| `calcTxHash` | ✅ | `hashes.hashSignedTx(data)` from `xrpl` |
| `signMessage` | ✅ | Signs hex payload via `ripple-keypairs` `sign()` |
| `verifyMessage` | ✅ | `verify(payload, sig, publicKey)` |
| `signCommonMsg` | ✅ | Dispatches ED25519 or Secp256k1 via `isEd25519PrivateKey` |
| `getMPCRawTransaction` | ❌ | Not implemented |
| `estimateFee` | ❌ | Not implemented |

---

## 7. Known Quirks

1. **Dual algorithm, prefix-encoded private key**: XRP private keys are 66 hex chars (33 bytes). The first byte is either `0x00` (secp256k1) or `0xED` (ed25519). This prefix MUST NOT be stripped when storing or passing the key between SDK methods; it encodes which algorithm to use. Only strip it when calling raw sign/verify primitives.

2. **Sequence is NOT a nonce starting at 0**: XRPL Sequence starts at **1** when an account is first funded. Submitting `Sequence: 0` always fails. Always fetch the current sequence from `account_info` RPC before signing.

3. **LastLedgerSequence is required in production**: Without it, a signed transaction can remain valid indefinitely if not included. Set to `currentLedger + 4` (roughly 12–20 seconds). `tefMAX_LEDGER` is returned if the window expires.

4. **DestinationTag is silently optional — until it isn't**: Many exchanges set `asfRequireDest` on their receiving accounts. A payment without `DestinationTag` to such an account fails with `tecDST_TAG_NEEDED`. AI commonly omits this field. Always pass `DestinationTag` when the recipient requires it.

5. **Ripple base58 alphabet differs from Bitcoin base58**: The alphabet is `rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz`. Using a Bitcoin base58 decoder on an XRP address (or vice versa) produces garbage silently. Never reuse Bitcoin address validation logic.

6. **X-addresses encode a destination tag**: An X-address (`X...`) bundles the classic r-address and an optional destination tag. The XRP Ledger protocol only understands classic r-addresses. Wallets must decode X-addresses to extract `(classicAddress, destinationTag)` before constructing transactions. Testnet X-addresses start with `T` and are rejected by `validAddress`.

7. **Fee is burned exactly — no refund**: Unlike Ethereum's gas-overpayment refund, XRP destroys the exact `Fee` specified. Overpaying wastes XRP. Minimum fee is 10 drops for standard transactions; `AccountDelete` costs a fixed 2,000,000 drops.

8. **SHA-512 Half for secp256k1 signing**: The signing library hashes `STX\0 || serialized_fields` using SHA-512 then takes the first 32 bytes before ECDSA. For Ed25519 the raw bytes are passed directly (Ed25519 hashes internally). Do not double-hash.

9. **signCommonMsg key extraction**: `signCommonMsg` calls `createWallet` then uses `w.privateKey.slice(2)` as `privateKeyHex` (stripping the `00` or `ED` prefix byte) and dispatches `SignType.ED25519` or `SignType.Secp256k1` accordingly. If `w.privateKey.length != 66` the method rejects immediately.

10. **Black-hole addresses must never be used as destinations**: Addresses like `rrrrrrrrrrrrrrrrrrrrrhoLvTp` (Account Zero) have no known private key. XRP sent to them is permanently lost.

---

## 8. Test Conventions

All tests follow `describe('module') > test('scenario')` (two levels only).

Standard test fixtures:
```typescript
const secp256k1PrivKey = '00<32-byte-hex>';   // prefix '00'
const ed25519PrivKey   = 'ED<32-byte-hex>';   // prefix 'ED'
const validAddress     = 'rDTXLQ7ZKZVKz33zJbHjgVShjsBnqMBhmN';
```

Coverage required:
1. `validPrivateKey`: secp256k1 and ed25519 keys accepted; all-zero rejected; wrong prefix rejected
2. `getNewAddress`: returns `r...` address and hex public key for both key types
3. `signTransaction`: Payment with and without DestinationTag; verify result has `tx_blob` and `hash`
4. `validAddress`: `r...` accepted; `X...` accepted; `T...` testnet rejected; invalid chars rejected
5. `calcTxHash`: round-trip with signed blob from `signTransaction`
6. `signCommonMsg`: correct SignType dispatched per key prefix
7. `verifyMessage`: signed message verifies with matching public key

---

## 9. References

- XRP Ledger docs: https://xrpl.org/docs/
- BIP-44 / SLIP-44: coin type 144
- Ripple base58 alphabet: `rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz`
- XRPL binary codec / signing: `ripple-binary-codec`, signing prefix `0x53545800` ("STX\0")
- Hash prefix for txID: `0x54584E00` ("TXN\0"), via `hashes.hashSignedTx`
- x-address spec: https://github.com/intelliot/x-address-proposal
- Source: `bu-packages/coin-xrp/src/XrpWallet.ts`, `./common`, `./const`
