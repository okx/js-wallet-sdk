# BTC.md — Bitcoin Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-bitcoin`.**
> Read this before writing any code, types, or tests for the Bitcoin package.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | secp256k1 |
| Legacy / SegWit v0 sig | ECDSA |
| Taproot / SegWit v1 sig | Schnorr (BIP340) |
| Private key format | WIF string (primary); raw 32-byte hex also accepted |
| Public key format | Compressed, 33 bytes (`02`/`03` prefix) |
| Taproot internal pubkey | x-only, 32 bytes (compressed pubkey with prefix byte stripped: `publicKey.slice(1)`) |

### Address derivation per type

| Address type | Script | Encoding | Mainnet prefix |
|---|---|---|---|
| P2PKH (Legacy) | `OP_DUP OP_HASH160 <hash> OP_EQUALVERIFY OP_CHECKSIG` | Base58Check v=`0x00` | `1...` |
| P2SH-P2WPKH (Nested SegWit) | P2SH wrapping P2WPKH redeemScript | Base58Check v=`0x05` | `3...` |
| P2WPKH (Native SegWit v0) | `OP_0 <20-byte-hash>` | Bech32, HRP=`bc` | `bc1q...` |
| P2WSH (Native SegWit v0) | `OP_0 <32-byte-hash>` | Bech32, HRP=`bc` | `bc1q...` |
| P2TR (Taproot, SegWit v1) | `OP_1 <32-byte-x-only-pubkey>` | Bech32m, HRP=`bc` | `bc1p...` |

**CRITICAL**: Taproot addresses MUST use Bech32m (BIP350). Bech32 and Bech32m are distinct encodings. Using Bech32 for a P2TR address is invalid.

---

## 2. BIP44 Derivation Paths

| Chain | addressType / segwitType | Path |
|---|---|---|
| BTC Legacy (P2PKH) | `Legacy` / no segwitType | `m/44'/0'/0'/0/{index}` |
| BTC Nested SegWit (P2SH-P2WPKH) | `segwit_nested` / `SEGWIT_NESTED_49` | `m/49'/0'/0'/0/{index}` |
| BTC Native SegWit (P2WPKH) | `segwit_native` / `SEGWIT_NESTED` or `SEGWIT_NATIVE` | `m/84'/0'/0'/0/{index}` |
| BTC Taproot (P2TR) | `segwit_taproot` / `SEGWIT_TAPROOT` | `m/86'/0'/0'/0/{index}` |
| LTC | all | `m/44'/2'/0'/0/{index}` (legacy), `m/49'/2'/0'/0/{index}` (P2SH), `m/84'/2'/0'/0/{index}` (native) |
| DOGE | — | `m/44'/3'/0'/0/{index}` |
| BCH | — | `m/44'/145'/0'/0/{index}` |
| BSV | — | `m/44'/236'/0'/0/{index}` |

Note: `SEGWIT_NESTED` maps to `m/84'` in BtcWallet (not `m/49'`). Use `SEGWIT_NESTED_49` explicitly for `m/49'`.

---

## 3. Amount Unit

- **Satoshi (sat)**: base unit. 1 BTC = 100,000,000 satoshis (8 decimal places).
- All `amount` fields in `utxoInput` and `utxoOutput` are in **satoshis** (integer).
- Fee rate is in **sat/vB** (satoshis per virtual byte). `feePerB` field on `utxoTx`.
- MUST NOT confuse sat with BTC. MUST NOT pass BTC-denominated floats where sat integers are required.
- Some Bitcoin Core RPCs (`estimatesmartfee`) return fee rates in **BTC/kB** — convert carefully: `BTC/kB * 100000 = sat/vB`.
- Altcoin units follow the same 1e8 ratio: LTC uses **litoshi** (1 LTC = 1e8 litoshi), DOGE uses **koinu** (1 DOGE = 1e8 koinu).

---

## 4. Transaction Model

Bitcoin uses the **UTXO model**. Transactions consume existing unspent outputs and produce new ones.

### Fee model — IMPLICIT

There is no `fee` field in a Bitcoin transaction. The miner collects the difference:

```
fee = sum(input values) - sum(output values)
```

MUST NOT add an explicit `fee` output or field to a transaction. If change is omitted, the difference goes to miners. On `utxoTx`, `feePerB` drives fee estimation; `fee` is a fixed-fee override (use only for non-BTC chains like AVAX).

