# STARKNET.md — Starknet Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-starknet`.**
> Read this before writing any code, types, or tests for the Starknet package.

---

## 1. Cryptography

| Property | Value |
|----------|-------|
| Curve | STARK curve (custom; NOT secp256k1, NOT ed25519) |
| Field prime P | 2^251 + 17 * 2^192 + 1 |
| Curve equation | y^2 = x^3 + x + beta (mod P), alpha = 1 |
| Curve order N | 3618502788666131213697322783095070105526743751716087489154079457884512865583 |
| Algorithm | ECDSA over STARK curve |
| Private key format | `0x`-prefixed felt252 (< N after `modPrivateKey`); 25–33 bytes after hex decode; must not be a multiple of N (those reduce to 0) |
| Public key format | x-coordinate of `privKey * G` (single felt252, stored as `0x`-prefixed hex) |
| Signature format | Two felt252 values `(r, s)` where `r` and `w = s^-1` must each be in `[1, 2^251)` |
| Transaction hash (v3) | Poseidon hash over all transaction fields |
| Transaction hash (legacy) | Pedersen hash (v0/v1 only; no longer accepted since v0.15) |

**CRITICAL**: Do NOT use secp256k1 or ed25519 libraries for Starknet signing. The STARK curve has `alpha=1` (not `alpha=0`), a different field prime, and a different signing equation (`w = k/(h + r*priv) mod N` vs. standard ECDSA).

**CRITICAL**: The public key is the **x-coordinate only**. During on-chain verification, both possible y-coordinates are tested. Never assume a specific y value.

**`modPrivateKey(privateKey: string): string`** reduces the key mod curve order N. This MUST be called before any signing operation — keys from BIP-44 derivation may exceed field size.

---

## 2. BIP44 Derivation Path

```
m/44'/9004'/0'/0/{index}
```

- SLIP44 coin type: **9004**
- Note: unlike most ed25519 chains, the last component is **not hardened** (`/0/{index}`, not `/0'/{index}'`)
- `getDerivedPath({ index })` returns this path

**Two-stage derivation** (`getDerivedPrivateKey`):
1. BIP-39 mnemonic → master seed via `bip39.mnemonicToSeedV2`
2. Derive ETH key at `m/44'/60'/0'/0/0` using `bip32.fromSeedV2`
3. Use ETH private key bytes as a new BIP-32 seed
4. Derive child key at `param.hdPath` from that seed
5. Apply `ec.starkCurve.grindKey(hdKey)` to produce a valid Stark private key
6. Return `'0x' + privateKey`

The legacy method `getDerivedPrivateKeyOld` uses `bip32.fromSeed` / `bip39.mnemonicToSeed` (non-V2 versions). Prefer `getDerivedPrivateKey` for new code.

---

## 3. Amount Unit

