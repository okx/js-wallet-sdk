# ZCASH.md — Zcash Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-zcash`.**
> Read this before writing any code, types, or tests for the Zcash package.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve (transparent) | secp256k1 (inherited from Bitcoin) |
| Signature (transparent) | ECDSA, DER-encoded |
| Sighash function | BLAKE2b-256 with consensus branch ID in personalization string |
| Private key format | WIF (Wallet Import Format), same encoding as Bitcoin but with Zcash-specific version byte |
| Public key format | 33-byte compressed secp256k1 |
| Address (transparent P2PKH) | Base58Check, version bytes `0x1CB8`, prefix `t1` (mainnet) |
| Address (transparent P2SH) | Base58Check, version bytes `0x1CBD`, prefix `t3` (mainnet) |

**Shielded pools** (Sapling `zs`, Orchard via Unified `u1`) use entirely different cryptography (RedJubjub / RedPallas / Jubjub / Pallas curves). The SDK currently implements **transparent addresses only**.

`ZcashWallet` extends `BaseWallet` and imports `@okxweb3/coin-bitcoin` for WIF encoding/decoding. `getPrivateKey(wif)` returns the raw private key bytes via `bitcoin.wif.decode`.

---

## 2. BIP44 Derivation Path

```
m/44'/133'/0'/0/{index}    ← transparent addresses
```

- SLIP44 coin type: **133**
- Shielded keys follow ZIP-32 (completely separate hierarchical path structure from BIP-44)
- `getDerivedPath` returns `m/44'/133'/0'/0/${index}`
- `getDerivedPrivateKey` uses `bip32.fromSeedV2` then encodes the child key as WIF with the network's WIF version byte

---

## 3. Amount Unit

