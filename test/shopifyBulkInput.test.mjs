import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readCsvRows } from '../docs/csv-rows.mjs';
import { buildShopifyArchiveMap, prepareShopifyBulkInput, setupShopifyBulkInput } from '../docs/shopify-bulk-input.mjs';

test('Shopify size review leads to the capped single-image upscaling trial', () => {
  const page = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  const readme = readFileSync(new URL('../docs/workflows-and-examples.md', import.meta.url), 'utf8');
  const sizeReview = page.split('id="shopify-map-size-help"')[1]?.split('<div class="cta-row">')[0];
  const guide = readme.split('#### Shopify product images from CSV')[1]?.split('### ')[0];
  const example = 'https://apify.com/structmint/ai-image-upscaler-2x-4x-batch/examples/ai-image-upscaler-2x-ecommerce-photos';
  assert.ok(sizeReview?.includes(`href="${example}"`));
  assert.match(sizeReview, /check the source image first[\s\S]*one public image[\s\S]*\$0\.01/);
  assert.ok(guide?.includes(`(${example})`));
  assert.match(guide, /check the source image first[\s\S]*inputDimensions[\s\S]*outputDimensions/);
});

/**
 * Bind the Shopify handlers to test controls with separate customer settings.
 * @param {{writeText: function(string): Promise<void>}|undefined} [clipboard] Clipboard to capture copied arguments.
 * @returns {{nodes: Map<string, object>, elements: object, dispatch: function(string, string): unknown}} Form controls and event dispatcher.
 */
function setupShopifyForm(clipboard) {
  const nodes = new Map();
  const page = {
    querySelector(selector) {
      if (!nodes.has(selector)) {
        nodes.set(selector, {
          disabled: false,
          handlers: {},
          addEventListener(type, handler) { this.handlers[type] = handler; },
        });
      }
      return nodes.get(selector);
    },
  };
  const elements = {
    batchSize: page.querySelector('batchSize'),
    customBatchSize: { value: '', disabled: true },
    eventCapUsd: { value: '0.40' },
    pricingTier: { value: 'free', selectedOptions: [{ textContent: 'Free' }] },
    archiveMode: { value: 'original' },
    imageColumn: { value: '' },
    csvSeparator: { value: ',' },
    productCsv: { files: [] },
    pastedCsv: { value: 'Image Src\nhttps://example.test/customer.png\n' },
    previousDataset: { files: [] },
    storageSample: { files: [] },
    retryMissingUrls: { checked: false },
  };
  elements.batchSize.value = '1';
  const form = page.querySelector('#shopify-csv-form');
  form.querySelector = selector => page.querySelector(selector);
  form.elements = elements;
  form.requestSubmit = () => {
    form.submission = form.handlers.submit({ currentTarget: form, preventDefault() {} });
  };
  page.querySelector('#shopify-csv-sample-file').href = 'https://example.test/sample.csv';
  setupShopifyBulkInput(page, clipboard);
  return {
    nodes,
    elements,
    dispatch: (selector, type) => {
      const node = nodes.get(selector);
      return node.handlers[type]({ currentTarget: node, preventDefault() {} });
    },
  };
}

test('the sample cannot be interrupted by a competing submit and keeps its own file and budget settings', async t => {
  const csv = readFileSync(new URL('../samples/catalog-product-images.csv', import.meta.url), 'utf8');
  let resolveFetch;
  const response = new Promise(resolve => { resolveFetch = resolve; });
  const fetch = t.mock.method(globalThis, 'fetch', () => response);
  const { dispatch, elements, nodes } = setupShopifyForm();
  elements.csvSeparator.value = 'tab';
  const pending = dispatch('#shopify-csv-sample', 'click');
  const status = nodes.get('#shopify-csv-status');
  const submit = nodes.get('button[type="submit"]');
  const sample = nodes.get('#shopify-csv-sample');
  assert.equal(sample.disabled, true);
  assert.equal(submit.disabled, true);
  await dispatch('#shopify-csv-form', 'submit');
  await dispatch('#shopify-csv-sample', 'click');
  assert.match(status.textContent, /Loading the public sample/);
  assert.equal(fetch.mock.callCount(), 1);

  resolveFetch({ ok: true, text: async () => csv });
  await pending;
  const output = nodes.get('#shopify-csv-json');
  const consoleCap = nodes.get('#shopify-csv-console-cap');
  assert.deepEqual(JSON.parse(output.value), prepareShopifyBulkInput(csv, 2, null, 'webp', 0.01).input);
  assert.equal(consoleCap.textContent, '$0.01');
  const estimate = nodes.get('#shopify-csv-budget-estimate');
  assert.equal(estimate.hidden, false);
  assert.match(estimate.textContent, /Estimated Actor charge: \$0\.00915/);
  assert.equal(sample.disabled, false);
  assert.equal(submit.disabled, false);
  assert.equal(elements.eventCapUsd.value, '0.40');
  assert.equal(elements.archiveMode.value, 'original');

  await dispatch('#shopify-csv-form', 'submit');
  const customer = JSON.parse(output.value);
  assert.equal(customer.optimizeImages, false);
  assert.equal(customer.maxTotalChargeUsd, 0.40);
  assert.equal(customer.urls[0].url, 'https://example.test/customer.png');
  assert.equal(consoleCap.textContent, '$0.40');

  dispatch('#shopify-csv-form', 'input');
  assert.equal(consoleCap.textContent, '');
  assert.equal(nodes.get('#shopify-csv-result').hidden, true);
});

test('copies the currently selected batch as capped Apify MCP arguments without changing Console input', async t => {
  const csv = readFileSync(new URL('../samples/catalog-product-images.csv', import.meta.url), 'utf8');
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, text: async () => csv }));
  const clipboard = { writeText: t.mock.fn(async () => {}) };
  const { dispatch, elements, nodes } = setupShopifyForm(clipboard);

  await dispatch('#shopify-csv-sample', 'click');
  const consoleOutput = nodes.get('#shopify-csv-json');
  const mcpOutput = nodes.get('#shopify-csv-mcp-json');
  const { maxTotalChargeUsd, ...input } = JSON.parse(consoleOutput.value);
  const expected = {
    actor: 'structmint/bulk-file-media-downloader',
    input,
    waitSecs: 0,
    callOptions: { memory: 1024, maxTotalChargeUsd: 0.01 },
  };

  assert.equal(maxTotalChargeUsd, 0.01);
  assert.equal(input.maxFiles, 2);
  assert.deepEqual(JSON.parse(mcpOutput.value), expected);
  await dispatch('#shopify-csv-mcp-copy', 'click');
  assert.deepEqual(JSON.parse(clipboard.writeText.mock.calls[0].arguments[0]), expected);
  await dispatch('#shopify-csv-copy', 'click');
  assert.deepEqual(JSON.parse(clipboard.writeText.mock.calls[1].arguments[0]), { ...input, maxTotalChargeUsd: 0.01 });

  elements.eventCapUsd.value = '0.04';
  dispatch('#shopify-csv-form', 'input');
  assert.equal(mcpOutput.value, '');
  await dispatch('#shopify-csv-form', 'submit');
  const customer = JSON.parse(mcpOutput.value);
  assert.equal(customer.callOptions.maxTotalChargeUsd, 0.04);
  assert.equal(customer.input.maxFiles, 1);
  assert.equal(customer.input.urls[0].url, 'https://example.test/customer.png');
  assert.equal(customer.input.optimizeImages, false);
});

