import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { stableSheetsUrlKey } from '../docs/sheets-url-key.mjs';

const workflow = JSON.parse(readFileSync(new URL('../workflows/n8n/13-google-sheets-dataset-upsert-sync.json', import.meta.url)));
const nodes = new Map(workflow.nodes.map(node => [node.name, node]));
const schedule = nodes.get('Schedule Every 6 Hours');
const config = nodes.get('Configure Sheet & Dataset');
const list = nodes.get('List Apify Tasks');
const prepare = nodes.get('Prepare Sheets Task Run');
const start = nodes.get('Start Sheets Task Run');
const receipt = nodes.get('Keep Sheets Run ID');
const taskId = 'PrivateSheetsTask';
const actId = '5MJmk7ogV0xPkOkkd';
const sampleConfig = { apifyTaskId: taskId, primaryKeyColumn: 'sku', dryRun: true };
const privateTask = { id: taskId, actId, isPublic: false };

/**
 * Execute a Code node's exported source against supplied n8n inputs.
 * @param {object} node n8n Code node.
 * @param {object} input Root items and named n8n node result.
 * @returns {object} First output JSON item.
 * @throws {Error} If the workflow Code node rejects the input.
 */
function runCode(node, { items, upstream, named = {} }) {
  return JSON.parse(JSON.stringify(runInNewContext(`(() => { ${node.parameters.jsCode} })()`, {
    $input: { all: () => items, first: () => items[0] },
    $: name => ({ isExecuted: Object.hasOwn(named, name), first: () => ({ json: named[name] ?? upstream }) }),
  })[0].json));
}

test('starts one capped task run for a checked private task without copying Google credentials', () => {
  const entry = workflow.nodes.find(node => node.type.endsWith('.manualTrigger'));
  assert.equal(workflow.active, false);
  assert.equal(workflow.connections[entry.name].main[0][0].node, 'Manual Recovery Config');
  assert.equal(workflow.connections[schedule.name].main[0][0].node, config.name);
  assert.equal(config.parameters.assignments.assignments.find(item => item.name === 'dryRun').value, true);
  assert.equal(config.parameters.assignments.assignments.find(item => item.name === 'valueInputOption').value, 'RAW');
  assert.equal(config.parameters.assignments.assignments.find(item => item.name === 'maxTotalChargeUsd').value, 0.10);
  assert.equal(list.parameters.url, 'https://api.apify.com/v2/actor-tasks?limit=1000');
  assert.deepEqual(workflow.nodes.filter(node => node.parameters.method === 'POST'), [start]);
  assert.equal(start.retryOnFail, false);
  assert.equal(start.onError, 'continueRegularOutput');
  assert.equal(list.parameters.genericAuthType, 'httpHeaderAuth');
  assert.equal(start.parameters.genericAuthType, 'httpHeaderAuth');

  const request = runCode(prepare, {
    upstream: sampleConfig,
    items: [{ json: { data: { items: [] } } }, { json: { data: { items: [privateTask] } } }],
  });
  assert.deepEqual(request.actorInput, {
    operationMode: 'export_service_account', writeMode: 'upsert', primaryKeyColumn: 'sku', valueInputOption: 'RAW', dryRun: true,
  });
  const expression = start.parameters.url.slice(3, -2);
  const url = new URL(runInNewContext(expression, { $json: request }));
  assert.equal(url.pathname, `/v2/actor-tasks/${taskId}/runs`);
  assert.equal(url.searchParams.get('maxTotalChargeUsd'), '0.1');
  assert.equal(url.searchParams.get('waitForFinish'), '0');
  assert.equal(url.searchParams.get('restartOnError'), 'false');
});

test('applies a custom run cap without replacing a cap saved in the Actor task input', () => {
  const items = [{ json: { data: { items: [privateTask] } } }];
  const request = runCode(prepare, {
    upstream: { ...sampleConfig, dryRun: false, maxTotalChargeUsd: 0.10505 },
    items,
  });
  const expression = start.parameters.url.slice(3, -2);
  const url = new URL(runInNewContext(expression, { $json: request }));
  assert.equal(url.searchParams.get('maxTotalChargeUsd'), '0.10505');
  assert.equal(request.actorInput.maxTotalChargeUsd, undefined);
  for (const maxTotalChargeUsd of [0, -0.1, '0.11', Number.NaN, Infinity, 0.00001, 100001]) {
    assert.throws(() => runCode(prepare, {
      upstream: { ...sampleConfig, maxTotalChargeUsd }, items,
    }), /numeric maxTotalChargeUsd/);
  }
});

