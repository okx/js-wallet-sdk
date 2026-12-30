# @okxweb3/coin-tron

TRON protobuf transaction and message signing.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-tron` `2.4.15`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-ethereum`, `@okxweb3/coin-base`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `TrxWallet` through its exports. Start at [wallet implementation](src/TrxWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | 32-byte secp256k1 hex key; Base58Check T... addresses. getNewAddress returns address/publicKey hex; do not pass that whole object into validAddress. |
| Derivation | `m/44'/195'/0'/0/{index}`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | TRX amounts are integer sun (10^6/TRX); TRC-10/20 use asset precision. Timestamp and expiration fields are milliseconds; block reference bytes/hash are hex slices. |
| Result | Returns serialized/protobuf transaction result according to the helper. Use the public types and selected helper when broadcasting or verifying. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| Transfer | type transfer + nested TransferTransactionParams (fromAddress/toAddress, reference block, expiry/timeStamp, amount) |
| Assets / tokens | type assetTransfer / tokenTransfer have distinct parameter shapes and contract context |
| Message / recover | signMessage, verifyMessage, ecRecover use TRON mode and encoding contracts; hex message differs from plain text |
| External signing / validation | MPC assembly methods and validSignedTransaction; inspect their raw/signature/publicKey contract |
| Hash | calcTxHash is TRON transaction serialization hashing, not Ethereum Keccak hashing |

### Constraints

Caller provides block reference and timestamp context; signing does not fetch a fresh block. Direct dependencies include coin-ethereum for shared helpers, but TRON is not an Ethereum wire-transaction format. Private-key validation results may echo secrets; do not log them.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { TrxWallet } = require('@okxweb3/coin-tron');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new TrxWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/TrxWallet.ts) · [Public entry](src/index.ts) · [Tests](tests) · [Chain specification](TRON.md) · [Knowledge pages](../../context-kg/business/chains/tron) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
