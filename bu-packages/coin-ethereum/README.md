# @okxweb3/coin-ethereum

Ethereum transaction construction, encoding and signing through `EthWallet`, plus lower-level SDK and message helpers. This wallet signing path returns signing material; broadcast and fresh account/fee context belong to the caller.

## Position and public entry

[Root map](../../README.md) · [Manifest](package.json) · [Public exports](src/index.ts)

Current manifest: `@okxweb3/coin-ethereum` `2.5.5`, `dist/index.js` / `dist/index.d.ts`. Direct workspace dependency: `@okxweb3/coin-base`; external `@okxweb3/crypto-lib` supplies crypto primitives. The entry exports `api`, `message`, `lib/sdk` and `EthWallet`.

## API and conventions

| Topic | Current wallet contract |
| --- | --- |
| Key / address | 32-byte secp256k1 hex key; use `0x` prefix. `getNewAddress({ privateKey })` returns `{ address, publicKey }`; address is `0x` hex; `validAddress` separately returns a checksummed address |
| Derivation | `getDerivedPath({ index })` → `m/44'/60'/0'/0/{index}`; inherited derivation takes `hdPath`, not `chainPath` |
| Native amount / gas price | Integer wei strings (1 ETH = 10^18 wei); gas limit is a count, not wei |
| Token amount | Raw integer token units determined by token decimals; `contractAddress` switches to ERC-20 transfer encoding |
| Numeric normalization | `convert2TxParam` converts decimal/hex strings via BigNumber to hex; nonce and chainId are caller supplied |
| Signing | `signTransaction({ privateKey, data })`; one object argument, no preceding currency argument |
| Result | With a key, serialized transaction hex; empty-key lower-level flows can return `{ raw, hash, serializeRaw }` material |
| Failure | Validation/signing rejects; `validAddress` returns an object with `isValid`, not a bare boolean |

### SDK selectors and advanced capabilities

SDK `data.type` is **not a direct list of all Ethereum protocol wire types**. Current wallet dispatch is `0` (legacy), `1` (EIP-2930), `2` (EIP-1559) and `4` (EIP-7702). Although the wallet groups 0/1 in one branch and upper-level comments describe both as legacy, it passes type unchanged to TransactionFactory, which builds EIP-2930 for 1. The wrapper does not forward caller-supplied `accessList`, so bottom-level access-list support must not be presented as wallet support for arbitrary lists. See [signing implementation](src/EthWallet.ts) and [lower-level API](src/api.ts) and [transaction factory](src/lib/sdk/ethereumjs-tx/transactionFactory.ts) before choosing a selector.

| Task | Entry and required context |
| --- | --- |
| Native / ERC-20 / arbitrary calldata | `signTransaction`, `EthTxParams`, `convert2TxParam`; recipient/contract, nonce, chainId, gas and integer amounts |
| EIP-2930 | `type: 1` reaches the access-list transaction factory, but the wallet does not pass a custom accessList; see the factory and its defaults |
| EIP-1559 | `type: 2`, `maxFeePerGas`, `maxPriorityFeePerGas`, gasLimit; fee values are wei per gas |
| EIP-7702 | `type: 4`, authorizationList; `signAuthorizationListItem` / `signAuthorizationListItemForRPC` distinguish RLP-empty zero from RPC `0x0` |
| Message signing | `MessageTypes` in [message.ts](src/message.ts): ETH_SIGN, PERSONAL_SIGN, typed data V1/V3/V4; supply that mode's message representation |
| Verify / recover | `verifyMessage` and `ecRecover`; this wallet's `ecRecover` returns an **address**, despite the base comment about a public key |
| MPC | `getMPCRawTransaction` / `getMPCTransaction`, `getMPCRawMessage` / `getMPCSignedMessage`; external signer supplies sigs and publicKey |
| Hardware assembly | `getHardWareRawTransaction` / `getHardWareSignedTransaction`; caller supplies raw and r/s/v; base message-hash method remains a separate contract |
| Encryption | `getEncryptionPublicKey`, `encrypt(publicKey, data, version)`, `decrypt(encryptedData, privateKey)`; encryption public key is base64, plaintext is UTF-8 |
| Hash / validation | `calcTxHash({ data: serializedHex })`, `validSignedTransaction({ tx, data })`; the latter returns serialized JSON, not a boolean |

## Minimal use

A Node.js consuming-project example. Set `ETHEREUM_PRIVATE_KEY` to a 32-byte `0x` hex key using your environment's secret handling. The intended package must already resolve. This derives an address only; it does not sign or broadcast a transaction.

```javascript
const { EthWallet } = require('@okxweb3/coin-ethereum');

async function main() {
  const privateKey = process.env.ETHEREUM_PRIVATE_KEY;
  if (!privateKey || !/^0x[0-9a-fA-F]{64}$/.test(privateKey)) {
    throw new Error('ETHEREUM_PRIVATE_KEY must be 32-byte 0x hex');
  }
  const wallet = new EthWallet();
  const result = await wallet.getNewAddress({ privateKey });
  const validation = await wallet.validAddress({ address: result.address });
  console.log('Address valid:', validation.isValid);
}
main().catch(() => { console.error('Address derivation failed'); process.exitCode = 1; });
```

For transaction signing, prepare `data` with the fields in the table above. Use integer strings; do not insert ETH floats or reuse stale nonce/gas/chain values. Token `useValue` behavior differs by branch: types 0/1 preserve value only when requested; types 2/4 reset it to zero for token transfers.

## Source and validation navigation

[Wallet and types](src/EthWallet.ts) · [API](src/api.ts) · [Message modes](src/message.ts) · [Tests](tests) · [ETH specification](ETH.md) · [Knowledge pages](../../context-kg/business/chains/ethereum) · [Development context](../../CLAUDE.md)