### PSBT (Partially Signed Bitcoin Transaction)

- PSBT v0 (BIP174): magic bytes `psbt\xff`; global unsigned tx + per-input/output maps.
- PSBT v2 (BIP370): `PSBT_GLOBAL_UNSIGNED_TX` is EXCLUDED; `PSBT_GLOBAL_VERSION = 2` is required.
- Used for multi-party/hardware signing flows.

### Sighash rules

- **Legacy (P2PKH, P2SH)**: original sighash — does NOT include input amounts.
- **SegWit v0 (BIP143)**: sighash INCLUDES the spent input amount (`value`) and `scriptCode`. MUST provide `amount` per input or signing will produce wrong hash.
- **Taproot (BIP341/342)**: tagged hashes; includes both `amount` and `scriptPubKey` of each input. Uses `SIGHASH_DEFAULT = 0` (equivalent to SIGHASH_ALL). Schnorr signing.

MUST NOT use BIP143 sighash for legacy inputs, or legacy sighash for SegWit inputs.

---

## 5. SignTxParams.data Shape

### 5.1 BtcXrcTypes enum (from `src/common.ts`)

```typescript
export enum BtcXrcTypes {
    INSCRIBE              = 1,   // BRC-20 / ordinals inscription (commit+reveal)
    PSBT                  = 2,   // Standard PSBT sign
    PSBT_KEY_SCRIPT_PATH  = 3,   // Taproot key-path + script-path spend
    PSBT_KEY_SCRIPT_PATH_BATCH = 4, // Batch of key/script-path PSBTs
    PSBT_MPC_UNSIGNED_LIST = 21, // MPC: generate unsigned listing PSBT
    PSBT_MPC_SIGNED_LIST  = 22,  // MPC: inject signature into listing PSBT
    PSBT_MPC_UNSIGNED_BUY = 23,  // MPC: generate unsigned buying PSBT
    PSBT_MPC_SIGNED_BUY   = 24,  // MPC: assemble signed buying tx
    PSBT_MPC_UNSIGNED     = 25,  // MPC: generate unsigned generic PSBT
    PSBT_MPC_SIGNED       = 26,  // MPC: assemble signed generic PSBT
    PSBT_RUNEMAIN         = 27,  // Build PSBT for RuneMain protocol
    SRC20                 = 101, // SRC-20 inscription
    RUNE                  = 102, // Rune (ord protocol, testnet wallet)
    RUNEMAIN              = 103, // Rune (main protocol, RuneMainWallet)
    PSBT_DECODE           = 104, // Decode a PSBT hex, no signing
    ARC20                 = 114, // ARC-20 / Atomicals (AtomicalWallet)
}
```

When `type` is absent or `0`, `BtcWallet.signTransaction` falls through to the default regular UTXO transfer path (`signBtc`).

### 5.2 Regular transfer (`type = 0` or omitted)

```typescript
// SignTxParams.data shape for regular BTC transfer
interface UtxoTxData {
    type?: 0;
    inputs: utxoInput[];   // UTXOs to spend
    outputs: utxoOutput[]; // Recipients (NOT including miner fee — that is implicit)
    address: string;       // Change address
    feePerB?: number;      // Fee rate in sat/vB
    fee?: number;          // Fixed fee override (sat) — avoid for BTC
    dustSize?: number;     // Minimum output size (sat); default 546
    omni?: omniOutput;     // OMNI/USDT layer data
    memo?: string;         // OP_RETURN data (if any)
    runeData?: RuneData;   // Rune protocol data
}

interface utxoInput {
    txId: string;
    vOut: number;
    amount: number;        // satoshis — REQUIRED for SegWit/Taproot inputs
    address?: string;
    privateKey?: string;
    publicKey?: string;
    sequence?: number;
    nonWitnessUtxo?: string;  // raw tx hex for legacy inputs in PSBT
    bip32Derivation?: Bip32Derivation[];
    sighashType?: number;
}

interface utxoOutput {
    address: string;
    amount: number;        // satoshis
    isChange?: boolean;
}
```

### 5.3 PSBT signing (`type = 2`)

```typescript
interface PsbtSignData {
    type: 2;          // BtcXrcTypes.PSBT
    psbt: string;     // base64 or hex-encoded PSBT
}
```

### 5.4 PSBT key/script-path (`type = 3 / 4`)

