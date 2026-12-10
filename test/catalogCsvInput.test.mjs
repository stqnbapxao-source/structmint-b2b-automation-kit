import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { catalogLaunchUrl, catalogWorkbookJson, combineCatalogCsv, inspectCatalogCsv, mountCatalogCsvInput, previewCatalogMatches, previewDifyCatalogMatches } from '../docs/catalog-csv-input.mjs';

test('prepares a workbook with exact column names, original CSV text and no sample records', () => {
  const csv = '\uFEFFItem Code, title ,price\r\n00105,"Tee, Blue\nCotton",\r\n00105,Blue,19.99\r\n,,\r\n';
  const catalog = inspectCatalogCsv(csv);
  assert.deepEqual(catalog.columns, ['Item Code', 'title', 'price']);
  assert.equal(catalog.rowCount, 2);
  assert.deepEqual(JSON.parse(catalogWorkbookJson(catalog, 'Item Code')), {
    records: [], csvText: csv, mode: 'generic', dedupeKeys: ['Item Code'],
    caseSensitive: true, normalizeUrls: false, survivorship: 'most-complete', exportFormat: 'xlsx',
  });
  assert.throws(() => catalogWorkbookJson(catalog, 'item code'), /matching columns/);
  assert.throws(() => catalogWorkbookJson(catalog, 'Item Code', 'latest'), /supported duplicate row priority/);
});

test('previews different photos under one SKU and tracks incomplete keys', () => {
  const csv = 'sku,Image Src,title\n00105,photo-a,first\n00105,photo-b,second\n00105, photo-a ,repeat\n00105,,caption\n00105,,repeat caption\n,,unkeyed first\n,,unkeyed second';
  const catalog = inspectCatalogCsv(csv);
  const selection = ['sku', 'Image Src'];
  assert.deepEqual(previewCatalogMatches(catalog, selection), { outputRows: 5, partialKeyRows: 2, blankKeyRows: 2, scientificKeyRows: 0 });
  assert.deepEqual(previewCatalogMatches(catalog, 'sku'), { outputRows: 3, partialKeyRows: 0, blankKeyRows: 2, scientificKeyRows: 0 });
  assert.deepEqual(JSON.parse(catalogWorkbookJson(catalog, selection)).dedupeKeys, selection);
  assert.throws(() => catalogWorkbookJson(catalog, []), /matching columns/);
  const headers = Array.from({ length: 21 }, (_, index) => `c${index}`);
  assert.throws(() => catalogWorkbookJson({ columns: headers, csv: '' }, headers), /up to 20/);
});

test('previews the Dify URL keys while keeping exact keys for the workbook', () => {
  const catalog = inspectCatalogCsv([
    'url,Title',
    'https://www.example.test/Item/?utm_source=one&size=m&variant=2#image,First',
    'http://example.test/item?variant=2&size=m&fbclid=demo,Repeat',
    'https://example.test/item?variant=3&size=m,Distinct',
  ].join('\n'));
  assert.equal(previewCatalogMatches(catalog, 'url').outputRows, 3);
  assert.equal(previewDifyCatalogMatches(catalog, 'url'), 2);
  assert.equal(previewCatalogMatches(catalog, 'url', false).outputRows, 3);
  assert.equal(JSON.parse(catalogWorkbookJson(catalog, 'url')).normalizeUrls, false);
});

test('shows a bounded set of repeated key groups without merging unkeyed rows', () => {
  const source = 'Supplier,sku,Title\nNorth,00105,First\nNorth, 00105 ,Repeat\nSouth,00105,Only\nNorth,,Partial\nNorth,,Repeat partial\n,,Unkeyed\n,,Also unkeyed';
  const catalog = inspectCatalogCsv(source);
  const matches = previewCatalogMatches(catalog, ['Supplier', 'sku'], true, true);
  assert.equal(matches.outputRows, 5);
  assert.equal(matches.duplicateGroupCount, 2);
  assert.deepEqual(matches.duplicateGroups, [
    { values: ['North', '00105'], rowCount: 2 },
    { values: ['North', ''], rowCount: 2 },
  ]);
  const many = inspectCatalogCsv('sku,Title\n' + Array.from({ length: 8 }, (_, index) => `${index},Old\n${index},New`).join('\n'));
  const limited = previewCatalogMatches(many, 'sku', true, true);
  assert.equal(limited.duplicateGroupCount, 8);
  assert.equal(limited.duplicateGroups.length, 5);
  assert.deepEqual(limited.duplicateGroups.map(group => group.values[0]), ['0', '1', '2', '3', '4']);
});