Read the specification for protocol context, then verify the selected branch in source; historical comments and specs can differ. From this package directory, existing `npm run build` builds TypeScript and `npm test` runs Jest. Installed dependencies and built coin-base output are prerequisites. PQC-specific checks and runtime requirements are listed below.

## Independent PQC message APIs

The package root and `EthWallet` expose five asynchronous ML-DSA-65 methods.
Use the existing mnemonic generation/recovery flow, derive an XKO private-key
string from the mnemonic and an explicit PQC path, validate it to obtain the
public key, then sign and verify. Private keys and signatures use ordinary
`string` types following the existing wallet conventions. BaseWallet and
existing ECDSA methods are unchanged.

| Entry | Parameters | Result |
| --- | --- | --- |
| `getDerivedPQCPath` | `{ index: number }`, required uint31 | `Promise<string>` |
| `derivePQCPrivateKey` | `{ mnemonic: string, hdPath: string, passphrase?: string }` | `Promise<string>`: seed-form XKO |
| `validPQCPrivateKey` | `{ privateKey: string }` | `Promise<PQCPrivateKeyValidation>` |
| `signPQCMessage` | `{ privateKey: string, data: { message, context? } }` | `Promise<string>` |
| `verifyPQCMessage` | `{ signature, data: { publicKey, message, context? } }` | `Promise<boolean>` |

Validation checks both the XKO envelope and native key material. Its result is
`{ isValid: true, privateKey: string, publicKey: string }` or
`{ isValid: false, privateKey: string }`. Check `isValid` before reading
`publicKey`. Invalid XKO envelopes return false; malformed call parameters and
backend/import/export failures reject, including ambiguous native DataError
rejections for internally damaged expanded keys or unsupported formats. This replaces separate envelope checks
and public-key import calls. Native non-extractable handles remain internal.

```typescript
import { EthWallet } from '@okxweb3/coin-ethereum';

async function signBytes(mnemonic: string) {
    const wallet = new EthWallet();
    const hdPath = await wallet.getDerivedPQCPath({ index: 0 });
    const privateKey = await wallet.derivePQCPrivateKey({ mnemonic, hdPath });
    const key = await wallet.validPQCPrivateKey({ privateKey });
    if (!key.isValid) throw new Error('Invalid PQC private key');
    const data = { message: '0x0001ff', context: '0x64656d6f2f7631' };
    const signature = await wallet.signPQCMessage({ privateKey, data });
    return wallet.verifyPQCMessage({
        signature, data: { ...data, publicKey: key.publicKey },
    });
}
```

The path must be `m/44'/60'/35699'/0'/index'`, with every level hardened and a
canonical uint31 leaf. ECDSA paths, extra levels, leading zeros and old
subRoot/masterSeed/index derivation inputs reject. The SDK-local derivation
policy and existing ML-DSA-65 key identities are unchanged. BIP39 passphrase
is optional and must match during recovery.

Random-key generation, duplicate keypair derivation, public subroots, separate
import/isPrivateKey and export/conversion entries have been removed. Derivation
already returns portable seed XKO; no export step is required. Existing
expanded XKO remains accepted for validation and signing, but expanded keys
are no longer produced by the public API. Noble is now a development-only
dependency used to construct historical compatibility fixtures.

The algorithm is fixed to ML-DSA-65; explicit algorithm fields reject. All
byte strings require a lowercase `0x` prefix and an even number of hex digits.
Empty messages are allowed. Context defaults to empty and is limited to 255
bytes. Signing uses pure ML-DSA over the supplied bytes without EIP-191
prefixes, extra hashes, EIP-712 encoding or chain IDs. Verification requires
`data.publicKey` and rejects top-level address recovery inputs. Public
keys/signatures are 1952/3309 bytes. Invalid encodings reject; normally invalid
signatures and valid encodings with wrong sizes return false. Backend errors
propagate. Signatures are randomized.

XKO is plaintext private-key encoding, not encryption or ownership proof.
Never log input objects or validation results containing privateKey. The
runtime is Node 24.8+ or a browser with the required native ML-DSA capabilities;
package loading and legacy features remain lazy. Both XKO forms delegate to
coin-base.mldsa.importPrivateKey. Ethereum no longer imports Node WebCrypto or
KeyObject directly. Browser builds must select the published base browser mapping.
Seed/raw-seed and expanded/PKCS#8 support must be verified separately; no minimum
browser version is established by this fix. The base dependency now requires the stable published
`@okxweb3/coin-base@^2.1.2`. Current source changes do not
establish that an existing published artifact contains this contract.

From the repository root:

```sh
npm run build:main --workspace @okxweb3/coin-ethereum
npm test --workspace @okxweb3/coin-ethereum -- --runInBand --silent pqc
npm test --workspace @okxweb3/coin-ethereum -- --runInBand --silent
npm run test:browser:bundle --workspace @okxweb3/coin-ethereum
# Requires a browser with native ML-DSA and permitted automation:
npm run test:browser --workspace @okxweb3/coin-ethereum
git diff --check
```

See the [integration guide, types and migration table](../../docs/coins/ethereum-pqc.md)
and [PQC tests](tests/pqc.test.ts). Browser bundle checks use crypto-browserify
without webcrypto/createPrivateKey/KeyObject. All PQC cases and fixtures live in
pqc.test.ts. Its optional browser case is skipped in normal Jest runs and enabled
by the browser commands above; no separate browser scripts or VM runner remain.
Bundle success is not actual-browser evidence. Local Chrome 159 automation was blocked by
administrator policy, so real browser, Extension and SES compatibility remain
unverified; see the integration guide for the reproducible test runner.

## License

See [manifest](package.json) and [repository LICENSE](../../LICENSE); this guide does not change license declarations.