test('manual recovery validates the existing run and follows only authenticated reads', () => {
  const runId = 'ExistingSheetsRun';
  const branch = nodes.get('Existing Apify Run?').parameters.conditions.conditions[0].leftValue.slice(3, -2);
  assert.equal(runInNewContext(branch, { $json: { existingRunId: '   ' } }), false);
  assert.equal(runInNewContext(branch, { $json: { existingRunId: runId } }), true);
  assert.equal(workflow.connections['Manual Recovery Config'].main[0][0].node, 'Existing Apify Run?');
  assert.equal(workflow.connections['Existing Apify Run?'].main[1][0].node, config.name);
  const path = ['Read Existing Sheets Run', 'Verify Existing Sheets Run', 'Read Sheets OUTPUT', 'Check Saved CSV?'];
  assert.equal(workflow.connections['Existing Apify Run?'].main[0][0].node, path[0]);
  for (const [index, name] of path.slice(0, -1).entries()) {
    const successors = (workflow.connections[name]?.main ?? []).flat().map(edge => edge.node);
    assert.deepEqual(successors, path.slice(index + 1, index + 2));
  }
  assert.deepEqual(workflow.connections['Check Saved CSV?'].main.map(branch => branch[0].node),
    ['Check CSV Record', 'Read Sheets Result']);
  assert.equal(workflow.connections['Check CSV Record'].main[0][0].node, 'Read Sheets Result');
  assert.equal(workflow.connections['Read Sheets Result'], undefined);
  assert.ok(path.every(name => nodes.get(name).parameters.method !== 'POST'));
  for (const name of ['Read Existing Sheets Run', 'Read Sheets OUTPUT', 'Check CSV Record']) {
    assert.equal(nodes.get(name).parameters.genericAuthType, 'httpHeaderAuth');
  }
  assert.equal(nodes.get('Check CSV Record').parameters.method, 'HEAD');
  const url = nodes.get('Read Existing Sheets Run').parameters.url.slice(3, -2);
  assert.equal(runInNewContext(url, { $json: { existingRunId: ` ${runId} ` } }),
    `https://api.apify.com/v2/actor-runs/${runId}`);
  assert.throws(() => runInNewContext(url, { $json: { existingRunId: '../actor-tasks' } }), /valid Apify run ID/);

  const verify = nodes.get('Verify Existing Sheets Run');
  const upstream = { existingRunId: runId };
  const metadata = { id: runId, actId, status: 'SUCCEEDED', actorTaskId: taskId, defaultKeyValueStoreId: 'StorageId',
    options: { maxTotalChargeUsd: 0.11 } };
  const recovered = runCode(verify, { upstream, items: [{ json: { data: metadata } }] });
  assert.equal(recovered.taskId, taskId);
  assert.equal(recovered.defaultStoreId, 'StorageId');
  assert.equal(recovered.runMaxTotalChargeUsd, 0.11);
  assert.equal(recovered.summaryRecordUrl, `https://api.apify.com/v2/actor-runs/${runId}/key-value-store/records/OUTPUT`);
  for (const data of [{ ...metadata, actId: 'WrongActor' }, { ...metadata, id: 'DifferentRun' }]) {
    assert.throws(() => runCode(verify, { upstream, items: [{ json: { data } }] }), /Google Sheets Dataset Sync run/);
  }
});

