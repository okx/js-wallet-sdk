# SUI.md — Sui Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-sui`.**
> Read this before writing any code, types, or tests for the Sui package.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | ed25519 |
| Hash | SHA3-256 (for address derivation) |
| Private key format | 32-byte hex string OR Bech32 with prefix `suiprivkey` |
| Public key format | Base64 string, 32 bytes |
| Address format | `0x` + SHA3-256(`0x00` \|\| pubkey)[last 32 bytes], hex, 66 chars total |

**CRITICAL**: Private key accepts two formats interchangeably:
```
raw hex:  "31342f041c5b54358074b4579231c8a300be65e687..."  (64 hex chars)
bech32:   "suiprivkey1..."
```
Always normalize via `tryDecodeSuiPrivateKey(key)` before use. Never assume one format.

---

## 2. BIP44 Derivation Path

```
m/44'/784'/{index}'/0'/0'
```

- SLIP44 coin type: **784**
- All three levels after purpose are **hardened** (ed25519 requires fully hardened paths)
- `index` = 0-based account index

---

## 3. Amount Unit

- **MIST**: 1 SUI = 1,000,000,000 MIST (10^9)
- All amounts flow through the SDK as **decimal strings** (e.g. `"1000000000"`)
- Internally convert to `bigint` immediately: `BigInt(params.amount)`
- Never use `number` for amounts — Sui amounts can exceed JS safe integer range

---

## 4. Transaction Model

Sui uses an **object-based** model (Move VM):
- Coins are first-class objects (each has `objectId`, `version`, `digest`)
- **Address balances** (SIP-58): fungible assets held directly at an address, separate from coin objects
- Gas is always paid in SUI, even for token transfers

### 4.1 Transaction Types (SuiSignData.type)

| Type | Description |
|------|-------------|
| `'raw'` | Pre-serialized `TransactionBlock` binary, passed as base64 string |
| `'paySUI'` | Legacy: explicit coin object list. Use `setGasPayment(inputCoins)` |
| `'payV2'` | SIP-58 unified: auto coin/balance resolution |

---

## 5. payV2 (SIP-58) — Complete Specification

### 5.1 Parameter Interface

```typescript
interface CoinRef extends SuiObjectRef {
    balance: string;  // coin's balance in MIST as decimal string
}

interface ValidDuringParams {
    minEpoch?: number;
    maxEpoch?: number;
    minTimestampSeconds?: number;
    maxTimestampSeconds?: number;
    chain?: string;    // REQUIRED: base58-encoded 32-byte genesis checkpoint digest
    nonce?: number;    // u32; auto-generated via randomBytes(4).readUInt32BE(0) if omitted
}

interface PayV2Transaction {
    recipient: string;            // 0x-hex Sui address
    amount: string;               // MIST; '0' = dry-run mode
    coinType?: string;            // defaults to '0x2::sui::SUI'
    inputCoins?: CoinRef[];       // SUI coin objects for funding/gas
    addressBalance?: string;      // SUI in address balance (MIST string)
    tokenCoins?: CoinRef[];       // token coin objects (non-SUI transfers only)
    tokenBalance?: string;        // token address balance (non-SUI transfers only)
    gasBudget: string;            // MIST
    gasPrice: string;             // MIST per gas unit
    expiration: { validDuring: ValidDuringParams };
    isTestnet?: boolean;          // selects genesis checkpoint default
}
```

### 5.2 Genesis Checkpoint Constants

```typescript
const SUI_GENESIS_MAINNET = '4btiuiMPvEENsttpZC7CZ53DruC3MAgfznDbASZ7DR6S';
const SUI_GENESIS_TESTNET = '69WiPg3DAQiwdxfncX6wYQ2siKwAe6L9BZthQea3JNMD';
```

If `expiration.validDuring.chain` is absent, use `isTestnet ? TESTNET : MAINNET`.

### 5.3 Gas Resolution Logic

```
gasFromCoin = (addressBalance < gasBudget)

if gasFromCoin:
    require coinTotal(inputCoins) >= gasBudget   → else throw 'insufficient SUI for gas'
    tx.setGasPayment(toObjectRefs(inputCoins))
else:
    tx.setGasPayment([])                          // balance covers gas
```

### 5.4 Send Resolution Logic (coin-first for UTXO reduction)

