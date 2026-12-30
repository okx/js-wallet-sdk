# @okxweb3/coin-aptos

Ed25519 account and Move transaction construction/signing.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-aptos` `2.4.15`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-base`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `AptosWallet` through its exports. Start at [wallet implementation](src/AptosWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | 32/64-byte hex keys, commonly 0x-prefixed; address and public key are hex. addressType short changes formatting, but validAddress accepts only its longer regex forms. |
| Derivation | `m/44'/637'/{index}'/0'/0'`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | APT amounts are integer octa strings (10^8 octa per APT). gasUnitPrice is octa per gas unit; maxGasAmount is a gas count. expirationTimestampSecs is a Unix-seconds string. |
| Result | Legacy transfer paths return BCS hex; some v2/fee-payer branches return authenticators or other intermediate objects. Inspect the selected branch rather than assuming all results are broadcast-ready. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| Transfer and legacy Coin operations | `AptosParam.type`: transfer, tokenTransfer, tokenTransferV2, tokenRegister, tokenMint, tokenBurn, migrateToFungibleStore; base sequenceNumber/chainId/gas/expiry plus type-specific data |
| NFT operations | offerNft, offerNftObject, claimNft and their supported simulation branches; see AptosOfferNFTParam / AptosClaimNFTParam |
| DApp / script | dapp + AptosCustomParam: object/ABI data, hex payload (2), script payload (3); caller supplies ABI or bytecode and function arguments |
| Fee payer / multi-agent | withFeePayer / secondarySignerAddresses, signAsFeePayer and signTx branches; assembly and participant roles must match the raw transaction |
| Simulation / FA | buildSimulateTx, simple_transaction and fungible_asset_transfer families; producing simulation bytes is not executing a simulation |
| Message / hash | signMessage, signMessageByPayload, calcTxHash, validSignedTransaction; use the selected method's payload, not a guessed transaction object |

### Constraints

Aptos clients are publicly exported. V2 fungible-asset/ABI-dependent construction can use client calls; do not assume every branch is offline. signTransaction rejects an empty privateKey; the former empty-key signing snippets were not valid complete examples. The SDK supports more than one payload family, but that does not imply all protocol transaction/authenticator types are implemented.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { AptosWallet } = require('@okxweb3/coin-aptos');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new AptosWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/AptosWallet.ts) · [Public entry](src/index.ts) · [Tests](tests) · [Chain specification](APT.md) · [Knowledge pages](../../context-kg/business/chains/aptos) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
