# ZKSPACE.md — ZKSpace Chain Specification

> **This file is the authoritative context for AI-assisted development on `@okxweb3/coin-zkspace`.**
> Read this before writing any code, types, or tests for the ZKSpace package.

---

## 1. Cryptography

ZKSpace uses a **dual-signature architecture**. Two distinct key pairs exist per account:

### 1.1 L1 Key (Ethereum / secp256k1)

| Property | Value |
|----------|-------|
| Curve | secp256k1 |
| Algorithm | ECDSA |
| Hash | Keccak-256 (with EIP-191 prefix for personal_sign) |
| Private key | 32-byte hex (standard Ethereum private key) |
| Signature format | 65 bytes: r(32) + s(32) + v(1), v = 27 + recovery_id |
| Usage | L1 operations, ChangePubKey authorization, Withdraw confirmation |

### 1.2 L2 Key (Baby Jubjub / MuSig-Rescue)

| Property | Value |
|----------|-------|
| Curve | Baby Jubjub (twisted Edwards over BN254 scalar field) |
| Algorithm | MuSig-Rescue Schnorr |
| Hash | Rescue hash (BabyRescueHasher, Bn256RescueParams) |
| Private key | 1 field element (Fs), 254 bits; derived from L1 key |
| Public key | Compressed point on Baby Jubjub, 32 bytes |
| Signature size | 64 bytes (r: 32 bytes, s: 32 bytes) |
| Packed format | 96 bytes total: pubkey(32) + r(32) + s(32) |
| Usage | All L2 transactions (Transfer, Withdraw, ChangePubKey, etc.) |

### 1.3 L2 Key Derivation

The L2 private key is derived deterministically from the Ethereum private key:

```
1. message = "Access zkSync account.\n\nOnly sign this message for a trusted client!"
   (for non-mainnet: append "\nChain ID: {chainId}")
2. ethSignature = personal_sign(message, ethPrivateKey)  // 65-byte ECDSA sig
3. seed = raw bytes of ethSignature
4. L2PrivKey = privateKeyFromSeed(seed):
     loop:
       candidate = SHA-256(seed)
       if candidate is valid BabyJubjub scalar → return candidate
       else seed = candidate
```

**CRITICAL**: The same Ethereum private key produces **different L2 keys on different networks** because the derivation message differs for non-mainnet. Mainnet L2 key ≠ testnet L2 key.

### 1.4 Address Format

ZKSpace uses **standard Ethereum 20-byte addresses** (`0x` + 40 hex chars). L1 and L2 addresses are identical. Do NOT create a new address format — inherit the Ethereum address directly.

In addition to the L1 address, each L2 account has a `PubKeyHash` (20-byte hash of the L2 public key). The `PubKeyHash` must be registered via `ChangePubKey` before the account can send L2 transactions.

---

## 2. BIP44 Derivation Path

```
m/44'/60'/0'/0/{index}
```

- SLIP44 coin type: **60** (inherits Ethereum — ZKSpace uses Ethereum addresses)
- ZKSpace is not an EVM chain and has no independent chain ID in ChainList

The `ZkspaceWallet` class **inherits from `EthWallet`** and does not override `getDerivedPath`.

---

## 3. Amount Unit

- **wei** for ETH (1 ETH = 10^18 wei), same as Ethereum
- **ZKS token**: 18 decimals (ERC-20 on L1; Token ID varies on L2)
- L2 amounts are **packed floating-point**: 5-bit exponent + 35-bit mantissa for amounts (PackedTxAmount), 5-bit exponent + 11-bit mantissa for fees (PackedFee)
- Packed representation is **lossy**: not all uint128 values are representable. MUST round to the nearest packable value before signing — mismatches cause circuit rejection

---

## 4. Transaction Model

ZKSpace is a **ZK-rollup L2 on Ethereum** forked from zkSync v1 (Matter Labs). It is NOT an EVM-compatible chain — arbitrary smart contracts are not supported. Only pre-defined operation types are available.

### 4.1 L1 vs L2 Operations

| Category | Examples | Signing |
|----------|----------|---------|
| L1 Priority Ops | Deposit, FullExit | Ethereum ECDSA (submitted as L1 tx) |
| L2 Rollup Ops | Transfer, Withdraw, ChangePubKey | L2 MuSig-Rescue (BabyJubjub) |
| AMM Ops (ZKSpace-specific) | CreatePair, AddLiquidity, RemoveLiquidity, AMM Swap | L2 MuSig-Rescue |

### 4.2 L2 Nonce

ZKSpace maintains a **sequential L2 nonce per account** (uint32, starts at 0). This is entirely separate from the Ethereum L1 nonce. Transactions must be submitted in strict sequential order — there is no gap tolerance.

### 4.3 L2 Transaction Signing Flow