test('uses a tab-separated supplier image column throughout preview, resumed batches and the ZIP map', async () => {
  const csv = 'sku\tphoto_url\tthumbnail_url\n00105\thttps://example.test/a.jpg\thttps://example.test/t.jpg\n00106\thttps://example.test/b.jpg\t';
  const { dispatch, elements, nodes } = setupShopifyForm();
  elements.pastedCsv.value = csv;
  elements.imageColumn.value = 'photo_url';
  elements.csvSeparator.value = 'tab';
  await dispatch('#shopify-csv-form', 'submit');
  const input = JSON.parse(nodes.get('#shopify-csv-json').value);
  assert.deepEqual(input.urls.map(row => row.url), ['https://example.test/a.jpg']);
  assert.equal(input.maxTotalChargeUsd, 0.40);

  const previous = [{ sourceUrl: 'https://example.test/a.jpg', status: 'downloaded', imageOptimized: false, zipEntryPath: 'a.jpg' }];
  const resumed = prepareShopifyBulkInput(csv, 1, previous, 'original', 0.40, false, 'photo_url', '\t');
  assert.deepEqual(resumed.input.urls.map(row => row.url), ['https://example.test/b.jpg']);
  const map = buildShopifyArchiveMap(csv, previous, 'original', 'photo_url', null, null, 'zip', '\t');
  assert.deepEqual([map.matched, map.unmatched], [1, 1]);
  assert.deepEqual(readCsvRows(map.csv)[1].slice(1, 5), ['00105', 'photo_url', 'https://example.test/a.jpg', 'a.jpg']);
});

test('reads a semicolon export with a quoted separator and honors an Excel declaration in ZIP mapping', () => {
  const csv = '\uFEFFSKU;Product image URL;Image Alt Text\r\n00105;https://example.test/a.jpg;"Front; blue"\r\n';
  const prepared = prepareShopifyBulkInput(csv, 1, null, 'webp', 0.01, false, '', ';');
  assert.equal(prepared.input.urlsText, 'https://example.test/a.jpg');
  const declaredCsv = '\uFEFFsep=;\r\n' + csv.slice(1);
  assert.deepEqual(prepareShopifyBulkInput(declaredCsv, 1, null, 'webp', 0.01).input, prepared.input);
  const dataset = [{
    sourceUrl: 'https://example.test/a.jpg', status: 'downloaded', zipEntryPath: 'a.webp', mimeType: 'image/webp',
  }];
  const mapped = buildShopifyArchiveMap(declaredCsv, dataset, 'webp');
  assert.equal(mapped.matched, 1);
  const row = readCsvRows(mapped.csv)[1];
  assert.deepEqual(row.slice(1, 5), ['00105', 'product image url', 'https://example.test/a.jpg', 'a.webp']);
  assert.ok(row.includes('Front; blue'));
});

test('rejects missing or repeated supplier headers without falling back to a different image column', () => {
  const makeInput = csv => prepareShopifyBulkInput(csv, 1, null, 'webp', 0.25, false, 'photo_url');
  assert.throws(() => makeInput('Image Src\nhttps://example.test/a.jpg'), /exactly one column/);
  assert.throws(() => makeInput('photo_url, Photo_URL \nhttps://example.test/a.jpg,https://example.test/b.jpg'), /exactly one column/);
});

test('a failed or superseded sample load leaves the customer form ready to use', async t => {
  let resolveFetch;
  const response = new Promise(resolve => { resolveFetch = resolve; });
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({ ok: false }));
  const { dispatch, nodes } = setupShopifyForm();
  const sample = nodes.get('#shopify-csv-sample');
  const submit = nodes.get('button[type="submit"]');
  await dispatch('#shopify-csv-sample', 'click');
  assert.match(nodes.get('#shopify-csv-status').textContent, /Could not load the public sample/);
  assert.equal(sample.disabled, false);
  assert.equal(submit.disabled, false);

  fetch.mock.mockImplementation(() => response);
  const pending = dispatch('#shopify-csv-sample', 'click');
  dispatch('#shopify-csv-form', 'input');
  await dispatch('#shopify-csv-form', 'submit');
  resolveFetch({ ok: true, text: async () => 'Image Src\nhttps://example.test/sample.png\n' });
  await pending;
  const customer = JSON.parse(nodes.get('#shopify-csv-json').value);
  assert.equal(customer.urls[0].url, 'https://example.test/customer.png');
  assert.equal(customer.maxTotalChargeUsd, 0.40);
  assert.equal(submit.disabled, false);
});

test('warns about the selected ZIP workload without raising the cap or slicing the requested input', async () => {
  const { dispatch, elements, nodes } = setupShopifyForm();
  elements.pastedCsv.value = 'Image Src\n' + Array.from({ length: 100 },
    (_, index) => `https://example.test/photo-${index}.jpg`).join('\n');
  elements.batchSize.value = '';
  elements.eventCapUsd.value = '0.25';
  elements.archiveMode.value = 'webp';
  const estimate = nodes.get('#shopify-csv-budget-estimate');
  const warning = nodes.get('#shopify-csv-budget-warning');
  const output = nodes.get('#shopify-csv-json');
  await dispatch('#shopify-csv-form', 'submit');
  assert.equal(warning.hidden, false);
  assert.equal(estimate.hidden, true);
  assert.match(warning.textContent, /converting all 100 selected files would cost at least \$0\.33255/);
  assert.match(warning.textContent, /Your \$0\.25 cap/);
  assert.equal(JSON.parse(output.value).maxTotalChargeUsd, 0.25);
  assert.equal(JSON.parse(output.value).maxFiles, 100);

  elements.archiveMode.value = 'original';
  dispatch('#shopify-csv-form', 'input');
  assert.equal(warning.hidden, true);
  assert.equal(warning.textContent, '');
  await dispatch('#shopify-csv-form', 'submit');
  assert.equal(warning.hidden, true);
  assert.equal(estimate.hidden, false);
  assert.match(estimate.textContent, /\$0\.18255 if all selected files complete at Free rates with 1 GB RAM and one 10 MiB storage block/);
  assert.equal(JSON.parse(output.value).optimizeImages, false);

  elements.eventCapUsd.value = '0.18';
  await dispatch('#shopify-csv-form', 'submit');
  assert.equal(warning.hidden, false);
  assert.match(warning.textContent, /downloading all 100 selected files would cost at least \$0\.18255/);
  assert.equal(estimate.hidden, true);
  assert.equal(estimate.textContent, '');
});

