# Public SDK refresh — 2026-12-23

Keep all package names and imports under `@okxweb3/`. Existing package publication metadata is preserved. Only public coin packages are included; signlayer, threshold and TEE packages are outside this repository's public package set.

## Release order

The aggregate refresh merge request targets `main`. The `main` branch was created directly from `master` at commit `82e44a54c381cab4189eb9c8112c098cd0b555b0`, retaining the identical code and full commit history. The four original Draft merge requests targeting `master` are retained as preparation records and must not be merged through that path.

After the aggregate refresh is merged into `main`, publish one dependency batch at a time in the order below. Verify each batch's published versions before publishing the next batch. Publishing is performed by the release owner.

| Batch | Packages | Target versions |
| --- | --- | --- |
| 1 | crypto-lib | 2.1.0 |
| 2 | coin-base | 2.1.2 |
| 3 | coin-aptos, coin-cardano, coin-cosmos, coin-eos, coin-kaspa, coin-nostrassets, coin-stacks, coin-stellar, coin-ton, coin-xrp | 2.4.16 |
| 3 | coin-bitcoin, coin-near, coin-solana, coin-starknet, coin-sui | 2.4.17 |
| 3 | coin-ethereum | 2.5.5 |
| 4 | coin-kaia, coin-tron, coin-zkspace, coin-zcash | 2.4.16 |

Batch 3 packages depend only on batches 1–2. Batch 4 additionally requires Ethereum 2.5.5; Zcash requires Bitcoin 2.4.17. Zcash is a new public package and needs publication permissions configured for its public name.

## Checks before publication

Use a clean checkout of the aggregate refresh branch (or `main` after merging) and `npm ci --ignore-scripts`. Build and test each package being published:

```sh
npm run build --workspace=@okxweb3/crypto-lib
npm test --workspace=@okxweb3/crypto-lib -- --runInBand
node scripts/verify-release.js crypto-lib --published-deps
npm pack --workspace=@okxweb3/crypto-lib --dry-run --json
```

Replace `crypto-lib` with each package in the current batch. The verification command checks public names, namespace references, the external publisher's `files` allowlist (`dist`, `lib`, `openclaw.plugin.json`), local dependency versions, and whether required public dependencies are available from the public npm registry. Patch files may remain in the repository for development but must not be listed in the public package's `files` field. If this check fails in a release job pinned to a CI tag, merge the manifest correction and start a new release from the updated `main`; retrying the old job still uses its original commit. Build prerequisites first when validating later batches locally. Check packed entry points and declarations before publication. Do not publish with ignored lifecycle scripts: the `--ignore-scripts` option above applies only to dependency installation.

After publication, verify each exact version with `npm view @okxweb3/<package>@<version> version dist.integrity --json --registry=https://registry.npmjs.org/`, run `node scripts/verify-published.js <package-directory> [...]` to install each published package in a fresh temporary project and check its exported entry point. Only advance when the published package and its dependencies can be installed successfully. Local workspace validation alone does not establish this.

## Compatibility and validation

Preparation is validated on Node.js 24.24.0 and npm 11.21.3. PQC functional tests run with `NODE_OPTIONS=--experimental-vm-modules`. Native PQC behavior depends on the runtime capabilities documented by the corresponding packages. Browser bundle and declaration checks do not replace testing in an actual target browser.

The updated Bitcoin package removes the previously exported `CatWallet` and CAT20 APIs, matching the current implementation. This is a consumer-visible API removal despite retaining the upstream version number (2.4.17); consumers using those APIs must migrate before taking batch 3. The removed Aptos script composer deep import is also absent from the current implementation.

Crypto-lib includes changes to signing input validation and digest width handling. Review [its migration notes](../../bu-packages/crypto-lib/ECDSA-MIGRATION.md) and [security API notes](../../bu-packages/crypto-lib/SECURITY-V2.md) before release. Consumer migration acceptance is separate from successful automated tests.

The public workspace adds an explicit test dependency on `@noble/curves@1.9.4` and uses normal package resolution in crypto regression tests, allowing npm to hoist dependencies. Production implementations otherwise retain their upstream behavior with public namespace substitutions.

| Validation | Result |
| --- | --- |
| All 22 package builds | Passed |
| Crypto-lib functional tests | 392 passed across the initial run and resolution-fix rerun |
| Coin-base functional tests | 527 passed, 1 skipped |
| Batch 3 functional tests | 3,540 passed, 1 skipped |
| Batch 4 functional tests | 384 passed |
| Coin-base browser declaration and bundle checks | Passed |
| Ethereum browser bundle check | Passed after workspace-path assertion adaptation |
| Production source parity after namespace substitution | 1,012 files match |
| Dependency graph | Matches the four release batches; no cycles |
| All 22 npm pack dry runs | Passed |
| All 22 tarballs installed together in a fresh project using public npm dependencies | Passed; every package entry point loads |
| Public npm target-version checks | No target versions already published; Zcash package does not yet exist |

Kaia is tested with its standard Jest command, without the experimental VM modules option used for PQC suites. The real-browser path in Ethereum's optional integration suite has not been executed; the bundle path has passed. The post-publication verifier was exercised against the already published crypto-lib 2.0.6 using the public npm registry; new target versions still require verification after the release owner publishes them.

Validation logs and pinned source revisions are retained with the local preparation records. No package has been published by this preparation workflow.

## Registry source policy — 2026-12-30

All lockfile tarball URLs use `https://registry.npmjs.org/`. Both verification scripts explicitly query and install through the public npm registry. The repository `.npmrc` uses the public `registry.npmmirror.com` mirror for workspace dependency installation; npm may resolve the canonical lockfile URLs through that configured mirror and its public CDN. Package versions, dependency relationships, and integrity values are preserved.

Validate installation with an empty npm cache and HTTP logging:

```sh
registry_check_cache=$(mktemp -d) || exit 1
npm ci --no-audit --no-fund --cache "$registry_check_cache" --loglevel=http
```

Inspect the installation log for tarball requests: all requests must use public npm infrastructure or the configured public mirror and its CDN, with no internal registry requests. Run the actual CI pipeline after merging to confirm the runner behaves the same way.