```
1. Serialize transaction to bytes using get_bytes()
   Pattern: [0xFF - TX_TYPE] + [version] + [accountId 4B] + [from 20B] +
            [to 20B] + [tokenId 4B] + [packedAmount] + [packedFee] +
            [nonce 4B] + [timeRange 16B optional]
2. Rescue hash: rescue_hash_tx_msg(bytes) → 256-bit hash
   (max input size: 92 bytes for standard ops)
3. sign_musig(hash, l2PrivKey) → 64-byte signature
4. Pack as 96 bytes: pubkey(32) + r(32) + s(32)
```

### 4.4 ChangePubKey (mandatory first L2 operation)

An account cannot send any L2 transaction until `ChangePubKey` has been processed. ChangePubKey binds the `PubKeyHash` (hash of the L2 public key) to the Ethereum address. Authorization methods:
- **ECDSA**: Ethereum key signs `new_pk_hash(20B) + nonce(4B) + account_id(4B) + batch_hash(32B)`
- **EIP-712**: Domain `{name: "ZkSync", version: "1.0", chainId: <EIP-155 id>}` + struct hash
- **Onchain**: Direct L1 contract registration via `authFacts[owner][nonce]`

### 4.5 Token System

| Token ID | Token | Notes |
|----------|-------|-------|
| 0 | ETH | Native; always Token ID 0 |
| 1-127 | ERC-20 tokens | WBTC, USDT, USDC, ZKS, etc. |
| 128-2047 | LP tokens | AMM pair tokens |

Token ID encoding: 2 bytes (u16) in original protocol; 4 bytes (u32) in later versions. Signing payload must use the correct width for the deployed contract version.

### 4.6 Fee Model

- Operator-set fees (NOT gas-market fees like EIP-1559)
- Query fee before signing: `get_tx_fee(txType, address, feeTokenId)` → `{gasFee, zkpFee, totalFee}`
- Fee can be paid in ETH, ZKS, WBTC, or USDT
- Fee must be expressible in PackedFee format; round UP if necessary

---

## 5. SignTxParams.data Shape

The SDK currently implements only `transfer` and `changePubkey` operations:

```typescript
export type ZkspaceTransactionType = 'transfer' | 'changePubkey';

export type ZkspaceSignParam = {
    type: ZkspaceTransactionType;

    // Account identification
    accountId: number;    // L2 account ID (assigned by rollup, not the Ethereum address)
    nonce: number;        // L2 nonce (uint32; NOT Ethereum nonce)
    from: string;         // Ethereum 0x address (L2 sender)
    chainId: number;      // Used in L2 key derivation (mainnet vs non-mainnet)

    // Transfer target
    to: string;           // Ethereum 0x address (L2 recipient)

    // Token being transferred
    tokenId: number;      // L2 token ID (0 = ETH)
    tokenSymbol: string;  // Human-readable symbol (e.g. 'ETH', 'ZKS')
    decimals: number;     // Token decimals

    // Fee payment token
    feeTokenId: number;
    feeTokenSymbol: string;
    feeDecimals: number;

    // Amounts
    amounts: string;      // Transfer amount (will be packed to PackedTxAmount)
    fee: string;          // Fee amount (will be packed to PackedFee)
};
```

For `changePubkey`, only `from`, `nonce`, and `accountId` are required (plus `privateKey` for L2 key derivation).

---

## 6. Implemented Methods

| Method | Status | Notes |
|--------|--------|-------|
| `getDerivedPath` | ✅ | Inherited from `EthWallet` — `m/44'/60'/0'/0/{index}` |
| `getNewAddress` | ✅ | Inherited from `EthWallet` — standard Ethereum address |
| `validPrivateKey` | ✅ | Inherited from `EthWallet` |
| `validAddress` | ✅ | Inherited from `EthWallet` — standard 0x Ethereum format |
| `signTransaction (transfer)` | ✅ | L2 MuSig-Rescue over BabyJubjub |
| `signTransaction (changePubkey)` | ✅ | Derives L2 key, registers PubKeyHash |
| `signMessage` | ✅ | Inherited from `EthWallet` — L1 ECDSA |
| `verifyMessage` | ✅ | Inherited from `EthWallet` |
| `calcTxHash` | ✅ | Inherited from `EthWallet` |
| Withdraw | ❌ | Not implemented in SDK |
| ForcedExit | ❌ | Not implemented in SDK |
| MintNFT / WithdrawNFT | ❌ | Not implemented in SDK |
| AMM operations | ❌ | Not implemented in SDK |
| getMPCRawTransaction | ✅ | Inherited from `EthWallet` (L1 path only) |
| getMPCTransaction | ✅ | Inherited from `EthWallet` (L1 path only) |

---

## 7. Known Quirks

1. **ChangePubKey MUST be the first L2 transaction.** An account with no registered `PubKeyHash` cannot initiate any L2 `transfer` or other L2 operation. The `changePubkey` flow derives the L2 key from the Ethereum private key and registers the resulting `PubKeyHash`. Always execute `changePubkey` before `transfer` for new accounts.