test('distinguishes preview, import, export, partial and uncertain recovery outcomes', () => {
  const result = nodes.get('Read Sheets Result');
  const summaryRecordUrl = 'https://api.apify.com/v2/actor-runs/ExistingSheetsRun/key-value-store/records/OUTPUT';
  const completed = { status: 'SUCCEEDED', operationMode: 'export_service_account', dryRun: false,
    rowsRead: 3, rowsInserted: 1, rowsUpdated: 1, rowsSkippedUnchanged: 1, rowsSkippedBudget: 0,
    csvUrl: 'https://example.test/private', csvKey: 'OUTPUT.csv', sampleRows: [{ email: 'private@example.test' }] };
  const read = (body, statusCode = 200, runStatus = 'SUCCEEDED') => runCode(result, {
    upstream: { summaryRecordUrl, runStatus },
    items: [],
    named: { 'Read Sheets OUTPUT': { body, statusCode } },
  });
  const preview = read({ ...completed, status: 'DRY_RUN', dryRun: true, rowsInserted: 0, rowsUpdated: 0 });
  assert.equal(preview.resultState, 'PREVIEW');
  assert.equal(preview.rowsInserted, 0);
  assert.equal(preview.csvRecordUrl, summaryRecordUrl + '.csv');
  assert.equal(preview.csvEvidence, 'OUTPUT');
  assert.equal(preview.csvUrl, undefined);
  assert.equal(preview.sampleRows, undefined);
  assert.equal(read(completed).resultState, 'EXPORTED');
  assert.equal(read({ ...completed, operationMode: 'import_public' }).resultState, 'IMPORTED');
  const partial = read({ ...completed, rowsSkippedBudget: 1, billing: { maxTotalChargeUsd: 0.10 } });
  assert.equal(partial.resultState, 'PARTIAL');
  assert.equal(partial.actorBudgetCapUsd, 0.10);
  assert.equal(read(null, 404, 'RUNNING').resultState, 'PENDING');
  for (const unknown of [read(null, 404), read({ status: 'FAILED' }, 200, 'FAILED'), read(null, 503)]) {
    assert.equal(unknown.resultState, 'UNVERIFIED');
    assert.equal(unknown.csvRecordUrl, null);
    assert.equal(unknown.rowsInserted, null);
    assert.match(unknown.nextAction, /before resubmitting/);
  }
});

test('finds the same run’s CSV after an uncertain write without treating it as a completed sync', () => {
  const summaryRecordUrl = 'https://api.apify.com/v2/actor-runs/ExistingSheetsRun/key-value-store/records/OUTPUT';
  const hostRun = { runStatus: 'FAILED', defaultStoreId: 'StorageId', summaryRecordUrl };
  const condition = nodes.get('Check Saved CSV?').parameters.conditions.conditions[0].leftValue.slice(3, -2);
  const shouldProbe = (run, response) => runInNewContext(condition, {
    $: () => ({ first: () => ({ json: run }) }), $json: response,
  });
  assert.equal(shouldProbe(hostRun, { statusCode: 200, body: { status: 'FAILED' } }), true);
  assert.equal(shouldProbe(hostRun, { statusCode: 404 }), true);
  assert.equal(shouldProbe(hostRun, { statusCode: 200, body: { csvKey: 'OUTPUT.csv' } }), false);
  assert.equal(shouldProbe({ ...hostRun, runStatus: 'RUNNING' }, { statusCode: 404 }), false);
  assert.equal(shouldProbe({ ...hostRun, defaultStoreId: null }, { statusCode: 404 }), false);
  const url = nodes.get('Check CSV Record').parameters.url.slice(3, -2);
  assert.equal(runInNewContext(url, { $: () => ({ first: () => ({ json: hostRun }) }) }),
    'https://api.apify.com/v2/key-value-stores/StorageId/records/OUTPUT.csv');

  const read = probe => runCode(nodes.get('Read Sheets Result'), {
    upstream: hostRun, items: [],
    named: {
      'Read Sheets OUTPUT': { statusCode: 200, body: {
        status: 'FAILED', errorCode: 'SHEET_WRITE_OUTCOME_UNKNOWN', writeOutcome: 'UNKNOWN', writeBatchNumber: 2,
      } },
      'Check CSV Record': probe,
    },
  });
  const found = read({ statusCode: 200, headers: { 'content-type': 'text/csv; charset=utf-8' } });
  assert.equal(found.resultState, 'UNVERIFIED');
  assert.equal(found.errorCode, 'SHEET_WRITE_OUTCOME_UNKNOWN');
  assert.equal(found.writeOutcome, 'UNKNOWN');
  assert.equal(found.writeBatchNumber, 2);
  assert.equal(found.csvRecordUrl, summaryRecordUrl + '.csv');
  assert.equal(found.csvEvidence, 'HEAD');
  assert.equal(found.rowsInserted, null);
  for (const response of [
    { statusCode: 404 },
    { statusCode: 503 },
    { statusCode: 200, headers: { 'content-type': 'text/html' } },
  ]) {
    const missing = read(response);
    assert.equal(missing.csvRecordUrl, null);
    assert.equal(missing.csvEvidence, null);
    assert.equal(missing.csvHeadStatus, response.statusCode);
  }
});

