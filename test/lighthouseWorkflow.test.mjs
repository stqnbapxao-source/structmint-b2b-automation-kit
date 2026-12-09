import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const workflow = JSON.parse(readFileSync(new URL('../workflows/n8n/16-pagespeed-lighthouse-cwv-regression-watch.json', import.meta.url)));
const nodes = new Map(workflow.nodes.map(node => [node.name, node]));
const runId = 'LighthouseRunFixture';
const runUrl = `https://console.apify.com/view/runs/${runId}`;
const actor = 'iAnGw9Px669X99vzI';

/**
 * Run an exported n8n Code node with the relevant upstream values.
 * @param {string} name Node name.
 * @param {object} item Current item JSON.
 * @param {Record<string, object>} [named] Named upstream JSON outputs.
 * @returns {object[]} Normalized JSON output items.
 * @throws {Error} If the node's validation rejects the input.
 */
function execute(name, item, named = {}) {
  const source = nodes.get(name).parameters.jsCode;
  const select = node => ({ json: named[node] });
  const items = { first: () => ({ json: item }), all: () => [{ json: item }] };
  const results = runInNewContext(`(() => { ${source} })()`, {
    $input: items, $: node => ({ first: () => select(node), itemMatching: () => select(node) }),
  });
  return JSON.parse(JSON.stringify(results));
}

test('starts one authenticated capped audit and keeps the verification branch read-only', () => {
  const start = nodes.get('Start Lighthouse Audit');
  const requestNodes = workflow.nodes.filter(node => node.type.endsWith('.httpRequest'));
  assert.equal(workflow.active, false);
  assert.equal(requestNodes.length, 4);
  assert.deepEqual(requestNodes.filter(node => node.parameters.method === 'POST'), [start]);
  assert.ok(requestNodes.every(node => node.parameters.genericAuthType === 'httpHeaderAuth'));
  assert.ok(requestNodes.every(node => !node.credentials && !JSON.stringify(node).includes('$env')));
  assert.equal(start.retryOnFail, false);
  assert.equal(start.onError, 'continueRegularOutput');

  const expression = start.parameters.url.slice(3, -2);
  const url = new URL(runInNewContext(expression, { $json: { maxSpendUsd: 0.15 } }));
  assert.match(url.pathname, /pagespeed-lighthouse-cwv-auditor\/runs$/);
  assert.equal(url.searchParams.get('waitForFinish'), '0');
  assert.equal(url.searchParams.get('maxTotalChargeUsd'), '0.15');
  assert.throws(() => runInNewContext(expression, { $json: { maxSpendUsd: 0 } }), /positive USD cap/);
  assert.equal(workflow.connections['Weekly Schedule (Mon 08:00)'].main[0][0].node, 'Audit Config & Spend Cap');
  assert.equal(workflow.connections['Manual Test Trigger'].main[0][0].node, 'Manual Recovery Config');
  assert.equal(workflow.connections['Existing Apify Run?'].main[0][0].node, 'Keep Apify Run ID');
  assert.equal(workflow.connections['Existing Apify Run?'].main[1][0].node, 'Audit Config & Spend Cap');
  assert.equal(workflow.connections['New Run for Delivery?'].main[0][0].node, 'Prepare Lighthouse Rows');
  assert.deepEqual(workflow.connections['New Run for Delivery?'].main[1], []);
  const condition = nodes.get('New Run for Delivery?').parameters.conditions.conditions[0].leftValue.slice(3, -2);
  assert.equal(runInNewContext(condition, { $json: { recovery: true } }), false);
  assert.equal(runInNewContext(condition, { $json: { recovery: false } }), true);
  assert.throws(() => execute('Keep Apify Run ID', { error: 'timeout' }), /check Apify run history/);
});

