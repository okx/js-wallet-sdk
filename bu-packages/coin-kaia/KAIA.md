# KAIA.md — Kaia Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-kaia`.**
> Read this before writing any code, types, or tests for the Kaia package.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | secp256k1 (identical to Ethereum) |
| Hash (tx signing) | Keccak-256 |
| Private key format | 32-byte hex string |
| Public key format | 65-byte uncompressed (04 prefix + X + Y) OR 33-byte compressed |
| Address format | `0x` + 40 hex chars, 20-byte; identical to Ethereum addresses |
| Address checksum | EIP-55 mixed-case supported |

**CRITICAL**: Address derivation is Ethereum-compatible for `AccountKeyLegacy` accounts. However, Kaia supports **decoupled key-address mapping**: after an `AccountUpdate` transaction, the signing key may differ from the one used to derive the address. The SDK currently handles the common `AccountKeyLegacy` case only. Do not assume the key that derived the address is still the current signing key.

---

## 2. BIP44 Derivation Path

```
m/44'/60'/0'/0/{index}
```

- SLIP44 coin type: **60** (same as Ethereum — Kaia retains the Klaytn mainnet which used coin type 60)
- Non-hardened derivation at the index level

---

## 3. Amount Unit

- **kei**: 1 KAIA = 10^18 kei (smallest unit; analogous to wei)
- **Gkei**: 10^9 kei (analogous to gwei; used for gas price display)
- All on-chain `value` and `gasPrice` fields are in kei as integer strings
- Use BigNumber arithmetic; never use JavaScript `number` for kei amounts

---

## 4. Transaction Model

Kaia is an **account-based** EVM-compatible Layer 1. It supports the full Ethereum EVM plus Kaia-native transaction types.

### 4.1 Standard EVM Transaction Types (our SDK)

For standard EVM operations, `KaiaWallet` delegates to `EthWallet.signTransaction` when no `kaiaTxType` is specified:

| SDK `type` | Meaning |
|-----------|---------|
| `0` | Legacy no-chainId |
| `1` | Legacy EIP-155 (V = chainId*2+35+{0,1}) |
| `2` | EIP-1559 dynamic fee |

### 4.2 Kaia-Native Transaction Types (via `kaiaTxType`)

When `kaiaTxType` is present in `SignTxParams.data`, the SDK uses `@kaiachain/js-ext-core`'s `KlaytnTxFactory` and a Kaia `Wallet` instance. Key native types:

| Type Byte | Name | Description |
|-----------|------|-------------|
| `0x08` | TxTypeValueTransfer | KAIA transfer to EOA; excludes input data |
| `0x10` | TxTypeValueTransferMemo | KAIA transfer with memo in `input` |
| `0x28` | TxTypeSmartContractDeploy | Contract deployment |
| `0x30` | TxTypeSmartContractExecution | Contract call |
| `0x20` | TxTypeAccountUpdate | Update account key |
| `0x38` | TxTypeCancel | Cancel pending tx with same nonce |

Each native type also has fee-delegated (`0x09`, `0x11`, etc.) and partial-fee-delegated variants (`0x0a`, `0x12`, etc.).

### 4.3 Fee Delegation Flow

For **fee-delegated** transactions, two signatures are required:
1. Sender signs the transaction → call `signTransaction` normally (produces `senderRawTx`)
2. Fee payer signs using `signTransactionAsFeePayer(senderRawTx)` — triggered when `data.senderRawTx` is present

### 4.4 Wire Format

- Kaia-native: `0x{kaiaTxType} || RLP([nonce, gasPrice, gas, to, value, from, txSignatures])`
- Ethereum-compatible on Kaia: `0x78 || 0x{ethTxType} || RLP(payload)` (the `EthereumTxTypeEnvelope` wrapper)
- The `0x78` envelope is used only for raw tx submission; NOT in signing hash computation

### 4.5 Chain IDs

| Network | Chain ID (decimal) | Chain ID (hex) |
|---------|-------------------|----------------|
| Kaia Mainnet | 8217 | 0x2019 |
| Kairos Testnet | 1001 | 0x3E9 |

---

## 5. SignTxParams.data Shape

Two distinct parameter types depending on the code path:

### 5.1 Standard EVM path (no `kaiaTxType`)

Uses `EthTxParams` from `coin-ethereum` — see ETH.md Section 5. The `KaiaWallet` inherits and delegates to `super.signTransaction(param)`.

### 5.2 Kaia-native path (`kaiaTxType` present)

```typescript
export type KaiaTxParams = {
    kaiaTxType: number;       // Kaia native type byte (e.g. 0x08, 0x28, 0x30)
    senderRawTx?: string;     // If set: fee payer signing path (skips all other fields)
    from?: string;            // REQUIRED for all Kaia-native types (sender address)

    to: string;
    value: string;            // kei as hex or decimal string
    useValue?: boolean;
    nonce: number;            // Kaia nonce is number, not string
    contractAddress?: string;
    gasPrice: string;
    gasLimit: string;

    data?: string;
    humanReadable?: boolean;  // Must always be false; reserved for future use
    codeFormat?: any;         // 0x00 = EVM (only valid value)
    key?: any;                // AccountKey for AccountUpdate transactions

    chainId: string;
    type: number;             // Standard EVM type (0/1/2) for the EVM-compat path
    feeRatio?: number;        // 1-99 for partial fee delegation; absent for full delegation

    maxPriorityFeePerGas: string;
    maxFeePerGas: string;
};
```

