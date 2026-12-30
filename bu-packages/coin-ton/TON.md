# TON.md — TON Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-ton`.**
> Read this before writing any code, types, or tests for the TON package.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | Curve25519 (Ed25519) |
| Signature algorithm | Ed25519 (EdDSA), NaCl / TweetNaCl compatible |
| Private key format | Raw 32-byte hex string (64 hex chars, no `0x` prefix expected internally) |
| Public key format | 32-byte hex string |
| Signature size | 64 bytes (512 bits) |
| Hash for signing | SHA-256 of the Cell representation hash (not raw bytes) |
| Mnemonic scheme | **NOT BIP-39**: custom TON scheme using PBKDF2-SHA512 with salt `"TON default seed"`, 100,000 iterations, from 24 BIP-39-wordlist words |

**CRITICAL on mnemonic**: TON's derivation uses `tonweb-mnemonic` (`validateMnemonic`, `mnemonicToSeed`). The same 24 words produce a completely different seed than BIP-39 / BIP-44. Do not pass a TON mnemonic to standard BIP-39 libraries.

**CRITICAL on signing**: The signed payload is the `slice_hash()` (SHA-256 of the cell representation) of the external message body, NOT a raw byte array. The 512-bit signature occupies the first 512 bits of the message body slice; verification strips it then hashes the remaining slice.

---

## 2. BIP44 Derivation Path

```
m/44'/607'/{index}'
```

- SLIP44 coin type: **607**
- All levels are **hardened** (Ed25519 requires fully hardened paths)
- `index` = 0-based account index
- `getDerivedPath({ index })` returns this path

**TON-native path**: When `hdPath` is empty string (`''`), `getDerivedPrivateKey` uses `mnemonicToSeed` from `tonweb-mnemonic` instead of BIP-44 derivation. The seed bytes are returned directly as the private key hex. This is the "TON official" path for native TON mnemonics.

---

## 3. Amount Unit

- **Nanotons**: 1 TON = 10^9 nanotons
- All on-chain values are integer nanotons as `Grams` (`VarUInteger 16`)
- Pass amounts as `string` in the SDK; convert to `BigInt` internally where needed
- **Jettons**: decimals vary by jetton. USDT on TON uses 6 decimals, most others use 9. Always read the jetton metadata `decimals` field — do NOT assume 9

---

## 4. Transaction Model

TON uses an **asynchronous message-passing** model over a Cell DAG:

- Every account (including every wallet) is a **smart contract** — there are no EOAs
- External messages are submitted by users; internal messages flow contract-to-contract
- Wire format is **BoC** (Bag of Cells, magic `0xb5ee9c72`), base64-encoded for API submission
- Replay protection is **contract-level** via `seqno` (monotonic counter) + `valid_until` timestamp

### 4.1 Wallet Contract Versions

| Version | Max outgoing msgs | Gasless | Replay protection |
|---------|-------------------|---------|-------------------|
| `v4r2` (default) | 4 | No | seqno + valid_until + subwallet_id |
| `v5r1` | 255 | Yes | seqno + valid_until + composite wallet_id (encodes networkGlobalId) |

`getWalletContract(walletVersion, publicKey, workchain?)` returns `WalletContractV4` or `WalletContractV5R1`. Default is `v4r2` when `walletVersion` is undefined.

### 4.2 Address Format

Two formats per TEP-0002:

| Format | Example | Notes |
|--------|---------|-------|
| Raw | `0:ca6e321c...` (workchain + 64 hex chars) | No checksum; system/debugging use only |
| User-friendly (bounceable) | `EQ...` (48 chars, base64url) | Tag `0x11`; for active contracts |
| User-friendly (non-bounceable) | `UQ...` (48 chars, base64url) | Tag `0x51`; for new/uninitialized wallets |
| Testnet bounceable | `kQ...` | Tag `0x91` |
| Testnet non-bounceable | `0Q...` | Tag `0xD1` |

Address is the SHA-256 representation hash of the wallet's `StateInit` (code cell + data cell), combined with a workchain byte. The same public key produces **different addresses** for different wallet versions or subwallet_ids.

`parseAddress(address)` returns `{ isValid, isRaw, isUserFriendly, isBounceable, isTestOnly, address, isUrlSafe }`.

### 4.3 seqno and valid_until

