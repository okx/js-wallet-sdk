# @okxweb3/coin-eos

EOS/WAX key, action serialization and signing utilities.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-eos` `2.4.15`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-base`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `EosWallet` through its exports. Start at [wallet implementation](src/EosWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | K1 private keys use legacy WIF-like or supported typed encoding. Public keys are EOS legacy strings. getNewAddress returns an empty address and a publicKey: account names are not derived from private keys. |
| Derivation | `m/44'/194'/0'/0/{index}; WaxWallet uses 14001`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | Wallet amount formatting takes integer base-unit quantities and precision/symbol: EOS defaults to 4 decimals, WAX to 8. Helpers convert through Number, so avoid unsafe magnitudes. |
| Result | Transfer/create-account helpers produce packed transaction data; serialized signing returns signatures and serializedTransaction. Inspect the helper result before transport. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| EOS / WAX | EosWallet and WaxWallet; WaxWallet overrides coin type and amount defaults |
| Transfer | SDK type 0 / ordinary branch; from/to account names, amount, optional symbol/precision/contract, memo and common block context |
| Create account | SDK type 1; creator/newAccount/pubKey, RAM and delegation data plus common context |
| Serialized signing | SDK type 2; chainId, serializedTransaction and requiredKeys; returns signatures plus serializedTransaction |
| Hash | calcTxHash accepts packed transaction object or its JSON string |

### Constraints

Caller supplies account names, permissions, chainId, reference block ID/number/timestamp and expiry. Key creation does not create an account on-chain. Low-level R1/WA types do not establish that EosWallet implements every signing algorithm.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { EosWallet } = require('@okxweb3/coin-eos');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new EosWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/EosWallet.ts) · [Public entry](src/index.ts) · [Tests](tests) · [Chain specification](EOS.md) · [Knowledge pages](../../context-kg/business/chains/eos) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