- **Zatoshi**: 1 ZEC = 100,000,000 zatoshi (8 decimal places, identical to Bitcoin's satoshi)
- All on-chain amounts are 64-bit signed integers in zatoshi
- `feeRate` in `ZcashSignTxData` is used to compute the transaction fee via `buildTx`

---

## 4. Transaction Model

UTXO-based (forked from Bitcoin Core v0.11.2):
- Transparent pool: standard Bitcoin-style UTXOs with script-based spending
- Shielded pools: Sprout (deprecated), Sapling, Orchard — note-commitment based, NOT UTXOs
- Transaction wire format differs from Bitcoin: includes Zcash-specific fields `version`, `nVersionGroupId`, `nExpiryHeight`, consensus branch ID in sighash

The SDK's `buildTx` and `signTx` from `./zcash` handle the transparent UTXO flow. `ZcashSignTxData` is passed to `signTransaction`:

```typescript
interface ZcashSignTxData {
    address: string;           // recipient t1... address
    inputs: TxIn[];            // UTXOs to spend
    outputs: TxOut[];          // outputs (address + amount in zatoshi)
    version?: TxVersion;       // Zcash transaction version
    height?: number;           // current block height (for expiry and branch ID selection)
    dust?: number;             // dust threshold in zatoshi
    feeRate?: number;          // fee rate (1, 2, 3, or 4 levels)
}
```

`ZcashTestnetWallet` is a separate subclass that overrides `network()` to return `zcash.TESTNET`.

---

## 5. SignTxParams.data Shape

```typescript
// param.data: ZcashSignTxData
{
    address: string;     // change/recipient t1... address
    inputs: TxIn[];      // [{txId, vOut, address, amount, ...}]
    outputs: TxOut[];    // [{address, amount}]
    version?: TxVersion; // optional Zcash tx version override
    height?: number;     // block height for branch ID and expiry computation
    dust?: number;       // min output in zatoshi
    feeRate?: number;    // fee rate level (1-4)
}
```

The signing flow:
1. `buildTx(address, inputs, outputs, network, version, height, dust, feeRate)` → `{tx, fee}`
2. `signTx(wif, tx)` → signed transaction object
3. `serializeTx(signedTx)` → hex string returned from `signTransaction`

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getDerivedPath` | ✅ | `m/44'/133'/0'/0/${index}` |
| `getDerivedPrivateKey` | ✅ | BIP-32 child key → WIF string with Zcash network version |
| `validPrivateKey` | ✅ | `getPrivateKey(wif)` — WIF decode succeeds |
| `getNewAddress` | ✅ | `zcash.skToAddr(wif, network.p2pkhPrefix)` → returns address object |
| `validAddress` | ✅ | `zcash.isValidAddr(address, network)` |
| `signTransaction` | ✅ | `buildTx` → `signTx` → `serializeTx` → hex |
| `estimateFee` | ✅ | `buildTx(...)` without signing; returns `fee` from result |
| `calcTxHash` | ✅ | `zcash.calcTxHash(data)` from serialized hex |
| `signCommonMsg` | ✅ | secp256k1; extracts raw key via `getPrivateKey(wif)` |
| `signMessage` | ❌ | Not implemented |
| `getMPCRawTransaction` | ❌ | Not implemented |

`ZcashTestnetWallet` inherits all methods; `network()` returns `zcash.TESTNET`.

---

## 7. Known Quirks

1. **Consensus branch ID in sighash personalization — NOT in transaction body**: The current network upgrade's `CONSENSUS_BRANCH_ID` is embedded in the BLAKE2b personalization string (`"ZcashSigHash" || BRANCH_ID` for v4, `"ZcashTxHash_" || BRANCH_ID` for v5). This means a signature is valid ONLY for the specific network upgrade epoch. Always compute sighash with the correct branch ID for the block height. Known NU5 mainnet branch ID: `0xc2d6d0b4`; NU6: `0xc8e71055`.

2. **`nVersionGroupId` and `nExpiryHeight` are required fields**: Zcash transactions MUST include `nVersionGroupId` (v4: `0x892F2085`, v5: `0x26A7270A`) and `nExpiryHeight` (default ~40 blocks from current height). These fields do NOT exist in Bitcoin transactions. Using a Bitcoin serializer on a Zcash transaction will produce invalid output.

3. **SDK supports transparent addresses only**: `t1...` (P2PKH) and `t3...` (P2SH) transparent addresses are supported. Shielded addresses (`zs...` Sapling, `u1...` Unified Addresses via Orchard) require `librustzcash` / Halo2 proof generation which is NOT implemented. Never attempt shielded transaction signing without confirming the implementation exists.

4. **WIF format differs from Bitcoin WIF**: The WIF encoding uses Zcash-specific version bytes from `network.wif`. Zcash mainnet WIF version byte differs from Bitcoin (`0x80`). `bitcoin.wif.decode(wif, network.wif)` correctly extracts the raw private key; do not use a plain Bitcoin WIF decoder.

5. **`ZcashWallet` inherits from `coin-bitcoin` for WIF/serialization primitives**: The package imports `@okxweb3/coin-bitcoin` for `bitcoin.wif.encode/decode`. This inheritance means Bitcoin UTXO construction patterns are reused, but Zcash-specific BLAKE2b sighash and extra serialized fields are layered on top via `./zcash`.

6. **`signCommonMsg` extracts raw private key via `getPrivateKey`**: The WIF string is decoded to a `Buffer` of raw private key bytes, then passed as `privateKeyHex` to `super.signCommonMsg`. The `addr.compressedPublicKey` is preferred over `addr.publicKey` if present.

7. **`estimateFee` uses `buildTx` without signing**: The same `buildTx` call used in `signTransaction` is used to compute fee without signing. This allows callers to estimate fee for a given `ZcashSignTxData` without producing a signature. The `feeRate` parameter (1–4) controls the fee tier.

8. **Testnet uses different address prefixes**: `ZcashTestnetWallet` uses `zcash.TESTNET` which has different `p2pkhPrefix` and `wif` version bytes. Testnet transparent addresses start with `tm` (P2PKH). Never use testnet addresses in production.

---

## 8. Test Conventions

All tests follow `describe('module') > test('scenario')` (two levels only).

Standard test fixtures:
```typescript
const validWIF         = '<Zcash-mainnet-WIF-string>';     // t1-address derived
const validAddress     = 't1<base58check>';               // mainnet t1 prefix
const testnetWIF       = '<Zcash-testnet-WIF-string>';
const testnetAddress   = 'tm<base58check>';
```

Coverage required:
1. `getDerivedPrivateKey`: returns valid WIF from mnemonic + path
2. `getNewAddress`: returns `t1...` address object from WIF
3. `validAddress`: `t1...` accepted; `zs...` shielded rejected; testnet `tm...` rejected on mainnet
4. `signTransaction`: valid `ZcashSignTxData` returns serialized hex
5. `estimateFee`: returns numeric fee from same data
6. `calcTxHash`: returns hash from serialized hex
7. `ZcashTestnetWallet`: `validAddress` accepts `tm...`; rejects `t1...`
8. Error cases: invalid WIF rejected; invalid address rejected

---

## 9. References

- Zcash docs: https://zcash.readthedocs.io/
- ZIP-244 (v5 sighash, NU5+): https://zips.z.cash/zip-0244
- ZIP-243 (v4 sighash, Sapling): https://zips.z.cash/zip-0243
- Consensus branch IDs: NU5=`0xc2d6d0b4`, NU6=`0xc8e71055`
- SLIP44 coin type: 133
- Address prefixes: mainnet `t1` (P2PKH), `t3` (P2SH); testnet `tm`
- Source: `bu-packages/coin-zcash/src/ZecWallet.ts`, `./zcash`, `./types`
