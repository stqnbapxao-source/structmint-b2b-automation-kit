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

test('the readiness template is manual and makes only the three authorized GET requests', () => {
  assert.equal(workflow.active, false);
  assert.deepEqual(workflow.nodes.filter(node => node.type.endsWith('Trigger')).map(node => node.type), ['n8n-nodes-base.manualTrigger']);
  const requests = workflow.nodes.filter(node => node.type.endsWith('.httpRequest'));
  assert.equal(requests.length, 3);
  assert.ok(requests.every(node => node.parameters.method === 'GET' && node.parameters.genericAuthType === 'httpHeaderAuth'));
  assert.ok(requests.every(node => !node.credentials && /^=\{\{ 'https:\/\/api\.apify\.com\/v2\//.test(node.parameters.url)));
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
