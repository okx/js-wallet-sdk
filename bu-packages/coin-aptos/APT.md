# APT.md — Aptos Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-aptos`.**
> Read this before writing any code, types, or tests for the Aptos package.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | Ed25519 (RFC 8032, PureEdDSA) |
| Hash (address derivation) | SHA3-256 |
| Private key format | `0x`-prefixed hex string, 32 bytes (seed) or 64 bytes (full key) |
| Public key format | 32 bytes, hex |
| Address format | `0x` + 64 hex chars (LONG) or `0x` + 1 char for specials 0x0–0xf (SHORT) |
| Signature length | 64 bytes |

**Address derivation (Ed25519 single-key):**
```
address = SHA3-256(pubkey_bytes || 0x00)   // scheme byte 0x00 = Ed25519
```

**CRITICAL**: The SDK also accepts 64-byte "full" private keys. `checkPrivateKey` accepts both 32 and 64-byte lengths:
```typescript
const keyBytes = base.fromHex(stripPrivateKeyPrefix(privateKey).toLowerCase());
return keyBytes.length == 32 || keyBytes.length == 64;
```

Always call `stripPrivateKeyPrefix` before passing to internal functions — it removes the leading `0x`.

---

## 2. BIP44 Derivation Path

```
m/44'/637'/{index}'/0'/0'
```

- SLIP44 coin type: **637**
- All path components after purpose are **hardened** (Ed25519 requires fully hardened derivation)
- `index` = 0-based account index

---

## 3. Amount Unit

- **Octa**: 1 APT = 100,000,000 Octa (10^8)
- All on-chain amounts are integer Octas
- Amount params in `AptosTransferParam` and similar types are **strings** (e.g., `"100000000"`)
- Internally convert immediately: `BigInt(data.amount)`
- Never use `number` for amounts — values can exceed JS safe integer range

---

## 4. Transaction Model

Aptos uses an **account-based Move resource model**:
- Assets (including APT) are Move resources stored under accounts/objects, not bare balances
- Transfers execute Move entry functions (`EntryFunction` payload)
- Gas is always paid in APT (Octas)
- Two asset models coexist: **Coin** (legacy) and **Fungible Asset / FA** (post-Move 1.7)

### 4.1 RawTransaction Fields

BCS serialization order is fixed:

```
sender | sequence_number | payload | max_gas_amount | gas_unit_price | expiration_timestamp_secs | chain_id
```

| Field | Type | Meaning |
|-------|------|---------|
| `sender` | AccountAddress | Transaction sender (32 bytes) |
| `sequence_number` | u64 | Must match on-chain exactly |
| `payload` | TransactionPayload | Script / EntryFunction / Multisig |
| `max_gas_amount` | u64 | Gas budget cap |
| `gas_unit_price` | u64 | Octas per gas unit |
| `expiration_timestamp_secs` | u64 | Validators discard after this Unix timestamp |
| `chain_id` | u8 | Network identifier (Mainnet=1, Testnet=2) |

### 4.2 Payload Types

| Payload | Purpose |
|---------|---------|
| `EntryFunction` | Call a Move entry function — format: `{address}::{module}::{function}` |
| `Script` | Execute arbitrary Move bytecode |
| `Multisig` | Execute via a multisig account |

### 4.3 Transaction Authenticator

Standard single-signer: `Ed25519 { public_key: 32B, signature: 64B }`.

Wrapped in `SingleSender` for v2 SDK paths. Multi-agent adds secondary signers; fee payer adds a separate gas-paying account.

---

## 5. SignTxParams.data Shape

`param.data` is cast to `AptosParam`:

```typescript
type AptosParam = {
    type:
        | 'transfer'
        | 'tokenTransfer'
        | 'tokenTransferV2'
        | 'tokenMint'
        | 'tokenBurn'
        | 'tokenRegister'
        | 'dapp'
        | 'simulate'
        | 'migrateToFungibleStore'
        | 'offerNft'
        | 'offerNftObject'
        | 'claimNft'
        | 'offerNft_simulate'
        | 'claimNft_simulate'
        | 'simple_transaction'
        | 'simulate_simple_transaction'
        | 'fungible_asset_transfer'
        | 'simulate_fungible_asset_transfer'
        | 'signAsFeePayer'
        | 'signTx';
    base: AptosBasePram;
    data: any;   // type-specific sub-param, see section 5.1
};

type AptosBasePram = {
    sender?: string;              // optional override; defaults to key-derived address
    sequenceNumber: string;       // on-chain sequence number as decimal string
    chainId: number;              // 1 = mainnet, 2 = testnet
    maxGasAmount: string;         // decimal string, Octas
    gasUnitPrice: string;         // decimal string, Octas per gas unit
    expirationTimestampSecs: string; // Unix timestamp, decimal string
    withFeePayer?: boolean;       // enables fee-payer / sponsored tx path
    secondarySignerAddresses?: [] | undefined;
};
```

### 5.1 Type-specific data shapes

