import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { mountSavedRunLink, savedRunUrl } from '../docs/run-result-link.mjs';

const runId = '3qfag5BXjRclyGJYJ';
const expected = 'https://console.apify.com/view/runs/' + runId;
const consoleRun = 'https://console.apify.com/actors/runs/' + runId;

test('normalizes a run ID or Console run URL to an existing-run path', () => {
  assert.equal(savedRunUrl('  ' + runId + '  '), expected);
  assert.equal(savedRunUrl(expected), expected);
  assert.equal(savedRunUrl(consoleRun + '?source=history#output'), consoleRun);
  assert.equal(savedRunUrl('https://console.apify.com/actors/Dc3moxoOnHkdwRRAI/runs/' + runId + '#storage'), consoleRun);
  assert.equal(savedRunUrl(expected + '/?extra=discarded#storage'), expected);
  assert.equal(savedRunUrl('abc_1-2'), 'https://console.apify.com/view/runs/abc_1-2');

  for (const invalid of [
    '', 'several words', 'a'.repeat(65), '../actors/runs', 'javascript:alert(1)',
    'https://console.apify.com.example.invalid/view/runs/' + runId,
    'https://console.apify.com@other.example/view/runs/' + runId,
    'https://user@console.apify.com/view/runs/' + runId,
    'http://console.apify.com/view/runs/' + runId,
    'https://console.apify.com/storage/key-value-stores/' + runId,
    'https://console.apify.com/actors/runs',
    'https://console.apify.com/actors/runs/' + runId + '/archive',
    'https://console.apify.com/actors/abc%2Fdef/runs/' + runId,
    'https://console.apify.com/actors/runs/abc%2Fdef',
    'https://console.apify.com/view/runs/abc%2Fdef',
    'https://console.apify.com/view/runs/' + runId + '/archive',
    'https://api.apify.com/v2/actor-runs/' + runId,
  ]) {
    assert.equal(savedRunUrl(invalid), '', invalid);
  }
});

test('shows a deliberate Console link and removes it when the input becomes invalid', () => {
  const input = {
    value: '',
    /** Capture the input listener used by the lookup. @param {string} event @param {Function} handler @returns {void} */
    addEventListener(event, handler) {
      assert.equal(event, 'input');
      this.update = handler;
    },
  };
  const link = {
    href: undefined,
    /** Simulate removing a stale navigation target. @param {string} attribute @returns {void} */
    removeAttribute(attribute) {
      assert.equal(attribute, 'href');
      this.href = undefined;
    },
  };
  const status = {};
  const panel = {
    hidden: true,
    /** Return the lookup control for a selector. @param {string} selector @returns {object} */
    querySelector(selector) {
      return { '#saved-run-input': input, '#open-saved-run': link, '#saved-run-status': status }[selector];
    },
  };
  mountSavedRunLink(panel);
  assert.equal(panel.hidden, false);
  assert.equal(link.hidden, true);

  input.value = expected + '/?extra=discarded#storage';
  input.update();
  assert.equal(link.href, expected);
  assert.equal(link.hidden, false);
  assert.equal(status.textContent, '');

  input.value = consoleRun + '#output';
  input.update();
  assert.equal(link.href, consoleRun);
  assert.equal(link.hidden, false);
  assert.equal(status.textContent, '');

  input.value = 'https://example.invalid/view/runs/' + runId;
  input.update();
  assert.equal(link.href, undefined);
  assert.equal(link.hidden, true);
  assert.match(status.textContent, /Paste a run ID/);
  input.value = '';
  input.update();
  assert.equal(status.textContent, '');
});

test('the public page places the lookup beside the storage instructions and retains the history fallback', () => {
  const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  const section = html.split('id="own-run-files"')[1].split('id="native-sheets-preview"')[0];
  assert.match(section, /id="saved-run-input"/);
  assert.match(section, /id="open-saved-run"[^>]+target="_blank" rel="noopener noreferrer"/);
  assert.match(section, /href="https:\/\/console\.apify\.com\/actors\/runs"/);
  assert.match(section, /Storage (?:&rarr;|→) Key-value store/);
  assert.match(section, /kvsArtifacts[\s\S]*?srtKey[\s\S]*?vttKey[\s\S]*?markdownKey/);
  const readme = readFileSync(new URL('../docs/mcp-setup.md', import.meta.url), 'utf8');
  assert.match(section, /href="[^"]+#recover-an-excel-workbook-or-captions-with-apify-mcp"/);
  const recovery = readme.split('### Recover an Excel workbook or captions with Apify MCP\n')[1].split('### Use a prepaid Apify token')[0];
  assert.match(recovery, /totalItemCount/);
  assert.match(recovery, /value\.data\.uniqueCount/);
  assert.match(recovery, /OUTPUT\.xlsx.*file size/);
  assert.match(recovery, /\/v2\/actor-runs\/\$\{RUN_ID\}\/key-value-store\/records\/OUTPUT\.xlsx/);
  for (const title of ['pricing-comparison-title', 'community-benchmarks-title']) {
    assert.ok(html.includes(`class="table-scroll" role="region" aria-labelledby="${title}" tabindex="0"`));
  }
});

test('the shared pricing link exposes the capped Catalog and WebP trials and their sample files', () => {
  const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  const pricing = html.split('id="pricing-comparison-title"')[1].split('</section>')[0];
  const trials = [
    ['deduplicate-ecommerce-product-catalog-csv-xlsx', '512 MB', '0.00035', 'catalog-sku-merged.xlsx'],
    ['catalog-product-images-resize-webp-strip-exif', '1 GB', '0.00585', 'bulk-store-one-webp.zip'],
  ];
  assert.match(pricing, /saved <strong>\$0\.01<\/strong> cap/);
  for (const [slug, memory, cost, filename] of trials) {
    const row = pricing.split('<tr>').find(part => part.includes('/examples/' + slug));
    assert.ok(row, 'No direct trial link for ' + slug);
    assert.ok(row.includes(memory));
    assert.ok(row.includes('<strong>$' + cost + '</strong>'));
    assert.ok(row.includes('href="./sample-outputs/' + filename + '" download'));
    const artifact = readFileSync(new URL('../docs/sample-outputs/' + filename, import.meta.url));
    assert.equal(artifact.subarray(0, 2).toString('ascii'), 'PK');
  }
});