test('rejects catalog keys that the serving Actor would merge even though the preview keeps them separate', () => {
  const blankCollision = inspectCatalogCsv('sku,title\n,Unkeyed\n__unkeyed_0__,Keyed\n,Another unkeyed');
  assert.equal(previewCatalogMatches(blankCollision, 'sku').outputRows, 3);
  assert.throws(() => catalogWorkbookJson(blankCollision, 'sku'), /data rows 1 and 2 would merge/);

  const compoundCollision = inspectCatalogCsv('sku,variant,title\nA\u001fB,C,First\nA,B\u001fC,Second\nA\u001fB,C,Duplicate\nA,,Partial');
  const keys = ['sku', 'variant'];
  assert.equal(previewCatalogMatches(compoundCollision, keys).outputRows, 3);
  assert.throws(() => catalogWorkbookJson(compoundCollision, keys), /data rows 1 and 2 would merge/);

  const valid = inspectCatalogCsv('sku,variant,title\nA\u001fB,C,First\nA\u001fB,C,Repeat\nA,,Partial\n,,Blank\n,,Another blank\n__unkeyed_10__,X,Distinct');
  assert.deepEqual(JSON.parse(catalogWorkbookJson(valid, keys)).dedupeKeys, keys);
  assert.equal(JSON.parse(catalogWorkbookJson(valid, keys)).csvText, valid.csv);
});

test('flags rounded-looking matching keys and preserves their original text', () => {
  const csv = 'order_id;sku;unit_price\n100000000000000001;00105;1.2E+3\n100000000000000002;00105;2.1E+3\n1,000E+17;00105;5.0E+3\n1,000E+17;00105;5.0E+3';
  const catalog = inspectCatalogCsv(csv, ';');
  assert.deepEqual(previewCatalogMatches(catalog, 'order_id'), { outputRows: 3, partialKeyRows: 0, blankKeyRows: 0, scientificKeyRows: 2 });
  assert.equal(previewCatalogMatches(catalog, 'sku').scientificKeyRows, 0);
  assert.deepEqual(inspectCatalogCsv(JSON.parse(catalogWorkbookJson(catalog, 'order_id')).csvText).rows, catalog.rows);
});

test('converts a semicolon-separated Excel export to Actor CSV without changing values', () => {
  const excel = '\uFEFFSKU;Title;Price\r\n00105;"Tee; Blue";12,50\r\n00105;"New ""title""";12,50\r\n';
  const catalog = inspectCatalogCsv(excel, ';');
  assert.deepEqual(catalog.columns, ['SKU', 'Title', 'Price']);
  assert.deepEqual(catalog.rows, [
    ['00105', 'Tee; Blue', '12,50'],
    ['00105', 'New "title"', '12,50'],
  ]);
  assert.deepEqual(previewCatalogMatches(catalog, 'SKU'), { outputRows: 1, partialKeyRows: 0, blankKeyRows: 0, scientificKeyRows: 0 });
  const input = JSON.parse(catalogWorkbookJson(catalog, 'SKU'));
  assert.equal(input.csvText, 'SKU,Title,Price\r\n00105,Tee; Blue,"12,50"\r\n00105,"New ""title""","12,50"');
  assert.deepEqual(inspectCatalogCsv(input.csvText).rows, catalog.rows);
  assert.deepEqual(inspectCatalogCsv(`\uFEFFsep=;\r\n${excel.slice(1)}`).rows, catalog.rows);
});