`seqno` is fetched from the wallet contract state before each signing. It is not a protocol-level nonce — it lives inside the contract's persistent data. Each successful external message increments it by 1. A replayed message fails with error code 33 (`msg_seqno != stored_seqno`).

`valid_until` is a uint32 Unix timestamp (seconds). The wallet rejects any message where `valid_until <= now()`. Typical window: 60–120 seconds for online signing; 300–600 seconds for batched operations. The constant `TRANSFER_TIMEOUT_SEC` defines the default.

---

## 5. SignTxParams.data Shape

### 5.1 Native Transfer (`type: 'transfer'`)

```typescript
interface TxData {
    type: string;             // 'transfer'
    to: string;               // destination address (any valid TON format)
    amount: string;           // nanotons as decimal string
    seqno: number;            // current seqno from wallet contract
    toIsInit: boolean;        // true if destination contract is active; affects bounce flag
    decimal: number;          // decimals (9 for TON native)
    memo?: string;            // optional text comment (encoded as 0x00000000 opcode prefix)
    globalId?: number;        // network global id (-239 mainnet, -3 testnet) for V5
    sendMode?: number;        // default: SendMode.PAY_GAS_SEPARATELY | SendMode.IGNORE_ERRORS
    expireAt?: number;        // Unix seconds; defaults to now + TRANSFER_TIMEOUT_SEC
    customPayload?: string;   // base64 cell payload override
    publicKey?: string;       // hex; used for simulation when privateKey is absent
    walletVersion?: string;   // 'v4r2' | 'v5r1'; defaults to 'v4r2'
    authType?: string;        // V5 only: 'internal' | 'external' | 'extension'
    internalTxs: TransactionPayloadMessage[];
}
```

### 5.2 Jetton Transfer (`type: 'jettonTransfer'`)

```typescript
interface JettonTxData {
    type: string;                  // 'jettonTransfer'
    to: string;                    // final recipient address
    fromJettonAccount: string;     // sender's jetton wallet contract address
    amount: string;                // jetton amount in base units
    decimal: number;               // jetton decimals (6 for USDT, 9 for most)
    seqno: number;
    toIsInit: boolean;
    memo?: string;
    messageAttachedTons?: string;  // TON attached to jetton transfer message (gas)
    invokeNotificationFee?: string;// forward_ton_amount for transfer notification
    sendMode?: number;
    expireAt?: number;
    queryId?: string;              // u64 as string; auto-generated if absent
    publicKey?: string;
    walletVersion?: string;
    authType?: string;
    responseAddr?: string;         // excess response destination; defaults to sender
    customPayload?: string;
}
```

### 5.3 Multi-message Transfer (`signMultiTransaction`)

```typescript
interface TransactionPayload {
    valid_until?: number;          // Unix milliseconds or seconds (auto-detected)
    messages: TransactionPayloadMessage[];
    seqno: number;
    network?: string;              // '1' | 'testnet' for testnet; else mainnet
    from?: string;
    publicKey?: string;
    walletVersion?: string;
}

interface TransactionPayloadMessage {
    address: string;
    amount: string;                // nanotons
    payload?: string;              // base64 or hex cell
    stateInit?: string;            // base64 cell
    isBase64Payload?: boolean;
    extraFlags?: string;
}
```

### 5.4 TonProof (`signTonProof`)

```typescript
interface SignTonProofParams {
    privateKey: string;
    walletAddress: string;
    tonProofItem: string;          // e.g. 'ton-proof-item-v2/'
    messageAction: string;         // e.g. 'ton-connect'
    messageSalt: string;           // hex, e.g. 'ffff'
    proof: {
        timestamp: number;         // Unix seconds (int64LE in buffer)
        domain: string;
        payload: string;
    };
}
```

