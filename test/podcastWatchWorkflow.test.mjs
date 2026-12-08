import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const workflowPath = new URL('../workflows/n8n/11-podcast-rss-whisper-to-rag-markdown.json', import.meta.url);
const workflow = JSON.parse(readFileSync(workflowPath, 'utf8'));
const nodes = new Map(workflow.nodes.map(node => [node.name, node]));
const runId = 'PodSampleExistingRun';
const runUrl = `https://console.apify.com/view/runs/${runId}`;

/**
 * Execute the embedded script of an n8n Code node against a test context.
 * @param {string} name Node name from the exported workflow.
 * @param {object} context n8n inputs and previous-node outputs.
 * @returns {object[]} Normalized n8n output items.
 * @throws {Error} If the node fails or produces a non-serializable output.
 */
function runCode(name, context) {
  const result = runInNewContext(`(function () {\n${nodes.get(name).parameters.jsCode}\n})()`, context);
  return JSON.parse(JSON.stringify(result));
}

test('imports inactive, uses Header Auth and sends one asynchronous launch with a positive cap', () => {
  const requests = workflow.nodes.filter(node => node.type === 'n8n-nodes-base.httpRequest');
  assert.equal(workflow.active, false);
  assert.equal(workflow.nodes.filter(node => node.type === 'n8n-nodes-base.scheduleTrigger').length, 1);
  assert.equal(requests.length, 4);
  assert.ok(requests.every(node => node.parameters.genericAuthType === 'httpHeaderAuth' && !node.credentials));
  const launches = requests.filter(node => node.parameters.method === 'POST');
  assert.equal(launches.length, 1);
  assert.equal(launches[0].retryOnFail, false);
  const { url, jsonBody } = launches[0].parameters;
  const values = { rssFeedUrl: 'https://example.test/feed.xml', maxEpisodesPerFeed: 1, maxTotalChargeUsd: 0.5, watchNamespace: 'example-feed' };
  const launchUrl = new URL(runInNewContext(url.slice(3, -2), { $json: values }));
  assert.match(launchUrl.pathname, /audio-podcast-transcriber\/runs$/);
  assert.equal(launchUrl.searchParams.get('waitForFinish'), '0');
  assert.equal(launchUrl.searchParams.get('maxTotalChargeUsd'), '0.5');
  assert.throws(() => runInNewContext(url.slice(3, -2), { $json: { maxTotalChargeUsd: 0 } }), /positive USD cap/);
  const input = JSON.parse(runInNewContext(jsonBody.slice(3, -2), { $json: values }));
  assert.equal(input.maxEpisodesPerFeed, 1);
  assert.equal(input.watchNamespace, values.watchNamespace);
  assert.equal(input.onlyNew, true);
  assert.ok(input.includeRagChunks);
});

test('retains the same receipt through pending, success, terminal failure and a wait timeout', () => {
  const receipt = runCode('Keep Apify Run ID', {
    $input: { first: () => ({ json: { data: { id: runId } } }) },
    Date: { now: () => 0 },
  })[0].json;
  assert.deepEqual(receipt, { runId, runUrl, pollUntil: 3_600_000 });
  assert.equal(nodes.get('Wait Before Checking Again').parameters.amount, 75);
  assert.equal(workflow.connections['Wait Before Checking Again'].main[0][0].node, 'Read Apify Run Status');
  const checkStatus = (id, status, now = 1) => runCode('Check Apify Run Status', {
    $: () => ({ first: () => ({ json: receipt }) }),
    $input: { first: () => ({ json: { data: { id, status } } }) },
    Date: { now: () => now },
  })[0].json;
  assert.deepEqual(checkStatus(runId, 'RUNNING'), { runId, runUrl, shouldPoll: true });
  assert.deepEqual(checkStatus(runId, 'SUCCEEDED'), { runId, runUrl, shouldPoll: false });
  assert.throws(() => checkStatus(runId, 'RUNNING', receipt.pollUntil), /Stopped waiting.*PodSampleExistingRun/);
  assert.throws(() => checkStatus(runId, 'ABORTED'), /ABORTED.*PodSampleExistingRun/);
  assert.throws(() => checkStatus('wrong', 'SUCCEEDED'), /expected run/);
});

test('keeps successful chunks and the partial-run flag while skipped episodes yield no output', () => {
  const expand = episodes => runCode('Expand Vector-Ready RAG Chunks', {
    $: name => ({ first: () => ({ json: name === 'Keep Apify Run ID' ? { runId, runUrl } : { status: 'SUCCEEDED', chargeLimitReached: true } }) }),
    $input: { first: () => ({ json: { body: episodes } }) },
  });
  assert.deepEqual(expand([]), []);
  assert.deepEqual(expand([{ status: 'skipped_watch', ragChunks: [{ text: 'skip' }] }]), []);
  const [result] = expand([{
    status: 'transcribed', title: 'Episode',
    ragChunks: [{ chunkIndex: 0, startSec: 2, endSec: 5, text: 'Transcript' }],
    kvsArtifacts: { vttUrl: 'https://example.test/episode.vtt' },
  }]);
  assert.equal(result.json.runId, runId);
  assert.equal(result.json.runUrl, runUrl);
  assert.equal(result.json.chargeLimitReached, true);
  assert.equal(result.json.text, 'Transcript');
  assert.equal(result.json.startSec, 2);
  assert.equal(result.json.vttUrl, 'https://example.test/episode.vtt');
});
