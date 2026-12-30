# NOSTR.md — Nostr Assets Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-nostrassets`.**
> Read this before writing any code, types, or tests for the Nostr Assets package.
> No external signature-knowledge files are available — all facts are derived from source code.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | secp256k1 |
| Signature algorithm | **Schnorr** (BIP-340; via `signUtil.schnorr.secp256k1.schnorr`) |
| Private key (raw) | 32-byte hex string |
| Private key (SDK format) | Bech32 with HRP `nsec` (see below) |
| Public key (raw) | 32-byte hex string (x-only, same as BIP-340) |
| Public key (SDK format) | Bech32 with HRP `npub` — this IS the "address" |
| Event ID | SHA-256 of the canonical JSON serialization of the event |
| Event signature | Schnorr over `event.id` (the 32-byte hash hex) |

**Private key encoding** (`nsec`): `base.toBech32('nsec', rawBytes)`. All SDK methods that accept a private key expect the `nsec` bech32 form, not a raw hex string.

**Public key / address** (`npub`): `npubEncode(hexPubKey)` = `base.toBech32('npub', hexBytes)`. The `npub` string IS the Nostr identity / address. There is no separate "wallet address" concept.

**Encryption** (NIP-04): ECDH shared secret via `secp256k1.getSharedSecret(privKey, '02' + pubKey)`, then AES-CBC with a 16-byte random IV. Output format: `<base64-ciphertext>?iv=<base64-iv>`.

---

## 2. BIP44 Derivation Path

```
m/44'/1237'/{index}'/0/0
```

- SLIP44 coin type: **1237**
- `getDerivedPath` returns `m/44'/1237'/${index}'/0/0` (account index hardened)
- `getDerivedPrivateKey` uses `bip32.fromSeedV2` then wraps the 32-byte child key as `nsec` bech32 via `nsecFromPrvKey(base.toHex(childKey.privateKey, false))`

---

## 3. Amount Unit

Nostr is a cryptographic event protocol, not a financial blockchain. There are no on-chain token balances, amounts, or fees in the traditional sense. Zap amounts (Lightning payments associated with events) are specified in **millisatoshis** at the Lightning layer, outside this SDK.

---

## 4. Transaction Model

Nostr is NOT a UTXO or account-based chain. Instead, it is an **event-based protocol**:

```
Event = {
    kind:       number;    // event type (0=metadata, 1=text, 4=encrypted DM, etc.)
    content:    string;    // event content (text, JSON, etc.)
    tags:       string[][];// structured metadata (e-tag, p-tag, etc.)
    created_at: number;    // Unix timestamp (seconds)
    pubkey:     string;    // 32-byte hex x-only public key of author
    id:         string;    // SHA-256 of canonical JSON serialization (hex)
    sig:        string;    // 64-byte Schnorr signature over id (hex)
}
```

`signTransaction` in this SDK serves as the Nostr event signing method. It also handles NIP-04 encryption/decryption via the `isCryptText` flag.

### Event Kinds (from `event.ts`)

| Kind | Description |
|------|-------------|
| 0 | User metadata (profile) |
| 1 | Text note |
| 3 | Contact list |
| 4 | Encrypted direct message (NIP-04) |
| 5 | Event deletion |
| 6 | Repost |
| 7 | Reaction |
| 9734/9735 | Zap request / Zap receipt |
| 30023 | Long-form article |

---

## 5. SignTxParams.data Shape

`signTransaction` handles two distinct use cases based on `param.data`:

```typescript
// Path A: NIP-04 encrypt/decrypt (isCryptText === true)
interface CryptTextParamsSES {
    type: nipOpType;           // NIP04_Encrypt=1, NIP04_Decrypt=2
    pubkey: string;            // 32-byte hex x-only public key of counterpart
    text: string;              // plaintext (encrypt) or "<ciphertext>?iv=<iv>" (decrypt)
    isCryptText: boolean;      // must be true to enter this path
}

// Path B: Nostr event signing (isCryptText absent/false)
interface Event {
    kind: number;
    content: string;
    tags: string[][];
    created_at: number;
    pubkey?: string;   // auto-populated from private key if absent
    id?: string;       // auto-computed via getEventHash if absent
    sig?: string;      // populated by signTransaction
}
```

**Event signing flow** in `signTransaction`:
1. If `!event.pubkey` → `event.pubkey = getPublicKey(prv)` (hex)
2. If `!event.id` → `event.id = getEventHash(event)` = SHA-256 of serialized JSON
3. `event.sig = getSignature(event, prv)` = Schnorr over `event.id`
4. Return the mutated event object with `pubkey`, `id`, `sig` populated

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getDerivedPath` | ✅ | `m/44'/1237'/${index}'/0/0` |
| `getDerivedPrivateKey` | ✅ | Returns `nsec...` bech32 private key |
| `getRandomPrivateKey` | ✅ | secp256k1 random 32-byte key → `nsec...` bech32 |
| `validPrivateKey` | ✅ | Checks bech32 HRP === `'nsec'` |
| `getNewAddress` | ✅ | Returns `{address: "npub...", publicKey: hex}` |
| `validAddress` | ✅ | Checks bech32 HRP === `'npub'` (`nostrHdp` constant) |
| `signTransaction` | ✅ | Nostr event signing OR NIP-04 encrypt/decrypt |
| `signCommonMsg` | ✅ | secp256k1; extracts raw hex from `nsec` bech32 |
| `signMessage` | ❌ | Not implemented (inherited `NotImplementedError`) |
| `getMPCRawTransaction` | ❌ | Not implemented |
| `estimateFee` | ❌ | N/A (no on-chain fee concept) |
| `calcTxHash` | ❌ | Not implemented |