test('checks the task and key before writing and clears inherited sources for a dataset override', () => {
  const items = [{ json: { data: { items: [privateTask] } } }];
  const request = runCode(prepare, {
    upstream: { ...sampleConfig, sourceDatasetId: 'newDataset', dryRun: false },
    items,
  });
  assert.equal(request.actorInput.dryRun, false);
  assert.equal(request.actorInput.sourceDatasetId, 'newDataset');
  assert.deepEqual(request.actorInput.records, []);
  assert.equal(request.actorInput.sourceUrl, '');
  for (const task of [{ ...privateTask, actId: 'wrongActor' }, { ...privateTask, isPublic: true }]) {
    assert.throws(() => runCode(prepare, {
      upstream: sampleConfig, items: [{ json: { data: { items: [task] } } }],
    }), /private Google Sheets Dataset Sync task/);
  }
  assert.throws(() => runCode(prepare, { upstream: { ...sampleConfig, primaryKeyColumn: ' ' }, items }), /stable key column/);
  assert.throws(() => runCode(prepare, { upstream: { ...sampleConfig, dryRun: 'false' }, items }), /boolean dryRun/);
  assert.throws(() => runCode(prepare, { upstream: { ...sampleConfig, valueInputOption: 'AUTO' }, items }), /RAW or USER_ENTERED/);
  const formulaRequest = runCode(prepare, {
    upstream: { ...sampleConfig, valueInputOption: 'USER_ENTERED' },
    items,
  });
  assert.equal(formulaRequest.actorInput.valueInputOption, 'USER_ENTERED');
});

test('retains a matching run receipt or asks for a run-history check before another write', () => {
  const upstream = { taskId, requestedAt: '2026-12-08T20:00:00Z', actorInput: { dryRun: true }, maxTotalChargeUsd: 0.11 };
  const confirmed = { id: 'SheetsRun', actId, actorTaskId: taskId, status: 'READY', options: { maxTotalChargeUsd: 0.11 } };
  const result = runCode(receipt, { upstream, items: [{ json: { data: confirmed } }] });
  assert.equal(result.runUrl, 'https://console.apify.com/view/runs/SheetsRun');
  assert.equal(result.dryRun, true);
  assert.equal(result.requestedMaxTotalChargeUsd, 0.11);
  assert.equal(result.runMaxTotalChargeUsd, 0.11);
  for (const json of [{ error: 'timeout' }, { data: { ...confirmed, actorTaskId: 'DifferentTask' } }]) {
    const unknown = runCode(receipt, { upstream, items: [{ json }] });
    assert.equal(unknown.launchState, 'UNKNOWN');
    assert.equal(unknown.runId, undefined);
    assert.equal(unknown.actorRunsUrl, 'https://console.apify.com/actors/runs');
  }
});

