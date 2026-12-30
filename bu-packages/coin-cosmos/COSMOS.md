# COSMOS.md — Cosmos Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-cosmos`.**
> Read this before writing any code, types, or tests for the Cosmos package.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | secp256k1 (account keys) |
| Private key | 32 bytes, hex string |
| Public key | 33 bytes, compressed |
| Signature | 64 bytes (`R \|\| S`, lower-S form) |
| Hash for signing | SHA256 (single pass): `Sign(SHA256(sign_bytes))` |
| Address derivation | `RIPEMD160(SHA256(compressed_pubkey))` → 20 bytes → Bech32 |

**CRITICAL**: The sign hash is `SHA256(sign_bytes)`, NOT `SHA256(SHA256(sign_bytes))`. Using double-hash produces an invalid signature.

**Ethermint chains (Injective, Evmos, Initia)** use secp256k1 over keccak256 instead:
- Public key: uncompressed (64 bytes data portion)
- Address bytes: `keccak256(pubkey_uncompressed[1:])[last 20 bytes]`
- Identified by `supportEthSign(): boolean` returning `true` in the wallet subclass

**ed25519 is for CometBFT validator consensus only.** Never use it for account signing.

---

## 2. BIP44 Derivation Path

```
m/44'/{coin_type}'/0'/0/{index}
```

Note: the last two components are **NOT hardened** (unlike Aptos/Sui). This is the standard Cosmos fundraiser path.

| Chain | Coin Type | Prefix | Notes |
|-------|-----------|--------|-------|
| Cosmos Hub (ATOM) | 118 | `cosmos` | Standard |
| Osmosis | 118 | `osmo` | |
| Kava | 459 | `kava` | |
| Iris | 118 | `iaa` | |
| Juno | 118 | `juno` | |
| Kujira | 118 | `kujira` | |
| Secret | 529 | `secret` | |
| Stargaze | 118 | `stars` | |
| Terra | 330 | `terra` | |
| Sei | 118 | `sei` | |
| Dydx | 118 | `dydx` | |
| Celestia | 118 | `celestia` | |
| Axelar | 118 | `axelar` | |
| Cronos | 394 | `cro` | |
| Injective | 60 | `inj` | ethSign=true |
| Evmos | 60 | `evmos` | ethSign=true |
| Initia | 60 | `init` | ethSign=true |

---

## 3. Amount Unit

- **Cosmos Hub**: 1 ATOM = 1,000,000 `uatom` (6 decimals). All on-chain amounts are integers with a denomination string.
- The `demon` field (note: intentional field name in codebase, not a typo of "denomination") carries the denom string (e.g., `'uatom'`, `'uosmo'`).
- `amount` in `CosmosTransferParam` is typed as `number` — the internal helpers `amount2Coin` and `amount2Coins` convert it to the protobuf `Coin` structure.
- Fee uses `feeDemon` + `feeAmount` + `gasLimit` → converted via `amount2StdFee`.
- The fee formula: `fee = ceil(gasLimit * gasPrice)`. Example: `gasLimit=200000, price=0.025 uatom/gas → 5000 uatom`.

---

## 4. Transaction Model

Cosmos SDK transactions are **protobuf-encoded containers of messages**:

```
Tx {
  TxBody  { messages[], memo, timeout_height }
  AuthInfo { SignerInfo[] { pubkey, mode_info, sequence }, Fee { amount, gas_limit } }
  signatures[]
}
```

Broadcast wire format is `TxRaw` (stores `body_bytes` + `auth_info_bytes` + `signatures` as raw bytes, pinning the encoding).

### Signing modes

| Mode | Constant | Description |
|------|----------|-------------|
| `SIGN_MODE_DIRECT` | 1 | SignDoc: `body_bytes + auth_info_bytes + chain_id + account_number` |
| `SIGN_MODE_LEGACY_AMINO_JSON` | 127 | StdSignDoc: canonical amino JSON encoding |
| `SIGN_MODE_TEXTUAL` | 2 | Enabled on Gaia since SDK 0.50; hardware wallet friendly |

In this SDK, the two signing paths are:
- **amino** → `signWithStdSignDoc` / `signWithStdSignDocForINJ`
- **signDoc** → `SignWithSignDoc` / `SignWithSignDocForINJ`

