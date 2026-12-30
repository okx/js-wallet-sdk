# @okxweb3/coin-sui

Sui transaction-block construction and intent-based signing.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-sui` `2.4.15`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-base`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `SuiWallet` through its exports. Start at [wallet implementation](src/SuiWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | Wallet key is 32-byte hex or suiprivkey Bech32 (Ed25519 scheme). The old Base64 private-key wallet example is obsolete. getNewAddress returns 0x address and Base64 publicKey. |
| Derivation | `m/44'/784'/{index}'/0'/0'`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | Native SUI quantities/gas budget use integer MIST (10^9/SUI). PayV2 token amounts use token base units; gas price and object versions have distinct meanings. |
| Result | Transaction signing returns `{ transactionBlockBytes, hash, signature }`, with Base64 transaction bytes and a serialized signature string. Message signing returns a serialized signature string. Inspect RawSigner and SignerWithProvider implementation. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| Raw bytes | type raw + data Base64 transaction-block bytes; signs TransactionData, not a JSON string |
| SUI payment | type paySUI with inputCoins { objectId, version, digest }, recipient, amount, gasBudget/gasPrice and optional epoch |
| PayV2 | type payV2 and PayV2Transaction via buildPayV2Transaction; inspect its explicit coin/gas context |
| Message | signMessage requires Uint8Array (not string or transaction bytes); uses personal-message intent |
| Lower-level | Public keypair/signers/builder exports have separate contracts; the currently named SignerWithProvider has no provider or transport implementation |

### Constraints

Caller supplies current object IDs, versions and digests, gas payment and budget. The current SignerWithProvider implements intent wrapping and signing, not network transport; its name must not be used as evidence of online behavior. Knowledge/spec claims about address hash or result types require source confirmation.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { SuiWallet } = require('@okxweb3/coin-sui');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new SuiWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/SuiWallet.ts) · [Public entry](src/index.ts) · [RawSigner](src/signers/raw-signer.ts) · [SignerWithProvider](src/signers/signer-with-provider.ts) · [Tests](tests) · [Chain specification](SUI.md) · [Knowledge pages](../../context-kg/business/chains/sui) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
