import { readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

/**
 * Inline the local-only app and fixed public fixture for file:// and GitHub Pages.
 * @returns {Promise<void>} Writes a single standalone HTML file.
 * @throws {Error} If the template, dependencies or bundle cannot be read or written.
 */
async function buildDeliveryApp() {
  try {
    const template = await readFile(new URL('index.html', import.meta.url), 'utf8');
    const result = await build({
      entryPoints:[fileURLToPath(new URL('app.mjs', import.meta.url))],
      bundle:true, write:false, minify:true, format:'iife', platform:'browser', target:'es2022',
      loader:{'.zip':'base64'}, legalComments:'none',
    });
    const source = result.outputFiles[0].text;
    if (!template.includes('/*APP*/') || /<\/script/i.test(source)) throw new Error('Invalid script insertion.');
    await writeFile(new URL('../docs/catalog-delivery.html', import.meta.url), template.replace('/*APP*/', () => source));
  } catch (cause) {
    throw new Error('Unable to build the offline catalog tool.', {cause});
  }
}
await buildDeliveryApp();
