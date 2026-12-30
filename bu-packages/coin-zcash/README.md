# @okxweb3/coin-zcash

Zcash transparent transaction signing for v4/v5.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-zcash` `2.4.15`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-base`, `@okxweb3/coin-bitcoin`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `ZcashWallet` through its exports. Start at [wallet implementation](src/ZecWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | Network-matched WIF; transparent Base58Check addresses. getNewAddress returns `{ address, publicKey }` from [skToAddr](src/zcash/addr.ts); publicKey is compressed secp256k1 hex. |
| Derivation | `m/44'/133'/0'/0/{index}`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | Input/output amounts use integer zatoshi (10^8/ZEC). feeRate/dust and height/consensusBranchId affect construction and are not interchangeable with Bitcoin parameters. |
| Result | signTransaction returns serialized Zcash transaction hex. Fee estimation is computed from input data, not a live fee quote. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| Mainnet / testnet | ZcashWallet / ZcashTestnetWallet select network constants |
| Transparent v4/v5 | ZcashSignTxData includes address, inputs, outputs, version, optional height/branch ID/dust/feeRate |
| Multiple inputs | Each input needs previous output context and amounts; witness/signature scope follows the Zcash builder |
| Fee / hash | estimateFee and calcTxHash use the Zcash implementation |
| Common message | signCommonMsg converts WIF material for the shared platform message; not a shielded signing API |

### Constraints

Shielded Sapling/Orchard transactions and ZIP32 keys are outside this transparent wallet path. Consensus branch ID and transaction version must match the intended network upgrade. Base-class method presence does not guarantee Bitcoin-equivalent MPC/hardware support.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { ZcashWallet } = require('@okxweb3/coin-zcash');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new ZcashWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/ZecWallet.ts) · [Public entry](src/index.ts) · [Tests](tests) · [Chain specification](ZCASH.md) · [Knowledge pages](../../context-kg/business/chains/zcash) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