test('uses the selected Apify plan to quote the whole batch and carry the quote to the calculator', async () => {
  const { dispatch, elements, nodes } = setupShopifyForm();
  elements.pastedCsv.value = 'Image Src\n' + Array.from({ length: 100 },
    (_, index) => `https://example.test/photo-${index}.jpg`).join('\n');
  elements.batchSize.value = '';
  elements.archiveMode.value = 'webp';
  elements.eventCapUsd.value = '0.30';
  const output = nodes.get('#shopify-csv-json');
  const warning = nodes.get('#shopify-csv-budget-warning');
  const estimate = nodes.get('#shopify-csv-budget-estimate');
  const smaller = nodes.get('#shopify-csv-smaller-batch');

  await dispatch('#shopify-csv-form', 'submit');
  assert.match(warning.textContent, /At Free rates.*\$0\.33255/);
  assert.equal(smaller.textContent, 'Prepare first 90 images');

  elements.pricingTier.value = 'gold';
  elements.pricingTier.selectedOptions = [{ textContent: 'Business' }];
  dispatch('#shopify-csv-form', 'input');
  assert.equal(output.value, '');
  assert.equal(smaller.hidden, true);
  await dispatch('#shopify-csv-form', 'submit');
  assert.match(estimate.textContent, /\$0\.26225.*at Business rates/);
  assert.equal(warning.hidden, false);
  assert.match(warning.textContent, /Free rates.*\$0\.30.*\$0\.34/);
  assert.equal(smaller.hidden, false);
  assert.equal(smaller.textContent, 'Prepare first 90 images');
  assert.equal(JSON.parse(output.value).maxFiles, 100);
  assert.equal(JSON.parse(output.value).maxTotalChargeUsd, 0.30);
  assert.equal(JSON.parse(nodes.get('#shopify-csv-mcp-json').value).callOptions.maxTotalChargeUsd, 0.30);

  const calculator = {
    elements: {
      tier: { value: 'free' },
      memoryGb: { value: '4' },
      downloaded: {},
      optimized: {},
      storedMiB: { dispatchEvent(event) { assert.equal(event.type, 'input'); } },
      uploadedMiB: {},
    },
  };
  nodes.set('#bulk-media-cost-form', calculator);
  nodes.set('#bulk-media-cost-title', { scrollIntoView() {} });
  dispatch('#shopify-csv-estimate', 'click');
  assert.equal(calculator.elements.tier.value, 'gold');
  assert.equal(calculator.elements.memoryGb.value, '1');
  assert.equal(calculator.elements.downloaded.value, '100');

  elements.eventCapUsd.value = '0.34';
  await dispatch('#shopify-csv-form', 'submit');
  assert.equal(warning.hidden, true);
  assert.equal(smaller.hidden, true);
  assert.match(estimate.textContent, /\$0\.26225.*Business.*Free rates.*\$0\.34/);
  assert.equal(JSON.parse(output.value).maxTotalChargeUsd, 0.34);
});

test('uses measured storage to reduce a resumed ZIP batch while keeping its cap', async () => {
  const { dispatch, elements, nodes } = setupShopifyForm();
  const urls = Array.from({ length: 203 }, (_, index) => `https://example.test/photo-${index}.jpg`);
  elements.pastedCsv.value = `Image Src\n${urls.join('\n')}`;
  elements.batchSize.value = '';
  elements.eventCapUsd.value = '0.67';
  elements.archiveMode.value = 'webp';
  elements.previousDataset.files = [{ name: 'earlier.json', async text() {
    return JSON.stringify([{ sourceUrl: urls[0], status: 'downloaded', mimeType: 'image/webp', zipEntryPath: 'earlier.webp' }]);
  } }];
  const result = nodes.get('#shopify-csv-json');
  const estimate = nodes.get('#shopify-csv-budget-estimate');
  const warning = nodes.get('#shopify-csv-budget-warning');
  const smaller = nodes.get('#shopify-csv-smaller-batch');

  await dispatch('#shopify-csv-form', 'submit');
  assert.match(estimate.textContent, /\$0\.66915/);
  assert.equal(smaller.hidden, true);
  elements.storageSample.files = [{ async text() {
    return JSON.stringify({
      status: 'SUCCEEDED', budgetLimitReached: false, downloadedCount: 50, optimizedImagesCount: 50,
      zipArchiveKey: 'ARCHIVE.zip', zipArchiveBytes: 6_229_375,
      billing: { totalStoredBytes: 6_220_062, totalCloudBytes: 0 },
    });
  } }];
  await dispatch('#shopify-csv-form', 'submit');
  assert.match(warning.textContent, /\$0\.67415 with 3 storage blocks/);
  assert.equal(smaller.textContent, 'Prepare first 200 images');
  assert.equal(JSON.parse(result.value).maxFiles, 202);

  dispatch('#shopify-csv-smaller-batch', 'click');
  await nodes.get('#shopify-csv-form').submission;
  assert.match(estimate.textContent, /\$0\.66755/);
  const input = JSON.parse(result.value);
  assert.equal(input.maxTotalChargeUsd, 0.67);
  assert.deepEqual(input.urlsText.split('\n'), urls.slice(1, 201));

  elements.archiveMode.value = 'original';
  await dispatch('#shopify-csv-form', 'submit');
  assert.match(nodes.get('#shopify-csv-status').textContent, /same image format/);
  assert.equal(result.value, '');
});

test('prepares an explicitly selected smaller ZIP without raising its cap or reprocessing prior files', async () => {
  const { dispatch, elements, nodes } = setupShopifyForm();
  const urls = Array.from({ length: 100 }, (_, i) => `https://example.test/photo-${i}.jpg`);
  elements.pastedCsv.value = `Image Src\n${urls.join('\n')}`;
  elements.batchSize.value = '';
  elements.eventCapUsd.value = '0.25';
  elements.archiveMode.value = 'webp';
  elements.previousDataset.files = [{ name: 'earlier.json', async text() {
    return JSON.stringify([{ sourceUrl: urls[0], status: 'downloaded', mimeType: 'image/webp', zipEntryPath: 'earlier.webp' }]);
  } }];
  const result = nodes.get('#shopify-csv-json');
  const smaller = nodes.get('#shopify-csv-smaller-batch');

  await dispatch('#shopify-csv-form', 'submit');
  assert.equal(JSON.parse(result.value).maxFiles, 99);
  assert.equal(smaller.hidden, false);
  assert.equal(smaller.textContent, 'Prepare first 74 images');
  dispatch('#shopify-csv-smaller-batch', 'click');
  await nodes.get('#shopify-csv-form').submission;

  const input = JSON.parse(result.value);
  assert.equal(input.maxTotalChargeUsd, 0.25);
  assert.equal(input.maxFiles, 74);
  assert.equal(nodes.get('#shopify-csv-console-cap').textContent, '$0.25');
  assert.equal(input.optimizeImages, true);
  assert.deepEqual(input.urlsText.split('\n'), urls.slice(1, 75));
  assert.equal(elements.batchSize.value, 'custom');
  assert.equal(elements.customBatchSize.value, '74');
  assert.equal(smaller.hidden, true);
  assert.match(nodes.get('#shopify-csv-status').textContent, /25 other unique URLs/);
});

test('the Shopify sample preserves both image URLs and prepares one WebP ZIP run', () => {
  const sample = readFileSync(new URL('../samples/catalog-product-images.csv', import.meta.url), 'utf8');
  const prepared = prepareShopifyBulkInput(sample);
  assert.equal(prepared.count, 2);
  assert.equal(prepared.deferred, 0);
  assert.equal(prepared.duplicates, 1);
  assert.equal(prepared.invalid, 0);
  assert.equal(prepared.input.maxFiles, 2);
  assert.equal(prepared.input.imageFormat, 'webp');
  assert.equal(prepared.input.maxWidth, 1200);
  assert.equal(prepared.input.createZipArchive, true);
  assert.equal(prepared.input.extractFromWebpages, false);
  assert.deepEqual(prepared.input.urlsText.split('\n').map(url => url.split('/').at(-1)), [
    'structmint-hub-screenshot.png', 'pdf-structured-tables-watch.png',
  ]);
});

test('prepares originals without re-encoding or selecting URLs beyond the batch', () => {
  const first = 'https://cdn.shopify.com/photo.png';
  const second = 'https://cdn.shopify.com/variant.jpg';
  const csv = `Image Src\n${first}\n${second}\n`;
  const prepared = prepareShopifyBulkInput(csv, 1, null, 'original');
  assert.equal(prepared.count, 1);
  assert.equal(prepared.deferred, 1);
  assert.deepEqual(prepared.input, {
    urls: [{ url: first, metadata: { shopifyArchiveMode: 'original' } }],
    optimizeImages: false,
    extractFromWebpages: false,
    createZipArchive: true,
    storeInKvs: true,
    maxFiles: 1,
  });
  assert.throws(() => prepareShopifyBulkInput(csv, 1, null, 'png'), /Choose WebP or original files/);
});