```typescript
interface PsbtKeyScriptPathData {
    type: 3 | 4;
    psbt: string;                     // single PSBT (type=3)
    psbtHexs?: string[];              // batch (type=4)
    autoFinalized?: boolean;
    toSignInputs?: toSignInput[];
    options?: signPsbtOptions[];      // parallel options array for batch (type=4)
}
```

### 5.5 Inscription / BRC-20 (`type = 1`)

```typescript
interface InscribeData {
    type: 1;          // BtcXrcTypes.INSCRIBE
    commitTxPrevOutputList: PrevOutput[];
    commitFeeRate: number;
    revealFeeRate: number;
    inscriptionDataList: InscriptionData[];
    revealOutValue: number;   // satoshis, default 546
    changeAddress: string;
    minChangeValue?: number;  // default 546
}
// Returns: { commitTx: string, revealTxs: string[], commitTxFee, revealTxFees, commitAddrs }
```

### 5.6 Rune (`type = 102 / 103`)

Pass `runeData` inside the regular `utxoTx` shape. `type=102` uses `RuneWallet`; `type=103` uses `RuneMainWallet`. Rune etching/minting/transfer is encoded in `runeData.edicts`, `runeData.etching`, etc.

### 5.7 ARC-20 / Atomicals (`type = 114`)

Delegated to `AtomicalWallet`. Input `data[]` carries `atomicalId`, `type`, and `amount` per UTXO.

### 5.8 SRC-20 (`type = 101`)

```typescript
interface Src20Data {
    type: 101;  // BtcXrcTypes.SRC20
    // same InscriptionRequest fields, uses srcInscribe() internally
}
```

### 5.9 MPC PSBT variants (`type = 21–26`)

These replace regular PSBT signing for MPC custody. They operate on raw PSBT hex/base64 and carry `publicKey` and `signature` / `signatureList` rather than a private key. The wallet supplies a pre-computed signature and the SDK assembles the final PSBT or transaction. MUST NOT use `type=2` (regular PSBT) for MPC flows.

---

## 6. Supported Wallet Classes

| Class | Chain | BIP44 path | Key differences |
|---|---|---|---|
| `BtcWallet` | BTC mainnet | `m/44'`, `m/49'`, `m/84'`, `m/86'` (per addressType) | Full feature set; handles all `BtcXrcTypes` |
| `TBtcWallet` | BTC testnet | same as BtcWallet | Overrides `network()` to `networks.testnet` |
| `LtcWallet` | LTC | `m/44'/2'`, `m/49'/2'`, `m/84'/2'` | Custom `messagePrefix`; no Taproot support |
| `DogeWallet` | DOGE | `m/44'/3'` | No SegWit (`bech32: ''`); `maximumFeeRate` default 100000; custom messagePrefix |
| `BchWallet` | BCH | `m/44'/145'` | No SegWit (`bech32: ''`); uses `signBch` for replay protection |
| `BsvWallet` | BSV | `m/44'/236'` | No SegWit (`bech32: ''`); uses `signBch` |
| `AtomicalWallet` | BTC (ARC-20) | same as BtcWallet | Handles Atomicals asset coloring logic |
| `RuneWallet` | BTC (Rune ord) | same as BtcWallet | Rune protocol via ordinals |
| `RuneMainWallet` | BTC (Rune main) | same as BtcWallet | Main Rune protocol; supports `buildPsbt` and `estimateFee` |

All classes extend `BtcWallet` (directly or indirectly). `BtcWallet` itself extends `BaseWallet` from `@okxweb3/coin-base`.

---

## 7. Implemented Methods

