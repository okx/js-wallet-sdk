# @okxweb3/coin-cosmos

Cosmos account/message signing with per-chain prefixes and registries.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-cosmos` `2.4.15`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-base`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `AtomWallet` through its exports. Start at [wallet implementation](src/CosmosWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | 32-byte secp256k1 hex keys; addresses use each subclass Bech32 prefix. getNewAddress returns address/publicKey. Ethermint subclasses use their own address/signing rules. |
| Derivation | `m/44'/{getSlip44CoinType()}'/0'/0/{index}`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | amount/feeAmount are number-typed denomination quantities; keep them safe integers. ATOM uses uatom (10^6 uatom/ATOM). gasLimit is a count. IBC timeout timestamps use nanoseconds. |
| Result | Transfer paths serialize TxRaw for transport; message signing changes result shape with withTx. calcTxHash hashes decoded transaction bytes and returns uppercase hex. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| Concrete wallets | AtomWallet, OsmoWallet, EvmosWallet, AxelarWallet, CronosWallet, IrisWallet, JunoWallet, KavaWallet, KujiraWallet, SecretWallet, StargazeWallet, TerraWallet, SeiWallet, DydxWallet, InjectiveWallet, InitiaWallet, CelestiaWallet, CommonCosmosWallet |
| Shared boundary | CosmosWallet is abstract: prefix, coin type, pubkey URL and amino/extra type configuration come from subclasses |
| Transfer / IBC | type transfer / ibcTransfer, chainId, sequence, accountNumber, feeDemon, feeAmount, gasLimit, memo and nested data |
| Amount fields | data.demon is the actual field spelling; IBC adds sourcePort/sourceChannel and timeout context |
| Message signing | amino / signDoc, data string and optional withTx; encoding and signing mode must match the implementation |
| External signing / hash | MPC raw/assembly methods, calcTxHash and validSignedTransaction |

### Constraints

Do not instantiate abstract CosmosWallet or equate amino/SignDoc support with all Cosmos SDK signing modes. Injective has separate signing overrides. Always match hrp, registry and converter choices; accountNumber and sequence are distinct caller-supplied values. validAddress takes a single object and returns isValid/address.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { AtomWallet } = require('@okxweb3/coin-cosmos');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new AtomWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/CosmosWallet.ts) · [Public entry](src/index.ts) · [Tests](tests) · [Chain specification](COSMOS.md) · [Knowledge pages](../../context-kg/business/chains/cosmos) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
