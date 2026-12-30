// Validate the public package graph and, optionally, published prerequisites.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const root = path.resolve(__dirname, '..');
const registry = 'https://registry.npmjs.org/';
const args = process.argv.slice(2);
const published = args.includes('--published-deps');
const requested = args.filter(arg => !arg.startsWith('--'));
const packages = fs.readdirSync(path.join(root, 'bu-packages')).flatMap(dir => {
  const file = path.join(root, 'bu-packages', dir, 'package.json');
  return fs.existsSync(file) ? [{ dir, ...JSON.parse(fs.readFileSync(file, 'utf8')) }] : [];
});
const byName = new Map(packages.map(pkg => [pkg.name, pkg]));
const selected = requested.length ? packages.filter(pkg => requested.includes(pkg.dir)) : packages;
// Match the external publisher's package.json files allowlist.
const allowedFiles = new Set(['dist', 'lib', 'openclaw.plugin.json']);
const failures = [];
for (const name of requested) {
  if (!selected.some(pkg => pkg.dir === name)) failures.push(`Unknown package: ${name}`);
}
for (const pkg of selected) {
  if (pkg.name !== `@okxweb3/${pkg.dir}` || pkg.private) failures.push(`Invalid public identity: ${pkg.dir}`);
  if (!Array.isArray(pkg.files) || !pkg.files.length) {
    failures.push(`${pkg.name}: files must explicitly list public build outputs`);
  } else {
    for (const entry of pkg.files) {
      if (!allowedFiles.has(entry)) failures.push(`${pkg.name}: files entry ${JSON.stringify(entry)} is not allowed for external publication (allowed: dist, lib, openclaw.plugin.json)`);
    }
  }
  for (const section of ['dependencies', 'optionalDependencies', 'peerDependencies', 'devDependencies']) {
    for (const [name, range] of Object.entries(pkg[section] || {})) {
      if (name.startsWith('@ok/')) failures.push(`${pkg.name}: private dependency ${name}`);
      if (!name.startsWith('@okxweb3/')) continue;
      if (!byName.has(name)) failures.push(`${pkg.name}: missing public workspace ${name}`);
      else if (/^[~^]?\d+\.\d+\.\d+$/.test(range) && range.replace(/^[~^]/, '') !== byName.get(name).version) {
        failures.push(`${pkg.name}: ${name}@${range} differs from workspace ${byName.get(name).version}`);
      }
      if (published && section !== 'devDependencies') {
        try {
          const output = execFileSync('npm', ['view', `${name}@${range}`, 'version', '--json', '--registry', registry], {
            cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000,
          });
          const versions = JSON.parse(output);
          if (!versions || (Array.isArray(versions) && !versions.length)) throw new Error('No version found');
        } catch (_) { failures.push(`${pkg.name}: prerequisite is unavailable from ${registry}: ${name}@${range}`); }
      }
    }
  }
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', `bu-packages/${pkg.dir}`], {
    cwd: root, encoding: 'utf8',
  }).trim().split('\n').filter(Boolean);
  for (const file of files) {
    if (!fs.existsSync(path.join(root, file))) continue;
    const content = fs.readFileSync(path.join(root, file));
    if (!content.includes(0) && content.toString('utf8').includes('@ok/')) failures.push(`${file}: private namespace remains`);
  }
  console.log(`${pkg.name}@${pkg.version}`);
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else console.log(`Validated ${selected.length} public package(s)${published ? ' and registry prerequisites' : ''}.`);
