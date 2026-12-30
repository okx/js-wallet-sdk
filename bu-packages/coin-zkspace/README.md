# @okxweb3/coin-zkspace

Legacy ZKSpace/ZKSync L2 signing alongside inherited Ethereum account utilities.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-zkspace` `2.4.15`; JavaScript entry `./dist/index.js`. Direct workspace dependencies: `@okxweb3/coin-ethereum`, `@okxweb3/coin-base`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `ZkspaceWallet` through its exports. Start at [wallet implementation](src/ZkspaceWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | L1 secp256k1 hex key and Ethereum-style address; L2 keys/signatures use separate derivation and packing. Both ZkspaceWallet and ZksyncWallet extend EthWallet. |
| Derivation | `m/44'/60'/0'/0/{index} (inherited)`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | Amounts/fees are integer strings in token base units with supplied decimals. Packed L2 amounts/fees may be unrepresentable; do not assume arbitrary integers can be signed exactly. |
| Result | L2 signing returns protocol-specific objects. ZksyncWallet may resolve code 401/402 with nearest packable values instead of rejecting; check result before treating it as success. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| ZKSpace | transfer / changePubkey, accountId, nonce, from/to, chain/token and fee metadata; amounts and fee fields |
| Legacy ZKSync | ZksyncWallet transfer / changePubkey uses amounts and fees (plural); not the ZKSpace fee field |
| Packing | ZksyncWallet checks close fee/amount helpers before signing |
| Account utilities | Ethereum derivation/address validation inherited; L2 signTransaction overrides Ethereum wire signing |

### Constraints

This package is not a general zkSync Era SDK. L2 account IDs, token metadata and nonce come from the caller. Inherited Ethereum helpers do not establish L2 MPC or hardware compatibility. The manifest lacks a types field; consult emitted declarations/source when integrating.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { ZkspaceWallet } = require('@okxweb3/coin-zkspace');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new ZkspaceWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/ZkspaceWallet.ts) · [Public entry](src/index.ts) · [Tests](tests) · [Chain specification](ZKSPACE.md) · [Knowledge pages](../../context-kg/business/chains/zkspace) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
