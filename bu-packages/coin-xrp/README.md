# @okxweb3/coin-xrp

XRP Ledger account, transaction and application-message signing.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-xrp` `2.4.15`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-base`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `XrpWallet` through its exports. Start at [wallet implementation](src/XrpWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | Wallet private keys use 00-prefixed secp256k1 or ED-prefixed Ed25519 hex. Addresses are Ripple Base58Check; validator accepts classic r and mainnet X-addresses, rejects testnet T X-addresses. |
| Derivation | `m/44'/144'/0'/0/{index}`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | Native XRP Amount/Fee use integer drops (10^6/XRP); issued-currency Amount is an object with currency/issuer/value decimal string. Do not use native Amount: 1.23. |
| Result | Wallet signing returns xrpl sign result (tx_blob/hash), not just a hex string. Application-message signing returns a signature string. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| Transactions | XrpParam and convertTxParam in [common.ts](src/common.ts) use SDK type transfer / TrustSet with lower-case base.fee/sequence/lastLedgerSequence and data.amount/destination or data.limitAmount; xrpl Wallet.sign handles the converted transaction |
| Payment / TrustSet | Distinguish SDK selector from XRPL TransactionType; supply fee, sequence/ledger bounds and recipient/issuer context |
| Message | signMessage receives SignMessageRequest, signs transferMsgPayload; not arbitrary raw transaction signing |
| Address / hash | getNewAddress, validAddress and calcTxHash use their own contracts |

### Constraints

Caller supplies ledger context; this signing wrapper does not establish network submission. Ed25519 key format does not mean the default secp256k1 derivation path automatically produces Ed25519 keys. Exact conversion/default fields are in common.ts.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { XrpWallet } = require('@okxweb3/coin-xrp');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new XrpWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/XrpWallet.ts) · [Public entry](src/index.ts) · [Tests](tests) · [Chain specification](XRP.md) · [Knowledge pages](../../context-kg/business/chains/xrp) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
