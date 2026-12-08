import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const workflow = JSON.parse(readFileSync(new URL('../workflows/n8n/14-scanned-pdf-ocr-markdown-extract.json', import.meta.url), 'utf8'));
const nodes = new Map(workflow.nodes.map(node => [node.name, node]));
const runId = 'SampleOcrRunId123';
const runUrl = `https://console.apify.com/view/runs/${runId}`;

/**
 * Executes one OCR Code node against workflow inputs and named upstream results.
 * @param {string} name Code node to execute.
 * @param {object} current Current JSON input.
 * @param {Record<string, object>} [earlier={}] Prior nodes available to the code.
 * @returns {object[]} JSON-normalized output items.
 */
function execute(name, current, earlier = {}) {
  const output = runInNewContext(`(() => {${nodes.get(name).parameters.jsCode}})()`, {
    $input: { first: () => ({ json: current }) },
    $: dependency => ({ first: () => ({ json: earlier[dependency] }) }),
  });
  return JSON.parse(JSON.stringify(output));
}

test('OCR uses one capped start or a read-only recovery path', () => {
  const starts = workflow.nodes.filter(node => node.parameters.method === 'POST');
  assert.equal(starts.length, 1);
  assert.equal(starts[0].retryOnFail, false);
  assert.match(starts[0].parameters.url, /\/runs\?waitForFinish=0&maxTotalChargeUsd=0\.10$/);
  assert.equal(workflow.connections['Existing Apify Run?'].main[0][0].node, 'Keep Apify Run ID');
  assert.equal(workflow.active, false);
  assert.ok(workflow.nodes.filter(node => node.type.endsWith('.httpRequest')).every(node => node.parameters.genericAuthType === 'httpHeaderAuth'));
  assert.ok(!JSON.stringify(workflow).includes('$env'));
  const body = starts[0].parameters.jsonBody.replace(/^=\{\{\s*/, '').replace(/\s*\}\}$/, '');
  const parsed = JSON.parse(runInNewContext(body, { $json: { urlsText: 'https://example.com/scan.pdf' } }));
  assert.equal(parsed.includeMarkdown, true);
  assert.equal(parsed.includeRagChunks, true);
  assert.equal(parsed.saveFilesToKvs, true);
  assert.ok(!('outputFormat' in parsed));
});

test('OCR waits on the same run ID and rejects another Actor or a failed run', () => {
  const [{ json: receipt }] = execute('Keep Apify Run ID', { existingRunId: runId });
  assert.equal(receipt.runId, runId);
  const earlier = { 'Keep Apify Run ID': receipt };
  const data = { id: runId, actId: 'lpNKRMJGdNxaqLLgP', status: 'SUCCEEDED' };
  assert.equal(execute('Check Apify Run Status', { data: { ...data, status: 'RUNNING' } }, earlier)[0].json.shouldPoll, true);
  assert.deepEqual(execute('Check Apify Run Status', { data }, earlier), [{ json: { runId, runUrl, shouldPoll: false } }]);
  assert.throws(() => execute('Check Apify Run Status', { data: { ...data, actId: 'anotherActor123' } }, earlier), /PDF & Image OCR Extractor/);
  assert.throws(() => execute('Check Apify Run Status', { data: { ...data, status: 'FAILED' } }, earlier), /before starting another run/);
});

test('OCR keeps the result rows and run link, including when Apify returns an empty dataset', () => {
  const earlier = { 'Keep Apify Run ID': { runId, runUrl } };
  const row = { filename: 'scan.pdf', status: 'succeeded', ocrPagesCount: 3, markdown: '# Scan', ragChunks: [{ text: 'Example' }] };
  assert.deepEqual(execute('OCR Results', { body: [row] }, earlier), [{ json: { ...row, runId, runUrl } }]);
  assert.deepEqual(execute('OCR Results', { body: [] }, earlier), [{ json: { runId, runUrl, resultState: 'NO_DATASET_ITEMS' } }]);
  assert.throws(() => execute('OCR Results', { body: {} }, earlier), /Could not read the OCR Dataset/);
});