| Method | BtcWallet | Notes |
|---|---|---|
| `getNewAddress` | ✅ | `addressType`: `'Legacy'`, `'segwit_native'`, `'segwit_nested'`, `'segwit_taproot'`. Returns `{ address, publicKey, compressedPublicKey }`. For Taproot, `publicKey` is x-only (32 bytes hex) |
| `getAddressByPublicKey` | ✅ | Derives all address types from raw compressed public key hex |
| `validAddress` | ✅ | Uses `address.toOutputScript`; optional `addressType` check |
| `validPrivateKey` | ✅ | WIF decode + version byte check against network |
| `getDerivedPath` | ✅ | `segwitType` enum controls path selection |
| `getDerivedPrivateKey` | ✅ | BIP39 mnemonic → BIP32 derive → WIF |
| `getRandomPrivateKey` | ✅ | Returns WIF; loops until secp256k1-valid key |
| `signTransaction` | ✅ | Dispatches on `param.data.type` (see BtcXrcTypes) |
| `signMessage` | ✅ | ECDSA (`type=0`) or BIP-0322 simple (`type=1`) |
| `signCommonMsg` | ✅ | Secp256k1; decodes WIF to raw hex internally |
| `verifyMessage` | ✅ | Matches signMessage types |
| `calcTxHash` | ✅ | `Transaction.fromHex(hex).getId()` — double-SHA256 of legacy serialization |
| `getMPCRawTransaction` | ✅ | Returns `{ raw, hash }` for MPC signing |
| `getMPCTransaction` | ✅ | Assembles final tx from raw + sigs |
| `getHardWareRawTransaction` | ✅ | Builds unsigned PSBT or raw tx for hardware wallets |
| `validSignedTransaction` | ✅ | Maps `amount` → `value` per input, then calls `ValidSignedTransaction` |
| `estimateFee` | ✅ | Delegates to sub-wallets for RUNE/ARC20; uses `estimateBtcFee` otherwise; rejects for INSCRIBE/PSBT |
| `buildPsbt` | ✅ (partial) | Only implemented for `RUNEMAIN`; returns null for others |

---

## 8. Known Quirks

### Q1: Fee is always IMPLICIT — MUST NOT add an explicit fee field

Bitcoin has no fee field. `fee = sum(inputs) - sum(outputs)`. If you add a "fee output" or set a `fee` address in outputs, that value goes to that address, not the miner. The `fee` field on `utxoTx` is a **fixed-fee override** for non-BTC chains, not a general fee parameter. MUST NOT populate it for BTC transactions.

### Q2: Taproot MUST use Bech32m, NOT Bech32

Bech32 (BIP173) encodes SegWit v0 (P2WPKH, P2WSH). Bech32m (BIP350) encodes SegWit v1+ (P2TR). They differ in the checksum constant. A `bc1p...` address is Bech32m. Using Bech32 encoding for P2TR is a hard error — the address will be invalid or decode to wrong data.

### Q3: Taproot signing requires x-only 32-byte public key, NOT compressed 33-byte

P2TR uses `OP_1 <32-byte-x-only-pubkey>`. To build a Taproot address or sign a Taproot input, strip the first byte: `publicKey.slice(1)`. MUST NOT pass the full 33-byte compressed key to `p2tr({ internalPubkey })` or Schnorr signing. The `getNewAddress` return for `segwit_taproot` already returns `publicKey` as the 32-byte x-only hex and `compressedPublicKey` as the 33-byte hex.

### Q4: SegWit v0 sighash REQUIRES input amount; legacy does NOT

BIP143 sighash for P2WPKH/P2WSH includes the value (amount in satoshis) of the input being signed. If `amount` is missing from an input object for a SegWit transaction, the signature will be computed over the wrong hash and will fail validation. MUST populate `amount` on every `utxoInput` for SegWit and Taproot transactions.

### Q5: BtcXrcTypes numeric values are the dispatch key — use the enum, not literals

`signTransaction` dispatches on `param.data.type`. The values are non-consecutive: `INSCRIBE=1`, `PSBT=2`, key-script-path=`3/4`, MPC variants=`21–26`, `PSBT_RUNEMAIN=27`, then jump to `SRC20=101`, `RUNE=102`, `RUNEMAIN=103`, `PSBT_DECODE=104`, `ARC20=114`. Hardcoding numeric literals instead of `BtcXrcTypes.X` will break when enum values are added. Default (`type=0`) is plain UTXO transfer.

### Q6: MPC PSBT types (21–26) are NOT the same as regular PSBT (type=2)

Type=2 calls `psbtSign(psbt, privateKey, network)` — it uses a WIF private key. Types 21–26 are MPC-specific: they accept a public key + pre-computed signature, and the SDK stitches these together without ever having the private key. MUST NOT pass a private key to MPC PSBT handlers, and MUST NOT use type=2 when the caller expects MPC behavior.

### Q7: Inscription and Rune transactions have TWO stages: commit tx + reveal tx

`INSCRIBE` (type=1) and Rune etching both require:
1. **Commit tx** — spends the funder UTXOs and pays into a P2TR address constructed from the inscription script.
2. **Reveal tx** — spends the commit output and publishes the inscription/etch data in the witness.