```typescript
// 'transfer' and simulate variants
type AptosTransferParam = {
    recipientAddress: string;
    amount: string;           // Octas
};

// 'tokenTransfer', 'tokenTransferV2', 'tokenMint', 'tokenBurn', 'tokenRegister'
type AptosTokenTransferParam = { tyArg: string; recipientAddress: string; amount: string; };
type AptosTokenMintParam    = { tyArg: string; recipientAddress: string; amount: string; };
type AptosTokenBurnParam    = { tyArg: string; amount: string; };
type AptosTokenRegisterParam = { tyArg: string; };

// 'migrateToFungibleStore' — uses AptosTokenBurnParam (only tyArg is used)

// 'dapp' and 'simulate'
type AptosCustomParam = {
    abi: string;
    data: any;
    type: number;  // 1=object (ABI JSON), 2=hex-serialized payload, 3=script payload
};

// 'fungible_asset_transfer' and simulate variant
type AptosFungibleTokenTransferParam = {
    recipientAddress: string;
    amount: string;
    fungibleAssetMetadataAddress: string;
};

// 'simple_transaction'
type AptosSimpleTransactionParam = {
    tyArg: Array<any>;
    function: `${string}::${string}::${string}`;
    functionArguments: Array<any>;
    recipientAddress: string;
    amount: string;
    moveModule: string;            // ABI JSON; defaults to aptos_account ABI if undefined
    rawTransaction: string;        // hex of existing RawTransaction (signAsFeePayer path)
    feePayerAddress: string;
    withFeePayer: boolean;
    signAsFeePayer: boolean;
};

// 'signTx' / 'signAsFeePayer'
type SignTxParam        = { rawTxn: string; type: '1' | '2'; }; // 1=SimpleTransaction, 2=MultiAgent
type SignAsFeePayerParam = { rawTxn: string; type: '1' | '2'; };
```

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getDerivedPath` | ✅ | `m/44'/637'/{index}'/0'/0'` |
| `getRandomPrivateKey` | ✅ | Returns `0x`-prefixed 32-byte Ed25519 seed hex |
| `getDerivedPrivateKey` | ✅ | Ed25519 hardened derivation, returns `0x`-prefixed hex |
| `getNewAddress` | ✅ | Uses `AptosAccount.fromPrivateKey`; supports `addressType: 'short'` |
| `validPrivateKey` | ✅ | Accepts 32-byte or 64-byte key, with or without `0x` prefix |
| `validAddress` | ✅ | Regex: `0x[0-9A-Fa-f]{62,64}` or `[0-9A-Fa-f]{64}` |
| `signTransaction` | ✅ | Routes by `AptosParam.type`; see section 5 |
| `signMessage` | ✅ | Signs raw string via `client.signMessage`; strips `0x` from result |
| `signMessageByPayload` | ✅ | dApp AIP standard; builds `APTOS\naddress\napplication\nchainId\nmessage\nnonce` |
| `signCommonMsg` | ✅ | `SignType.ED25519` via base class |
| `buildSimulateTx` | ✅ | Builds unsigned tx for gas estimation (public key required, not private key) |
| `calcTxHash` | ✅ | `SHA3-256(APTOS::Transaction prefix || 0x00 || bcsBytes)` |
| `validSignedTransaction` | ✅ | Delegates to `client.validSignedTransaction` |
| `getMPCRawTransaction` | ❌ | Not implemented |
| `getHardWareRawTransaction` | ❌ | Not implemented |
| `estimateFee` | ❌ | Not implemented |

---

## 7. Known Quirks

1. **Dual API versions — never mix them.** `coin-aptos` contains BOTH a v1 path (using `AptosAccount` + `createRawTransaction` + `generateBCSTransaction` + BCS serialization) and a v2 path (TypeScript SDK builders: `createRawTransactionV2`, `signTransactionV2`, `generateSignedTransaction`). The v1 path returns `Uint8Array`; the v2 path returns hex strings of signed transactions or `{rawTransaction, senderSignature}` objects. The `withFeePayer` flag on `base` is the primary switch that forces many types into the v2 path. Never pass a v1 `RawTransaction` to a v2 signing function.

2. **BCS field serialization order is invariant.** The seven fields of `RawTransaction` must be serialized in exactly this order: `sender | sequence_number | payload | max_gas_amount | gas_unit_price | expiration_timestamp_secs | chain_id`. Swapping any two fields produces a structurally valid BCS blob that will be rejected by all validators.

3. **`chain_id` is part of the signed payload.** A transaction signed with `chainId=1` (mainnet) is cryptographically invalid on testnet (`chainId=2`) and vice versa. This is enforced by the verifier, not application logic. Always derive `chainId` from on-chain discovery (`GET /v1` returns `chain_id`), not from config strings.

4. **`sequence_number` must be fetched fresh before each transaction.** It is a per-account on-chain counter. If you reuse a stale value, the tx is rejected. If two transactions share the same sequence number, only the first one succeeds. Fetch via `GET /accounts/{address}` immediately before constructing the `RawTransaction`.

