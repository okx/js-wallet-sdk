# @okxweb3/coin-kaspa

Kaspa UTXO signing and Schnorr message signing.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-kaspa` `2.4.15`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-base`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `KaspaWallet` through its exports. Start at [wallet implementation](src/KaspaWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | 32-byte hex private keys; Kaspa-prefixed addresses and x-only public-key hex. getNewAddress returns address/publicKey. |
| Derivation | `m/44'/111111'/0'/0/{index}`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | Amounts and fee are sompi integer values (10^8 sompi/KAS). TxData.fee and output amounts are strings; some input fields also accept numbers, which must be safe integers. |
| Result | Transfer returns JSON text from getMessage() containing transaction; it is not a generic EVM hex string. calcTxHash returns transaction-ID hex. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| Transfer | TxData inputs/outputs/address(change)/fee; caller provides UTXO IDs, indexes, amounts and addresses |
| Signing result / hash | signTransaction → transaction request data; calcTxHash consumes an object containing transaction (or its JSON string) |
| Message | signMessage({ privateKey, data: { message } }) signs UTF-8 text with the personal-message domain and returns hex |

### Constraints

Kaspa protocol and low-level library algorithms are broader than KaspaWallet. Do not assume base verifyMessage/MPC/hardware defaults work. getNewAddress delegates errors from address helpers, while signing wraps failures.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { KaspaWallet } = require('@okxweb3/coin-kaspa');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new KaspaWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/KaspaWallet.ts) · [Public entry](src/index.ts) · [Tests](tests) · [Chain specification](KASPA.md) · [Knowledge pages](../../context-kg/business/chains/kaspa) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
