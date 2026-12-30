# @okxweb3/coin-ton

TON wallet messages, Jetton transfers, proofs and Venom helpers.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current source manifest: `@okxweb3/coin-ton` `2.4.15`; JavaScript entry `./dist/index.js` and declarations `./dist/index.d.ts`. Direct workspace dependencies: `@okxweb3/coin-base`. `@okxweb3/crypto-lib`, where declared, is an external dependency, not a local source package.

The public entry exposes `TonWallet` through its exports. Start at [wallet implementation](src/TonWallet.ts) for the selected method, then follow its types and helper imports. Other public low-level exports have separate contracts; a protocol feature or dependency does not automatically become a wallet capability.

## API and conventions

| Topic | Current contract |
| --- | --- |
| Keys / addresses | 32-byte seed hex; TON addresses support raw/friendly formats through parser. Wallet getNewAddress returns address/publicKey; validAddress returns the parser result. |
| Derivation | `m/44'/607'/{index}' (BIP39 path)`; use `getDerivedPath({ index })`, then `getDerivedPrivateKey({ mnemonic, hdPath })` in an appropriate secret-handling context |
| Units / context | TON amounts, attached message amounts and notification fees use nanotons (10^9/TON). Jetton amounts use metadata decimals. Query IDs are uint64 strings; expiry conventions vary by method. |
| Result | Transaction paths produce their BOC/message structures; signMultiTransaction returns an object with transaction. Hash helpers operate on BOC data, not generic UTF-8. |

### Capabilities and caller inputs

| Task | Entry / context |
| --- | --- |
| Native / Jetton | signTransaction requires explicit type transfer / jettonTransfer, to, seqno and type-specific data |
| Mnemonics | getDerivedPrivateKey with hdPath uses BIP39 derivation; empty hdPath uses the TON mnemonic algorithm; validateMnemonicOfTon is separate |
| Build / simulation material | getTransactionBodyForSimulate and getWalletInformation produce message/init code/data for caller analysis |
| Proof | signTonProof binds wallet address, domain, payload and timestamp; returned signature is not a verified authentication session |
| Multiple messages | signMultiTransaction has messages, seqno, validity, network and wallet-version context |
| NFT / Venom | inspect api exports and VenomWallet overrides; do not assume TonWallet selectors cover all protocol operations |

### Constraints

Omitting type in signTransaction can fall through without a result; former default-transfer snippets were misleading. Caller supplies seqno, destination initialization/Jetton account, expiry and network. TON-native mnemonic is not interchangeable with BIP39. Workchain is not a mainnet/testnet selector.

Wallet methods use shared parameter envelopes but chain-specific `data`. Read the method before invoking message, MPC or hardware paths: inherited `BaseWallet` placeholders can reject `NotImplementedError`. Validation objects contain `isValid` and are not bare booleans; inspect the exact method result. Rejections may be string constants or errors. Broadcast and chain acceptance must be confirmed separately from producing signing material.

## Detailed transaction context

[TON/Jetton/proof types](src/api/types.ts) · [Message builders](src/api/transaction.ts) · [NFT payload builders](src/api/nfts.ts)

Jetton transfers additionally need `fromJettonAccount`, the recipient, token amount/decimal and seqno. `messageAttachedTons` and `invokeNotificationFee` are nanotons, `queryId` is uint64, and optional responseAddr/customPayload/sendMode must match the selected wallet contract. `expireAt` is seconds in the single-transfer builders. Multi-message `TransactionPayload.valid_until` is a separate convention; inspect signMultiTransaction normalization rather than copying a timestamp between methods.

`getWalletInformation` accepts workChain and walletVersion plus key/public-key context and returns wallet address/init code/data; this does not query chain initialization. `signTonProof` consumes walletAddress and proof timestamp/domain/payload plus its domain-separation fields. NFT helpers build a transfer payload, then the caller selects an appropriate transaction-message assembly/signing flow; building a payload is not executing an NFT transfer. VenomWallet has its own address/signing overrides and globalId context. No proof, wallet-state request or transaction was executed here.

## Minimal use

This Node.js consuming-project example checks a caller-supplied address only. Set `WALLET_ADDRESS` to an address in this package's supported format/network. The intended manifest package/version must already be resolvable; installation availability and browser compatibility are not verified here. It does not create keys, sign or broadcast.

```javascript
const { TonWallet } = require('@okxweb3/coin-ton');

async function main() {
  const address = process.env.WALLET_ADDRESS;
  if (!address) throw new Error('WALLET_ADDRESS is required');
  const wallet = new TonWallet();
  const result = await wallet.validAddress({ address });
  console.log('Address valid:', result.isValid);
}
main().catch(() => { console.error('Address validation failed'); process.exitCode = 1; });
```

For a signing integration, caller-supplied keys, current chain context and type-specific fields in the table above are required. The validation example is not a complete transaction workflow. Do not hardcode secrets or log private-key validation results. Use integer-safe amounts and distinguish binary bytes, encoded strings and message payloads.

## Source and validation navigation

[Wallet and parameter types](src/TonWallet.ts) · [Public entry](src/index.ts) · [Tests](tests) · [Chain specification](TON.md) · [Knowledge pages](../../context-kg/business/chains/ton) · [Development context](../../CLAUDE.md)

Use the specification for protocol context, then verify the selected API in source and existing tests. Static reading of tests proves that cases exist, not that they pass. From this package directory, existing `npm run build` runs its TypeScript build and `npm test` runs Jest. Installed dependencies and built workspace dependency outputs are prerequisites. Commands and examples were statically inspected only: no installation, build, test or example execution was performed in this documentation round.

## License and unresolved context

See [manifest](package.json) and [repository LICENSE](../../LICENSE); retain any package-specific license files and dependency notices. Historical README license labels are not resolved by this rewrite. Other documents may retain old package names, APIs or protocol-level claims; source wins when they conflict, and non-README corrections are separate work.