```
For SUI transfers (isSUI = true):
    tokenCoins = inputCoins
    tokenBal   = addressBalance
    totalNeeded = amount + gasBudget

For token transfers (isSUI = false):
    tokenCoins = params.tokenCoins
    tokenBal   = params.tokenBalance
    totalNeeded = amount
    // gas is handled separately (SUI only)

availBal = gasFromCoin ? suiBal : (suiBal - gasBudget)   // for SUI
         = tokenBal                                        // for tokens

Priority dispatch (coin-first):
    if tokenCoins.length > 0:
        maxFromCoins = gasFromCoin ? (coinTotal - gasBudget) : coinTotal
        fromCoins = min(amount, maxFromCoins)
        coinsend(tx, coins, fromCoins, ...)
        if amount - fromCoins > 0:
            balsend(tx, remaining, ...)
    else if availBal >= amount:
        balsend(tx, amount, ...)
    else:
        throw 'insufficient funds'
```

### 5.5 Move Function Targets

These are the EXACT Move targets. Do not invent alternatives.

```typescript
const WITHDRAWAL_SPLIT = '0x2::funds_accumulator::withdrawal_split';
const BALANCE_REDEEM   = '0x2::balance::redeem_funds';
const BALANCE_SEND     = '0x2::balance::send_funds';
const COIN_SEND        = '0x2::coin::send_funds';
```

Balance type argument: `` `0x2::balance::Balance<${coinType}>` ``

### 5.6 balsend — Send from Address Balance

```
FundsWithdrawal(amount, coinType)
→ withdrawal_split(withdrawal, amount: u256)   // type arg: Balance<coinType>
→ redeem_funds(split)                          // type arg: coinType → returns Balance
→ send_funds(balance, recipient)               // type arg: coinType
```

Use `tx.withdrawal(amount, coinType)` to create the `FundsWithdrawal` input.

### 5.7 coinsend — Send from Coin Objects

- `useGasCoin = true`: `baseCoin = tx.gas` (all coins are in gasPayment, chain merges them)
- `useGasCoin = false`: `baseCoin = coins[0]`; merge remaining coins into it

```
splitCoin = tx.splitCoins(baseCoin, [amount])
coin::send_funds(splitCoin, recipient)          // type arg: coinType

remainder:
  if useGasCoin:
      remainCoin = tx.splitCoins(baseCoin, [coinTotal - amount - gasBudget])
  else:
      remainCoin = baseCoin (after split)
coin::send_funds(remainCoin, sender)            // returns change to sender's balance
```

### 5.8 Dry-Run Mode

If `amount === '0'` AND `gasBudget === '0'` AND `gasPrice === '0'`:
- Build the tx without throwing on gas/fund validation
- Used by callers to estimate gas via `devInspectTransactionBlock`

Detection:
```typescript
const gasless = gasBudget === 0n && gasPrice === 0n;
```

### 5.9 Minimum Gas Budget

```typescript
const MIN_GAS_BUDGET = 1_000_000n;  // 0.001 SUI
```

Enforce unless in gasless (dry-run) mode.

### 5.10 ValidDuring Expiration BCS Layout

```typescript
{
    ValidDuring: {
        min_epoch:              { Some: number } | { None: null },
        max_epoch:              { Some: number } | { None: null },
        min_timestamp_seconds:  { Some: number } | { None: null },
        max_timestamp_seconds:  { Some: number } | { None: null },
        chain: string,          // base58 genesis checkpoint digest
        nonce: number,          // u32
    }
}
```

Pass to `tx.setExpiration(...)`.

---

## 6. BCS & Serialization Notes

### FundsWithdrawal CallArg (SIP-58 addition)

`CallArg` enum layout (after SIP-58 removes ObjVec):
- index 0: `Pure`
- index 1: `Object`
- index 2: `FundsWithdrawal`  ← NEW (was ObjVec before SIP-58)

`FundsWithdrawal` structure:
```typescript
{
    FundsWithdrawal: {
        reservation: { MaxAmountU64: string },  // u64 as decimal string
        typeArg: { Balance: TypeTag },
        withdrawFrom: { Sender: null },         // always Sender
    }
}
```

First byte of serialized `CallArg` must be `2` for FundsWithdrawal.

---

