# CARDANO.md — Cardano Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-cardano`.**
> Read this before writing any code, types, or tests for the Cardano package.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | Ed25519 (EdDSA) |
| Address credential hash | Blake2b-224 of Ed25519 verification key |
| Verification key (`vkey`) | 32 bytes |
| Signature | 64 bytes |
| Private key format | 32-byte hex (raw Ed25519 seed) |
| Transaction body hash | Blake2b-256 |
| Witness format | `[vkey (32 bytes), signature (64 bytes)]` |

**Derivation note**: Cardano uses `m/1852'/1815'/...` (CIP-1852 / Icarus derivation) for Shelley keys, NOT the older `m/44'/1815'/...`. The wallet uses `m/1852'/1815'/{index}'/0/0` per `getDerivedPath`.

---

## 2. BIP44 Derivation Path

```
m/1852'/1815'/{index}'/0/0    ← payment key (getDerivedPath)
m/1852'/1815'/{index}'/2/0    ← staking key (separate derivation)
```

- SLIP44 coin type: **1815** (Ada Lovelace's birth year)
- `getDerivedPath` returns `m/1852'/1815'/${index}'/0/0`
- Staking key uses change index `2`; required for delegation and stake address derivation

---

## 3. Amount Unit

- **Lovelace**: 1 ADA = 1,000,000 lovelace (6 decimals)
- All amounts in the signing API are strings representing lovelace integers
- Native tokens are first-class outputs alongside ADA; each output MUST carry minimum ADA (minUTxO) alongside any tokens

---

## 4. Transaction Model

Extended UTXO (eUTXO):
- UTXOs carry arbitrary datum; each output is spent atomically
- Transaction body is CBOR-encoded (Babbage-era CDDL schema, NOT JSON or RLP)
- Babbage-era transaction = `[transaction_body, transaction_witness_set, bool, auxiliary_data / nil]`
- Transaction body fields keyed by small integers: `0`=inputs, `1`=outputs, `2`=fee, `3`=TTL, `4`=certs, `5`=withdrawals ...

`TxData.type` discriminates two signing paths:

| `type` | Behavior |
|--------|----------|
| `'rawTx'` | Pass pre-built CBOR tx blob; calls `signTx(data.tx!, privateKey)` |
| (absent) | Build from `address`, `changeAddress`, inputs, outputs; calls `transfer(data, privateKey)` |

---

## 5. SignTxParams.data Shape

```typescript
interface TxData {
    type?: 'rawTx';
    tx?: string;           // CBOR hex for rawTx path
    privateKey?: string;   // optional override (can also be param.privateKey)

    // transfer path fields:
    address: string;           // recipient Shelley bech32 address
    changeAddress: string;     // change bech32 address (must be valid)
    inputs: TxInput[];         // UTXOs to spend
    // fee, TTL, outputs derived internally by transfer()
}

interface TxInput {
    txId: string;    // transaction hash hex
    index: number;   // output index
    amount: string;  // lovelace amount
    // optional datum / script fields for eUTXO
}
```

Static helpers (called directly on class or imported):
- `AdaWallet.minAda(address, multiAsset?)` — compute minUTxO for an output
- `AdaWallet.minFee(param)` — compute minimum fee for a transaction
- `wallet.getFilteredUtxos(txInputs, filterCbor?)` — filter out UTXOs already referenced
- `wallet.getBalance(txInputs)` — sum lovelace across inputs
- `wallet.getNetworkId(txCbor)` — extract network tag from serialized tx
- `wallet.getTxFee(txCbor)` — extract fee field from serialized tx

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getDerivedPath` | ✅ | `m/1852'/1815'/${index}'/0/0` |
| `getRandomPrivateKey` | ✅ | `ed25519_getRandomPrivateKey(false, 'hex')` |
| `getDerivedPrivateKey` | ✅ | Custom `getDerivedPrivateKey` from `./account` |
| `validPrivateKey` | ✅ | `checkPrivateKey` from `./account` |
| `getNewAddress` | ✅ | Shelley bech32 address + hex pubkey |
| `validAddress` | ✅ | Accepts `addr` HRP bech32; rejects all else |
| `signTransaction` | ✅ | rawTx path or transfer path; validates both addresses |
| `calcTxHash` | ✅ | `calcTxHash(data)` from `./transaction` |
| `signMessage` | ✅ | `signData(address, message, privateKey)` (CIP-8) |
| `signCommonMsg` | ✅ | Uses `signData` with `magicHash`; returns JSON string |
| `minAda` | ✅ | Static; calculates minUTxO per output |
| `minFee` | ✅ | Static; calculates protocol min fee |
| `getMPCRawTransaction` | ❌ | Not implemented |
| `estimateFee` | ❌ | Not implemented (use `minFee` instead) |

---

## 7. Known Quirks

1. **Derivation path uses CIP-1852, not BIP-44**: `getDerivedPath` returns `m/1852'/1815'/{index}'/0/0` (purpose `1852'`). The old legacy Byron path `m/44'/1815'/...` produces different keys. AI commonly assumes `m/44'/...` — this is wrong for Shelley mainnet.

2. **TTL (time-to-live) is a slot number, not a timestamp**: The `3` field in the transaction body is the expiry slot number. Cardano slots are 1 second each; current slot must be fetched from the node. Without a TTL, a transaction has no expiry. Always include a future TTL in production.

3. **Transaction body is CBOR, never JSON**: The wire format is CBOR (CDDL-specified, not JSON or RLP). The SDK calls `@emurgo/cardano-serialization-lib` (or equivalent) internally. Passing JSON to `signTx` or `transfer` will fail.

4. **validAddress only checks `addr` HRP**: `validAddress` decodes bech32 and checks HRP === `'addr'`. Byron addresses (Base58, prefixes `Ae2` or `DdzFF`) and testnet addresses (`addr_test1...`) are NOT accepted by this check. Ensure you pass Shelley mainnet addresses.

5. **Native tokens require minUTxO alongside them**: Any output that carries native tokens MUST also carry a minimum amount of ADA (`minUTxO`). This minimum depends on the output's byte size. Use `AdaWallet.minAda(address, multiAsset)` to compute it. Omitting the minimum ADA will cause the transaction to be rejected by the node.

6. **Staking key is on a separate derivation path**: `m/1852'/1815'/{index}'/2/0` (change index `2`). It is required for reward address derivation and delegation certificates. The payment address alone is insufficient for staking-related operations.

7. **Fee formula is linear**: `minFee = a * txSizeBytes + b` where `a` and `b` are protocol parameters. Script transactions add execution-unit pricing. Use `AdaWallet.minFee` to compute; never hardcode a fee.

8. **rawTx path allows per-data privateKey override**: `signTransaction` first checks `param.data.privateKey`, then falls back to `param.privateKey`. Both address validation gates still run even in rawTx mode.

9. **CBOR Conway-era structural differences**: Conway adds `voting_procedures` and `proposal_procedures` (keys 19, 20, 21, 22). Certificate encoding changed from array to `nonempty_oset`. If targeting Conway-era transactions, these differences must be accounted for in the serialization layer.

---

## 8. Test Conventions

All tests follow `describe('module') > test('scenario')` (two levels only).

Standard test fixtures:
```typescript
const validPrivateKey  = '<32-byte-hex-ed25519-seed>';
const shelleyAddress   = 'addr1<bech32-payload>';
const shelleyChangeAddr= 'addr1<bech32-payload>';
```

Coverage required:
1. `getNewAddress`: returns `addr1...` Shelley address and hex public key
2. `validAddress`: `addr1...` accepted; `addr_test1...` rejected; Base58 Byron rejected
3. `signTransaction` rawTx path: returns signed CBOR hex
4. `signTransaction` transfer path: validates recipient and change addresses; rejects invalid
5. `calcTxHash`: produces consistent Blake2b-256 hash from CBOR hex
6. `minAda`: returns non-zero lovelace string for non-trivial outputs
7. `signMessage`: CIP-8 signed data structure returned
8. Error cases: invalid private key rejected; missing address field rejected

---

## 9. References

- Cardano docs: https://docs.cardano.org
- CIP-1852 (derivation): https://github.com/cardano-foundation/CIPs/blob/master/CIP-1852
- CIP-0019 (addresses): https://github.com/cardano-foundation/CIPs/blob/master/CIP-0019
- Babbage CDDL: https://github.com/IntersectMBO/cardano-ledger/blob/master/eras/babbage/impl/cddl/data/babbage.cddl
- SLIP44 coin type: 1815
- Source: `bu-packages/coin-cardano/src/AdaWallet.ts`, `./account`, `./transaction`, `./message`
