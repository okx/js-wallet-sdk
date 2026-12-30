# @okxweb3/coin-kaia

Kaia native/fee-delegated transaction signing with inherited Ethereum paths.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-kaia` `2.4.15`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-base`, `@okxweb3/coin-ethereum`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `KaiaWallet` through its exports. Start at [wallet implementation](src/KaiaWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | 32-byte 0x hex secp256k1 keys and 20-byte Ethereum-style addresses; getNewAddress returns address/publicKey. Key-derived addresses cover legacy key-address mappings, not arbitrary updated account-key policies. |
| Derivation | `m/44'/60'/0'/0/{index} (inherited)`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | Value and gas prices use integer kei strings (10^18 kei/KAIA). gasLimit is a count. Native nonce is retained from input rather than Ethereum normalization. |
| Result | Signing returns serialized native or Ethereum-path hex; failures reject. Do not interpret a produced transaction as broadcast. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| Public wallet | KaiaWallet; this package does not re-export EthWallet as its wallet class |
| Native / fee delegated | kaiaTxType selects native transactions; gasPrice and gasLimit required by convert2KaiaTxParam |
| Fee payer | senderRawTx invokes signTransactionAsFeePayer |
| Ethereum-compatible path | Without senderRawTx/kaiaTxType, delegates to EthWallet.signTransaction |
| Hash / address | calcTxHash uses KlaytnTxFactory; validAddress returns object |
| Inherited message/encryption | Ethereum message and encryption behavior via inheritance; consult Ethereum guide |

### Constraints

MPC raw/assembly, MPC messages, hardware raw/assembly and validSignedTransaction are explicitly overridden to reject. The former copied hardware examples were incorrect. Low-level native population in [v6/signer.ts](src/v6/signer.ts) rejects missing nonce, gasLimit, gasPrice or chainId in the input it receives. The KaiaWallet wrapper requires gas fields, retains nonce and defaults omitted chainId to 1 in convert2KaiaTxParam; therefore omission of wrapper chainId does not necessarily reject. Callers must explicitly supply the correct chainId. KaiaWallet constructs the signer without a provider and does not fetch missing context. The low-level non-native ethers fallback is a separate branch, not a replacement for native prerequisites. kaiaTxType is distinct from inherited data.type.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { KaiaWallet } = require('@okxweb3/coin-kaia');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new KaiaWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/KaiaWallet.ts) · [Public entry](src/index.ts) · [Tests](tests) · [Chain specification](KAIA.md) · [Knowledge pages](../../context-kg/business/chains/kaia) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