test('checks only the same task history after an unknown launch and leaves run selection to the operator', () => {
  const selector = nodes.get('Sheets Launch ID Missing?');
  const lookup = nodes.get('Read Recent Sheets Runs');
  const report = nodes.get('Review Recent Sheets Runs');
  assert.equal(workflow.connections[receipt.name].main[0][0].node, selector.name);
  assert.deepEqual(workflow.connections[selector.name].main.map(branch => branch.map(edge => edge.node)),
    [[lookup.name], []]);
  assert.equal(workflow.connections[lookup.name].main[0][0].node, report.name);
  assert.equal(workflow.connections[report.name], undefined);
  const branch = selector.parameters.conditions.conditions[0].leftValue.slice(3, -2);
  assert.equal(runInNewContext(branch, { $json: { launchState: 'UNKNOWN' } }), true);
  assert.equal(runInNewContext(branch, { $json: { runId: 'ConfirmedRun' } }), false);
  assert.equal(lookup.parameters.method, 'GET');
  assert.equal(lookup.parameters.genericAuthType, 'httpHeaderAuth');
  assert.equal(lookup.onError, 'continueRegularOutput');
  const expression = lookup.parameters.url.slice(3, -2);
  const url = new URL(runInNewContext(expression, { $json: { taskId } }));
  assert.equal(url.pathname, `/v2/actor-tasks/${taskId}/runs`);
  assert.equal(url.searchParams.get('desc'), 'true');
  assert.equal(url.searchParams.get('limit'), '10');

  const upstream = { taskId, launchState: 'UNKNOWN', requestedAt: '2026-12-08T20:00:00Z', dryRun: false };
  const run = { id: 'NearbyRun', actorTaskId: taskId, actId, status: 'RUNNING', startedAt: '2026-12-08T20:00:03Z',
    meta: { origin: 'API', clientIp: '192.0.2.1' } };
  const read = json => runCode(report, { upstream, items: [{ json }] });
  const result = read({ statusCode: 200, body: { data: { items: [
    run, { ...run, id: 'AnotherNearRun', status: 'READY' },
    { ...run, actorTaskId: 'AnotherTask' }, { ...run, actId: 'AnotherActor' }, { ...run, id: '../invalid' },
  ] } } });
  assert.equal(result.launchState, 'UNKNOWN');
  assert.equal(result.requestedAt, upstream.requestedAt);
  assert.equal(result.runId, undefined);
  assert.equal(result.historyReadState, 'READ');
  assert.deepEqual(result.recentTaskRuns, [
    { runId: 'NearbyRun', runUrl: 'https://console.apify.com/view/runs/NearbyRun',
      runStatus: 'RUNNING', startedAt: '2026-12-08T20:00:03Z', origin: 'API' },
    { runId: 'AnotherNearRun', runUrl: 'https://console.apify.com/view/runs/AnotherNearRun',
      runStatus: 'READY', startedAt: '2026-12-08T20:00:03Z', origin: 'API' },
  ]);
  assert.match(result.nextAction, /only after identifying the original run/);
  const empty = read({ statusCode: 200, body: { data: { items: [] } } });
  const unavailable = read({ statusCode: 503 });
  const networkFailure = read({ error: 'timeout' });
  assert.equal(empty.historyReadState, 'READ');
  assert.equal(unavailable.historyReadState, 'UNAVAILABLE');
  assert.equal(networkFailure.historyReadState, 'UNAVAILABLE');
  for (const item of [empty, unavailable, networkFailure]) {
    assert.deepEqual(item.recentTaskRuns, []);
    assert.equal(item.launchState, 'UNKNOWN');
    assert.match(item.nextAction, /still unresolved/);
  }
});

test('the documented URL key remains stable across runs while preserving resource parameters', () => {
  const readme = readFileSync(new URL('../docs/workflows-and-examples.md', import.meta.url), 'utf8');
  const example = readme.match(/```js\n(const source = new URL\(row.url\);[\s\S]+?stableUrlKey: source.href \};)\n```/);
  assert.ok(example);
  const urls = [
    'https://example.com/item?id=7&variant=001&variant=002&utm_source=email#section',
    'https://example.com/item?id=7&variant=001&variant=002&UTM_SOURCE=search&gclid=test#section',
    'https://example.com/item?id=8&variant=001&variant=002&utm_source=email#section',
  ];
  const keys = urls.map(url => {
    const prepared = runInNewContext(`${example[1]}\npreparedRow`, { URL, URLSearchParams, row: { url } });
    assert.equal(prepared.url, url);
    assert.equal(stableSheetsUrlKey(url), prepared.stableUrlKey);
    return prepared.stableUrlKey;
  });
  assert.equal(keys[0], 'https://example.com/item?id=7&variant=001&variant=002#section');
  assert.equal(keys[1], keys[0]);
  assert.notEqual(keys[2], keys[0]);
});

test('the browser key preserves query encoding and fragment routes while removing only tracking', () => {
  assert.equal(
    stableSheetsUrlKey('https://example.com/item?id=007&%55TM_SOURCE=ad&query=a%20b&tag=A&tag=B&fbclid=id#/details'),
    'https://example.com/item?id=007&query=a%20b&tag=A&tag=B#/details',
  );
  assert.notEqual(
    stableSheetsUrlKey('https://example.com/item?id=007&tag=B&tag=A#/details'),
    stableSheetsUrlKey('https://example.com/item?id=007&tag=A&tag=B#/details'),
  );
  assert.equal(stableSheetsUrlKey('  https://example.com/item?utm_source=ad  '), 'https://example.com/item');
});

test('the browser key rejects relative links, unsupported schemes, and URL credentials', () => {
  for (const input of ['/item', 'https://', 'mailto:name@example.com', 'javascript:alert(1)']) {
    assert.throws(() => stableSheetsUrlKey(input), /full HTTP or HTTPS URL/);
  }
  assert.throws(() => stableSheetsUrlKey('https://demo:pass@example.com/item'), /Remove the username and password/);
});