TonProof signing is a **separate path** from transaction signing. The message is assembled from `tonProofItem + address + domainLength + domain + timestamp + payload`, then SHA-256'd, prepended with `messageSalt + messageAction`, SHA-256'd again, and signed with `nacl.sign.detached`. Returns base64-encoded 64-byte signature.

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getRandomPrivateKey` | ✅ | Ed25519; returns 64-char hex (no `0x`) |
| `getDerivedPath` | ✅ | `m/44'/607'/{index}'` |
| `getDerivedPrivateKey` | ✅ | BIP-44 if `hdPath` non-empty; tonweb native seed if `hdPath` is `''` |
| `getNewAddress` | ✅ | Returns `{address: "UQ...", publicKey: hex}` (non-bounceable) |
| `validPrivateKey` | ✅ | Uses `checkSeed`: validates hex, length==32, not all-zero |
| `validAddress` | ✅ | Delegates to `parseAddress`; returns full parse result |
| `parseAddress` | ✅ | Returns bounceable/testnet/raw flags |
| `convertAddress` | ✅ | Converts between address formats |
| `validateMnemonicOfTon` | ✅ | Uses `tonweb-mnemonic`'s `validateMnemonic` |
| `signCommonMsg` | ✅ | Ed25519 via `super.signCommonMsg` with `SignType.ED25519` |
| `signTransaction` | ✅ | Dispatches to `transfer` or `jettonTransfer` |
| `signJettonTransaction` | ✅ | Direct call to `jettonTransfer` |
| `signJettonMultiTransaction` | ✅ | `jettonMultiTransfer` for batched jetton sends |
| `signMultiTransaction` | ✅ | Multi-message per `TransactionPayload`; enforces V4 ≤4 msgs, V5 ≤255 msgs |
| `simulateMultiTransaction` | ✅ | Same as `signMultiTransaction` but strips privateKey; uses publicKey only |
| `signTonProof` | ✅ | TON Connect authentication proof |
| `signMultiTransactionForNFT` | ✅ | Builds NFT transfer payloads and calls `signMultiTransaction` |
| `buildNftTransferPayload` | ✅ | Returns base64 BoC of NFT transfer cell |
| `buildNotcoinVoucherExchange` | ✅ | Special Notcoin voucher burn |
| `getWalletInformation` | ✅ | Returns initCode, initData, walletStateInit, walletAddress |
| `getTransactionBodyForSimulate` | ✅ | Returns BoC for dry-run / fee estimation |
| `calcTxHash` | ✅ | `calcExternalMessageNormalizedHash` over base64 BoC |
| `addExtension` | ✅ | V5 only: adds extension (plugin) address |
| `removeExtension` | ✅ | V5 only: removes extension address |
| `setSignatureAuth` | ✅ | V5 only: enable/disable signature authentication |
| `getMPCRawTransaction` | ❌ | Not implemented |
| `getHardWareRawTransaction` | ❌ | Not implemented |
| `validSignedTransaction` | ❌ | Not implemented |
| `estimateFee` | ❌ | Not implemented |

**`VenomWallet`** extends `TonWallet` and overrides `getNewAddress` (uses `getVenomAddressBySeed`) and `signTransaction` (uses `venomTransfer`). **`JettonWallet`** is an alias with no overrides.

---

## 7. Known Quirks

1. **Every wallet is a smart contract.** TON has no EOAs. There are no protocol-level public key → address mappings. The address is the SHA-256 representation hash of the wallet contract's `StateInit`. You cannot derive the public key from the address alone — the public key is only accessible on-chain after deployment.

2. **Wallet version changes the address.** `WalletContractV4` and `WalletContractV5R1` produce different addresses for the same public key. When `walletVersion` changes, users must fund the new address. There is no in-place upgrade. Default is `v4r2`.

3. **seqno is NOT a protocol nonce.** It lives inside the wallet contract's persistent data. You must fetch it from the contract state (`getSeqno` get-method) before signing. An external message with wrong seqno is rejected by the contract (error 33). Unlike Ethereum, the protocol itself does not track or enforce seqno.

4. **valid_until milliseconds trap.** `signMultiTransaction` auto-detects and corrects milliseconds-vs-seconds: `if (validUntil > 10 ** 10) validUntil = Math.round(validUntil / 1000)`. Always pass Unix **seconds**. If `valid_until` is in the past, signing throws `'the confirmation timeout has expired'`.

5. **Bounce semantics depend on `toIsInit`.** Send with bounceable flag only to `active` contracts. Sending bounceable to an uninitialized (uninit) address causes the message to bounce back (minus fees). Always use non-bounceable (`toIsInit: false`) for first-time wallet funding. `getAddressBySeed` returns non-bounceable format by default.

6. **Jetton transfer uses opcode `0xf8a7ea5`.** Never send jettons with a plain TON transfer. The jetton cell must contain: opcode (32 bits), query_id (64 bits), amount (VarUInteger 16), destination (MsgAddressInt), response_destination, custom_payload, forward_ton_amount, forward_payload. Missing any field results in a rejected transfer at the jetton contract.

