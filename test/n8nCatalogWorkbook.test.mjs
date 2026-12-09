import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { assertDistinctActorKeys, catalogWorkbookJson, inspectCatalogCsv } from '../docs/catalog-csv-input.mjs';
import { readCsvRows } from '../docs/csv-rows.mjs';

const workflow = JSON.parse(readFileSync(new URL('../workflows/n8n/17-catalog-csv-to-excel-dedupe.json', import.meta.url)));
const nodes = new Map(workflow.nodes.map(node => [node.name, node]));

/**
 * Evaluate an exported n8n expression using the given config.
 * @param {string} expression The serialized n8n parameter expression.
 * @param {object} config The item passed from Workbook Config.
 * @returns {unknown} Evaluated expression value.
 * @throws {Error} If the workflow rejects the configuration.
 */
function evaluate(expression, config) {
  return runInNewContext(expression.slice(3, -2), { $json: config });
}

/**
 * Evaluate the Code node that creates a new run's payload.
 * @param {object} config The input item produced by Workbook Config.
 * @returns {object} The payload, normalized to the current JS realm.
 * @throws {Error} If the Code node rejects the configuration.
 */
function prepareBody(config) {
  const code = nodes.get('Prepare Catalog Input').parameters.jsCode;
  const [result] = runInNewContext(`(() => {${code}})()`, {
    $input: { first: () => ({ json: config }) },
  });
  return JSON.parse(JSON.stringify(result.json.payload));
}

test('the workbook sample starts once, with Header Auth and a separate read-only path', () => {
  assert.equal(workflow.active, false);
  assert.equal(workflow.nodes.filter(node => node.type === 'n8n-nodes-base.scheduleTrigger').length, 0);
  const requests = workflow.nodes.filter(node => node.type === 'n8n-nodes-base.httpRequest');
  assert.equal(requests.filter(node => node.parameters.method === 'POST').length, 1);
  assert.ok(requests.every(node => node.parameters.genericAuthType === 'httpHeaderAuth' && !node.credentials));
  const launch = nodes.get('Start Dedupe Run');
  const serializedUrl = evaluate(launch.parameters.url, { maxTotalChargeUsd: 0.01 });
  assert.equal(new URL(serializedUrl).searchParams.get('maxTotalChargeUsd'), '0.01');
  assert.equal(launch.retryOnFail, false);
  assert.equal(launch.parameters.jsonBody, '={{ $json.payload }}');
  assert.equal(workflow.connections['Existing Apify Run?'].main[1][0].node, 'Prepare Catalog Input');
  assert.equal(workflow.connections['Prepare Catalog Input'].main[0][0].node, launch.name);
  assert.equal(workflow.connections['Existing Apify Run?'].main[0][0].node, 'Keep Apify Run ID');
  assert.equal(workflow.connections['Still Running?'].main[1][0].node, 'Read Workbook Summary');
  assert.equal(workflow.connections['Read Workbook Summary'].main[0][0].node, 'Read Dataset Item Count');
  assert.equal(workflow.connections['Read Dataset Item Count'].main[0][0].node, 'Download Excel Workbook');
  assert.equal(nodes.get('Read Workbook Summary').onError, 'continueRegularOutput');
  const countRequest = nodes.get('Read Dataset Item Count');
  assert.equal(countRequest.onError, 'continueRegularOutput');
  assert.match(countRequest.parameters.url, /\/dataset\/items\?limit=1&fields=_structmint_count_only/);
  assert.deepEqual(countRequest.parameters.options.response.response, { fullResponse: true, responseFormat: 'json' });
  const workbook = nodes.get('Download Excel Workbook');
  assert.match(workbook.parameters.url, /OUTPUT\.xlsx/);
  assert.deepEqual(workbook.parameters.options.response.response, { responseFormat: 'file', outputPropertyName: 'workbook' });
  assert.equal(workflow.connections['Return Workbook and Run ID'].main[0][0].node, 'Complete Dataset?');
  assert.equal(nodes.get('Complete Dataset?').parameters.conditions.conditions[0].leftValue, '={{ $json.datasetReady }}');
});

