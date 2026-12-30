# @okxweb3/coin-starknet

STARK-curve account transaction and message signing.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-starknet` `2.4.15`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-base`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `StarknetWallet` through its exports. Start at [wallet implementation](src/StarknetWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | Hex keys are validated and reduced by modPrivateKey; addresses are contract addresses derived from public-key/account configuration, not Ethereum addresses. getNewAddress returns address/publicKey. |
| Derivation | `m/44'/9004'/0'/0/{index}`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | Transfer amount is a full u256 integer string split into calldata limbs. Current transaction helpers use resource bounds for v3; fee price amounts are in the relevant fee-token base units, not an old maxFee-only envelope. |
| Result | Transaction helpers return signed account transaction data; message signing returns an object. Some unsupported string message forms fall through without a useful result. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| Transfer | type transfer + transferData contractAddress/from/to/amount, nonce, chainId and resourceBounds |
| Account deployment | deploy_account branch; inspect the helper for its fixed deployment fields |
| Contract calls | contract_call / multi_contract_call; caller supplies call data/function context |
| Message | data.message is 0x hash text or supported typed-data object; output includes signature r/s/recovery, hash and publicKey |
| Verification | verifyMessage consumes its own data signature/hash/publicKey structure |

### Constraints

Current resourceBounds input differs from old README maxFee examples. A protocol feature or exported low-level account class does not imply every wallet type is implemented. Derivation uses a two-stage Ethereum-key-seeded grind path; inspect source before replacing it with a generic BIP32 derivation.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { StarknetWallet } = require('@okxweb3/coin-starknet');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new StarknetWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/StarknetWallet.ts) · [Public entry](src/index.ts) · [Tests](tests) · [Chain specification](STARKNET.md) · [Knowledge pages](../../context-kg/business/chains/starknet) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
