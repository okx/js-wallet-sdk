# @okxweb3/coin-stacks

Stacks wallet signing and exported Clarity, network and stacking utilities.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-stacks` `2.4.15`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-base`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `StxWallet` through its exports. Start at [wallet implementation](src/Stxwallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | secp256k1 hex keys; derived keys append the 01 compression suffix. Addresses use c32check (SP/ST forms). getNewAddress accepts version Testnet for the testnet address path. |
| Derivation | `m/44'/5757'/0'/0/{index}`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | STX amount and fee use integer microSTX (10^6/STX); token units follow contract precision. Number-typed transaction envelopes require safe integers. |
| Result | Transaction helpers return their signTransactionResult structure; message methods return signature/publicKey. Signing does not imply network acceptance. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| Transfer / token | type transfer / tokenTransfer with nested data containing nonce, fee, recipient and amount; token calls also need contract/function context |
| Contract / deployment | contractCall / deployContract routes use their explicit argument types |
| Stacking | allowContractCaller, delegateStx, revokeDelegateStx dispatch branches |
| Message | signMessage and signStructuredData variants; return signature/publicKey object, Clarity values required for structured data |
| Other exports | transactions, stacking, network and c32check modules are public; inspect their contracts separately |

### Constraints

Network and stacking exports include network-capable helpers; do not describe the whole package as offline. Nonce/fee and any chain state must be supplied or obtained through an explicitly selected helper. The malformed former signTransaction(, params) example has been removed.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { StxWallet } = require('@okxweb3/coin-stacks');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new StxWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/Stxwallet.ts) · [Public entry](src/index.ts) · [Tests](tests) · [Chain specification](STACKS.md) · [Knowledge pages](../../context-kg/business/chains/stacks) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