test('status and download read errors fail with the original run and recovery instructions', () => {
  const receipt = { runId: 'exampleDedupeRun', runUrl: 'https://console.apify.com/view/runs/exampleDedupeRun' };
  const statusNode = nodes.get('Read Apify Run Status');
  const downloadNode = nodes.get('Download Excel Workbook');
  assert.equal(statusNode.onError, 'continueRegularOutput');
  assert.equal(downloadNode.onError, 'continueRegularOutput');

  const apifyError = { json: { error: 'Request failed with status code 403' } };
  for (const name of ['Check Apify Run Status', 'Return Workbook and Run ID']) {
    const script = nodes.get(name).parameters.jsCode;
    const context = {
      $: key => {
        assert.equal(key, 'Keep Apify Run ID');
        return { first: () => ({ json: receipt }) };
      },
      $input: { first: () => apifyError },
    };
    assert.throws(() => runInNewContext(`(() => {${script}})()`, context), error => {
      assert.ok(error.message.includes(receipt.runUrl));
      assert.match(error.message, /existingRunId/);
      assert.ok(!error.message.includes(apifyError.json.error));
      return true;
    });
  }
});

test('returns the workbook binary and reports each count from its own source', () => {
  const receipt = { runId: 'exampleDedupeRun', runUrl: 'https://console.apify.com/view/runs/exampleDedupeRun' };
  const item = { binary: { workbook: { fileName: 'OUTPUT.xlsx' } } };
  const outputs = new Map([
    ['Keep Apify Run ID', receipt],
    ['Read Workbook Summary', {
      billedUnits: 7200,
      data: { uniqueCount: 7200, totalRecordsInDataset: 7200, recordsTruncatedInKvsOutput: true },
    }],
    ['Read Dataset Item Count', { body: [{}], headers: { 'x-apify-pagination-total': '1166' } }],
  ]);
  const render = nodes.get('Return Workbook and Run ID').parameters.jsCode;
  const context = {
    $: name => ({ first: () => ({ json: outputs.get(name) }) }),
    $input: { first: () => item },
  };
  const [result] = runInNewContext(`(() => {${render}})()`, context);
  assert.equal(result.binary, item.binary);
  assert.equal(result.json.runId, receipt.runId);
  assert.equal(result.json.workbookRows, 7200);
  assert.equal(result.json.datasetItems, 1166);
  assert.equal(result.json.datasetHasFewerItems, true);

  outputs.set('Read Dataset Item Count', { body: [], headers: { 'x-apify-pagination-total': '0' } });
  assert.equal(runInNewContext(`(() => {${render}})()`, context)[0].json.datasetItems, 0);
  for (const response of [{ error: 'count unavailable' }, { headers: {} }, { headers: { 'x-apify-pagination-total': '1.5' } }]) {
    outputs.set('Read Dataset Item Count', response);
    const [unavailable] = runInNewContext(`(() => {${render}})()`, context);
    assert.equal(unavailable.binary, item.binary);
    assert.equal(unavailable.json.workbookRows, 7200);
    assert.equal(unavailable.json.datasetItems, null);
    assert.equal(unavailable.json.datasetHasFewerItems, null);
  }
});

test('only a linked successful run with matching nonzero counts supplies a downstream Dataset ID', () => {
  const receipt = { runId: 'exampleDedupeRun', runUrl: 'https://console.apify.com/view/runs/exampleDedupeRun' };
  const datasetId = 'exampleDatasetId';
  const item = { binary: { workbook: { fileName: 'OUTPUT.xlsx' } } };
  const verified = { runId: receipt.runId, shouldPoll: false, datasetId };
  const summary = { actorSlug: 'dataset-lead-dedupe-normalizer', status: 'SUCCEEDED', data: { uniqueCount: 7200 } };
  const script = nodes.get('Return Workbook and Run ID').parameters.jsCode;

  /** Replay the receipt step with one workbook and either usable or incomplete evidence. */
  function render({ linkedRun = verified, output = summary, count = '7200' } = {}) {
    const prior = {
      'Keep Apify Run ID': receipt,
      'Read Workbook Summary': output,
      'Read Dataset Item Count': { headers: { 'x-apify-pagination-total': count } },
    };
    const [result] = runInNewContext(`(() => {${script}})()`, {
      $: name => ({
        first: () => ({ json: prior[name] }),
        itemMatching(index) {
          assert.equal(name, 'Check Apify Run Status');
          assert.equal(index, 0);
          if (!linkedRun) throw new Error('No linked run item');
          return { json: linkedRun };
        },
      }),
      $input: { first: () => item },
    });
    assert.equal(result.binary, item.binary);
    return result.json;
  }

  assert.equal(render().sourceDatasetId, datasetId);
  assert.equal(render().datasetReady, true);
  for (const evidence of [
    { count: '1166' }, { count: '7201' }, { count: 'unavailable' },
    { output: { ...summary, data: { uniqueCount: 0 } }, count: '0' },
    { linkedRun: null }, { linkedRun: { ...verified, shouldPoll: true } },
    { linkedRun: { ...verified, runId: 'unrelatedRunId' } },
    { linkedRun: { ...verified, datasetId: '../unexpected' } },
    { output: { ...summary, actorSlug: 'unrelated-actor' } },
  ]) {
    const result = render(evidence);
    assert.equal(result.sourceDatasetId, null);
    assert.equal(result.datasetReady, false);
  }
});