2. **L2 nonce is completely separate from L1 nonce.** The `nonce` field in `ZkspaceSignParam` is the L2 account nonce (starts at 0, strict sequential). Passing the Ethereum nonce here will produce an invalid transaction that the operator rejects. Query the L2 nonce from the ZKSpace operator API.

3. **`accountId` is a rollup-assigned integer, NOT the address.** The L2 account ID is assigned by the ZKSpace sequencer when the account is first created (typically via a Deposit). It is distinct from the Ethereum address. You MUST query the operator to obtain the account ID — it cannot be derived locally.

4. **Amount packing is lossy — amounts must be rounded before signing.** PackedTxAmount (5-bit exponent + 35-bit mantissa) cannot represent every uint128 value. If the exact amount is not packable, the circuit rejects the transaction. MUST use the ZKSpace pack/unpack functions to round to the nearest packable value before building the signing payload.

5. **L2 key derivation is chain-ID-sensitive.** The derivation message adds `"\nChain ID: {chainId}"` for non-mainnet deployments. The same Ethereum key produces a different L2 key on mainnet vs testnet. Always pass the correct `chainId` in `ZkspaceSignParam` — a mismatch silently produces valid-looking but wrong signatures.

6. **`ZkspaceWallet extends EthWallet`.** Standard Ethereum methods (`getNewAddress`, `validAddress`, `signMessage`, `verifyMessage`, inherited MPC methods) operate on the L1 Ethereum key only. They are completely unaware of the L2 BabyJubjub key system. Do NOT use inherited Ethereum signing for L2 transactions.

7. **Fee must be expressible as PackedFee.** PackedFee uses 5-bit exponent + 11-bit mantissa (~3 decimal digits of precision). Always round UP to the nearest packable fee to avoid underpayment. The fee is deducted from the sender's L2 balance in the chosen fee token — it is independent of the transfer token.

8. **Rescue hash message size limit is 92 bytes.** `rescue_hash_tx_msg` accepts at most 92 bytes of input for standard L2 transactions. The SDK's serialization (per `get_bytes()`) must fit within this limit. Swap order pairs use the separate `rescue_hash_orders` function (178-byte input) — do not mix these two hash functions.

9. **Project is effectively inactive (rebranded to ZKBase).** The official ZKSpace documentation (docs.zks.app) and website (zks.org) are unreachable. The project rebranded to ZKBase in December 2023. Whether the L2 protocol changed during rebrand is unverified. Treat all protocol-level behavior as based on the original zkSync v1 architecture as forked by l2labs. Do NOT assume up-to-date official documentation exists.

10. **No independent chain ID at the L2 level.** ZKSpace does not have an EVM chain ID (it is not EVM-compatible). ChainList does not list a chain ID for ZKSpace. The Ethereum L1 chain ID (1 for mainnet) is used only for EIP-712 ChangePubKey domain separation. L2 transaction replay protection is via per-account nonce + different L2 keys per network.

---

## 8. Test Conventions

All tests follow `describe('module') > test('scenario')` (two levels only).

Standard fixtures:
```typescript
const validEthPrivateKey = '<32-byte hex>';   // Ethereum key; L2 key is derived from it
const validL2Address     = '0x<40 hex>';       // Standard Ethereum address format
const l2AccountId        = 42;                 // Rollup-assigned; query from operator
const l2Nonce            = 0;                  // L2 nonce, NOT Ethereum nonce
const chainId            = 1;                  // Ethereum mainnet chain ID
```

Test coverage required:
1. `changePubkey`: derive L2 key from private key, register PubKeyHash, check result format
2. `transfer`: build signed L2 transfer, verify signature format (96-byte packed pubkey+r+s)
3. Amount packing: verify round-trip pack/unpack, verify non-packable amount rounds up
4. L2 key derivation: same Ethereum key + different chainId → different L2 key
5. Address validation: inherited EthWallet behavior (0x format accepted)
6. `changePubkey` before `transfer` ordering: attempting transfer without registered PubKeyHash should fail

---

## 9. References

- ZKSpace GitHub: https://github.com/l2labs (primary), https://github.com/ZKSwap (legacy)
- zkSync v1 (upstream): https://github.com/matter-labs/zksync
- ZKSpace whitepaper: https://github.com/l2labs/zkspace-whitepaper
- L2BEAT entry: https://l2beat.com/scaling/projects/zkspace
- ZkSync.sol L1 contract: 0x5CDAF83E077DBaC2692b5864CA18b61d67AE3f19 (Ethereum mainnet)
- Source: `bu-packages/coin-zkspace/src/ZkspaceWallet.ts`
- Inherits: `bu-packages/coin-ethereum/src/EthWallet.ts` (see ETH.md)