test('preserves quoted multiline cells when copying tab-separated spreadsheet rows', () => {
  const catalog = inspectCatalogCsv('SKU\tTitle\n00105\t"First line\nSecond line, quoted"', '\t');
  assert.equal(catalog.csv, 'SKU,Title\r\n00105,"First line\nSecond line, quoted"');
  assert.deepEqual(inspectCatalogCsv(catalog.csv).rows, [['00105', 'First line\nSecond line, quoted']]);
  assert.throws(() => inspectCatalogCsv('SKU;Title\n00105;Tee;Blue', ';'), /beyond the header/);
});

test('combines supplier files by named columns, preserves zeros, and previews composite keys', () => {
  const first = 'Supplier,sku,Title\nA,00105,"Cotton, Blue"';
  const second = '\uFEFFsep=;\r\nsku;Price;Supplier\r\n00105;"19,99";A\r\n00105;"20,99";B';
  const catalog = combineCatalogCsv([first, second]);
  assert.deepEqual(catalog.columns, ['Supplier', 'sku', 'Title', 'Price']);
  assert.deepEqual(catalog.rows, [
    ['A', '00105', 'Cotton, Blue', ''],
    ['A', '00105', '', '19,99'],
    ['B', '00105', '', '20,99'],
  ]);
  assert.equal(previewCatalogMatches(catalog, 'sku').outputRows, 1);
  assert.equal(previewCatalogMatches(catalog, ['Supplier', 'sku']).outputRows, 2);
  const input = JSON.parse(catalogWorkbookJson(catalog, ['Supplier', 'sku']));
  assert.deepEqual(inspectCatalogCsv(input.csvText).rows, catalog.rows);
  assert.equal(JSON.parse(catalogWorkbookJson(catalog, ['Supplier', 'sku'], 'first-seen')).survivorship, 'first-seen');
  assert.equal(combineCatalogCsv([first]).csv, first);
});

test('detects the separator of each supplier file before combining matching columns', () => {
  const comma = 'Supplier,sku,Title\nNorth,00105,"Cotton, Blue"';
  const semicolon = 'sku;Price;Supplier\n00105;19,99;North\n00105;20,99;South';
  const tab = 'Supplier\tsku\tTitle\nWest\t00300\tWool';
  const catalog = combineCatalogCsv([comma, semicolon, tab], 'auto');
  assert.deepEqual(catalog.columns, ['Supplier', 'sku', 'Title', 'Price']);
  assert.deepEqual(catalog.rows, [
    ['North', '00105', 'Cotton, Blue', ''],
    ['North', '00105', '', '19,99'],
    ['South', '00105', '', '20,99'],
    ['West', '00300', 'Wool', ''],
  ]);
  assert.equal(previewCatalogMatches(catalog, ['Supplier', 'sku']).outputRows, 3);
  assert.equal(JSON.parse(catalogWorkbookJson(catalog, 'sku')).csvText, catalog.csv);
});

test('asks for an explicit separator when two readings fit', () => {
  const ambiguous = 'sku,price;cost\n00105,19;20';
  assert.throws(() => combineCatalogCsv(['sku,Title\n00001,Tee', ambiguous], 'auto'),
    /CSV file 2:.*choose.*separator/i);
  assert.deepEqual(inspectCatalogCsv(ambiguous, ';').columns, ['sku,price', 'cost']);
  assert.deepEqual(inspectCatalogCsv('sep=;\n' + ambiguous, 'auto').columns, ['sku,price', 'cost']);
  assert.deepEqual(inspectCatalogCsv('sku\n00105', 'auto').rows, [['00105']]);
});

test('rejects ambiguous supplier columns and limits the combined row count and padded size', () => {
  assert.throws(() => combineCatalogCsv(['sku,title\n1,Tee', 'sku,\n2,Blue']), /CSV file 2.*Name every column/);
  const bulk = 'sku\n' + '001\n'.repeat(25_001);
  assert.throws(() => combineCatalogCsv([bulk, bulk]), /combined CSV exceeds 50,000/);
  const headers = Array.from({ length: 400 }, (_, i) => `extra_${i}`).join(',');
  assert.throws(() => combineCatalogCsv([bulk, `${headers}\nvalue`]), /combined CSV exceeds 9 MiB/);
});