test('catalog input preserves the leading zeros, and CSV URLs use the configured key', () => {
  const sample = prepareBody({ publicCsvUrl: '', dedupeColumn: 'sku' });
  assert.deepEqual(sample.records.map(record => record.sku), ['00105', '00105']);
  assert.deepEqual(sample.dedupeKeys, ['sku']);
  assert.equal(sample.exportFormat, 'xlsx');
  const csv = prepareBody({ publicCsvUrl: 'https://example.test/catalog.csv', dedupeColumn: 'Item Code' });
  assert.deepEqual(csv.sourceUrls, ['https://example.test/catalog.csv']);
  assert.deepEqual(csv.dedupeKeys, ['Item Code']);
  assert.equal(csv.records, undefined);
  assert.throws(() => prepareBody({ publicCsvUrl: 'file:///etc/passwd', dedupeColumn: 'sku' }), /public HTTP or HTTPS/);
});

test('inline CSV passes unchanged and rejects a second source before launch', () => {
  const csvText = '\uFEFFItem Code,Title\r\n00105,"Tee, Blue"\r\n00105,"  Tee, Blue  "\r\n';
  const fields = { csvText, publicCsvUrl: '', dedupeColumn: ' Item Code ' };
  const inline = prepareBody(fields);
  assert.deepEqual(inline, { mode: 'generic', dedupeKeys: ['Item Code'], survivorship: 'most-complete', exportFormat: 'xlsx', csvText });
  assert.throws(() => prepareBody({ ...fields, publicCsvUrl: 'https://example.test/catalog.csv' }), /Choose one CSV source/);
  const sample = prepareBody({ ...fields, csvText: ' \r\n', dedupeColumn: 'sku' });
  assert.equal(sample.records.length, 2);
});

test('both pasted CSV paths reject malformed later records before the launch body is available', () => {
  const config = Object.fromEntries(nodes.get('Workbook Config').parameters.assignments.assignments.map(field => [field.name, field.value]));
  const validCsv = 'sku,name,weight_g\r\n00105,"Cotton, Blue\ndouble hem",120\r\n00106,Plain Tee,\r\n';
  const prepared = JSON.parse(catalogWorkbookJson(inspectCatalogCsv(validCsv), 'sku'));
  for (const configure of [
    csvText => ({ ...config, csvText }),
    csvText => ({ ...config, workbookInputJson: JSON.stringify({ ...prepared, csvText }) }),
  ]) {
    assert.throws(() => prepareBody(configure(validCsv + '00107,Tee, Blue,220')), /CSV record 4.*header/);
    assert.throws(() => prepareBody(configure(validCsv + '00107,"Tee,220')), /ends inside a quoted field/);
    assert.equal(prepareBody(configure(validCsv)).csvText, validCsv);
  }
  assert.ok(nodes.get('Prepare Catalog Input').parameters.jsCode.includes(readCsvRows.toString().split('\n').join('\n  ')),
    'The self-contained workflow must embed the exact parser used by the Catalog preview.');
  assert.ok(nodes.get('Prepare Catalog Input').parameters.jsCode.includes(assertDistinctActorKeys.toString().split('\n').join('\n  ')),
    'The self-contained workflow must embed the exact collision check used by the Catalog preview.');
});

