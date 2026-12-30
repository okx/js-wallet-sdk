# @okxweb3/coin-stellar

Stellar/PI account and payment/trustline transaction signing.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-stellar` `2.4.15`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-base`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `StellarWallet` through its exports. Start at [wallet implementation](src/StellarWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | StrKey S... secret seed; G... public address and supported M... muxed addresses. getNewAddress returns address and raw publicKey hex. PIWallet has a distinct path and defaults. |
| Derivation | `m/44'/148'/{index}'; PIWallet uses 314159`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | Wallet amount/asset.amount are raw integer strings scaled by decimals; XLM uses 7 decimals (stroops). fee is stroops per operation. Do not pass human decimal XLM as raw amount. |
| Result | signTransaction returns base64 XDR. With no private key it produces an unsigned envelope. The current wrapper creates Account(source, sequence) itself. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| Wallet payment | type transfer, source(address string), sequence(string), fee, decimals, toAddress and amount or asset |
| Trustline | type changeTrust + asset { assetName, issuer, amount }, decimals and source/sequence/fee |
| Preconditions | timebounds/ledgerbounds, min sequence conditions, extraSigners; memo is string converted by wallet to Memo.text |
| Low-level operations | lib exports Operation and TransactionBuilder separately; wallet does not apply arbitrary operations[] |
| Message | StellarWallet.signMessage explicitly rejects NotImplementedError; signCommonMsg is a different platform contract |

### Constraints

The old operations/create-account snippets did not match this wrapper. createAccount/operations fields in types do not establish handling branches: wallet currently accepts transfer/changeTrust only. Choose networkPassphrase explicitly and obtain sequence/funding/reserve state separately.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { StellarWallet } = require('@okxweb3/coin-stellar');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new StellarWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/StellarWallet.ts) · [Public entry](src/index.ts) · [Tests](tests) · [Chain specification](STELLAR.md) · [Knowledge pages](../../context-kg/business/chains/stellar) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
