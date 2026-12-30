# STACKS.md — Stacks Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-stacks`.**
> Read this before writing any code, types, or tests for the Stacks package.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | secp256k1 |
| Signature format | Recoverable ECDSA, **VRS order** (1-byte recovery ID + 32-byte R + 32-byte S), 65 bytes total |
| Hash function (sighash) | SHA-512/256 (NOT SHA-256) |
| Deterministic nonce | RFC 6979 |
| Canonical S | Required — lower S value MUST be used (consensus rule) |
| Private key encoding | 32-byte hex + suffix `01` (compressed flag) = 66-char hex |
| Address encoding | c32check (Crockford base-32 + 4-byte checksum) |
| Address derivation | RIPEMD-160(SHA-256(compressed pubkey)) re-encoded with c32check |

**Key encoding note**: Generated private keys (e.g., `getRandomPrivateKey`, `getDerivedPrivateKey`) append `'01'` suffix. When signing, `createStacksPrivateKey(hex)` parses this and uses only the first 32 bytes as the private key material.

---

## 2. BIP44 Derivation Path

```
m/44'/5757'/0'/0/{index}
```

- SLIP44 coin type: **5757**
- `getDerivedPath` returns `m/44'/5757'/0'/0/${index}`
- `getDerivedPrivateKey` uses `bip32.fromSeedV2` + appends `'01'` suffix to the 32-byte child key

---

## 3. Amount Unit

- **microSTX**: 1 STX = 1,000,000 microSTX (6 decimals)
- All amounts flow as `number` in `StxTransfer` and `TokenTransfer` interfaces
- Internally stored as unsigned 64-bit integers representing microSTX
- Locked (stacked) STX cannot be transferred; exclude from spendable balance

---

## 4. Transaction Model

Account-based. Stacks uses a **post-conditions** mechanism unique to this chain:

- Post-conditions are Stacks-specific transaction constraints that assert how many tokens can move
- In `'deny'` mode, no asset transfer beyond what post-conditions list is permitted
- The Clarity smart contract language is interpreted (not compiled); function args must be typed Clarity values

Transaction types (`StxTransactionType`):

| Type | Description |
|------|-------------|
| `'transfer'` | Native STX transfer |
| `'tokenTransfer'` | SIP-010 fungible token transfer (contract call) |
| `'allowContractCaller'` | PoX stacking: authorize a contract to call PoX on your behalf |
| `'delegateStx'` | PoX stacking: delegate STX to a pool |
| `'revokeDelegateStx'` | PoX stacking: revoke delegation |
| `'contractCall'` | Generic Clarity contract function call |
| `'deployContract'` | Deploy a new Clarity contract |

Replay protection: nonce (per-account, starts at 0) + chain ID (`0x00000001` mainnet) + transaction version byte (`0x00` mainnet).

---

## 5. SignTxParams.data Shape

```typescript
interface StxSignData {
    type: StxTransactionType;
    data: StxTransfer | TokenTransfer | AllowContractCaller | DelegateStx
        | RevokeDelegateStx | GenerateUnsignedContractCallTxArgs
        | contractCallPayload | GenerateUnsignedContractDeployTxArgs | deployPayload;
}

interface StxTransfer {
    to: string;       // SP... mainnet address
    amount: number;   // microSTX
    memo: string;
    nonce: number;
    fee: number;      // microSTX
    anchorMode?: number; // 1=on-chain, 2=off-chain, 3=any
}

interface TokenTransfer {
    from: string;         // SP... source address
    to: string;           // SP... destination
    memo: string;
    amount: number;       // token amount
    contract: string;     // SP...contract address
    contractName: string; // e.g. 'token-usdc'
    tokenName: string;    // e.g. 'usdc'
    functionName: string; // e.g. 'transfer'
    nonce: number;
    fee: number;
}
```

**`signTransaction` return type**: `signTransactionResult = { txId: string; txSerializedHexString: string }`

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getDerivedPath` | ✅ | `m/44'/5757'/0'/0/${index}` |
| `getRandomPrivateKey` | ✅ | 32-byte secp256k1 key + `'01'` suffix |
| `getDerivedPrivateKey` | ✅ | BIP-39 seed → BIP-32 child → hex + `'01'` |
| `validPrivateKey` | ✅ | `createStacksPrivateKey(hex)` succeeds |
| `getNewAddress` | ✅ | Returns `{address: "SP...", publicKey: hex}` |
| `validAddress` | ✅ | Mainnet only: `SP...` or `SM...` prefix |
| `signTransaction` | ✅ | All 7 transaction types dispatched |
| `signMessage` | ✅ | `'signMessage'` (RSV hash) and `'signStructuredData'` (Clarity domain) |
| `verifyMessage` | ✅ | RSV signature verification |
| `signCommonMsg` | ✅ | secp256k1, strips `01` suffix before signing |
| `getRawTransaction` | ✅ | Serializes unsigned payload for MPC / offline signing |
| `getMPCRawTransaction` | ❌ | Not implemented (use `getRawTransaction`) |
| `estimateFee` | ❌ | Not implemented |