test('pasted catalogs reject ambiguous headers and legacy key collisions before launch', () => {
  const config = Object.fromEntries(nodes.get('Workbook Config').parameters.assignments.assignments.map(field => [field.name, field.value]));
  const valid = JSON.parse(catalogWorkbookJson(inspectCatalogCsv('sku,variant,title\n00105,A,First'), ['sku', 'variant']));
  for (const [csvText, dedupeKeys, message] of [
    ['sku,sku\nFirst,Second', ['sku'], /unique, usable header/],
    ['sku,title\n00105,First', ['Sku'], /matching columns from the CSV/],
    ['sku,title\n,Unkeyed\n\n__unkeyed_0__,Keyed', ['sku'], /data rows 1 and 2 would merge/],
    ['sku,variant,title\nA\u001fB,C,First\nA,B\u001fC,Second', ['sku', 'variant'], /data rows 1 and 2 would merge/],
  ]) {
    assert.throws(() => prepareBody({
      ...config,
      csvText,
      dedupeColumn: dedupeKeys[0],
      additionalDedupeColumns: dedupeKeys.slice(1).join('\n'),
    }), message);
    assert.throws(() => prepareBody({
      ...config,
      workbookInputJson: JSON.stringify({ ...valid, csvText, dedupeKeys }),
    }), message);
  }
  const csvText = 'sku,title\n,Unkeyed\n__UNKEYED_0__,Keyed\n00105,First\n00105,Duplicate';
  assert.equal(prepareBody({ ...config, csvText }).csvText, csvText);
  assert.throws(() => prepareBody({ ...config, csvText, caseSensitive: false }), /data rows 1 and 2 would merge/);
});

test('accepts multiple exact headers for pasted or URL catalogs and keeps the original sample', () => {
  const config = Object.fromEntries(nodes.get('Workbook Config').parameters.assignments.assignments.map(field => [field.name, field.value]));
  const csvText = 'sku,Image Src,"Style, Code"\n00105,https://example.test/front.jpg,A';
  const additionalDedupeColumns = ' Image Src \r\n\r\nStyle, Code\r\nsku';
  const inline = prepareBody({ ...config, csvText, additionalDedupeColumns });
  assert.deepEqual(inline, { mode: 'generic', dedupeKeys: ['sku', 'Image Src', 'Style, Code'], exportFormat: 'xlsx', survivorship: 'most-complete', caseSensitive: true, normalizeUrls: false, csvText });

  const publicCsvUrl = 'https://example.test/catalog.csv';
  const fetched = prepareBody({ ...config, publicCsvUrl, additionalDedupeColumns });
  assert.deepEqual(fetched.dedupeKeys, inline.dedupeKeys);
  assert.deepEqual(fetched.sourceUrls, [publicCsvUrl]);
  assert.equal(fetched.records, undefined);
  assert.throws(() => prepareBody({ ...config, additionalDedupeColumns }), /Provide a catalog CSV/);
  const extraHeaders = Array.from({ length: 20 }, (_, index) => `field ${index}`).join('\n');
  assert.throws(() => prepareBody({ ...config, csvText, additionalDedupeColumns: extraHeaders }), /up to 20/);
  assert.deepEqual(prepareBody(config).dedupeKeys, ['sku']);
});

test('matches the CSV preview by default and allows explicit case folding and URL normalization', () => {
  const config = Object.fromEntries(nodes.get('Workbook Config').parameters.assignments.assignments.map(field => [field.name, field.value]));
  const csvText = 'sku,Name\nAb01,Shirt\nab01,Tee';
  const exact = prepareBody({ ...config, csvText });
  assert.equal(exact.caseSensitive, true);
  assert.equal(exact.normalizeUrls, false);
  const normalized = prepareBody({ ...config, csvText, caseSensitive: false, normalizeUrls: true });
  assert.equal(normalized.caseSensitive, false);
  assert.equal(normalized.normalizeUrls, true);
  assert.throws(() => prepareBody({ ...config, csvText, caseSensitive: 'true' }), /Set caseSensitive to true or false/);
  assert.throws(() => prepareBody({ ...config, csvText, normalizeUrls: 'false' }), /Set normalizeUrls to true or false/);
});