test('resumes and maps the selected archive mode without crossing known original and WebP files', () => {
  const original = 'https://cdn.shopify.com/original.jpg';
  const duplicate = 'https://cdn.shopify.com/duplicate.jpg';
  const webp = 'https://cdn.shopify.com/converted.jpg';
  const unknown = 'https://cdn.shopify.com/old-export.jpg';
  const csv = `Handle,Image Src\ntee,${original}\ntee,${duplicate}\ntee,${webp}\ntee,${unknown}\n`;
  const receipts = [
    { sourceUrl: original, status: 'downloaded', zipEntryPath: 'original.jpg', imageOptimized: false, metadata: { shopifyArchiveMode: 'original' } },
    { sourceUrl: duplicate, status: 'deduplicated', duplicateOfUrl: original },
    { sourceUrl: webp, status: 'downloaded', zipEntryPath: 'converted.webp', imageOptimized: true },
    { sourceUrl: unknown, status: 'downloaded', zipEntryPath: 'legacy.webp' },
  ];
  const backup = prepareShopifyBulkInput(csv, null, receipts, 'original');
  assert.equal(backup.completed, 2);
  assert.deepEqual(backup.input.urls.map(item => item.url), [webp, unknown]);
  const conversion = prepareShopifyBulkInput(csv, null, receipts, 'webp');
  assert.equal(conversion.completed, 2);
  assert.deepEqual(conversion.input.urlsText.split('\n'), [original, duplicate]);
  const backupMap = buildShopifyArchiveMap(csv, receipts, 'original');
  assert.equal(backupMap.matched, 2);
  assert.match(backupMap.csv, /duplicate\.jpg","original\.jpg","deduplicated"/);
  assert.match(backupMap.csv, /converted\.jpg","","different_archive_mode"/);
  assert.match(backupMap.csv, /old-export\.jpg","","different_archive_mode"/);
});

test('keeps pass-through files pending in WebP batches and maps them as originals', () => {
  const svg = 'https://cdn.shopify.com/logo.svg';
  const duplicate = 'https://cdn.shopify.com/alternate-logo.svg';
  const legacy = 'https://cdn.shopify.com/old-image.png';
  const csv = `Handle,Image Src\ntee,${svg}\ntee,${duplicate}\ntee,${legacy}\n`;
  const receipt = [
    { sourceUrl: svg, status: 'downloaded', zipEntryPath: 'supplier-mark.webp', mimeType: 'image/svg+xml', imageOptimized: false },
    { sourceUrl: duplicate, status: 'deduplicated', duplicateOfUrl: svg },
    { sourceUrl: legacy, status: 'downloaded', zipEntryPath: 'old-image.WEBP' },
  ];
  const webp = prepareShopifyBulkInput(csv, null, receipt, 'webp');
  assert.equal(webp.completed, 1);
  assert.equal(webp.otherFormat, 2);
  assert.deepEqual(webp.input.urlsText.split('\n'), [svg, duplicate]);
  const map = buildShopifyArchiveMap(csv, receipt, 'webp');
  assert.equal(map.matched, 1);
  assert.match(map.csv, /alternate-logo\.svg","","different_archive_mode"/);

  const originals = buildShopifyArchiveMap(csv, receipt, 'original');
  assert.equal(originals.matched, 2);
  const later = [
    { sourceUrl: svg, status: 'downloaded', zipEntryPath: 'new-mark.webp', mimeType: 'image/webp', imageOptimized: true },
  ];
  const resumed = prepareShopifyBulkInput(csv, null, {
    archives: [{ name: 'first.json', rows: receipt }, { name: 'second.json', rows: later }],
  }, 'webp');
  assert.equal(resumed.completed, 2);
  assert.equal(resumed.otherFormat, 1);
  assert.equal(resumed.input.urlsText, duplicate);
});

test('selects the first distinct image URLs for a trial without including other URLs in the Actor input', () => {
  const imageUrls = Array.from({ length: 11 }, (_, index) => `https://cdn.shopify.com/photo-${index + 1}.jpg`);
  const rows = [imageUrls[0], 'file:///invalid.jpg', ...imageUrls].map(url => `product,00105,${url}`);
  const csv = `Handle,SKU,Image Src\n${rows.join('\n')}`;
  const five = prepareShopifyBulkInput(csv, 5);
  assert.equal(five.count, 5);
  assert.equal(five.deferred, 6);
  assert.equal(five.duplicates, 1);
  assert.equal(five.invalid, 1);
  assert.equal(five.input.maxFiles, 5);
  assert.deepEqual(five.input.urlsText.split('\n'), imageUrls.slice(0, 5));
  const ten = prepareShopifyBulkInput(csv, 10);
  assert.equal(ten.deferred, 1);
  assert.equal(ten.input.maxFiles, 10);
  assert.throws(() => prepareShopifyBulkInput(csv, 0), /batch size/);
});

test('prepares the remaining batch without ZIP-covered images and retains failures', () => {
  const urls = Array.from({ length: 6 }, (_, index) => `https://cdn.shopify.com/image-${index + 1}.jpg`);
  const csv = `Image Src\n${urls.join('\n')}\n`;
  const prior = [
    { sourceUrl: urls[0], status: 'downloaded', zipEntryPath: 'image-1.webp' },
    { sourceUrl: urls[1], status: 'deduplicated', duplicateOfUrl: urls[0] },
    { sourceUrl: urls[2], status: 'failed' },
    { sourceUrl: urls[3], status: 'downloaded', zipEntryPath: null },
    { sourceUrl: urls[4], status: 'deduplicated', duplicateOfUrl: urls[3] },
  ];
  const prepared = prepareShopifyBulkInput(csv, 3, prior);
  assert.equal(prepared.completed, 2);
  assert.equal(prepared.count, 3);
  assert.equal(prepared.deferred, 1);
  assert.equal(prepared.input.maxFiles, 3);
  assert.deepEqual(prepared.input.urlsText.split('\n'), urls.slice(2, 5));
});

test('prepares a custom-sized batch after excluding files already archived', () => {
  const urls = Array.from({ length: 60 }, (_, index) => `https://cdn.shopify.com/image-${index + 1}.jpg`);
  const csv = `Image Src\n${urls.join('\n')}\n`;
  const earlierBatch = urls.slice(0, 15).map((sourceUrl, index) => ({
    sourceUrl, status: 'downloaded', zipEntryPath: `image-${index + 1}.webp`,
  }));

  const prepared = prepareShopifyBulkInput(csv, 23, earlierBatch);
  assert.equal(prepared.completed, 15);
  assert.equal(prepared.count, 23);
  assert.equal(prepared.deferred, 22);
  assert.equal(prepared.input.maxFiles, 23);
  assert.deepEqual(prepared.input.urlsText.split('\n'), urls.slice(15, 38));
  assert.throws(() => prepareShopifyBulkInput(csv, 23.5), /batch size/);
  assert.throws(() => prepareShopifyBulkInput(csv, 50001), /batch size/);
});

test('resumes the catalog after missing links while preserving transient failures and explicit retries', async () => {
  const [absent, gone, temporary, untried] = ['missing', 'gone', 'busy', 'new'].map(name => `https://example.test/${name}.jpg`);
  const { dispatch, elements, nodes } = setupShopifyForm();
  elements.pastedCsv.value = `Image Src\n${[absent, gone, temporary, untried].join('\n')}`;
  elements.batchSize.value = '2';
  elements.archiveMode.value = 'webp';
  elements.previousDataset.files = [{ name: 'earlier.json', async text() {
    return JSON.stringify([
      { sourceUrl: absent, status: 'failed', httpStatus: 404 },
      { sourceUrl: gone, status: 'failed', httpStatus: 410 },
      { sourceUrl: temporary, status: 'failed', httpStatus: 503 },
    ]);
  } }];
  const output = nodes.get('#shopify-csv-json');
  const status = nodes.get('#shopify-csv-status');
  await dispatch('#shopify-csv-form', 'submit');
  assert.deepEqual(JSON.parse(output.value).urlsText.split('\n'), [temporary, untried]);
  assert.match(status.textContent, /2 URLs returned 404 or 410/);

  elements.retryMissingUrls.checked = true;
  await dispatch('#shopify-csv-form', 'submit');
  assert.deepEqual(JSON.parse(output.value).urlsText.split('\n'), [absent, gone]);
  assert.equal(JSON.parse(output.value).maxTotalChargeUsd, 0.40);

  elements.pastedCsv.value = `Image Src\n${absent}\n${gone}`;
  elements.retryMissingUrls.checked = false;
  await dispatch('#shopify-csv-form', 'submit');
  assert.equal(output.value, '');
  assert.match(status.textContent, /2 URLs returned 404 or 410/);
  assert.doesNotMatch(status.textContent, /cover all/);
});

test('uses the latest origin response across exports and ignores later budget-only rows', () => {
  const url = 'https://example.test/repaired.png';
  const csv = `Image Src\n${url}`;
  const previous = { archives: [
    { name: 'repaired.json', rows: [{ sourceUrl: url, status: 'downloaded', httpStatus: 200, processedAt: '2026-12-09T02:00:00Z' }] },
    { name: 'earlier.json', rows: [{ sourceUrl: url, status: 'failed', httpStatus: 404, processedAt: '2026-12-09T01:00:00Z' }] },
    { name: 'capacity.json', rows: [{ sourceUrl: url, status: 'budget_skipped', httpStatus: null, processedAt: '2026-12-09T03:00:00Z' }] },
  ] };
  assert.equal(prepareShopifyBulkInput(csv, null, previous).input.urlsText, url);
  previous.archives.shift();
  const blocked = prepareShopifyBulkInput(csv, null, previous);
  assert.equal(blocked.input, null);
  assert.equal(blocked.unavailable, 1);
  assert.equal(blocked.completed, 0);
});

test('passes the chosen Actor event cap for both archive modes and rejects invalid amounts', () => {
  const csv = 'Image Src\nhttps://cdn.shopify.com/sample.jpg\n';
  assert.equal(prepareShopifyBulkInput(csv, 1, null, 'webp', 0.25).input.maxTotalChargeUsd, 0.25);
  assert.equal(prepareShopifyBulkInput(csv, 1, null, 'original', 1.13).input.maxTotalChargeUsd, 1.13);
  assert.equal(prepareShopifyBulkInput(csv, 1).input.maxTotalChargeUsd, undefined);
  for (const limit of [0, 0.004, 0.251, 1000.01, NaN, Infinity]) {
    assert.throws(() => prepareShopifyBulkInput(csv, 1, null, 'webp', limit), /charge limit/);
  }
});

test('suppresses a redundant Actor input when the previous ZIP covers the catalog', () => {
  const sample = readFileSync(new URL('../samples/catalog-product-images.csv', import.meta.url), 'utf8');
  const dataset = JSON.parse(readFileSync(new URL('../docs/sample-outputs/catalog-webp-dataset.json', import.meta.url), 'utf8'));
  const prepared = prepareShopifyBulkInput(sample, null, dataset);
  assert.equal(prepared.completed, 2);
  assert.equal(prepared.count, 0);
  assert.equal(prepared.deferred, 0);
  assert.equal(prepared.input, null);
  assert.throws(() => prepareShopifyBulkInput(sample, null, [{ sourceUrl: 'https://example.com/other.jpg', status: 'failed' }]), /no image URLs from this catalog/);
  assert.throws(() => prepareShopifyBulkInput(sample, null, {}), /JSON array/);
});

test('continues after two batches and maps identical entry names to their own ZIPs', () => {
  const a = 'https://cdn.shopify.com/a/photo.jpg';
  const b = 'https://cdn.shopify.com/b/photo.jpg';
  const duplicate = 'https://cdn.shopify.com/b/copy.jpg';
  const missing = 'https://cdn.shopify.com/c/missing.jpg';
  const csv = `Handle,SKU,Image Src\ntee,00105,${a}\ntee,00105,${b}\ntee,00105,${duplicate}\ntee,00105,${missing}\n`;
  const archives = [
    { name: 'batch-one.json', rows: [
      { sourceUrl: a, status: 'downloaded', zipEntryPath: 'photo.webp' },
      { sourceUrl: b, status: 'failed' },
    ] },
    { name: 'batch-two.json', rows: [
      { sourceUrl: b, status: 'downloaded', zipEntryPath: 'photo.webp' },
      { sourceUrl: duplicate, status: 'deduplicated', duplicateOfUrl: b },
      { sourceUrl: missing, status: 'failed' },
    ] },
  ];
  const prepared = prepareShopifyBulkInput(csv, null, { archives });
  assert.equal(prepared.completed, 3);
  assert.equal(prepared.input.urlsText, missing);
  const mapped = buildShopifyArchiveMap(csv, { archives });
  assert.equal(mapped.matched, 3);
  assert.equal(mapped.unmatched, 1);
  assert.match(mapped.csv, /a\/photo\.jpg","photo\.webp","downloaded","1\. batch-one\.json"/);
  assert.match(mapped.csv, /b\/photo\.jpg","photo\.webp","downloaded","2\. batch-two\.json"/);
  assert.match(mapped.csv, /b\/copy\.jpg","photo\.webp","deduplicated","2\. batch-two\.json"/);
  assert.match(mapped.csv, /c\/missing\.jpg","","failed",""/);
  assert.throws(() => buildShopifyArchiveMap(csv, { archives: [{ name: 'bad', rows: {} }] }), /JSON array/);
});

test('reads Shopify product and variant image columns with quoted, multiline and BOM fields', () => {
  const first = 'https://cdn.shopify.com/image.png?token=A%2FZ&crop=left,right';
  const variant = 'https://cdn.shopify.com/variant.png?width=1200';
  const csv = '\uFEFFURL handle,Title,Product image URL,Variant image URL\r\n'
    + `shirt,"Shirt, size ""L""\r\nblue","${first}",${variant}\r\n`
    + `shirt,Another row,"${first}",\r\n`
    + 'shirt,Invalid,file:///image.png,https://user:password@cdn.shopify.com/private.png\r\n';
  const prepared = prepareShopifyBulkInput(csv);
  assert.deepEqual(prepared.input.urlsText.split('\n'), [first, variant]);
  assert.equal(prepared.duplicates, 1);
  assert.equal(prepared.invalid, 2);
});

test('rejects incomplete quotes, missing image columns and exports without usable URLs', () => {
  assert.throws(() => prepareShopifyBulkInput('Image Src\n"https://cdn.shopify.com/unclosed'), /quoted field/);
  assert.throws(() => prepareShopifyBulkInput('Product name,Price\nTee,10'), /Product image URL/);
  assert.throws(() => prepareShopifyBulkInput('Variant Image\nfile:///image.png'), /No HTTP or HTTPS/);
});

test('maps shared and content-deduplicated images to their actual ZIP entry for every Shopify reference', () => {
  const shared = 'https://cdn.shopify.com/shared.jpg';
  const duplicate = 'https://cdn.shopify.com/other-name.jpg';
  const failed = 'https://cdn.shopify.com/missing.jpg';
  const csv = `URL handle,Variant SKU,Product image URL,Variant image URL\nfirst,00105,${shared},${duplicate}\nsecond,00106,${shared},${failed}\n`;
  const dataset = [
    { sourceUrl: shared, status: 'downloaded', zipEntryPath: 'listing/shared-2.webp' },
    { sourceUrl: duplicate, status: 'deduplicated', duplicateOfUrl: shared },
    { sourceUrl: failed, status: 'failed', filename: 'missing.webp' },
  ];
  const mapped = buildShopifyArchiveMap(csv, dataset);
  assert.equal(mapped.matched, 3);
  assert.equal(mapped.unmatched, 1);
  assert.match(mapped.csv, /"first","00105","variant image url","[^"]+","listing\/shared-2\.webp","deduplicated"/);
  assert.match(mapped.csv, /"second","00106","product image url","[^"]+","listing\/shared-2\.webp","downloaded"/);
  assert.match(mapped.csv, /"[^"]*missing\.jpg","","failed"/);
});

test('preserves missing references and neutralizes formula-like CSV values', () => {
  const csv = 'Handle,SKU,Image Src\n"=1+1",00105,https://cdn.shopify.com/missing.jpg\n';
  const mapped = buildShopifyArchiveMap(csv, []);
  assert.equal(mapped.matched, 0);
  assert.equal(mapped.unmatched, 1);
  assert.match(mapped.csv, /"'=1\+1","00105","image src","[^"]+","","not_in_dataset"/);
  assert.throws(() => buildShopifyArchiveMap(csv, { items: [] }), /JSON array/);
});

test('keeps each product image position and alt text without attaching them to variant references', () => {
  const back = 'https://cdn.shopify.com/back.jpg';
  const front = 'https://cdn.shopify.com/front.jpg';
  const csv = 'URL handle,Variant SKU,Product image URL,Image position,Image alt text,Variant image URL\n'
    + `tee,00105,${back},2,"Back view, size ""L""",${front}\n`
    + `tee,,${front},1,Front view,\n`;
  const map = buildShopifyArchiveMap(csv, { archives: [
    { name: 'batch-one.json', rows: [{ sourceUrl: back, status: 'downloaded', zipEntryPath: 'back.jpg', imageOptimized: false }] },
    { name: 'batch-two.json', rows: [{ sourceUrl: front, status: 'downloaded', zipEntryPath: 'front.jpg', imageOptimized: false }] },
  ] }, 'original');
  const [header, ...rows] = readCsvRows(map.csv);
  assert.deepEqual(header, ['Handle', 'SKU', 'Image column', 'Source URL', 'ZIP entry', 'Status', 'Dataset export', 'Image position', 'Image alt text']);
  assert.deepEqual(rows.map(row => [row[1], row[2], ...row.slice(6)]), [
    ['00105', 'product image url', '1. batch-one.json', '2', 'Back view, size "L"'],
    ['00105', 'variant image url', '2. batch-two.json', '', ''],
    ['', 'product image url', '2. batch-two.json', '1', 'Front view'],
  ]);
  assert.equal(map.matched, 3);

  const legacy = buildShopifyArchiveMap(`Handle,Image Src,Image Alt Text\ntee,${back},=1+1\n`, []);
  const legacyRows = readCsvRows(legacy.csv);
  assert.equal(legacyRows[0].at(-1), 'Image alt text');
  assert.equal(legacyRows[1].at(-1), "'=1+1");
});

test('maps the downloadable Shopify sample dataset and CSV to the sample ZIP paths', () => {
  const sample = readFileSync(new URL('../samples/catalog-product-images.csv', import.meta.url), 'utf8');
  const dataset = JSON.parse(readFileSync(new URL('../docs/sample-outputs/catalog-webp-dataset.json', import.meta.url), 'utf8'));
  const mapped = buildShopifyArchiveMap(sample, dataset);
  assert.equal(mapped.matched, 3);
  assert.equal(mapped.unmatched, 0);
  assert.equal(mapped.csv.match(/"00105"/g).length, 3);
  assert.equal(mapped.csv.match(/"structmint-hub-screenshot\.webp"/g).length, 2);
  assert.equal(mapped.csv.match(/"pdf-structured-tables-watch\.webp"/g).length, 1);

  const withSizes = buildShopifyArchiveMap(sample, dataset, 'webp', '', 600);
  const [header, ...rows] = readCsvRows(withSizes.csv);
  assert.deepEqual(header.slice(-4), ['Image width (px)', 'Image height (px)', 'Minimum (px)', 'Image size']);
  assert.deepEqual(withSizes.sizeReview, { below: 1, unknown: 0 });
  assert.deepEqual(rows.map(row => row.slice(-4)), [
    ['1200', '750', '600', 'Meets minimum'],
    ['512', '512', '600', 'Below minimum'],
    ['1200', '750', '600', 'Meets minimum'],
  ]);
  assert.equal(mapped.sizeReview, undefined);
});

test('checks both recorded dimensions of the matched file, including deduplicated references', () => {
  const first = 'https://example.test/first.png';
  const duplicate = 'https://example.test/duplicate.png';
  const equal = 'https://example.test/equal.png';
  const unknown = 'https://example.test/old.png';
  const missing = 'https://example.test/missing.png';
  const csv = `Handle,Image Src\nproduct,${first}\nproduct,${duplicate}\nproduct,${equal}\nproduct,${unknown}\nproduct,${missing}`;
  const rows = [
    { sourceUrl: first, status: 'downloaded', zipEntryPath: 'first.webp', imageWidth: 800, imageHeight: 480 },
    { sourceUrl: duplicate, status: 'deduplicated', duplicateOfUrl: first },
    { sourceUrl: equal, status: 'downloaded', zipEntryPath: 'equal.webp', imageWidth: 501, imageHeight: 500 },
    { sourceUrl: unknown, status: 'downloaded', zipEntryPath: 'old.webp', imageWidth: 800 },
  ];
  const map = buildShopifyArchiveMap(csv, rows, 'webp', '', 500);
  assert.deepEqual(map.sizeReview, { below: 2, unknown: 2 });
  assert.deepEqual(readCsvRows(map.csv).slice(1).map(row => row.slice(-4)), [
    ['800', '480', '500', 'Below minimum'],
    ['800', '480', '500', 'Below minimum'],
    ['501', '500', '500', 'Meets minimum'],
    ['800', '', '500', 'Unknown'],
    ['', '', '500', 'Unknown'],
  ]);
  assert.throws(() => buildShopifyArchiveMap(csv, rows, 'webp', '', 0), /positive whole number/);
});

test('optionally distinguishes ZIP listings from paths reported in Dataset JSON', () => {
  const csv = 'Handle,Variant SKU,Image Src\ntee,00105,https://example.net/a.png\ntee,00105,https://example.net/b.png\ntee,00105,https://example.net/c.png';
  const dataset = [
    { sourceUrl: 'https://example.net/a.png', status: 'downloaded', zipEntryPath: 'a.webp' },
    { sourceUrl: 'https://example.net/b.png', status: 'downloaded', zipEntryPath: 'b.webp' },
  ];
  const legacy = buildShopifyArchiveMap(csv, dataset);
  assert.equal(legacy.zipReview, undefined);
  assert.doesNotMatch(legacy.csv, /ZIP listing/);
  const checked = buildShopifyArchiveMap(csv, dataset, null, '', null, new Set(['a.webp', 'different.webp']));
  assert.equal(checked.matched, 2);
  assert.equal(checked.unmatched, 1);
  assert.deepEqual(checked.zipReview, { present: 1, missing: 1 });
  const rows = readCsvRows(checked.csv);
  assert.deepEqual(rows.slice(1).map(row => row.slice(-3)), [
    ['a.webp', 'downloaded', 'Listed in ZIP'],
    ['b.webp', 'downloaded', 'Path missing from ZIP'],
    ['', 'not_in_dataset', 'No path reported'],
  ]);
});

test('checks a retained ZIP before confirming completion or preparing another batch', async () => {
  const { dispatch, elements, nodes } = setupShopifyForm();
  const sample = readFileSync(new URL('../samples/catalog-product-images.csv', import.meta.url), 'utf8').trimEnd();
  const exportText = readFileSync(new URL('../docs/sample-outputs/catalog-webp-dataset.json', import.meta.url), 'utf8');
  const correct = new Blob([readFileSync(new URL('../docs/sample-outputs/catalog-webp-preview.zip', import.meta.url))]);
  const wrong = new Blob([readFileSync(new URL('../docs/sample-outputs/one-webp-mcp-sample.zip', import.meta.url))]);
  const exported = { name: 'catalog-export.json', text: async () => exportText };
  const nextImage = 'https://example.test/new-catalog-image.png';
  elements.pastedCsv.value = sample + '\n' + ['vendor-product', nextImage].join(',');
  elements.archiveMode.value = 'webp';
  elements.eventCapUsd.value = '0.05';
  elements.previousDataset.files = [exported];
  elements.previousZip = { files: [correct] };
  const output = nodes.get('#shopify-csv-json');
  const mcp = nodes.get('#shopify-csv-mcp-json');
  const status = nodes.get('#shopify-csv-status');
  await dispatch('#shopify-csv-form', 'submit');
  assert.match(status.textContent, /lists all 2 reported file paths/);
  assert.equal(JSON.parse(output.value).urlsText, nextImage);
  assert.equal(JSON.parse(mcp.value).callOptions.maxTotalChargeUsd, 0.05);

  elements.previousZip.files = [wrong];
  await dispatch('#shopify-csv-form', 'submit');
  assert.match(status.textContent, /missing 1 of 2 files/);
  assert.equal(output.value, '');
  assert.equal(mcp.value, '');

  elements.previousZip.files = [correct];
  elements.previousDataset.files = [exported, exported];
  await dispatch('#shopify-csv-form', 'submit');
  assert.match(status.textContent, /cannot uniquely match/);
  assert.equal(output.value, '');

  elements.previousDataset.files = [exported];
  elements.pastedCsv.value = sample;
  await dispatch('#shopify-csv-form', 'submit');
  assert.match(status.textContent, /cover all 2 unique images.*lists all 2 reported file paths/);
  assert.equal(output.value, '');

  elements.previousDataset.files = [{ name: 'overview.json', text: async () => JSON.stringify([
    { sourceUrl: nextImage, status: 'downloaded' },
  ]) }];
  await dispatch('#shopify-csv-form', 'submit');
  assert.match(status.textContent, /contains no ZIP paths.*All fields/);
  assert.equal(output.value, '');
});

test('requires an export that accounts for every entry in the retained ZIP', async () => {
  const { dispatch, elements, nodes } = setupShopifyForm();
  const rows = JSON.parse(readFileSync(new URL('../docs/sample-outputs/catalog-webp-dataset.json', import.meta.url), 'utf8'));
  const downloaded = rows.filter(row => row.status === 'downloaded');
  assert.equal(downloaded.length, 2);
  const first = downloaded.find(row => row.zipEntryPath === 'pdf-structured-tables-watch.webp');
  const second = downloaded.find(row => row !== first);
  assert.ok(first);
  assert.ok(second);
  const oneRow = { name: 'catalog-export.json', text: async () => JSON.stringify([first]) };
  const bothRows = { name: 'catalog-export.json', text: async () => JSON.stringify(rows) };
  const fullZip = new Blob([readFileSync(new URL('../docs/sample-outputs/catalog-webp-preview.zip', import.meta.url))]);
  const shortZip = new Blob([readFileSync(new URL('../docs/sample-outputs/one-webp-mcp-sample.zip', import.meta.url))]);
  elements.pastedCsv.value = readFileSync(new URL('../samples/catalog-product-images.csv', import.meta.url), 'utf8');
  elements.archiveMode.value = 'webp';
  elements.eventCapUsd.value = '0.05';
  elements.previousDataset.files = [oneRow];
  elements.previousZip = { files: [fullZip] };
  const status = nodes.get('#shopify-csv-status');
  const output = nodes.get('#shopify-csv-json');
  const mcp = nodes.get('#shopify-csv-mcp-json');

  await dispatch('#shopify-csv-form', 'submit');
  assert.match(status.textContent, /more files than catalog-export\.json.*every row with All fields/);
  assert.equal(output.value, '');
  assert.equal(mcp.value, '');

  elements.previousZip.files = [shortZip];
  await dispatch('#shopify-csv-form', 'submit');
  assert.match(status.textContent, /ZIP lists all 1 reported file paths?/);
  assert.equal(JSON.parse(output.value).urlsText, second.sourceUrl);
  assert.equal(JSON.parse(mcp.value).input.urlsText, second.sourceUrl);
  assert.equal(JSON.parse(mcp.value).callOptions.maxTotalChargeUsd, 0.05);

  elements.previousDataset.files = [bothRows];
  elements.previousZip.files = [fullZip];
  await dispatch('#shopify-csv-form', 'submit');
  assert.match(status.textContent, /cover all 2 unique images/);
  assert.equal(output.value, '');
  assert.equal(mcp.value, '');
});


test('checks multiple retained ZIPs in any selection order without including archived or missing URLs', async () => {
  const { dispatch, elements, nodes } = setupShopifyForm();
  const sample = readFileSync(new URL('../samples/catalog-product-images.csv', import.meta.url), 'utf8').trimEnd();
  const rows = JSON.parse(readFileSync(new URL('../docs/sample-outputs/catalog-webp-dataset.json', import.meta.url), 'utf8'));
  const publicOutput = { name: 'catalog-export.json', text: async () => JSON.stringify(rows) };
  const singleRow = rows.find(row => row.status === 'downloaded' && row.zipEntryPath === 'pdf-structured-tables-watch.webp');
  assert.ok(singleRow);
  const archived = 'https://example.test/other-vendor-image.webp';
  const smallerOutput = { name: 'vendor-export.json', text: async () => JSON.stringify([{ ...singleRow, sourceUrl: archived }]) };
  const absent = 'https://example.test/unavailable.png';
  const failedRun = { name: 'missing.json', text: async () => JSON.stringify([{ sourceUrl: absent, status: 'failed', httpStatus: 404 }]) };
  const remaining = 'https://example.test/remaining.png';
  const fullZip = new Blob([readFileSync(new URL('../docs/sample-outputs/catalog-webp-preview.zip', import.meta.url))]);
  const shortZip = new Blob([readFileSync(new URL('../docs/sample-outputs/one-webp-mcp-sample.zip', import.meta.url))]);
  elements.pastedCsv.value = sample + '\n' + [['from-another-run', archived], ['missing', absent], ['remaining', remaining]]
    .map(row => row.join(',')).join('\n');
  elements.archiveMode.value = 'webp';
  elements.eventCapUsd.value = '0.05';
  elements.previousDataset.files = [publicOutput, failedRun, smallerOutput];
  elements.previousZip = { files: [shortZip, fullZip] };
  const status = nodes.get('#shopify-csv-status');
  const output = nodes.get('#shopify-csv-json');
  const mcp = nodes.get('#shopify-csv-mcp-json');
  await dispatch('#shopify-csv-form', 'submit');
  assert.match(status.textContent, /Skipped 3 unique images.*1 URL returned 404.*2 ZIPs list all 3 reported file paths/);
  assert.equal(JSON.parse(output.value).urlsText, remaining);
  assert.equal(JSON.parse(mcp.value).callOptions.maxTotalChargeUsd, 0.05);

  elements.previousZip.files = [shortZip];
  await dispatch('#shopify-csv-form', 'submit');
  assert.match(status.textContent, /No selected ZIP lists every path in catalog-export\.json/);
  assert.equal(output.value, '');
  assert.equal(mcp.value, '');

  elements.previousZip.files = [fullZip, shortZip, shortZip];
  await dispatch('#shopify-csv-form', 'submit');
  assert.match(status.textContent, /cannot uniquely match vendor-export\.json/);
  assert.equal(output.value, '');
  assert.equal(mcp.value, '');

  elements.previousDataset.files = [publicOutput, failedRun];
  elements.previousZip.files = [shortZip, fullZip];
  await dispatch('#shopify-csv-form', 'submit');
  assert.match(status.textContent, /Some selected ZIPs have no matching Output JSON/);
  assert.equal(output.value, '');
});


test('keeps budget-skipped images pending when another run already delivered a ZIP', async () => {
  const { dispatch, elements, nodes } = setupShopifyForm();
  const sample = readFileSync(new URL('../samples/catalog-product-images.csv', import.meta.url), 'utf8').trimEnd();
  const rejected = 'https://example.test/back-of-product.jpg';
  const savedRows = readFileSync(new URL('../docs/sample-outputs/catalog-webp-dataset.json', import.meta.url), 'utf8');
  const savedZip = new Blob([readFileSync(new URL('../docs/sample-outputs/catalog-webp-preview.zip', import.meta.url))]);
  const savedExport = { name: 'saved.json', text: async () => savedRows };
  const receipt = { sourceUrl: rejected, status: 'budget_skipped', httpStatus: 200, zipEntryPath: null };
  elements.pastedCsv.value = sample + '\n' + ['vendor-product', rejected].join(',');
  elements.archiveMode.value = 'webp';
  elements.eventCapUsd.value = '0.07';
  elements.previousZip = { files: [savedZip] };
  const secondExport = { name: 'capped.json', text: async () => JSON.stringify([receipt]) };
  elements.previousDataset.files = [savedExport, secondExport];

  await dispatch('#shopify-csv-form', 'submit');
  const input = nodes.get('#shopify-csv-json');
  const status = nodes.get('#shopify-csv-status');
  assert.match(status.textContent, /Skipped 2 unique images.*ZIP lists all 2 reported file paths/);
  assert.equal(JSON.parse(input.value).urlsText, rejected);
  assert.equal(JSON.parse(input.value).maxTotalChargeUsd, 0.07);

  receipt.status = 'downloaded';
  await dispatch('#shopify-csv-form', 'submit');
  assert.match(status.textContent, /capped.json contains no ZIP paths/);
  assert.equal(input.value, '');
});


test('maps reported private bucket objects, existing keys, and duplicates to the right Shopify products', () => {
  const csv = [
    'Handle,SKU,Image Src',
    'shirt,00105,https://example.test/front.png',
    'variant,00106,https://example.test/copy.png',
    'pants,00107,https://example.test/back.png',
    'missing,00108,https://example.test/unavailable.png',
    'watched,00109,https://example.test/watched.png',
  ].join('\n');
  const rows = [
    { sourceUrl: 'https://example.test/front.png', status: 'downloaded',
      cloudProvider: 'cloudflare-r2', cloudBucket: 'private-catalog', cloudKey: 'catalog/Áo, xanh.webp' },
    { sourceUrl: 'https://example.test/copy.png', status: 'deduplicated', duplicateOfUrl: 'https://example.test/front.png' },
    { sourceUrl: 'https://example.test/back.png', status: 'bucket_skipped',
      cloudProvider: 'aws-s3', cloudBucket: 'private-images', cloudKey: 'products/back.webp' },
    { sourceUrl: 'https://example.test/unavailable.png', status: 'failed',
      cloudProvider: 'aws-s3', cloudBucket: 'private-images', cloudKey: 'products/unavailable.webp' },
    { sourceUrl: 'https://example.test/watched.png', status: 'watch_skipped' },
  ];
  const dataset = { archives: [{ name: 'catalog-run.json', rows }] };
  const result = buildShopifyArchiveMap(csv, dataset, null, '', null, null, 'bucket');
  assert.deepEqual({ matched: result.matched, unmatched: result.unmatched, ambiguous: result.ambiguous },
    { matched: 3, unmatched: 2, ambiguous: 0 });
  const output = readCsvRows(result.csv);
  assert.deepEqual(output[0].slice(4), ['Cloud provider', 'Bucket', 'Object key', 'Status', 'Dataset export']);
  assert.equal(output[1][1], '00105');
  assert.deepEqual(output.slice(1).map(cells => cells.slice(4)), [
    ['cloudflare-r2', 'private-catalog', 'catalog/Áo, xanh.webp', 'downloaded', '1. catalog-run.json'],
    ['cloudflare-r2', 'private-catalog', 'catalog/Áo, xanh.webp', 'deduplicated', '1. catalog-run.json'],
    ['aws-s3', 'private-images', 'products/back.webp', 'bucket_skipped', '1. catalog-run.json'],
    ['', '', '', 'failed', ''],
    ['', '', '', 'watch_skipped', ''],
  ]);
});

test('withholds conflicting bucket keys and keeps an unchanged destination across run exports', () => {
  const firstUrl = 'https://example.test/a.png';
  const secondUrl = 'https://example.test/b.png';
  const csv = `Handle,Image Src\na,${firstUrl}\nb,${secondUrl}`;
  const defaults = { status: 'downloaded', cloudProvider: 'cloudflare-r2', cloudBucket: 'private-catalog' };
  const initial = [
    { ...defaults, sourceUrl: firstUrl, cloudKey: 'v1/a.webp' },
    { ...defaults, sourceUrl: secondUrl, cloudKey: 'v1/b.webp' },
  ];
  const changed = { ...initial[0], cloudKey: 'v2/a.webp' };
  const dataset = { archives: [
    { name: 'initial.json', rows: initial },
    { name: 'check.json', rows: [changed, { ...initial[1], status: 'bucket_skipped' }] },
    { name: 'third.json', rows: [changed] },
  ] };
  const result = buildShopifyArchiveMap(csv, dataset, null, '', null, null, 'bucket');
  assert.equal(result.ambiguous, 1);
  assert.equal(result.matched, 1);
  assert.deepEqual(readCsvRows(result.csv).slice(1).map(cells => cells.slice(4)), [
    ['', '', '', 'ambiguous_bucket', ''],
    ['cloudflare-r2', 'private-catalog', 'v1/b.webp', 'downloaded', '1. initial.json'],
  ]);
});