- **fri**: 1 STRK = 10^18 fri (smallest indivisible unit; analogous to Ethereum's wei)
- All fee amounts are in fri in v3 transactions
- All token balances flow as unsigned 256-bit integers
- **u256 in calldata = two felt252 values**: `[amount_low (128 bits), amount_high (128 bits)]`. The `amount` string in `transferData` is a decimal string representing the full u256 — the SDK splits it internally. Never pass a single felt for a u256 amount.
- STRK contract on mainnet: `0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d`
- ETH contract on mainnet: `0x049d36570d4e46f48e99674bd3fcc84644ddd6b96f7c741b1562b82f9e004dc7`

---

## 4. Transaction Model

Starknet is a **ZK-rollup** (validity rollup) L2 on Ethereum using STARK proofs. All accounts are smart contracts (native account abstraction — no EOAs). Every transaction calls the account contract's `__validate__` + `__execute__` entry points.

### 4.1 Transaction Types

| Type | v3 SDK type string | Description |
|------|--------------------|-------------|
| INVOKE v3 | `'transfer'` | ERC-20 token transfer (STRK or ETH) |
| INVOKE v3 | `'contract_call'` | Single contract call |
| INVOKE v3 | `'multi_contract_call'` | Multicall (array of calls, atomic) |
| INVOKE v3 | `'upgrade_account'` | A0 → A1: self-call `upgrade` of the legacy proxy address A to the fixed OKX Cairo1 class |
| DEPLOY_ACCOUNT v3 | `'deploy_account'` | First transaction for a new account; deploys the contract |

DECLARE and L1_HANDLER are not implemented in this SDK.

### 4.2 Resource Bounds (v3 Fees)

v3 transactions replace `max_fee` with three independent resource dimensions, all denominated in fri:

```typescript
type StarknetResourceBounds = {
    l1_gas:      { max_amount: string; max_price_per_unit: string }; // hex strings
    l2_gas:      { max_amount: string; max_price_per_unit: string };
    l1_data_gas: { max_amount: string; max_price_per_unit: string };
};
```

The RPC returns consumed/price values; convert via `resourceBoundsFromRPC(rb)` before signing.

### 4.3 Account & Address

Starknet addresses are 251-bit Pedersen hash values derived from:
```
address = pedersen_chain([PREFIX, deployer=0, salt, class_hash, calldata_hash]) mod ADDR_BOUND
```
where `ADDR_BOUND = 2^251 - 256`.

`CalculateContractAddressFromHash(pubKey)` computes the OpenZeppelin account address for a given Stark public key (x-coordinate). The OZ account contract stores `Account_public_key` (single felt252) and validates ECDSA with `check_ecdsa_signature`.

`validateAndParseAddress(address)` normalizes to full `0x` + up to 63 hex char form and validates range. Addresses must start with `0x` and have length > 50 characters (per `validAddress` implementation).

### 4.4 Nonce

Sequential per-account, protocol-enforced by the sequencer. Must match the account's current on-chain nonce. Increments after every executed transaction (including reverted ones). No parallel nonce channels yet (SNIP-8 planned).

Since v0.14.0, mempool accepts nonces up to `current_nonce + 200` for INVOKE and DEPLOY_ACCOUNT; DECLARE requires exact next nonce.

---

## 5. StarknetSignData Shape (TypeScript)

```typescript
type StarknetTransactionType =
    | 'transfer'
    | 'deploy_account'
    | 'contract_call'
    | 'multi_contract_call'
    | 'upgrade_account';

type StarknetSignData = {
    type: StarknetTransactionType;
    // Sender's on-chain class hash (starknet_getClassHashAt), passed through unchanged.
    // The SDK maps it to the __execute__ calldata format (see quirk 13).
    // Invoke types: optional, only an absent property defaults to Cairo0.
    // upgrade_account: required, must be a Cairo0 class. Ignored by deploy_account.
    accountClassHash?: string;
    nonce: string;                        // hex or decimal string
    resourceBounds?: StarknetResourceBoundsRPC; // from RPC; converted internally
    chainId?: constants.StarknetChainId; // defaults to SN_MAIN

    // For type === 'transfer'
    transferData?: {
        contractAddress: string; // STRK or ETH contract address
        from: string;            // sender account address
        to: string;              // recipient address (validated by validAddress)
        amount: string;          // decimal string (full u256 value in base units)
    };

    // For type === 'deploy_account'
    deployAccountData?: DeployAccountContractPayload; // optional; SDK fills defaults

    // For type === 'contract_call'
    contractCallData?: {
        contractAddress: string; // target contract
        from: string;            // sender account
        functionName: string;    // raw function name string (SDK calls getSelectorFromName)
        callData: string[];      // felt252 array as hex strings
    };

    // For type === 'multi_contract_call'
    multiContractCallData?: {
        from: string;
        calls: ContractCall[];   // array of { contractAddress, entrypoint, calldata }
    };

    // For type === 'upgrade_account'; no other field is accepted
    upgradeAccountData?: {
        from: string;            // address A of the signing key
    };
};

type StarknetResourceBoundsRPC = {
    l1_gas_consumed:      string;
    l1_gas_price:         string;
    l1_data_gas_consumed: string;
    l1_data_gas_price:    string;
    l2_gas_consumed:      string;
    l2_gas_price:         string;
};
```

### Chain IDs

```typescript
// From constants.StarknetChainId:
SN_MAIN    = '0x534e5f4d41494e'      // ASCII 'SN_MAIN' as felt
SN_SEPOLIA = '0x534e5f5345504f4c4941' // ASCII 'SN_SEPOLIA' as felt
```

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getRandomPrivateKey` | ✅ | Loops until `privateKeyVerify && testSign` both pass |
| `getDerivedPath` | ✅ | `m/44'/9004'/0'/0/{index}` |
| `getDerivedPrivateKey` | ✅ | Two-stage: ETH key → Stark grindKey |
| `getDerivedPrivateKeyOld` | ✅ | Legacy (non-V2 bip32/bip39); kept for compatibility |
| `getNewAddress` | ✅ | `modPrivateKey` → `getStarkKey` → `CalculateContractAddressFromHash` |
| `validPrivateKey` | ✅ | Hex check + byte length 25–33 + non-zero |
| `validAddress` | ✅ | `validateAndParseAddress` + `0x` prefix + length > 50 |
| `signTransaction` | ✅ | Dispatches on `type`; always calls `modPrivateKey` first |
| `signMessage` | ✅ | Hex string → `signMessage(msg, pri)`; TypedData → `signMessageWithTypeData` |
| `signCommonMsg` | ✅ | Pedersen hash of wallet message; returns hex-encoded JSON |
| `verifyMessage` | ✅ | Delegates to `verifyMessage(sig, hash, publicKey)` |
| `getMPCRawTransaction` | ❌ | Not implemented |
| `getHardWareRawTransaction` | ❌ | Not implemented |
| `calcTxHash` | ❌ | Not implemented |
| `estimateFee` | ❌ | Not implemented |

### Key Exported Functions (from `./index`)

```typescript
modPrivateKey(privateKey: string): string
CalculateContractAddressFromHash(pubKey: string): string
computeHashOnElements(elements: string[]): string
CreateTransferTx(contractAddress, from, to, amount, nonce, resourceBounds, chainId, pri, cairoVersion = '0')
CreateSignedDeployAccountTx(resourceBounds, chainId, pri)
CreateContractCall(contractAddress, from, functionName, callData, nonce, resourceBounds, chainId, pri, cairoVersion = '0')
CreateMultiContractCall(from, calls, nonce, resourceBounds, chainId, pri, cairoVersion = '0')
CreateUpgradeAccountTx(nonce, resourceBounds, chainId, pri)   // sender = address A of pri, target fixed
resourceBoundsFromRPC(rb: StarknetResourceBoundsRPC): StarknetResourceBounds
estimateFeeToBounds(fee): StarknetResourceBounds   // fallback when no resourceBounds provided
validateAndParseAddress(address: string): string
verifyMessage(sig, hash, publicKey): boolean
signMessage(msg, pri): { signature, hash, publicKey }
signMessageWithTypeData(typedData, pri): { signature, hash, publicKey }
```

---

## 7. Known Quirks

1. **The STARK curve is NOT secp256k1.** It has `alpha=1`, a different field prime (2^251 + 17*2^192 + 1), and a different curve order. The signing equation uses `w = k/(h + r*priv) mod N` and requires `r, w ∈ [1, 2^251)` independently. Never use a secp256k1 library (e.g., `@noble/secp256k1`) for Starknet signing — use `ec.starkCurve` from `@okxweb3/coin-starknet`.

2. **`modPrivateKey` is mandatory before signing.** Keys derived via BIP-32 may exceed the curve order N. `modPrivateKey` reduces the key mod N, returning `'0x' + key.toString(16)`. Failing to call it produces invalid signatures that fail on-chain. `signTransaction` always calls it first.

3. **felt252 is the universal type — amounts are NOT bytes.** All calldata values are felt252 (251-bit integers mod STARK prime P). A u256 amount must be split into `[low_128, high_128]` as two separate felt252 values in calldata. The SDK's `CreateTransferTx` handles this split internally. Never pass a raw bigint or byte array as a single calldata element for a u256.

4. **`deploy_account` must use nonce `'0x0'`.** The first transaction for any account must be DEPLOY_ACCOUNT. The nonce must be exactly `0x0`. Sending any INVOKE before DEPLOY_ACCOUNT will fail — the account contract is not yet deployed and cannot execute `__validate__`. Funds can be pre-sent to the counterfactual address; `CreateSignedDeployAccountTx` computes the address and includes `constructor_calldata`.

5. **Resource bounds are hex strings.** `StarknetResourceBounds` fields (`max_amount`, `max_price_per_unit`) are `0x`-prefixed hex strings. `resourceBoundsFromRPC` converts the RPC decimal/hex consumption values to the required format. Packed into a felt for hashing: 8 zero bits | resource_name (56 bits) | max_amount (64 bits) | max_price_per_unit (128 bits).

6. **`functionName` in `contractCallData` is the raw string — the SDK hashes it.** `CreateContractCall` calls `getSelectorFromName(functionName)` to produce the selector (Keccak-256 of the function name, truncated to 250 bits, mod P). Never pre-hash the function name in the caller — pass the string directly (e.g., `'transfer'`, `'approve'`, `'claim'`).

7. **Poseidon hash for v3, Pedersen for legacy.** v3 INVOKE/DECLARE/DEPLOY_ACCOUNT transaction hashes use Poseidon. Legacy v1 uses Pedersen (`computeHashOnElements`). `signCommonMsg` uses Pedersen explicitly for the wallet message hash. NEVER mix hash functions: a Pedersen-hashed payload submitted as a v3 transaction will produce an invalid signature that fails `__validate__`.

8. **Since v0.14.0 (September 2025), fees are STRK-only.** v1/v2 transactions paid fees in ETH (wei). v3 transactions use STRK (fri). The SDK only implements v3. Pass `resourceBounds` denominated in fri. If `resourceBounds` is absent, `estimateFeeToBounds(ZERO)` produces zero-bound placeholders (useful for fee estimation calls, not for actual submission).

9. **`validAddress` checks `length > 50`, not strict felt range.** The implementation uses `param.address.startsWith('0x') && param.address.length > 50`. This means very short addresses (even valid felts) are rejected as invalid. Starknet mainnet addresses are typically 63–66 characters with the `0x` prefix.

10. **`signCommonMsg` uses Pedersen hash split over two 128-bit chunks.** The wallet message is magic-hashed, split at byte 16, and the two halves are converted to decimal strings for `computeHashOnElements`. The resulting hash (minus `0x` prefix) is signed directly with `ec.starkCurve.sign`. The return value is hex-encoded JSON containing `publicKey`, `publicKeyY`, `signedDataR`, `signedDataS`.

11. **`GetRandomPrivateKey` loops until `testSign` passes.** A randomly-generated key might produce a signature where `r` or `w` falls outside `[1, 2^251)`. The loop retries until a key passes a round-trip sign-verify test. This loop terminates quickly in practice but must not be called in a hot path.

12. **Multicall is atomic — all calls or none.** `CreateMultiContractCall` bundles multiple `ContractCall` objects into a single INVOKE v3. If any inner call reverts, the entire transaction reverts. Fee estimation must be done for the combined multicall, not per-call.

13. **One address, two execution versions (A0 / A1), chosen from the class hash.** Address derivation and `deploy_account` always use the legacy OKX proxy (`ProxyAccountClassHash` + `accountClassHash`), so the account starts as A0 (Cairo0). `upgrade_account` replaces its implementation in place with `Cairo1AccountClassHash` (`upgrade(class, [0])`, Cairo0 outer calldata because the account still runs Cairo0 while executing it); the address and key stay the same. The SDK is offline and cannot tell A0 from A1 by address, so callers pass the class hash returned by `starknet_getClassHashAt` as `accountClassHash`. It is compared by numeric value (`0x`/`0X`, case and leading zeros ignored):

    | Class hash | Constant | Calldata | `upgrade_account` |
    |---|---|---|---|
    | `0x3530cc47…314a9` | `ProxyAccountClassHash` (OKX proxy Cairo0) | Cairo0 | allowed |
    | `0x309c042d…899cc` | `accountClassHash` (OKX Cairo0 account) | Cairo0 | allowed |
    | `0x1c0bb51e…07fcb` | `Cairo1AccountClassHash` (OKX Cairo1 account) | Cairo1 | rejected (already upgraded) |

    For the supported proxy address A, both known Cairo0 class-hash inputs select Cairo0 calldata. This does not add support for directly deployed `OKXAccountClassHashCairo0` accounts: `from` must still be address A (quirk 14).

    Anything else — unknown or zero hash, malformed hex, non-string, `null`, `''`, explicit `undefined` — rejects with `InvalidAccountClassHashError`; there is no Cairo0 fallback except when the property is absent on an invoke. `getExecuteCalldata` also throws on unknown runtime versions.

14. **`from` must be address A of the signing key.** For every invoke type `signTransaction` compares `from` numerically with `CalculateContractAddressFromHash(getStarkKey(pri))` and rejects mismatches with `AddressKeyMismatchError`. Invalid upgrade requests (missing `accountClassHash`, a Cairo1 class, extra `upgradeAccountData` fields) reject with `InvalidUpgradeAccountError`. All three errors are `sign tx error: ...` strings exported from the package.

---

## 8. Test Conventions

All tests follow `describe('group') > test('scenario')` structure. Three top-level describe blocks: `'account'`, `'message'`, `'tx'`, `'utils'`.

Test file location: `bu-packages/coin-starknet/tests/v3.test.ts`

Standard fixtures:
```typescript
const privateKey = '0x5283459ec65271070e2c7f67917bc66774eb08dad406d54d766270267162ecf';
const wallet = new StarknetWallet();

// Transfer test key
const txPrivateKey = '0x0248555dbad1b89eb17dca845a0fedc2ac02d2102737e3724241349fc6e4d3a1';
// Expected address from txPrivateKey:
// '0x053002233beeab93e45fa620ab40e82b26a0700f514915b3a15e091a4004c392'
```

Test coverage required:
1. `getDerivedPath` — indexes 0, 5, 999 match expected pattern
2. `getDerivedPrivateKey` — same mnemonic + path → same key; different path → different key; invalid mnemonic rejects
3. `getNewAddress` — with/without `0x` prefix, upper/lowercase all produce same address; invalid key throws
4. `validPrivateKey` — accepts hex with/without `0x`; rejects non-hex, all-zero, too-short keys
5. `validAddress` — length > 50 + `0x` prefix required; short addresses rejected; non-hex rejected
6. `signTransaction 'transfer'` — ETH and STRK transfers produce deterministic `txId` and `signature` JSON
7. `signTransaction 'deploy_account'` — nonce `0x0`, expected `txId` and `signature`
8. `signTransaction 'contract_call'` — single call, verify `txId` and calldata encoding
9. `signTransaction 'multi_contract_call'` — two-call batch; verify `txId` and multicall calldata
10. `signTransaction` error paths — missing nonce, invalid type, missing `transferData`/`contractCallData`/`multiContractCallData`, invalid `to` address (BTC/ETH/TRON formats all rejected)
11. `signMessage` — hex string, TypedData (complex with merkle tree), simple TypedData; verify round-trip with `verifyMessage`
12. `signMessage` error paths — non-hex non-TypedData string returns `undefined`; invalid private key rejects
13. `signCommonMsg` — `walletId` and `text` message; verify deterministic hex-encoded JSON output
14. `verifyMessage` — correct sig → true; wrong sig → false; invalid params → rejects
15. `modPrivateKey` — key equal to N → `0x0`; key > N wraps correctly; key < N unchanged
16. `calculateContractAddressFromHash` — verify snapshot

Snapshot assertions use `toEqual` on exact `txId` and full `signature` JSON string — these must match byte-for-byte.

---

## 9. References

- Starknet architecture: https://docs.starknet.io/architecture/cryptography/
- Transaction reference: https://docs.starknet.io/learn/cheatsheets/transactions-reference/
- Fee mechanism: https://docs.starknet.io/architecture/fees/
- Account abstraction: https://docs.starknet.io/learn/protocol/accounts/
- STARK curve ECDSA: https://github.com/starkware-libs/cairo-lang/blob/master/src/starkware/crypto/signature/signature.py
- OpenZeppelin account: https://github.com/OpenZeppelin/cairo-contracts/blob/main/packages/account/src/account.cairo
- Address derivation: https://docs.starknet.io/architecture-and-concepts/smart-contracts/contract-address/
- JSON-RPC spec: https://github.com/starkware-libs/starknet-specs/blob/master/api/starknet_api_openrpc.json
- Chain info: https://docs.starknet.io/resources/chain-info/