---

## 7. Known Quirks

1. **Private key MUST have `'01'` suffix**: Both `getRandomPrivateKey` and `getDerivedPrivateKey` return a 66-char hex string ending in `'01'`. This suffix signals compression. `signCommonMsg` extracts `privateKey.data.slice(0, 32)` before signing. If you pass a plain 32-byte hex without `'01'`, `createStacksPrivateKey` may still parse it, but test both paths.

2. **`validAddress` rejects testnet addresses**: Only `SP...` (single-sig) and `SM...` (multi-sig) mainnet prefixes are accepted. Testnet `ST...` and `SN...` addresses return `isValid: false`. Never pass testnet addresses to production signing code.

3. **Post-conditions are Stacks-specific and MUST be correct**: Token transfers without correct post-conditions (constraining which assets move) may be accepted by the node but will abort if the contract violates the conditions. Use Clarity type constructors for function args — NOT raw JS primitives.

4. **Chain ID and version byte provide replay protection**: Mainnet: chain ID `0x00000001`, version byte `0x00`. Testnet: chain ID `0x80000000`, version byte `0x80`. Both are included in the sighash computation. The original SIP-005 spec said chain ID `0x00000000` for mainnet — the actual deployed value is `0x00000001` (specification drift).

5. **Anchor mode affects confirmation location**: `anchorMode` in `StxTransfer` controls whether the transaction is confirmed on-chain only (`1`), off-chain (microblock) only (`2`), or either (`3`). Default is `3` (any). Post-Nakamoto upgrade, fast blocks are the norm; `anchorMode` semantics evolved.

6. **`tokenTransfer` requires both `from` and `to` to be present**: The SDK validates that `contractCallParam.from`, `to`, `amount`, `contract`, `contractName`, `functionName` are all non-null before calling `tokenTransfer`. A missing `from` will reject with `SignTxError`.

7. **`signMessage` has two subtypes**: `param.data.type === 'signMessage'` uses `hashMessage + signMessageHashRsv`; `param.data.type === 'signStructuredData'` uses `signStructuredData` with ClarityValue domain. Both return `{ signature: string, publicKey: string }`.

8. **`0x` prefix on private key is stripped**: `signTransaction` calls `param.privateKey.substring(2)` if it starts with `'0x'`. Same in `getNewAddress` and `signCommonMsg`. Always normalize before passing downstream.

---

## 8. Test Conventions

All tests follow `describe('module') > test('scenario')` (two levels only).

Standard test fixtures:
```typescript
const validPrivateKey = '<32-byte-hex>01';  // ends in '01'
const validAddress    = 'SP<c32check>';
```

Coverage required:
1. `getNewAddress`: returns `SP...` mainnet address and compressed pubkey
2. `validAddress`: `SP...` and `SM...` accepted; `ST...` testnet rejected
3. `signTransaction` type=`'transfer'`: returns `{txId, txSerializedHexString}`
4. `signTransaction` type=`'tokenTransfer'`: validates `from` / `to` fields
5. `signTransaction` type=`'contractCall'`: dispatches to `makeContractCallTx`
6. `signMessage` type=`'signMessage'`: RSV signature + publicKey returned
7. `getRawTransaction` type=`'transfer'`: returns serialized hex payload
8. Error cases: missing `to` rejected; invalid address rejected; missing fields rejected

---

## 9. References

- Stacks docs: https://docs.stacks.co/
- SIP-005 (transactions protocol): https://github.com/stacksgov/sips/blob/main/sips/sip-005
- Hiro Stacks.js: https://github.com/hirosystems/stacks.js
- c32check: https://github.com/stacks-network/c32check
- SLIP44 coin type: 5757
- Chain IDs: mainnet `0x00000001`, testnet `0x80000000`
- Source: `bu-packages/coin-stacks/src/Stxwallet.ts`, `./index`