7. **NFT transfer requires `responseAddr` (excess destination).** `buildNftTransferPayload(fromNFTAddress, toAddress, comment)` builds the cell with the correct NFT transfer opcode. The NFT contract address is the `to` of the internal message; the actual recipient is in the payload. Notcoin voucher exchange (`buildNotcoinVoucherExchange`) uses a different opcode and burns the NFT.

8. **TonProof signing is completely different from transaction signing.** The payload is NOT a Cell hash — it is a multi-part buffer concatenation SHA-256'd twice. The salt (`messageSalt`) and action string (`messageAction`) are baked into the second hash layer. The signed bytes go to `nacl.sign.detached`, not to the wallet's external message builder.

9. **V4 hard limit: 4 messages per transaction.** `signMultiTransaction` enforces this and throws if `messages.length > 4` for V4 wallets. V5R1 supports up to 255. Highload wallets (not implemented here) handle massive throughput via query_id bitmaps instead of seqno.

10. **Send mode `+2` (IGNORE_ERRORS) is critical.** Without it, if any outgoing message fails during the action phase, the entire transaction reverts including the `seqno` increment. This creates a replay window. Always OR the send mode with `2` (`SendMode.IGNORE_ERRORS`) unless explicitly reverting on failure.

11. **StateInit is sent only on first transaction (seqno === 0).** In `toExternalMessage`, `init: seqno === 0 ? contract.init : undefined`. Sending StateInit on subsequent transactions is harmless but wastes bytes.

12. **`authType` is V5R1 only.** Setting `authType` on a V4 wallet throws `"Wallet contract v4 cannot set auth type"`. V5 supports `'internal'`, `'external'`, and `'extension'` auth modes.

---

## 8. Test Conventions

All tests follow `describe('ton') > test('scenario')` (two levels, no nested describes).

Test file location: `bu-packages/coin-ton/tests/ton.test.ts`

Standard fixtures:
```typescript
const tonWallet = new TonWallet();
const venomWallet = new VenomWallet();
const timeoutAtSeconds = Math.floor(Date.now() / 1e3) + 600;
```

Key test fixtures used:
```typescript
// signCommonMsg test
privateKey = 'fc81e6f42150458f53d8c42551a8ab91978a55d0e22b1fd890b85139086b93f8'

// TON-native mnemonic derivation (hdPath: '')
mnemonic = 'dutch capable garlic drink camera foot wrestle quiz ...'
```

Test coverage required:
1. `signCommonMsg` — with `walletId` and with `text` message; verify hex-encoded signature
2. `getDerivedPrivateKey` — BIP-44 path (`m/44'/607'/0'`) vs. native TON path (empty `hdPath`)
3. `getNewAddress` — valid seed returns non-bounceable UQ address; invalid hex rejects
4. `validAddress` — raw format, bounceable, non-bounceable, testnet flags all accepted; invalid strings rejected
5. `signTransaction` native transfer — verify BoC returned; check bounce flag matches `toIsInit`
6. `signJettonTransaction` — verify jetton cell contains opcode `0xf8a7ea5`
7. `signMultiTransaction` — V4 with ≤4 messages passes; V4 with 5 messages throws; V5 with ≤255 passes
8. `signTonProof` — verify base64-encoded 64-byte signature returned
9. `calcTxHash` — verify normalized hash of a known BoC
10. Error paths: missing seqno, expired valid_until, invalid address in messages

---

## 9. References

- TON address spec: https://docs.ton.org/v3/documentation/smart-contracts/addresses/address-formats
- Wallet contracts: https://docs.ton.org/v3/documentation/smart-contracts/contracts-specs/wallet-contracts
- Signing spec (V4/V5): https://docs.ton.org/contract-dev/signing
- V5 spec: https://github.com/ton-blockchain/wallet-contract-v5/blob/main/Specification.md
- Jetton transfer (TEP-74): https://github.com/ton-blockchain/TEPs/blob/master/text/0074-jettons-standard.md
- Fees: https://docs.ton.org/foundations/fees
- BoC format: https://docs.ton.org/foundations/serialization/boc
- TON mnemonic: https://docs.ton.org/standard/wallets/mnemonics
- TON Connect proof: https://docs.ton.org/v3/guidelines/ton-connect/guidelines/preparing-messages