test('requests the same duplicate-row priority as the catalog preview', () => {
  const config = Object.fromEntries(nodes.get('Workbook Config').parameters.assignments.assignments.map(field => [field.name, field.value]));
  const csvText = 'Supplier,sku,Price\nNorth,00105,19.99\nNorth,00105,24.99\nSouth,00105,20.99';
  const additionalDedupeColumns = 'Supplier';

  for (const survivorship of ['first-seen', 'last-seen', 'most-complete']) {
    const inline = prepareBody({ ...config, csvText, additionalDedupeColumns, survivorship });
    assert.deepEqual(inline.dedupeKeys, ['sku', 'Supplier']);
    assert.equal(inline.survivorship, survivorship);
    const linked = prepareBody({ ...config, publicCsvUrl: 'https://example.test/supplier.csv', survivorship });
    assert.equal(linked.survivorship, survivorship);
  }
  assert.equal(prepareBody({ ...config, survivorship: undefined }).survivorship, 'most-complete');
  assert.throws(() => prepareBody({ ...config, csvText, survivorship: 'newest' }), /Set survivorship/);
  assert.throws(() => prepareBody({ ...config, dedupeColumn: 'Supplier' }), /Provide a catalog CSV/);
});

test('passes workbook JSON prepared in the browser with both match columns and the selected priority', () => {
  const config = Object.fromEntries(nodes.get('Workbook Config').parameters.assignments.assignments.map(field => [field.name, field.value]));
  assert.equal(config.workbookInputJson, '');
  const csv = '"Supplier, Name",sku,Price\r\nNorth,00105,19.99\r\nNorth,00105,24.99\r\nSouth,00105,20.99';
  const workbookInputJson = catalogWorkbookJson(inspectCatalogCsv(csv), ['Supplier, Name', 'sku'], 'last-seen');
  const launch = nodes.get('Start Dedupe Run');
  const chosen = { ...config, workbookInputJson, maxTotalChargeUsd: 0.04 };
  const input = prepareBody(chosen);
  assert.deepEqual(input, JSON.parse(workbookInputJson));
  assert.equal(input.csvText, csv);
  assert.equal(new URL(evaluate(launch.parameters.url, chosen)).searchParams.get('maxTotalChargeUsd'), '0.04');
  for (const anotherSource of [{ csvText: csv }, { publicCsvUrl: 'https://example.test/catalog.csv' }]) {
    assert.throws(() => prepareBody({ ...chosen, ...anotherSource }), /Clear csvText and publicCsvUrl/);
  }
});

test('rejects malformed workbook JSON and input outside the browser export shape', () => {
  const config = Object.fromEntries(nodes.get('Workbook Config').parameters.assignments.assignments.map(field => [field.name, field.value]));
  const valid = JSON.parse(catalogWorkbookJson(inspectCatalogCsv('sku,Price\n00105,19.99'), 'sku'));
  for (const workbookInputJson of [
    '{"csvText":',
    JSON.stringify(null),
    JSON.stringify({ ...valid, records: [{ sku: 'unexpected' }] }),
    JSON.stringify({ ...valid, sourceUrls: ['https://example.test/other.csv'] }),
    JSON.stringify({ ...valid, maxTotalChargeUsd: 10 }),
    JSON.stringify({ ...valid, csvText: '' }),
    JSON.stringify({ ...valid, dedupeKeys: [] }),
    JSON.stringify({ ...valid, dedupeKeys: ['sku', 'sku'] }),
    JSON.stringify({ ...valid, caseSensitive: 'true' }),
    JSON.stringify({ ...valid, survivorship: 'newest' }),
  ]) {
    assert.throws(() => prepareBody({ ...config, workbookInputJson }), /workbook JSON/i);
  }
});

test('the native sample is manual, capped and ships without a credential', () => {
  const nativeSample = JSON.parse(readFileSync(new URL('../workflows/n8n/20-native-catalog-sample.json', import.meta.url)));
  const [start, merge] = nativeSample.nodes;
  assert.equal(nativeSample.active, false);
  assert.equal(nativeSample.nodes.length, 2);
  assert.equal(start.type, 'n8n-nodes-base.manualTrigger');
  assert.equal(merge.type, 'n8n-nodes-structmint.structMint');
  assert.deepEqual(nativeSample.connections[start.name].main, [[{ node: merge.name, type: 'main', index: 0 }]]);
  assert.equal(merge.retryOnFail, false);
  assert.ok(nativeSample.nodes.every(node => !node.credentials));
  assert.deepEqual(merge.parameters, {
    operation: 'csvDedupe',
    dedupeSourceMode: 'csvText',
    csvText: 'sku,name\n00105,Sample cable\n00105,Sample cable',
    dedupeKeysText: 'sku',
    exportFormat: 'both',
    maxTotalChargeUsd: 0.01,
  });
});