**Fee payer path**: When `data.senderRawTx` is present, only `param.privateKey` is used. All other fields are ignored — the fee payer's signature is derived from the sender's raw tx.

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getDerivedPath` | ✅ | Inherited from `EthWallet` — `m/44'/60'/0'/0/{index}` |
| `getNewAddress` | ✅ | Uses Kaia `Wallet` (ethers v6 style) |
| `validPrivateKey` | ✅ | Kaia-specific `validPrivateKey` from `./api` |
| `validAddress` | ✅ | Uses `@ethersproject/address` `getAddress` (EIP-55 normalized) |
| `signTransaction` | ✅ | EVM path: delegates to `EthWallet`; Kaia-native: `@kaiachain/js-ext-core` |
| `signMessage` | ✅ | Inherited from `EthWallet` |
| `verifyMessage` | ✅ | Inherited from `EthWallet` |
| `getAddressByPublicKey` | ✅ | Uses `computeAddress` from `@ethersproject/transactions` |
| `calcTxHash` | ✅ | `KlaytnTxFactory.fromRLP(data).txHashRLP()` → keccak256 |
| `getMPCRawTransaction` | ❌ | Explicitly rejected |
| `getMPCTransaction` | ❌ | Explicitly rejected |
| `getMPCRawMessage` | ❌ | Explicitly rejected |
| `getMPCSignedMessage` | ❌ | Explicitly rejected |
| `getHardWareRawTransaction` | ❌ | Explicitly rejected |
| `getHardWareSignedTransaction` | ❌ | Explicitly rejected |
| `validSignedTransaction` | ❌ | Explicitly rejected |

---

## 7. Known Quirks

1. **MUST use `coin-ethereum` for standard EVM ops.** `KaiaWallet extends EthWallet`. When `kaiaTxType` is absent AND `senderRawTx` is absent, `signTransaction` calls `super.signTransaction(param)` — which is `EthWallet.signTransaction`. Do NOT duplicate the EVM signing logic in `KaiaWallet`.

2. **`from` address is REQUIRED for all Kaia-native types.** Unlike Ethereum, Kaia-native transactions include the sender `from` address in both the tx body and the signing payload. Omitting it causes `@kaiachain/js-ext-core` to fail. The `from` field must be the checksummed or lowercase 0x address.

3. **`humanReadable` MUST be `false`.** The field exists in `KaiaTxParams` but the Kaia protocol currently requires it to be `false` on mainnet. Any other value will be rejected by the node.

4. **`nonce` is a `number`, not a string.** In `KaiaTxParams`, `nonce` is typed as `number` (unlike `EthTxParams` where it is a `string` hex). The `populateTransaction` call from `@kaiachain/js-ext-core` expects a numeric nonce.

5. **Fee-payer signing is a completely separate flow.** When `data.senderRawTx` is set, the wallet calls `w.signTransactionAsFeePayer(senderRawTx)` and returns immediately. No other fields are read. NEVER set both `kaiaTxType` and `senderRawTx` expecting combined behavior.

6. **`calcTxHash` uses Kaia-specific RLP.** It calls `KlaytnTxFactory.fromRLP(param.data).txHashRLP()` and then applies keccak256. Do NOT reuse the Ethereum `TransactionFactory.fromSerializedData` path — Kaia RLP format differs (includes `from`, `txSignatures` array, etc.).

7. **Chain ID default is ETH mainnet (1), not Kaia.** In `convert2KaiaTxParam`, `chainId` defaults to `data.chainId || 1`. Callers MUST always pass the correct Kaia chain ID (8217 for mainnet, 1001 for Kairos testnet) or transactions will be signed for the wrong network.

8. **Ethereum-compatible tx types on Kaia use `0x78` wire prefix.** Raw tx submission for EIP-2930/1559 is `0x78 0x01/0x02 || RLP(...)`. This prefix is NOT part of the signature hash — the signing hash uses only the standard `0x01`/`0x02` prefix per Ethereum rules. Confusing wire format with signing format will produce invalid signatures.

9. **MPC and hardware paths are entirely unimplemented.** All MPC/hardware methods explicitly `return Promise.reject(...)`. Do not attempt to route Kaia MPC flows through `EthWallet`'s MPC methods — they operate on different tx serialization.

10. **Kaia supports native weighted multisig at protocol level.** For `AccountKeyWeightedMultiSig` accounts, `txSignatures` is an array of `[[v, r, s], ...]` tuples. Our SDK handles only the single-key case (one-element array). Multi-key signing is not implemented.

---

## 8. Test Conventions

All tests follow `describe('module') > test('scenario')` (two levels only).

Standard fixtures:
```typescript
const kaiaMainnetChainId = '8217';
const kairosTestnetChainId = '1001';
const validPrivateKey = '<32-byte hex>';
const validKaiaAddress = '0x<40 hex chars>';
```

Test coverage required:
1. Standard EVM types (0, 1, 2) via super path — confirm `signTransaction` delegates to `EthWallet`
2. Kaia-native `TxTypeValueTransfer` (kaiaTxType=0x08): confirm `from` in payload
3. Fee-payer signing: supply `senderRawTx`, confirm different signature output
4. `validAddress` normalizes to EIP-55 checksummed form
5. `calcTxHash` round-trips Kaia RLP correctly
6. Chain ID defaulting: warn if `chainId` is omitted (should not default to 1 for Kaia)

---

## 9. References

- Kaia documentation: https://docs.kaia.io/
- Kaia GitHub: https://github.com/kaiachain/kaia
- Kaia tx types: https://docs.kaia.io/build/transactions/
- Chain IDs: Mainnet 8217, Kairos 1001
- Source: `bu-packages/coin-kaia/src/KaiaWallet.ts`
- Inherits: `bu-packages/coin-ethereum/src/EthWallet.ts` (see ETH.md)