### Key message types

- `MsgSend` — `cosmos.bank.v1beta1.MsgSend` — single transfer
- `MsgTransfer` — `ibc.applications.transfer.v1.MsgTransfer` — IBC cross-chain transfer
- Amino type strings: `cosmos-sdk/MsgSend`, `cosmos-sdk/MsgTransfer`

---

## 5. SignTxParams.data Shape

`param.data` is cast to `CosmosSignParam`:

```typescript
type CosmosSignParam = {
    type: 'transfer' | 'ibcTransfer';
    chainId: string;           // e.g. 'cosmoshub-4', 'osmosis-1'
    sequence: number;          // per-account nonce; must match on-chain
    accountNumber: number;     // permanent account ID; never changes
    feeDemon: string;          // fee token denom, e.g. 'uatom'
    feeAmount: number;         // fee quantity in feeDemon units
    gasLimit: number;
    memo: string;
    timeoutHeight?: number;    // block height expiration (TxBody.timeout_height)
    data: any;                 // type-specific sub-param (see 5.1)
    publicKey?: string;        // hex pubkey; required for MPC flows
};
```

### 5.1 Type-specific data shapes

```typescript
// 'transfer'
interface CosmosTransferParam {
    fromAddress: string;
    toAddress: string;
    demon: string;    // transfer token denom (not necessarily same as feeDemon)
    amount: number;
}

// 'ibcTransfer'
interface CosmosIbcTransferParam extends CosmosTransferParam {
    sourcePort: string;       // always 'transfer' for standard token IBC
    sourceChannel: string;    // e.g. 'channel-0', varies by chain pair
    ibcTimeoutHeight?: Height;       // { revisionNumber, revisionHeight }
    ibcTimeoutTimestamp?: number;    // nanosecond Unix timestamp
}
```

### 5.2 signMessage data shape

```typescript
interface SignMessageData {
    type: 'amino' | 'signDoc';
    data: string;          // stringified StdSignDoc (amino) or base64 SignDoc (signDoc)
    prefix?: string;       // bech32 prefix override (used in withTx amino path)
    withTx?: boolean;      // if true, routes to signMessageWithTx (returns assembled TxRaw)
}
```

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getDerivedPath` | ✅ | `m/44'/{slip44}'/0'/0/{index}` |
| `getNewAddress` | ✅ | Derives compressed pubkey then Bech32 address; respects `param.hrp` override |
| `validPrivateKey` | ✅ | 32 non-zero bytes, valid hex |
| `validAddress` | ✅ | `validateAddress(addr, prefix)`; respects `param.hrp` override |
| `signTransaction` | ✅ | Routes `'transfer'` → `sendToken`, `'ibcTransfer'` → `sendIBCToken` |
| `signMessage` | ✅ | Validates key then routes to `signMessage0` |
| `signMessage0` | ✅ | amino → `signWithStdSignDoc`, signDoc → `SignWithSignDoc`; INJ overrides both |
| `signMessageWithTx` | ✅ | Returns assembled `TxRaw`; amino prefix from `message.prefix` or `getPrefix()` |
| `signCommonMsg` | ✅ | `SignType.Secp256k1` via base class; accepts `hrp` override |
| `getAddressByPublicKey` | ✅ | `addressFromPublic(pubKey, prefix, ethSign)` |
| `getMPCRawTransaction` | ✅ | Returns `{raw: doc, hash}` for MPC signing |
| `getMPCTransaction` | ✅ | Assembles signed tx from MPC signature |
| `getMPCRawMessage` | ✅ | Returns message hash for MPC message signing |
| `getMPCSignedMessage` | ✅ | Assembles signed message from MPC signature |
| `calcTxHash` | ✅ | `SHA256(base64_decoded_signed_tx)` — uppercase hex |
| `validSignedTransaction` | ✅ | Validates protobuf structure + optional signature check |

`CosmosWallet` is **abstract**. Concrete subclasses: `AtomWallet`, `OsmoWallet`, `EvmosWallet`, `AxelarWallet`, `CronosWallet`, `IrisWallet`, `JunoWallet`, `KavaWallet`, `KujiraWallet`, `SecretWallet`, `StargazeWallet`, `TerraWallet`, `SeiWallet`, `DydxWallet`, `InjectiveWallet`, `InitiaWallet`, `CelestiaWallet`, `CommonCosmosWallet`.