5. **`migrateToFungibleStore` is NOT a token transfer.** It calls `migrateToFaStorePayload(tyArg)` which migrates the account's Coin-model balance for a given type into the Fungible Asset (FA) primary store. It does not send tokens to a recipient. Confusing it with `tokenTransfer` will produce a well-formed tx that does the wrong thing.

6. **`simulate` type does not produce a signed transaction.** It builds an unsigned (zeroed-signature) tx for submission to the SimulateTransaction API (`POST /transactions/simulate`). The returned bytes contain a fake authenticator. Never broadcast a simulate-type result as a real transaction.

7. **EntryFunction target format is strict.** The string form is `{address}::{module}::{function}`, e.g., `0x1::coin::transfer` or `0x1::aptos_account::transfer`. Wrong module paths compile fine but fail with `FUNCTION_RESOLUTION_FAILURE` on-chain. The `simple_transaction` type enforces the triple-colon format via the TypeScript template literal type `` `${string}::${string}::${string}` ``.

8. **`dapp` custom param has three sub-modes** controlled by `AptosCustomParam.type`: `1` = ABI JSON object (calls `createRawTransactionByABIV2`), `2` = hex-serialized `TransactionPayload` bytes (deserializes then wraps in v2 flow), `3` = Script payload (calls `generateTransactionPayload` with `parseInputScriptDataParam`). Mixing sub-modes produces silent type errors at runtime.

9. **Private key accepted with or without `0x` prefix.** `stripPrivateKeyPrefix` removes the prefix before all internal crypto calls. Never pass `param.privateKey` directly to `base.fromHex` — always strip first. The wallet also strips before passing to `AptosAccount.fromPrivateKey` and to the v2 `Ed25519PrivateKey` constructor (`privateKey.slice(2, 66)`).

10. **`sender` in `base` is an optional override.** When `ap.base.sender` is provided, the transaction is built with that address as sender (useful for sponsored or multi-party flows), even though the signing key may derive a different address. The private key still signs — the sender address is not validated against the key.

11. **Fungible Asset transfer uses a network-level config object.** `fungible_asset_transfer` constructs an `AptosConfig({ network: Network.MAINNET })` regardless of `chainId`. If a testnet FA transfer is needed, this must be adjusted. The `FungibleAsset` object fetches ABI from the network; offline signing is not possible for this type.

12. **`calcTxHash` uses a domain-separated SHA3-256.** The input is `SHA3-256("APTOS::Transaction") || 0x00 || bcs_encoded_signed_tx`. This is not the same as hashing the raw bytes. Do not use `base.sha256` — use `base.sha3_256` with the prefix construction in `GetTransactionHash`.

---

## 8. Test Conventions

All tests use `describe('module') > test('scenario')` (two levels only).

Test file location: `bu-packages/coin-aptos/tests/`

Standard fixtures:
```typescript
const validPrivateKey = '0x<32-byte-hex>';   // Ed25519 seed
const mainnetChainId  = 1;
const testnetChainId  = 2;
```

Minimum `AptosBasePram` for tests:
```typescript
const base: AptosBasePram = {
    sequenceNumber: '0',
    chainId: 1,
    maxGasAmount: '2000',
    gasUnitPrice: '100',
    expirationTimestampSecs: '9999999999',
};
```

Test coverage required:
1. `getNewAddress` — standard LONG address, `addressType: 'short'` variant
2. `validAddress` — valid LONG form, missing `0x`, wrong length
3. `validPrivateKey` — 32-byte key, 64-byte key, invalid hex
4. `signTransaction` type `'transfer'` — v1 path (no feePayer), v2 path (`withFeePayer: true`)
5. `signTransaction` type `'tokenTransfer'` — with `tyArg`
6. `signTransaction` type `'migrateToFungibleStore'` — confirm different payload than tokenTransfer
7. `signTransaction` type `'dapp'` — all three sub-modes (1, 2, 3)
8. `buildSimulateTx` — simulate_transfer, simulate_token_transfer
9. `calcTxHash` — verify SHA3-256 domain separation
10. `signMessageByPayload` — with and without optional fields (address, application, chainId)

---

## 9. References

- Aptos fullnode REST API: `https://fullnode.mainnet.aptoslabs.com/v1`
- Aptos TypeScript SDK: `https://github.com/aptos-labs/aptos-ts-sdk`
- BCS spec: `https://github.com/diem/bcs`
- RawTransaction fields: `https://github.com/aptos-labs/aptos-ts-sdk/blob/main/src/transactions/instances/rawTransaction.ts`
- Authenticator types: `https://github.com/aptos-labs/aptos-core/blob/main/types/src/transaction/authenticator.rs`
- Gas estimation: `GET https://fullnode.mainnet.aptoslabs.com/v1/estimate_gas_price`
- Sequence number: `GET https://fullnode.mainnet.aptoslabs.com/v1/accounts/{address}`
- AIP-40 address format: `https://github.com/aptos-foundation/AIPs/blob/main/aips/aip-40.md`
- Fungible Asset standard: `https://aptos.dev/standards/fungible-asset`
