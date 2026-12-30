const assert = require('node:assert/strict');
const path = require('node:path');
const { build } = require('esbuild');

module.exports = async function bundle() {
    const result = await build({
        entryPoints: [path.join(__dirname, 'entry.cjs')],
        bundle: true,
        platform: 'browser',
        format: 'iife',
        write: false,
        metafile: true,
        plugins: [
            {
                name: 'reject-node-crypto',
                setup(plugin) {
                    plugin.onResolve({ filter: /^(node:)?crypto$/ }, () => ({
                        errors: [
                            { text: 'Node crypto reached the browser bundle' },
                        ],
                    }));
                },
            },
        ],
    });
    const inputs = Object.keys(result.metafile.inputs).map((x) =>
        x.replace(/\\/g, '/')
    );
    assert(
        inputs.some((x) => x.endsWith('/mldsa/platform.browser.js')),
        'Browser backend was not selected'
    );
    assert(
        !inputs.some((x) => x.endsWith('/mldsa/platform.js')),
        'Node backend entered the browser bundle'
    );
    return result.outputFiles[0].text;
};