Abstract methods each subclass must implement:
- `supportEthSign(): boolean`
- `getPrefix(): string`
- `getSlip44CoinType(): number`
- `getAminoConverters(): AminoConverters | undefined`
- `getExtraTypes(): ReadonlyArray<[string, GeneratedType]> | undefined`
- `pubKeyUrl(): string | undefined`

---

## 7. Known Quirks

1. **Two distinct signing modes; wrong choice silently produces an invalid sig.** `amino` mode serializes the message as canonical Amino JSON (`SIGN_MODE_LEGACY_AMINO_JSON`). `signDoc` mode uses raw protobuf bytes of `SignDoc` (`SIGN_MODE_DIRECT`). The two are not interchangeable: an amino-signed tx submitted as DIRECT will fail signature verification, and vice versa. Always match the signing mode to the message encoding the caller provides.

2. **Injective uses a completely separate signing path.** `InjectiveWallet.signMessage0` overrides the base class and calls `signWithStdSignDocForINJ` (amino) or `SignWithSignDocForINJ` (signDoc). The INJ path handles EIP-712 compatible hashing required by Injective's ethsecp256k1 authenticator. Never call the standard `signWithStdSignDoc` for INJ transactions — it produces a valid-looking but wrong signature. Similarly, `signMessageWithTx` on INJ calls `signWithStdSignDocForINJWithTx` / `SignWithSignDocForINJWithTx`. The `pubKeyUrl()` returns `/injective.crypto.v1beta1.ethsecp256k1.PubKey` which is injected into the AuthInfo.

3. **`sequence` and `accountNumber` are both always required.** `sequence` is the per-account nonce (increments per committed tx). `accountNumber` is the permanent account ID assigned at first funding and never changes. Both are in `CosmosSignParam` and both are included in SignDoc. Omitting either or confusing the two causes signature validation failure. Fetch both from `GET /cosmos/auth/v1beta1/accounts/{address}`.

4. **`demon` (not `denom`) is the field name in `CosmosTransferParam`.** This is the actual field name in the codebase. Do not rename it to `denom` — it will cause a build break. The `feeDemon` field on `CosmosSignParam` follows the same convention. The string value must match the chain's on-chain denom exactly (e.g., `'uatom'`, `'uosmo'`, `'uinj'`).

5. **IBC transfer requires at least one timeout mechanism.** `ibcTimeoutHeight` or `ibcTimeoutTimestamp` (or both) must be provided. If both are absent, the IBC packet never times out — relayers may reject it, or it will be stuck indefinitely. `ibcTimeoutTimestamp` is in **nanoseconds** (not seconds). `sourcePort` is always `'transfer'` for standard fungible token transfers; `sourceChannel` varies by chain pair and must be looked up from the IBC connection registry.

6. **Bech32 prefix varies by chain and must match the address.** `validAddress` uses `validateAddress(addr, prefix)` which checks the prefix matches. `getNewAddress` respects `param.hrp` override to derive addresses for arbitrary Cosmos chains from one wallet. Passing a `cosmos` prefix address to an `osmo`-prefix chain will be rejected by the chain's AnteHandler.

7. **Multiple registry types must be paired correctly.** `OsmosisRegistry` + `OsmosisAminoConverters` for Osmosis-specific message types. `KavaRegistry` + `KavaAminoConverters` for Kava. `CosmWasmRegistry` + `CosmWasmAminoConverter` for CosmWasm chains (Sei, CommonCosmosWallet). If you register extra types without the matching amino converters (or vice versa), amino signing of those message types will fail with a missing-converter error.

8. **SignDoc fields do not include `sequence`.** `SIGN_MODE_DIRECT` SignDoc contains `body_bytes + auth_info_bytes + chain_id + account_number`. The `sequence` lives inside `auth_info_bytes` (in the `SignerInfo`). A common mistake is to include `sequence` at the top level of the SignDoc — this is wrong and produces an invalid signature.