The return value for `INSCRIBE` is `{ commitTx, revealTxs, commitTxFee, revealTxFees, commitAddrs }` — both are pre-signed hex strings to broadcast in order. MUST NOT broadcast the reveal tx before the commit tx confirms.

### Q8: WIF is the canonical private key format — raw hex requires conversion

`validPrivateKey` and `getNewAddress` both expect WIF. `getDerivedPrivateKey` returns WIF. When `signCommonMsg` needs the raw hex key, it calls `privateKeyFromWIF(params.privateKey, network)` internally. MUST NOT pass a raw 32-byte hex key directly where WIF is expected — the WIF version byte encodes the network (mainnet vs testnet), and the wrong network byte will fail `validPrivateKey` checks.

### Q9: DOGE does not support SegWit; default maximumFeeRate is very high

`dogeCoin.bech32 = ''` — SegWit addresses are not valid for DOGE. The PSBT signing call for DOGE defaults `maximumFeeRate` to `100000` sat/vB (reflecting DOGE's lower coin value and higher nominal fee). BCH and BSV similarly have `bech32: ''`. MUST NOT attempt to generate `segwit_native` or `segwit_taproot` addresses for these chains.

### Q10: PSBT v2 (BIP370) excludes PSBT_GLOBAL_UNSIGNED_TX

Unlike PSBT v0, PSBT v2 does not include a global unsigned transaction. It carries per-input previous output info directly. MUST set `PSBT_GLOBAL_VERSION = 2` when constructing a v2 PSBT. Mixing v0 and v2 fields in the same PSBT will produce an invalid structure.

### Q11: sat/vB vs BTC/kB unit confusion

Fee rates in this SDK are in `sat/vB` (`feePerB` field). Some Bitcoin Core RPCs (`estimatesmartfee`) return `feerate` in `BTC/kB`. The conversion is: `sat/vB = BTC/kB * 100000`. MUST NOT pass a BTC/kB value into `feePerB` directly — the fee would be off by 5 orders of magnitude.

### Q12: calcTxHash uses legacy (non-witness) txid

`Transaction.fromHex(hex).getId()` computes the `txid` as double-SHA256 of the legacy serialization (without witness data). For SegWit transactions, the `wtxid` (which includes witness) differs from the `txid`. The SDK always returns `txid` (the one used in outpoints and block explorers), not `wtxid`.

### Q13: convert2UtxoTx coerces amounts — pass numbers or numeric strings only

`convert2UtxoTx` calls `convert2Number` on every `input.amount` and `output.amount`. Passing bigint or non-numeric strings will silently produce `NaN`, causing incorrect fee calculations or signing failures.

---

## 9. Test Conventions

Test files live at: `bu-packages/coin-bitcoin/tests/`

| File | Coverage |
|---|---|
| `btc.test.ts` | Core BTC address generation, signing, MPC, hardware wallet |
| `altcoins.test.ts` | LTC, DOGE, BCH, BSV address and signing |
| `psbt.test.ts` | PSBT sign, key/script-path, MPC PSBT variants |
| `brc20.test.ts` | BRC-20 / ordinals inscription (commit+reveal) |
| `rune.test.ts` | Rune (RuneWallet, type=102) |
| `runeMain.test.ts` | Rune main protocol (RuneMainWallet, type=103) |
| `atomical.test.ts` | ARC-20 / Atomicals (AtomicalWallet, type=114) |
| `src20.test.ts` | SRC-20 inscription |
| `doginals.test.ts` | DOGE-based ordinals |
| `payments.test.ts` | Script / payment type utilities |

All tests follow `describe('module') > test('scenario')` (two levels). Use known fixed private keys (WIF format) and pre-computed expected addresses/tx hashes as fixtures.

---

## 10. References

| BIP | Topic |
|---|---|
| BIP143 | SegWit v0 sighash serialization (amount included) |
| BIP173 | Bech32 encoding for SegWit v0 |
| BIP174 | PSBT v0 format |
| BIP340 | Schnorr signatures over secp256k1 |
| BIP341 | Taproot spending rules (key-path + script-path) |
| BIP342 | Tapscript (script-path validation) |
| BIP350 | Bech32m encoding for SegWit v1+ |
| BIP370 | PSBT v2 format |
