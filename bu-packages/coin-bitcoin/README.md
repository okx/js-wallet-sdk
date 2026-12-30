# @okxweb3/coin-bitcoin

Bitcoin UTXO construction/signing, PSBT and inscription helpers.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-bitcoin` `2.4.16`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-base`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `BtcWallet` through its exports. Start at [wallet implementation](src/wallet/BtcWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | Use network-matched WIF for wallet calls. Legacy/nested SegWit addresses use Base58Check; native SegWit uses Bech32 and Taproot uses Bech32m. getNewAddress returns address, publicKey and compressedPublicKey; Taproot publicKey is x-only. |
| Derivation | `m/44'/0'/0'/0/{index} (legacy); segwitType selects 49/84/86`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | UTXO input/output amounts are integer satoshis (10^8 sat/BTC); feePerB is sat/vB. Number-typed fields require safe integers. Do not copy BTC/kB RPC fee values directly. |
| Result | Ordinary keyed UTXO signing returns transaction hex. PSBT decode/build, inscription commit/reveal and MPC branches return different objects or intermediate material. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| Standard wallets | BtcWallet, TBtcWallet, LtcWallet, DogeWallet, BchWallet, BsvWallet and UsdtWallet via wallet/index.ts; select the chain/network before deriving or signing |
| Addresses / paths | Legacy, segwit_nested, segwit_native, segwit_taproot; getDerivedPath takes segwitType, not addressType. SEGWIT_NESTED maps to 84; SEGWIT_NESTED_49 explicitly maps to 49 |
| UTXO signing / fee / validation | signTransaction, estimateFee, calcTxHash, validSignedTransaction; caller provides previous output amounts, scripts/addresses, change address and fee rate |
| PSBT | BtcXrcTypes PSBT, PSBT_DECODE, MPC and key/script-path branches; psbtSign.ts holds specialized contracts |
| Inscriptions | INSCRIBE and SRC20 branches build commit/reveal material with caller-provided previous outputs, content, fees and reveal destinations |
| Runes / Atomicals | RUNE / RUNEMAIN / ARC20 route to RuneWallet / RuneMainWallet / AtomicalWallet; PSBT_RUNEMAIN is a distinct build branch |
| Doginals | DogeWallet's own inscription branch; do not reuse Bitcoin selector or fees blindly |
| Message / external signing | signMessage, verifyMessage and MPC/hardware methods have format-specific contracts; inspect the selected wallet |

### Constraints

The SDK BtcXrcTypes enum is dispatch metadata, not Bitcoin consensus transaction version. The ordinary path defaults type to 0. Unknown address types can produce an empty address; validate configuration and result. Protocol token balances, indexer state, UTXO freshness and broadcast remain caller concerns. Advanced helpers are not proof that every BRC20/Runes/Atomicals operation is covered.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Advanced navigation

[Wallet exports](src/wallet/index.ts) · [BtcXrcTypes](src/common.ts) · [UTXO / request types](src/type.ts) · [PSBT implementation](src/psbtSign.ts) · [Inscription implementation](src/inscribe.ts) · [Runes guide](doc/rune.md) · [Atomicals guide](doc/atomical.md)

These detailed protocol guides are existing non-README context and may retain historical examples. A commit/reveal builder needs `commitTxPrevOutputList`, inscription/rune content, reveal destinations, change address and explicit fee context; previous output keys must come from protected caller inputs. Use the type-specific request declarations and tests before assembling a payload. Doginals live in [DogeWallet](src/wallet/DogeWallet.ts), SRC20 in [src20.ts](src/src20.ts), Runes in [RuneMainWallet](src/wallet/RuneMainWallet.ts). Do not copy unrelated network WIFs or infer token operations from the protocol name.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { BtcWallet } = require('@okxweb3/coin-bitcoin');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new BtcWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/wallet/BtcWallet.ts) · [Public entry](src/index.ts) · [Tests](tests) · [Chain specification](BTC.md) · [Knowledge pages](../../context-kg/business/chains/bitcoin) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
