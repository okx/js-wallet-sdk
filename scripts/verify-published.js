// Run after the release owner publishes a batch. Never publishes packages.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const root = path.resolve(__dirname, '..');
const names = process.argv.slice(2);
const registry = 'https://registry.npmjs.org/';
if (!names.length || names.some(name => !/^(crypto-lib|coin-[a-z0-9-]+)$/.test(name))) {
  console.error('Usage: node scripts/verify-published.js <package-directory> [...]');
  process.exit(1);
}
for (const name of names) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'bu-packages', name, 'package.json'), 'utf8'));
  if (pkg.name !== `@okxweb3/${name}`) throw new Error(`Unexpected package identity: ${name}`);
  const spec = `${pkg.name}@${pkg.version}`;
  const metadata = JSON.parse(execFileSync('npm', ['view', spec, 'version', 'dist.integrity', '--json', '--registry', registry], {
    cwd: root, encoding: 'utf8', timeout: 60000,
  }));
  if (metadata.version !== pkg.version || !metadata['dist.integrity']) throw new Error(`Incomplete published metadata: ${spec}`);
  // Use the public npm registry for metadata and installation, without copying npm credentials/config files.
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'sdk-release-check-'));
  try {
    fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify({ private: true, name: 'sdk-release-check', version: '1.0.0' }));
    execFileSync('npm', ['install', '--registry', registry, '--ignore-scripts', '--no-package-lock', '--no-audit', '--no-fund', spec], {
      cwd: temp, stdio: 'pipe', timeout: 300000,
    });
    execFileSync(process.execPath, ['-e', `const api = require(${JSON.stringify(pkg.name)}); if (!api || !Object.keys(api).length) process.exit(1);`], {
      cwd: temp, stdio: 'pipe', timeout: 60000,
    });
    const installed = JSON.parse(fs.readFileSync(path.join(temp, 'node_modules', pkg.name, 'package.json'), 'utf8'));
    if (installed.version !== pkg.version) throw new Error(`Installed version mismatch: ${spec}`);
    console.log(`Verified ${spec} via ${registry}: metadata, integrity, clean install, and CommonJS entry point.`);
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}
