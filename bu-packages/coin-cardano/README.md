# @okxweb3/coin-cardano

Cardano Shelley account utilities, UTXO construction and CIP-8 signing.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-cardano` `2.4.15`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-base`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `AdaWallet` through its exports. Start at [wallet implementation](src/AdaWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | The account implementation consumes hex key material and derives payment plus stake keys. Its length validator accepts 32/64/96/128 bytes, but pubKeyFromPrivateKey reads payment bytes 0..32 and stake bytes 64..96: acceptance alone does not guarantee a useful paired key. Prefer material from getDerivedPrivateKey. Addresses are mainnet addr Bech32 in this implementation. |
| Derivation | `m/1852'/1815'/{index}'/0/0`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | Transfer amounts and fees use lovelace integer strings (10^6 lovelace/ADA); native-token quantities are separate integer units. TTL is a slot, not a Unix timestamp. |
| Result | Transfer returns a base64 signed transaction; rawTx returns CBOR witness-set hex. CIP-8 returns an object with signature and key. These are not interchangeable. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| Account / derivation | getDerivedPrivateKey uses cardano-sdk crypto ready() and returns concatenated payment/stake raw-key hex |
| Transfer / MultiAsset | signTransaction takes TxData directly in param.data: address, changeAddress, inputs, amount, ttl and optional multiAsset; no extra data wrapper |
| Existing CBOR | type rawTx + tx signs a pre-built transaction |
| Fee / min output | AdaWallet.minAda(address, multiAsset), AdaWallet.minFee({ data }); minFee returns MinFeeData, not a single scalar |
| UTXO / balance | getFilteredUtxos, getBalance, getNetworkId, getTxFee wrappers |
| CIP-8 | signMessage takes data.address and hex data.message; result contains COSE signature and key |

### Constraints

The current public entry has no Loader export: do not use the historical setCardanoUrl/setMessageUrl snippets. account.ts uses @cardano-sdk/core and @cardano-sdk/crypto; no browser-only guarantee is made. validAddress only checks addr HRP and nonempty bytes, not all address semantics or testnet. Signing still requires the appropriate key layout and caller-provided UTXO context.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { AdaWallet } = require('@okxweb3/coin-cardano');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new AdaWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/AdaWallet.ts) · [Public entry](src/index.ts) · [Tests](test/cardano.test.ts) · [Chain specification](CARDANO.md) · [Knowledge pages](../../context-kg/business/chains/cardano) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