test('builds an asynchronous Dataset Merger launch URL only with an exact chosen cap', () => {
  const url = new URL(catalogLaunchUrl(2.17));
  assert.equal(url.origin, 'https://api.apify.com');
  assert.equal(url.pathname, '/v2/actors/structmint~dataset-lead-dedupe-normalizer/runs');
  assert.deepEqual([...url.searchParams], [['waitForFinish', '0'], ['maxTotalChargeUsd', '2.17']]);
  assert.equal(new URL(catalogLaunchUrl(0.01)).searchParams.get('maxTotalChargeUsd'), '0.01');
  for (const cap of [0, NaN, 0.015, -1, Infinity]) assert.equal(catalogLaunchUrl(cap), '');
});

test('previews repeated keys locally and prepares the same capped workbook for Make and MCP', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', () => { throw new Error('The local preview must not use the network'); });
  /** Build the form controls and events used by the CSV preview. @returns {object} Test control. */
  const control = () => ({
    value: '',
    listeners: {},
    /** @param {string} type Event name. @param {Function} listener Handler. @returns {void} */
    addEventListener(type, listener) { this.listeners[type] = listener; },
    /** @returns {void} */
    append() {},
    /** @returns {void} */
    focus() {},
    /** @returns {void} */
    select() { this.selected = true; },
    /** @param {...object} children Replacement children. @returns {void} */
    replaceChildren(...children) { this.children = children; },
    /** @returns {object} Control matched by the preview. */
    querySelector() { return control(); },
    /** @returns {void} */
    dispatchEvent() {},
  });
  const controls = new Map();
  const form = control();
  form.elements = {
    csvFile: { ...control(), files: [] },
    csvText: { ...control(), value: 'sku;Price\n00105;12,50' },
    csvSeparator: { ...control(), value: 'semicolon' },
  };
  controls.set('#catalog-csv-form', form);
  const page = {
    /** @param {string} selector Control selector. @returns {object} Matched control. */
    querySelector(selector) {
      if (!controls.has(selector)) controls.set(selector, control());
      return controls.get(selector);
    },
    createDocumentFragment: control,
    createElement: control,
  };
  mountCatalogCsvInput(page);
  const pricingTier = controls.get('#catalog-csv-tier');
  pricingTier.value = '300';
  const priority = controls.get('#catalog-csv-priority');
  priority.value = 'most-complete';
  const copy = controls.get('#catalog-csv-dify-copy');
  const fallback = controls.get('#catalog-csv-dify-fallback');
  const csv = controls.get('#catalog-csv-dify-text');
  const submit = { /** @returns {void} */ preventDefault() {} };
  await form.listeners.submit(submit);
  await copy.listeners.click();
  assert.equal(fallback.hidden, false);
  assert.equal(csv.selected, true);
  assert.equal(csv.value, 'sku,Price\r\n00105,"12,50"');
  assert.equal(controls.get('#catalog-csv-actions').hidden, true);

  form.elements.csvText.value = 'sku;Title\n00105;' + 'x'.repeat(20_000);
  form.elements.csvText.listeners.input();
  await form.listeners.submit(submit);
  assert.equal(copy.disabled, true);
  assert.match(controls.get('#catalog-csv-status').textContent, /whole catalog in Apify/);
  await copy.listeners.click();
  assert.equal(fallback.hidden, true);
  assert.equal(csv.value, '');

  form.elements.csvText.value = '';
  form.elements.csvSeparator.value = 'auto';
  form.elements.csvFile.files = ['sku,Title\n00105,Tee', 'Price;sku\n19.99;00105'].map((text, index) => ({
    name: index === 0 ? 'first.csv' : 'second.csv',
    size: text.length,
    text: async () => text,
  }));
  form.elements.csvFile.listeners.change();
  await form.listeners.submit(submit);
  assert.match(controls.get('#catalog-csv-status').textContent, /2 input rows across 2 files/);
  assert.equal(controls.get('#catalog-csv-source-order').textContent, 'Merge order: 1. first.csv → 2. second.csv');
  await copy.listeners.click();
  assert.equal(csv.value, 'sku,Title,Price\r\n00105,Tee,\r\n00105,,19.99');

  const files = form.elements.csvFile.files;
  const workbook = readFileSync(new URL('../docs/sample-outputs/catalog-sku-merged.xlsx', import.meta.url));
  form.elements.csvFile.files = [...files, new File([workbook], 'supplier.csv', { type: 'text/csv' })];
  form.elements.csvFile.listeners.change();
  await form.listeners.submit(submit);
  assert.match(controls.get('#catalog-csv-status').textContent, /CSV file 3:.*save the worksheet as CSV UTF-8.*paste the cells/i);
  assert.equal(controls.get('#catalog-csv-fields').hidden, true);
  assert.equal(controls.get('#catalog-csv-actions').hidden, true);
  assert.equal(controls.get('#catalog-csv-json').value, '');
  assert.equal(controls.get('#catalog-csv-make-url').value, '');
  assert.equal(controls.get('#catalog-csv-mcp-json').value, '');
  form.elements.csvFile.files = files;
  await form.listeners.submit(submit);
  assert.match(controls.get('#catalog-csv-status').textContent, /2 input rows across 2 files/);

  form.elements.csvText.value = 'sku;Price\n00201;12,50';
  form.elements.csvSeparator.value = 'semicolon';
  controls.get('#catalog-csv-sample').listeners.click();
  const input = JSON.parse(controls.get('#catalog-csv-json').value);
  assert.deepEqual(input.dedupeKeys, ['Supplier', 'sku']);
  const difyKeys = controls.get('#catalog-csv-dify-keys');
  assert.equal(difyKeys.value, 'Supplier,sku');
  assert.equal(controls.get('#catalog-csv-dify-keys-panel').hidden, false);
  await controls.get('#catalog-csv-dify-keys-copy').listeners.click();
  assert.equal(difyKeys.selected, true);
  assert.match(controls.get('#catalog-csv-status').textContent, /Sample from two suppliers\. The preview keeps 2 of 3 rows/);
  const groupPreview = controls.get('#catalog-csv-group-preview');
  const groupList = controls.get('#catalog-csv-group-list');
  assert.equal(groupPreview.hidden, false);
  assert.equal(groupList.children[0].textContent, 'Supplier = "North" · sku = "00105" (2 input rows)');
  assert.equal(controls.get('#dedupe-cost-form input[name="rows"]').value, 2);
  assert.equal(form.elements.csvText.value, 'sku;Price\n00201;12,50');
  assert.equal(form.elements.csvSeparator.value, 'semicolon');
  assert.equal(form.elements.csvFile.files, files);

  const cap = controls.get('#dedupe-cost-form input[name="capUsd"]');
  const make = controls.get('#catalog-csv-make');
  const makeUrl = controls.get('#catalog-csv-make-url');
  const mcp = controls.get('#catalog-csv-mcp');
  const mcpJson = controls.get('#catalog-csv-mcp-json');
  assert.equal(make.hidden, true);
  assert.equal(makeUrl.value, '');
  assert.equal(mcp.hidden, true);
  assert.equal(mcpJson.value, '');
  cap.validity = { valid: true };
  cap.valueAsNumber = 2.17;
  cap.listeners.input();
  assert.equal(make.hidden, false);
  assert.match(controls.get('#catalog-csv-cap-note').textContent, /\$2\.17/);
  assert.equal(makeUrl.value, catalogLaunchUrl(2.17));
  assert.equal(mcp.hidden, false);
  assert.deepEqual(JSON.parse(mcpJson.value), {
    actor: 'structmint/dataset-lead-dedupe-normalizer',
    input,
    waitSecs: 0,
    callOptions: { memory: 512, maxTotalChargeUsd: 2.17 },
  });
  const keys = controls.get('#catalog-csv-key-options');
  keys.querySelectorAll = () => [{ value: 'sku' }];
  priority.value = 'last-seen';
  priority.listeners.change();
  assert.equal(groupList.children[0].textContent, 'sku = "00105" (3 input rows)');
  assert.equal(request.mock.calls.length, 0);
  const prioritized = JSON.parse(controls.get('#catalog-csv-json').value);
  assert.equal(prioritized.survivorship, 'last-seen');
  assert.deepEqual(JSON.parse(mcpJson.value).input, prioritized);
  assert.equal(makeUrl.value, catalogLaunchUrl(2.17));
  await controls.get('#catalog-csv-make-copy').listeners.click();
  assert.equal(makeUrl.selected, true);
  await controls.get('#catalog-csv-mcp-copy').listeners.click();
  assert.equal(mcpJson.selected, true);
  cap.validity.valid = false;
  cap.listeners.input();
  assert.equal(makeUrl.value, '');
  assert.equal(make.hidden, true);
  assert.equal(mcpJson.value, '');
  assert.equal(mcp.hidden, true);
  cap.validity.valid = true;
  cap.listeners.input();

  await form.listeners.submit(submit);
  assert.match(controls.get('#catalog-csv-status').textContent, /1 input row\./);
  assert.equal(groupPreview.hidden, true);
  assert.deepEqual(groupList.children, []);
  assert.equal(controls.get('#catalog-csv-source-order').hidden, true);
  assert.equal(controls.get('#catalog-csv-json').value, '');
  assert.equal(makeUrl.value, '');
  assert.equal(mcpJson.value, '');

  const rounded = 'order_id,sku\n1.000E+17,00105\n100000000000000002,00105';
  form.elements.csvText.value = rounded;
  form.elements.csvSeparator.value = 'comma';
  form.elements.csvText.listeners.input();
  await form.listeners.submit(submit);
  keys.querySelectorAll = () => [{ value: 'order_id' }];
  keys.listeners.change();
  assert.match(controls.get('#catalog-csv-status').textContent, /scientific notation in 1 row\./);
  assert.equal(JSON.parse(controls.get('#catalog-csv-json').value).csvText, rounded);

  form.elements.csvText.value = 'sku,Title\nAB-12,red\nab-12,blue';
  form.elements.csvText.listeners.input();
  await form.listeners.submit(submit);
  keys.querySelectorAll = () => [{ value: 'sku' }];
  keys.listeners.change();
  assert.match(controls.get('#catalog-csv-dify-match').textContent, /keep 1 row.*keeps 2/);
  assert.equal(JSON.parse(controls.get('#catalog-csv-json').value).caseSensitive, true);
  assert.equal(difyKeys.value, 'sku');

  form.elements.csvText.value = 'url,title\nhttps://www.example.test/Item/?utm_source=demo,First\nhttps://example.test/item,Repeat';
  form.elements.csvText.listeners.input();
  await form.listeners.submit(submit);
  keys.querySelectorAll = () => [{ value: 'url' }];
  keys.listeners.change();
  assert.match(controls.get('#catalog-csv-dify-match').textContent, /Dify would keep 1 row.*keeps 2/);
  assert.equal(difyKeys.value, 'url');
  assert.equal(JSON.parse(controls.get('#catalog-csv-json').value).normalizeUrls, false);

  form.elements.csvText.value = 'key,title\n,Unkeyed\nhttps://__unkeyed_0__,Keyed';
  form.elements.csvText.listeners.input();
  await form.listeners.submit(submit);
  keys.querySelectorAll = () => [{ value: 'key' }];
  keys.listeners.change();
  assert.match(controls.get('#catalog-csv-dify-match').textContent, /data rows 1 and 2 would merge/);
  assert.equal(controls.get('#catalog-csv-dify-keys-panel').hidden, true);
  assert.equal(controls.get('#catalog-csv-actions').hidden, false);
  assert.equal(JSON.parse(controls.get('#catalog-csv-json').value).normalizeUrls, false);

  form.elements.csvText.value = 'sku,title\n,Unkeyed\n__unkeyed_0__,Keyed\n,Another unkeyed';
  form.elements.csvText.listeners.input();
  await form.listeners.submit(submit);
  keys.querySelectorAll = () => [{ value: 'title' }];
  keys.listeners.change();
  assert.notEqual(makeUrl.value, '');
  assert.notEqual(mcpJson.value, '');
  keys.querySelectorAll = () => [{ value: 'sku' }];
  keys.listeners.change();
  assert.match(controls.get('#catalog-csv-status').textContent, /data rows 1 and 2 would merge/);
  assert.equal(controls.get('#catalog-csv-actions').hidden, true);
  assert.equal(controls.get('#catalog-csv-json').value, '');
  assert.equal(makeUrl.value, '');
  assert.equal(mcpJson.value, '');
  assert.equal(controls.get('#catalog-csv-dify-keys-panel').hidden, true);

  form.elements.csvText.value = '"supplier,code",sku\nACME,00105';
  form.elements.csvText.listeners.input();
  await form.listeners.submit(submit);
  keys.querySelectorAll = () => [{ value: 'supplier,code' }];
  keys.listeners.change();
  assert.equal(controls.get('#catalog-csv-dify-keys-panel').hidden, true);
  assert.match(controls.get('#catalog-csv-dify-match').textContent, /cannot accept/);
  assert.deepEqual(JSON.parse(controls.get('#catalog-csv-json').value).dedupeKeys, ['supplier,code']);

  const quote = controls.get('#catalog-csv-quote');
  const useQuote = controls.get('#catalog-csv-use-quote');
  cap.valueAsNumber = 0.35;
  cap.listeners.input();
  form.elements.csvText.value = 'sku,Title\n' + Array.from({ length: 7200 }, (_, index) => `SKU${index},Product`).join('\n');
  form.elements.csvText.listeners.input();
  await form.listeners.submit(submit);
  keys.querySelectorAll = () => [{ value: 'sku' }];
  keys.listeners.change();
  assert.match(quote.textContent, /1,166 of 7,200 rows within the current cap/);
  assert.equal(makeUrl.value, catalogLaunchUrl(0.35));
  pricingTier.value = '250';
  pricingTier.listeners.change();
  assert.match(quote.textContent, /1,399 of 7,200 rows within the current cap/);
  assert.equal(makeUrl.value, catalogLaunchUrl(0.35));
  assert.equal(useQuote.value, '1.81');
  cap.dispatchEvent = () => {
    cap.valueAsNumber = Number(cap.value);
    cap.listeners.input();
  };
  useQuote.listeners.click();
  assert.equal(makeUrl.value, catalogLaunchUrl(1.81));
  assert.equal(JSON.parse(mcpJson.value).callOptions.maxTotalChargeUsd, 1.81);
  assert.match(quote.textContent, /7,200 of 7,200/);
  assert.equal(useQuote.disabled, true);
});


test('reports malformed and ambiguous CSV before an Actor input can be copied', () => {
  assert.throws(() => inspectCatalogCsv('sku,title'), /at least one data row/);
  assert.throws(() => inspectCatalogCsv('sku, sku\n1,1'), /unique/);
  assert.throws(() => inspectCatalogCsv('sku,__proto__\n1,2'), /unique/);
  assert.throws(() => inspectCatalogCsv('sku,title\n1,shirt,blue'), /beyond the header/);
  assert.throws(() => inspectCatalogCsv('sku,title\n1,"unclosed'), /quoted field/);
  assert.deepEqual(inspectCatalogCsv('sku,\n001,Blue').columns, ['sku', 'column_2']);
});

test('checks the input row limit and the byte size of the serialized request', () => {
  const batch = 'sku\n' + '001\n'.repeat(50_000);
  assert.equal(inspectCatalogCsv(batch).rowCount, 50_000);
  assert.throws(() => inspectCatalogCsv(batch + '002'), /50,000/);
  const quoted = 'sku,title\n001,"' + '""'.repeat(2_500_000) + '"';
  assert.throws(() => catalogWorkbookJson({ csv: quoted, columns: ['sku'] }, 'sku'), /9 MiB/);
});
