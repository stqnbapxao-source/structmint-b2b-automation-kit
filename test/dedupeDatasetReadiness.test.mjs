import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const workflow = JSON.parse(readFileSync(new URL('../workflows/n8n/18-dedupe-dataset-readiness.json', import.meta.url), 'utf8'));
const runId = 'SampleDedupeRunId';
const datasetId = 'SampleDatasetId01';
const runUrl = `https://console.apify.com/view/runs/${runId}`;

/**
 * Evaluates a Code node using only the supplied JSON and upstream outputs.
 * @param {string} name Workflow node name.
 * @param {object} input JSON arriving from the previous node.
 * @param {Record<string, object>} earlier Named upstream node outputs.
 * @returns {object} The first output item, normalized out of the VM context.
 */
function execute(name, input, earlier = {}) {
  const node = workflow.nodes.find(entry => entry.name === name);
  const output = runInNewContext(`(() => {${node.parameters.jsCode}})()`, {
    $input: { first: () => ({ json: input }) },
    $: nodeName => ({ first: () => ({ json: earlier[nodeName] }) }),
  });
  return JSON.parse(JSON.stringify(output[0].json));
}

/**
 * Evaluates readiness against the observed Apify response shapes.
 * @param {number} expectedRows Deduplicated rows reported in OUTPUT.
 * @param {number} datasetRows Current row count in the default Dataset.
 * @param {string} [observedDatasetId] Dataset returned by Apify.
 * @returns {object} Readiness status and safe handoff fields.
 */
function readiness(expectedRows, datasetRows, observedDatasetId = datasetId) {
  return execute('Dataset Readiness', { data: { id: observedDatasetId, itemCount: datasetRows } }, {
    'Verify Dedupe Run': { runId, runUrl, datasetId },
    'Read Dedupe OUTPUT': { actorSlug: 'dataset-lead-dedupe-normalizer', status: 'SUCCEEDED', data: { uniqueCount: expectedRows } },
  });
}

test('the template is manual and reads CSV metadata only for an incomplete Dataset', () => {
  assert.equal(workflow.active, false);
  assert.deepEqual(workflow.nodes.filter(node => node.type.endsWith('Trigger')).map(node => node.type), ['n8n-nodes-base.manualTrigger']);
  const requests = workflow.nodes.filter(node => node.type.endsWith('.httpRequest'));
  assert.equal(requests.length, 4);
  assert.ok(requests.every(node => node.parameters.method === 'GET' && node.parameters.genericAuthType === 'httpHeaderAuth'));
  assert.ok(requests.every(node => !node.credentials && /^=\{\{ 'https:\/\/api\.apify\.com\/v2\//.test(node.parameters.url)));
  const condition = workflow.nodes.find(node => node.name === 'Dataset Incomplete?');
  const [clause] = condition.parameters.conditions.conditions;
  assert.equal(clause.leftValue, '={{ $json.status }}');
  assert.equal(clause.rightValue, 'INCOMPLETE');
  assert.deepEqual(workflow.connections[condition.name].main, [[{ node: 'Read CSV Record Key', type: 'main', index: 0 }], []]);
  const keyRequest = requests.find(node => node.name === 'Read CSV Record Key');
  assert.match(keyRequest.parameters.url, /\/key-value-store\/keys\?prefix=OUTPUT\.csv&limit=2/);
  assert.equal(keyRequest.parameters.options.response.response.fullResponse, true);
});

test('invalid inputs and other, unfinished or misidentified Actor runs stop before Dataset reads', () => {
  assert.throws(() => execute('Validate Run ID', { existingRunId: '../not-an-id' }), /run ID/);
  assert.deepEqual(execute('Validate Run ID', { existingRunId: ` ${runId} ` }), { runId, runUrl });
  const prior = { 'Validate Run ID': { runId, runUrl } };
  const run = { id: runId, actId: 'iWnUQnzjymvDBjVAV', status: 'SUCCEEDED', defaultDatasetId: datasetId };
  assert.deepEqual(execute('Verify Dedupe Run', { data: run }, prior), { runId, runUrl, datasetId });
  assert.throws(() => execute('Verify Dedupe Run', { data: { ...run, actId: 'not-the-dedupe-actor' } }, prior), /StructMint Dataset Merger/);
  assert.throws(() => execute('Verify Dedupe Run', { data: { ...run, status: 'RUNNING' } }, prior), /successful Dedupe run/);
  assert.throws(() => execute('Verify Dedupe Run', { data: { ...run, defaultDatasetId: null } }, prior), /Dataset ID/);
});

test('only a matching nonempty Dataset yields a source ID for Bulk Media', () => {
  const complete = readiness(2, 2);
  assert.equal(complete.status, 'READY');
  assert.equal(complete.sourceDatasetId, datasetId);
  for (const [expected, actual, status] of [[7200, 1166, 'INCOMPLETE'], [0, 0, 'EMPTY'], [2, 3, 'COUNT_MISMATCH']]) {
    const checked = readiness(expected, actual);
    assert.equal(checked.status, status);
    assert.equal(checked.sourceDatasetId, null);
    assert.equal(checked.expectedRows, expected);
    assert.equal(checked.datasetRows, actual);
  }
  assert.throws(() => readiness(2, 2, 'anotherDataset123'), /confirm the Dedupe output/);
  assert.throws(() => readiness(undefined, 2), /confirm the Dedupe output/);
});


test('the stored CSV path uses only a verified nonempty exact key on the original run', () => {
  const earlier = { 'Dataset Readiness': readiness(7200, 1166) };
  const exact = { key: 'OUTPUT.csv', size: 847866, recordPublicUrl: 'https://example.test/private-record' };
  const backup = { key: 'OUTPUT.csv.bak', size: 1 };
  const result = execute('CSV From Existing Run', { statusCode: 200, body: { data: { items: [backup, exact], isTruncated: false } } }, earlier);
  assert.equal(result.status, 'INCOMPLETE');
  assert.equal(result.sourceDatasetId, null);
  assert.equal(result.expectedRows, 7200);
  assert.equal(result.datasetRows, 1166);
  assert.equal(result.csvStatus, 'AVAILABLE');
  assert.equal(result.csvBytes, 847866);
  assert.equal(result.csvRecordUrl, `https://api.apify.com/v2/actor-runs/${runId}/key-value-store/records/OUTPUT.csv`);
  assert.doesNotMatch(JSON.stringify(result), /private-record/);
  for (const [data, status] of [
    [{ items: [backup], isTruncated: false }, 'NOT_FOUND'],
    [{ items: [backup], isTruncated: true }, 'UNVERIFIED'],
    [{ items: [{ ...exact, size: 0 }], isTruncated: false }, 'UNVERIFIED'],
    [{ items: [exact, exact], isTruncated: false }, 'UNVERIFIED'],
    [{}, 'UNVERIFIED'],
  ]) {
    const checked = execute('CSV From Existing Run', { statusCode: 200, body: { data } }, earlier);
    assert.equal(checked.csvStatus, status);
    assert.equal(checked.csvRecordUrl, null);
  }
  const denied = execute('CSV From Existing Run', { statusCode: 403, body: { error: { message: 'Access denied' } } }, earlier);
  assert.equal(denied.csvStatus, 'UNVERIFIED');
  assert.equal(denied.csvRecordUrl, null);
});
