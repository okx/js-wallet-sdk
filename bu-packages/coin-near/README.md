# @okxweb3/coin-near

NEAR action construction, transaction encoding and NEP message signing.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-near` `2.4.16`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-base`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `NearWallet` through its exports. Start at [wallet implementation](src/NearWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | Wallet accepts ed25519: Base58 key material and supported raw hex forms. Derivation returns ed25519: Base58(seed + public key). getNewAddress returns an implicit hex account ID and ed25519: public-key string, not a newly created named account. |
| Derivation | `m/44'/397'/{index}'`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | NEAR amount/deposit/allowance fields use yoctoNEAR integer strings (10^24/NEAR); gas fields are gas-unit counts, not yoctoNEAR. Token amounts use token base units. |
| Result | Wallet signTransaction returns base64 encoded signed bytes, or an array for DAppTxs. Low-level signTransaction has a separate overload/tuple contract. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| Native / tokens | NearTypes.TransferNear and TransferToken; token path uses transferGas/minTransferTokenValue and optional depositGas/depositValue/shouldDeposit |
| Key management | AddKey / DelKey with publicKey and access-key permissions |
| DApp single / batch | DAppTx / DAppTxs with methodName, args, gas and deposit; batch increments nonce per transaction |
| Low-level actions | createTransaction, transfer, createAccount, addKey and fullAccessKey via public transaction exports |
| NEP message | signMessage data includes message, recipient, 32-byte nonce and optional callbackUrl; returns base64 |

### Constraints

Caller supplies from account ID, nonce, recent blockHash, receiver and action context. An implicit address does not create or fund a named account. Use the ed25519: key form for the NEP message path; inspect its key parser instead of assuming all accepted address-generation forms work there.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { NearWallet } = require('@okxweb3/coin-near');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new NearWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/NearWallet.ts) · [Public entry](src/index.ts) · [Tests](tests) · [Chain specification](NEAR.md) · [Knowledge pages](../../context-kg/business/chains/near) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