---

## 7. Known Quirks

1. **Private key format is `nsec` bech32, NOT hex**: All wallet methods (except internal helpers) expect `nsec...` bech32. Passing a raw 32-byte hex private key to `getNewAddress` or `signTransaction` will fail because `base.fromBech32` will throw. Use `nsecFromPrvKey(hexKey)` to convert. The `decodeBytes('nsec', param.privateKey)` call in `signTransaction` will throw on non-bech32 input.

2. **Public key IS the address — `npub` bech32**: There is no traditional wallet address. `getNewAddress` returns `{address: "npub...", publicKey: hexPubKey}` where `address` is the bech32-encoded public key. `validAddress` checks that the input decodes with HRP `'npub'` (the constant `nostrHdp`).

3. **`signTransaction` mutates the event object in-place**: The input event is modified directly — `event.pubkey`, `event.id`, and `event.sig` are set on the same object. If you need to preserve the original template, clone it before passing. `finishEvent` in `event.ts` follows the same mutation pattern.

4. **Event ID is SHA-256 of a specific canonical JSON format**: `serializeEvent` produces `JSON.stringify([0, pubkey, created_at, kind, tags, content])`. This exact array structure MUST be preserved. Any deviation (different field order, extra fields) produces a different hash and an incorrect `id`, causing signature verification to fail.

5. **Schnorr signature, NOT ECDSA**: `getSignature` calls `schnorr.sign(eventId, stripHexPrefix(rawPrivKey))` where `schnorr = signUtil.schnorr.secp256k1.schnorr`. This is BIP-340 Schnorr. ECDSA signatures will not verify on Nostr relays.

6. **NIP-04 encryption requires `crypto.subtle` (Web Crypto API)**: The `encrypt` and `decrypt` functions use `crypto.subtle.importKey` and `crypto.subtle.encrypt/decrypt` (AES-CBC). In Node.js environments prior to v19, `crypto.subtle` may not be available unless `crypto.webcrypto.subtle` is used. The file includes a polyfill: `if (!crypto.subtle && crypto.webcrypto) crypto.subtle = crypto.webcrypto.subtle`.

7. **NIP-04 ECDH shared secret uses x-coordinate only**: `secp256k1.getSharedSecret(privHex, '02' + pubHex)` returns a 33-byte compressed point; `getNormalizedX(key)` takes `key.slice(1, 33)` (the 32-byte x-coordinate) as the AES key material. The full 33-byte shared secret must NOT be used as the AES key.

8. **`isCryptText` flag determines NIP-04 vs event signing path**: In `signTransaction`, the condition `param.data.isCryptText === true` (detected via `Object.prototype.toString`) routes to the encrypt/decrypt path. Without this flag (or when the data is an `Event` object), the event signing path is taken. A data object that happens to have `isCryptText: false` will be treated as an event.

---

## 8. Test Conventions

All tests follow `describe('module') > test('scenario')` (two levels only).

Standard test fixtures:
```typescript
const nsecPrivKey = 'nsec<bech32>';    // nsec-encoded private key
const npubAddress = 'npub<bech32>';    // npub-encoded public key (= address)
const rawHexPubKey = '<32-byte-hex>'; // x-only public key hex
```

Coverage required:
1. `getNewAddress`: returns `npub...` address and 32-byte hex public key
2. `validPrivateKey`: `nsec...` accepted; raw hex rejected
3. `validAddress`: `npub...` accepted; `nsec...` rejected; invalid bech32 rejected
4. `signTransaction` event signing: populates `pubkey`, `id`, `sig` on event object
5. `signTransaction` event signing: `id` = SHA-256 of canonical JSON `[0, pubkey, ...]`
6. `signTransaction` NIP-04 encrypt: returns `"<ciphertext>?iv=<iv>"` format
7. `signTransaction` NIP-04 decrypt: round-trips with encrypt output
8. `signCommonMsg`: secp256k1 Schnorr; extracts raw bytes from `nsec` bech32
9. `getDerivedPrivateKey`: returns `nsec...` from mnemonic + path
10. Error cases: missing private key rejects; invalid event structure caught

---

## 9. References

- Nostr protocol NIPs: https://github.com/nostr-protocol/nostr
- NIP-01 (basic event structure): https://github.com/nostr-protocol/nips/blob/master/01.md
- NIP-04 (encrypted DM): https://github.com/nostr-protocol/nips/blob/master/04.md
- nostr-tools (upstream): https://github.com/nbd-wtf/nostr-tools
- BIP-340 (Schnorr): https://github.com/bitcoin/bips/blob/master/bip-0340.mediawiki
- SLIP44 coin type: 1237
- Source: `bu-packages/coin-nostrassets/src/NostrAssetsWallet.ts`, `./event.ts`, `./keys.ts`, `./nostrassets.ts`
