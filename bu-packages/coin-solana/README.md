# @okxweb3/coin-solana

Solana transaction construction, partial signing and gas-station helpers.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-solana` `2.4.16`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-base`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `SolWallet` through its exports. Start at [wallet implementation](src/SolWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | Wallet key is a Base58 encoded 64-byte Ed25519 keypair. Addresses decode to 32 bytes; getNewAddress returns address plus hex publicKey. |
| Derivation | `m/44'/501'/{index}'/0'`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | SOL transfers use integer lamports (10^9/SOL); SPL amounts use token base units. ComputeUnitPrice is micro-lamports per CU. Legacy amount fields are number-typed; new build-transfer accepts integer strings. |
| Result | Legacy branches and gas-station branches have different result shapes. multiSignerTx returns { tx, txHash, signature }; txHash is empty while incomplete. Batch helpers preserve order and report per-item errors. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| Legacy transfer paths | transfer / tokenTransfer / mplTransfer, payer/blockHash/from/to; SPL needs mint/ATA flag, Token-2022 decimal metadata |
| Build only | buildTransferTransaction(s): unsigned SOL/SPL/Token-2022, from/to/amount/recentBlockHash; no private key |
| Gas station | buildGaslessTransaction(s): serializedTx/fromAddress/relayerPubKey/gasPaymentMint/gasPaymentValue/recentBlockHash; external relayer signs and broadcasts |
| ATA funder | mutateTransferFunder(s) changes the create-ATA funder before gasless wrapping; exactly-one-ATA constraints apply |
| Partial signing | type multiSignerTx + unsignedTx; fills only the key's required signature slot; signTransactions batches per-item keys |
| Interop | extractMessage(s) strips transaction signatures into the bare message; not arbitrary off-chain signMessage |
| Message / hash | signMessage accepts a Base58 string or extra.encoding base64; calcTxHash accepts a full signed wire transaction, including its v1 layout path |
| Parsing | deserializeMessages and validSignedTransaction have their own input contracts |

### Constraints

Build-only/gasless helpers support legacy/v0 and require caller-supplied lookup-table content when needed. Blob encoding defaults to Base58 with optional Base64. Only top-level Ed25519 signer slots are filled; PDAs have no private key. v1 hash parsing does not imply v1 support in every builder. Preserve other signatures; changing a blockhash invalidates existing signatures. See the advanced workflow below.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Advanced gas-station workflow

[Public parameter/result types](src/types.ts) · [Wallet wrappers](src/SolWallet.ts) · [Gas-station implementation](src/gasStation.ts)

Build an unsigned transfer → optionally repoint the single create-ATA funder to the relayer → wrap the business transaction with gas-token payment → sign the user's required slot → let the relayer sign its slot and broadcast. `gasPaymentMint` is required; there is no native-SOL gas-payment fallback. Token-2022 payment needs decimals. `createRelayerAta` defaults true for idempotent creation; disable only when the account already exists and context is correct. Do not include the same gas-token payment twice: the wrapper checks for an existing payment to the relayer ATA.

An optional `fundUserLamports` is a safe-integer lamport prefund, not a token amount. Wrapped transaction size is checked at signing; lookup tables or fewer extra instructions may be needed. Changing a blockhash after another signer has signed is rejected when it would invalidate that signature. `txHash` becomes the first transaction signature only after all required slots are populated.

All batch wrappers preserve item order, echo optional label and return an error per failed item. `extractMessage` returns encoded bare message bytes; it does not produce an arbitrary-message signature. `getSerializedTransaction` is the historical path; prefer the build-transfer API for SOL/SPL and consult its remaining MPL path before using it. Low-level MPL transfers and arbitrary multi-signer transactions have different prerequisites. No relayer or lookup-table network calls are demonstrated here.

A build-only integration snippet (not a standalone transaction workflow) takes a caller-validated `TransferBuildParams`; no sensitive input or expected blob is hardcoded:

```typescript
import { SolWallet, TransferBuildParams } from '@okxweb3/coin-solana';

export async function buildUnsignedTransfer(params: TransferBuildParams): Promise<string> {
  const wallet = new SolWallet();
  return wallet.buildTransferTransaction(params);
}
```

Caller must supply valid from/to addresses, integer-string amount and fresh recentBlockHash. For token transfers, supply mint and the relevant decimal/ATA options. The returned string is unsigned and cannot prove acceptance.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { SolWallet } = require('@okxweb3/coin-solana');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new SolWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/SolWallet.ts) · [Public entry](src/index.ts) · [Tests](tests) · [Chain specification](SOL.md) · [Knowledge pages](../../context-kg/business/chains/solana) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