9. **`calcTxHash` uses SHA256 on the base64-decoded signed tx.** The tx is transmitted as base64; the hash input is the raw bytes (`base.fromBase64(param.data)`). Result is returned as uppercase hex. This is the CometBFT `tmhash.Sum(tx)` formula. Do not use `base.sha3_256` (that is Aptos); do not hash the base64 string itself.

10. **`withTx: true` in `SignMessageData` changes the return type.** Without `withTx`, `signMessage` returns the raw signature hex string. With `withTx`, it returns an assembled `TxRaw` (or equivalent) object. The amino+withTx path also passes `this` (the wallet instance) into `signWithStdSignDocWithTx` so the prefix can be resolved dynamically.

11. **Ethermint chains use coin type 60, not 118.** `EvmosWallet`, `InjectiveWallet`, and `InitiaWallet` all return `getSlip44CoinType(): 60`. This means their HD path is `m/44'/60'/0'/0/{index}` — the same as Ethereum. Deriving with coin type 118 produces a different key and address.

12. **`validateAddressRelaxed` is used for recipient validation in `signTransaction`.** This is a relaxed validator that accepts addresses from any Cosmos-compatible chain (any bech32 prefix), as IBC recipients may use a foreign chain's prefix. The sender address is not re-validated inside `signTransaction` — it is passed through as-is to the message.

---

## 8. Test Conventions

All tests use `describe('module') > test('scenario')` (two levels only).

Test file location: `bu-packages/coin-cosmos/tests/`

Standard fixtures:
```typescript
const validPrivateKey = '<32-byte-hex>';           // no 0x prefix
const atomAddress     = 'cosmos1...';
const osmoAddress     = 'osmo1...';
const chainId         = 'cosmoshub-4';
```

Minimum `CosmosSignParam` for tests:
```typescript
const signParam: CosmosSignParam = {
    type: 'transfer',
    chainId: 'cosmoshub-4',
    sequence: 0,
    accountNumber: 12345,
    feeDemon: 'uatom',
    feeAmount: 5000,
    gasLimit: 200000,
    memo: '',
    data: {
        fromAddress: atomAddress,
        toAddress: atomAddress,
        demon: 'uatom',
        amount: 1000000,
    }
};
```

Test coverage required:
1. `getNewAddress` — AtomWallet prefix `cosmos`, OsmoWallet prefix `osmo`, hrp override
2. `validAddress` — valid bech32, wrong prefix, invalid checksum
3. `validPrivateKey` — 32-byte valid, all-zeros rejected, wrong length
4. `signTransaction` type `'transfer'` — amino and signDoc modes
5. `signTransaction` type `'ibcTransfer'` — with ibcTimeoutHeight, with ibcTimeoutTimestamp
6. `signMessage` amino mode — standard wallet
7. `signMessage` signDoc mode — standard wallet
8. `InjectiveWallet.signMessage0` — amino INJ path, signDoc INJ path
9. `calcTxHash` — verify SHA256 (not SHA3) on raw bytes
10. `validSignedTransaction` — valid tx, skipCheckSign flag

---

## 9. References

- Cosmos SDK tx.proto: `https://github.com/cosmos/cosmos-sdk/blob/main/proto/cosmos/tx/v1beta1/tx.proto`
- Cosmos SDK bank tx.proto: `https://github.com/cosmos/cosmos-sdk/blob/main/proto/cosmos/bank/v1beta1/tx.proto`
- IBC MsgTransfer: `https://github.com/cosmos/ibc-go/blob/main/proto/ibc/applications/transfer/v1/tx.proto`
- Address derivation: `https://github.com/cosmos/cosmos-sdk/blob/main/types/address.go`
- secp256k1 signing: `https://github.com/cosmos/cosmos-sdk/blob/main/crypto/keys/secp256k1/secp256k1.go`
- CometBFT RPC broadcast: `https://docs.cometbft.com/v0.38/rpc/openapi.yaml`
- IBC channel registry: `https://github.com/cosmos/chain-registry`
- Cosmos Hub chain info: `https://github.com/cosmos/chain-registry/blob/master/cosmoshub/chain.json`
- Injective EIP-712: `https://docs.injective.network/develop/guides/transactions`