## 7. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getNewAddress` | ✅ | Returns `{address: "0x...", publicKey: base64}` |
| `validAddress` | ✅ | Returns `{isValid, address}` |
| `validPrivateKey` | ✅ | Accepts hex or `suiprivkey` bech32 |
| `getDerivedPath` | ✅ | `m/44'/784'/{index}'/0'/0'` |
| `getRandomPrivateKey` | ✅ | ed25519, returns `suiprivkey` bech32 |
| `getDerivedPrivateKey` | ✅ | ed25519 hardened derivation |
| `signTransaction` | ✅ | raw / paySUI / payV2 |
| `signMessage` | ✅ | Sui personal message (Uint8Array input) |
| `signCommonMsg` | ✅ | ed25519, `chainName='sui'` |
| `calcTxHash` | ✅ | `TransactionBlockDataBuilder.getDigestFromBytes` |
| `getMPCRawTransaction` | ❌ | Not implemented |
| `getHardWareRawTransaction` | ❌ | Not implemented |
| `validSignedTransaction` | ❌ | Not implemented — no round-trip verify |
| `estimateFee` | ❌ | Not implemented |

---

## 8. Key Imports

```typescript
// From ./index (coin-sui package)
import {
    SuiObjectRef, Ed25519Keypair, RawSigner,
    getAddressFromPrivate, TransactionBlock, TransactionBlockDataBuilder,
    encodeSuiPrivateKey, tryDecodeSuiPrivateKey, isValidSuiAddress,
} from './index';

// Builder internals
import { Inputs } from './builder/Inputs';
import { TransactionArgument } from './builder/Transactions';

// Crypto
import { signUtil } from '@okxweb3/crypto-lib';
import { base } from '@okxweb3/coin-base';
```

---

## 9. Error Handling

Use these standard errors from `@okxweb3/coin-base`:

| Situation | Error to throw/reject |
|-----------|----------------------|
| Empty/invalid private key | `InvalidPrivateKeyError` |
| Address generation failure | `NewAddressError` |
| Private key generation failure | `GenPrivateKeyError` |
| Transaction signing failure | `SignTxError` |
| Invalid address | `ValidAddressError` |
| Message signing failure | `SignMsgError` |
| TX hash failure | `CalcTxHashError` |

For `buildPayV2Transaction` (pure function, not wallet method): throw plain `Error` with descriptive messages.

---

## 10. Test Conventions

All tests follow `describe('module') > test('scenario')` (two levels only, no nested describes).

Test file location: `bu-packages/coin-sui/tests/sip58.test.ts`

Standard test fixtures:
```typescript
const validPrivateKey = '31342f041c5b54358074b4579231c8a300be65e687dff020bc7779598b42897a';
const validRecipient  = '0x1f1bfbf2d571d4f15bf7803f81e43f10bcf78ef9473ba69ff3e4664477b54c40';
```

Test coverage required:
1. BCS FundsWithdrawal serialization (enum index 2, round-trip, zero/max amounts)
2. buildPayV2Transaction: coins-only, balance-only, mixed, token transfer
3. Dry-run (amount='0', gasBudget='0', gasPrice='0')
4. ValidDuring defaults (mainnet/testnet genesis digest)
5. Error cases: insufficient funds, invalid gas, missing ValidDuring
6. wallet.signTransaction with type='payV2' (end-to-end sign)

---

## 11. Known Quirks

1. **Dual private key format**: `tryDecodeSuiPrivateKey` handles both formats. Always use it — never call `base.fromHex` directly on a raw param.

2. **amount='0' is valid**: Dry-run mode. Do NOT reject it.

3. **ValidDuring.chain is NOT a block hash**: It is the base58-encoded genesis checkpoint digest. Use the constants above.

4. **Coin-first priority**: Send from coins before balance. This is intentional for UTXO reduction, not a bug.

5. **setGasPayment([]) for stateless tx**: When balance covers gas, pass an empty array, not undefined.

6. **coinsend remainder must go to sender's address balance**: Use `coin::send_funds(remainder, sender)` — not `tx.transferObjects`.

7. **useGasCoin=true path**: When gas comes from `tx.gas`, the coins are already merged by the chain. The remainder calculation uses `coinTotal - amount - gasBudget`.

8. **Strip `balance` before passing CoinRef to builder**: `TransactionBlock.setGasPayment()` and `Inputs.ObjectRef()` use superstruct strict-object validation for `SuiObjectRef`. The extra `balance` field on `CoinRef` will cause a `ValidationError`. Always strip it first — use `{ objectId, version, digest }` or a `toObjectRefs()` helper.

9. **Nonce MUST use cryptographically secure randomness**: Generate nonce with `base.randomBytes(4).readUInt32BE(0)` (imported from `@okxweb3/coin-base`). NEVER use `Math.random()` — it is not cryptographically secure.
