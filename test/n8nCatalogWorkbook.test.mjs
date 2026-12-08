import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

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
  assert.equal(workflow.connections['Existing Apify Run?'].main[0][0].node, 'Keep Apify Run ID');
  const workbook = nodes.get('Download Excel Workbook');
  assert.match(workbook.parameters.url, /OUTPUT\.xlsx/);
  assert.deepEqual(workbook.parameters.options.response.response, { responseFormat: 'file', outputPropertyName: 'workbook' });
});

test('catalog input preserves the leading zeros, and CSV URLs use the configured key', () => {
  const expression = nodes.get('Start Dedupe Run').parameters.jsonBody;
  const sample = JSON.parse(evaluate(expression, { publicCsvUrl: '', dedupeColumn: 'sku' }));
  assert.deepEqual(sample.records.map(record => record.sku), ['00105', '00105']);
  assert.deepEqual(sample.dedupeKeys, ['sku']);
  assert.equal(sample.exportFormat, 'xlsx');
  const csv = JSON.parse(evaluate(expression, { publicCsvUrl: 'https://example.test/catalog.csv', dedupeColumn: 'Item Code' }));
  assert.deepEqual(csv.sourceUrls, ['https://example.test/catalog.csv']);
  assert.deepEqual(csv.dedupeKeys, ['Item Code']);
  assert.equal(csv.records, undefined);
  assert.throws(() => evaluate(expression, { publicCsvUrl: 'file:///etc/passwd', dedupeColumn: 'sku' }), /public HTTP or HTTPS/);
});