test('retains the existing receipt and rejects another Actor before reading the output', () => {
  const receipt = execute('Keep Apify Run ID', { existingRunId: ` ${runId} ` })[0].json;
  assert.equal(receipt.recovery, true);
  assert.equal(receipt.runUrl, runUrl);
  assert.equal(execute('Keep Apify Run ID', { data: { id: runId } })[0].json.recovery, false);
  const upstream = { 'Keep Apify Run ID': receipt };
  assert.throws(() => execute('Check Apify Run Status', {
    data: { id: runId, actId: 'WrongActor', status: 'SUCCEEDED' },
  }, upstream), /StructMint Lighthouse/);
  const pending = execute('Check Apify Run Status', { data: { id: runId, actId: actor, status: 'RUNNING' } }, upstream);
  assert.equal(pending[0].json.shouldPoll, true);
  const timedOut = execute('Check Apify Run Status', { data: {
    id: runId, actId: actor, status: 'TIMED-OUT',
    chargedEventCounts: { 'apify-actor-start': 4, 'url-strategy-audited': 8 },
  } }, upstream);
  assert.equal(timedOut[0].json.apifyStatus, 'TIMED-OUT');
  assert.deepEqual(timedOut[0].json.chargeEvents, { actorStarts: 4, completedAudits: 8 });

  const completed = execute('Check Apify Run Status', { data: {
    id: runId, actId: actor, status: 'SUCCEEDED',
    chargedEventCounts: { 'apify-actor-start': '2', 'url-strategy-audited': 0 },
  } }, upstream);
  assert.deepEqual(completed[0].json.chargeEvents, { actorStarts: null, completedAudits: 0 });
});

test('withholds incomplete audits from Sheets and keeps the verified CSV address', () => {
  const row = { status: 'audited', url: 'https://example.test/', performanceScore: 99 };
  const summary = { status: 'SUCCEEDED', auditedCount: 1, blockedCount: 0, rejectedSsrfCount: 0,
    failedCount: 0, budgetSkippedCount: 0, csvExportKey: 'OUTPUT.csv', csvExportUrl: 'https://example.test/private.csv' };
  const upstream = {
    'Keep Apify Run ID': { runId, runUrl, recovery: true },
    'Check Apify Run Status': { apifyStatus: 'SUCCEEDED' },
    'Read Lighthouse OUTPUT': { statusCode: 200, body: summary },
  };
  const [verified] = execute('Read CWV Result', { statusCode: 200, body: [row] }, upstream);
  assert.equal(verified.json.datasetComplete, true);
  assert.equal(verified.json.canDeliver, true);
  assert.equal(verified.json.csvRecordUrl, `https://api.apify.com/v2/actor-runs/${runId}/key-value-store/records/OUTPUT.csv`);
  assert.deepEqual(execute('Prepare Lighthouse Rows', verified.json), [{ json: { ...row, runUrl } }]);
  for (const dataset of [{ statusCode: 200, body: [] }, { statusCode: 503 }]) {
    const [result] = execute('Read CWV Result', dataset, upstream);
    assert.equal(result.json.datasetComplete, false);
    assert.equal(result.json.canDeliver, false);
    assert.equal(result.json.csvRecordUrl, verified.json.csvRecordUrl);
    assert.equal(execute('Prepare Lighthouse Rows', result.json)[0].json.status, 'unverified');
  }
  upstream['Check Apify Run Status'] = {
    apifyStatus: 'TIMED-OUT', chargeEvents: { actorStarts: 4, completedAudits: 8 },
  };
  upstream['Read Lighthouse OUTPUT'] = { statusCode: 404 };
  const [timedOut] = execute('Read CWV Result', { statusCode: 200, body: [row] }, upstream);
  assert.equal(timedOut.json.apifyStatus, 'TIMED-OUT');
  assert.equal(timedOut.json.outputHttpStatus, 404);
  assert.equal(timedOut.json.observedRows, 1);
  assert.deepEqual(timedOut.json.chargeEvents, { actorStarts: 4, completedAudits: 8 });
  assert.deepEqual(timedOut.json.auditRows, [row]);
  assert.equal(timedOut.json.canDeliver, false);
  assert.equal(execute('Prepare Lighthouse Rows', timedOut.json)[0].json.status, 'unverified');
});
