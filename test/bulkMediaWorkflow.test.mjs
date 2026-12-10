import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const workflow = JSON.parse(readFileSync(new URL(
  '../workflows/n8n/10-bulk-media-downloader-webp-to-r2-s3.json', import.meta.url,
), 'utf8'));
const nodes = Object.fromEntries(workflow.nodes.map(node => [node.name, node]));
const runId = 'exampleRunId';
const actId = 'szxBZWVjoOwVr1MXL';

/**
 * Execute a workflow Code node against n8n-shaped inputs and a fixed clock.
 * @param {string} name Code node name.
 * @param {object} value Current input JSON.
 * @param {Record<string, object>} outputs Prior node outputs by name.
 * @param {number} now Time in milliseconds since epoch.
 * @returns {object[]} n8n output items.
 * @throws {Error} Any error reported by the Code node.
 */
function executeCode(name, value, outputs = {}, now = 0) {
  const result = runInNewContext(`(() => { ${nodes[name].parameters.jsCode} })()`, {
    $input: { first: () => ({ json: value }) },
    $: name => ({ isExecuted: Object.hasOwn(outputs, name), first: () => ({ json: outputs[name] }) }),
    Date: { now: () => now },
  });
  return JSON.parse(JSON.stringify(result));
}

/**
 * Wraps a successful payload as a full n8n HTTP response.
 * @param {object|object[]} body Response body.
 * @returns {{statusCode: number, body: object|object[]}} The response passed to a Code node.
 */
function response(body) {
  return { statusCode: 200, body };
}

test('the manual and scheduled entry points share one capped, non-retrying launch', () => {
  const launch = nodes['Start Bulk Media Run'];
  const runUrlExpression = launch.parameters.url.match(/^=\{\{\s*(.*?)\s*\}\}$/)[1];
  const config = nodes['Media Source Config'].parameters.assignments.assignments;
  const cap = config.find(item => item.name === 'maxTotalChargeUsd').value;
  const url = new URL(runInNewContext(runUrlExpression, { $json: { maxTotalChargeUsd: cap } }));
  assert.equal(url.pathname, '/v2/actors/structmint~bulk-file-media-downloader/runs');
  assert.equal(url.searchParams.get('waitForFinish'), '0');
  assert.equal(url.searchParams.get('maxTotalChargeUsd'), '0.25');
  assert.throws(() => runInNewContext(runUrlExpression, { $json: {} }), /positive USD cap/);
  assert.equal(launch.retryOnFail, false);
  assert.equal(workflow.active, false);
  assert.equal(workflow.nodes.filter(node => node.parameters.method === 'POST').length, 1);
  assert.equal(workflow.connections['Run Sample Manually'].main[0][0].node, 'Manual Recovery Config');
  assert.equal(workflow.connections['Manual Recovery Config'].main[0][0].node, 'Existing Apify Run?');
  assert.equal(workflow.connections['Existing Apify Run?'].main[1][0].node, 'Media Source Config');
  assert.equal(workflow.connections['Daily Media Sync (07:30)'].main[0][0].node, 'Media Source Config');
  assert.equal(workflow.connections['Media Source Config'].main[0][0].node, 'Prepare Bulk Input');
  assert.equal(workflow.connections['Prepare Bulk Input'].main[0][0].node, 'Start Bulk Media Run');
  assert.equal(launch.parameters.jsonBody, '={{ $json.input }}');
  assert.equal(workflow.connections['Still Running?'].main[0][0].node, 'Wait Before Checking Again');
  assert.equal(workflow.connections['Wait Before Checking Again'].main[0][0].node, 'Read Apify Run Status');
  assert.equal(workflow.connections['Still Running?'].main[1][0].node, 'Read Run Output');
  assert.equal(workflow.connections['Read Run Output'].main[0][0].node, 'Keep Bulk ZIP Receipt');
  assert.equal(workflow.connections['Keep Bulk ZIP Receipt'].main[0][0].node, 'Read Dataset Rows');
});

test('an uncertain Bulk launch links to its history without guessing a run ID', () => {
  const launch = nodes['Start Bulk Media Run'];
  assert.equal(launch.onError, 'continueRegularOutput');
  assert.equal(launch.parameters.options.response.response.fullResponse, true);
  assert.equal(launch.parameters.options.response.response.neverError, true);
  const history = 'https://console.apify.com/actors/structmint~bulk-file-media-downloader/runs';
  for (const source of [
    { error: { message: 'Connection closed' } },
    { statusCode: 503, body: '<html>Unavailable</html>' },
    { statusCode: 429, body: { data: { id: runId } } },
    { statusCode: 201, body: { data: { status: 'READY' } } },
  ]) {
    assert.throws(() => executeCode('Keep Apify Run ID', source), error => {
      assert.ok(error.message.includes(history));
      assert.ok(error.message.includes('Manual Recovery Config'));
      assert.ok(!error.message.includes(runId));
      if (source.statusCode >= 400) assert.ok(error.message.includes('HTTP ' + source.statusCode));
      return true;
    });
  }
  const [receipt] = executeCode('Keep Apify Run ID', {
    statusCode: 201, body: { data: { id: runId, status: 'READY' } },
  });
  assert.equal(receipt.json.runId, runId);
  assert.equal(receipt.json.runUrl, 'https://console.apify.com/view/runs/' + runId);
});

test('manual recovery keeps the same receipt and has no path to the launch POST', () => {
  const config = nodes['Manual Recovery Config'].parameters.assignments.assignments[0];
  const branch = nodes['Existing Apify Run?'].parameters.conditions.conditions[0];
  const expression = branch.leftValue.match(/^=\{\{\s*(.*?)\s*\}\}$/)[1];
  assert.equal(config.value, '');
  assert.equal(runInNewContext(expression, { $json: { existingRunId: '  ' } }), false);
  assert.equal(runInNewContext(expression, { $json: { existingRunId: runId } }), true);

  const pending = [workflow.connections['Existing Apify Run?'].main[0][0].node];
  const reachable = new Set();
  while (pending.length) {
    const name = pending.pop();
    if (reachable.has(name)) continue;
    reachable.add(name);
    for (const edge of (workflow.connections[name]?.main ?? []).flat()) {
      pending.push(edge.node);
    }
  }
  assert.ok(reachable.has('Keep Bulk ZIP Receipt'));
  assert.ok(reachable.has('Prepare Asset Manifest Row'));
  assert.ok([...reachable].every(name => nodes[name].parameters.method !== 'POST'));
  const [receipt] = executeCode('Keep Apify Run ID', { existingRunId: ` ${runId} ` });
  assert.equal(receipt.json.runId, runId);
  assert.throws(() => executeCode('Keep Apify Run ID', { existingRunId: 'not/a/run' }), /valid Apify run ID/);
});

test('all Apify requests use Header Auth without embedding an instance credential', () => {
  const apifyNodes = workflow.nodes.filter(node => node.type === 'n8n-nodes-base.httpRequest');
  assert.equal(apifyNodes.length, 4);
  for (const node of apifyNodes) {
    assert.equal(node.parameters.authentication, 'genericCredentialType');
    assert.equal(node.parameters.genericAuthType, 'httpHeaderAuth');
    assert.equal(node.parameters.headerParameters, undefined);
    assert.equal(node.credentials, undefined);
  }
});

test('read failures retain the original run and stop before emitting any manifest', () => {
  const runUrl = 'https://console.apify.com/view/runs/' + runId;
  const outputs = {
    'Keep Apify Run ID': { runId, runUrl, pollUntil: 1000 },
    'Keep Bulk ZIP Receipt': { runId, runUrl, actorOutputStatus: 'SUCCEEDED', downloadedCount: 1 },
  };
  const stages = [
    ['Read Apify Run Status', 'Check Apify Run Status'],
    ['Read Run Output', 'Keep Bulk ZIP Receipt'],
    ['Read Dataset Rows', 'Prepare Asset Manifest Row'],
  ];
  for (const [request, handler] of stages) {
    assert.equal(nodes[request].onError, 'continueRegularOutput');
    assert.equal(nodes[request].parameters.options.response.response.fullResponse, true);
    assert.equal(nodes[request].parameters.options.response.response.neverError, true);
    for (const value of [
      { statusCode: 503, body: '<html>Unavailable</html>' },
      { statusCode: 403, body: { error: { message: 'Forbidden' } } },
      { error: { message: 'Timed out' } },
      { statusCode: 200, body: '<html>Unexpected body</html>' },
    ]) {
      assert.throws(() => executeCode(handler, value, outputs), error => {
        assert.ok(error.message.includes(runUrl));
        assert.ok(error.message.includes('Manual Recovery Config'));
        if (value.statusCode && value.statusCode >= 400) assert.ok(error.message.includes('HTTP ' + value.statusCode));
        return true;
      });
    }
  }
});

test('Bulk launch uses the live Actor schema for URLs and the existing watch checkpoint', () => {
  const sampleUrls = ['https://example.com/a.webp', 'https://example.com/b.pdf'];
  const [prepared] = executeCode('Prepare Bulk Input', { sampleUrls, watchStateKey: 'daily-catalog-media-sync', maxTotalChargeUsd: 0.25 });
  const { input } = prepared.json;
  assert.equal(input.urls, undefined);
  assert.equal(input.urlsText, sampleUrls.join('\n'));
  assert.equal(input.watchNamespace, 'daily-catalog-media-sync');
  assert.equal(input.watchStateKey, undefined);
  assert.equal(prepared.json.maxTotalChargeUsd, 0.25);
});

test('the imported manual sample uses one public image, its own cap and no Watch history', () => {
  const manualConfig = nodes['Manual Recovery Config'].parameters.assignments.assignments;
  const trySample = manualConfig.find(field => field.name === 'trySample');
  assert.equal(trySample.type, 'boolean');
  assert.equal(trySample.value, true);
  const config = {
    sourceDatasetId: 'ActualCatalogDataset',
    datasetUrlFields: 'Image Src',
    sampleUrls: ['https://example.com/configured.png'],
    watchStateKey: 'actual-catalog',
    maxTotalChargeUsd: 0.25,
    maxFiles: 1000,
  };
  const outputs = { 'Manual Recovery Config': { trySample: trySample.value, existingRunId: '' } };
  const [sample] = executeCode('Prepare Bulk Input', config, outputs);
  assert.match(sample.json.input.urlsText, /\/docs\/structmint-hub-screenshot\.png$/);
  assert.equal(sample.json.input.sourceDatasetId, undefined);
  assert.equal(sample.json.input.urlFieldPaths, undefined);
  assert.equal(sample.json.input.maxFiles, 1);
  assert.equal(sample.json.input.extractFromWebpages, false);
  assert.equal(sample.json.input.watchMode, false);
  assert.equal(sample.json.input.watchNamespace, undefined);
  assert.equal(sample.json.input.imageFormat, 'webp');
  assert.equal(sample.json.input.createZipArchive, true);
  const expression = nodes['Start Bulk Media Run'].parameters.url.match(/^=\{\{\s*(.*?)\s*\}\}$/)[1];
  const sampleUrl = new URL(runInNewContext(expression, { $json: sample.json }));
  assert.equal(sampleUrl.searchParams.get('memory'), '1024');
  assert.equal(sampleUrl.searchParams.get('maxTotalChargeUsd'), '0.01');

  outputs['Manual Recovery Config'].trySample = false;
  const [manualBatch] = executeCode('Prepare Bulk Input', config, outputs);
  const [scheduledBatch] = executeCode('Prepare Bulk Input', config);
  assert.deepEqual(manualBatch, scheduledBatch);
  assert.equal(scheduledBatch.json.input.watchMode, true);
  assert.equal(scheduledBatch.json.input.watchNamespace, 'actual-catalog');
  assert.equal(scheduledBatch.json.input.sourceDatasetId, 'ActualCatalogDataset');
  const batchUrl = new URL(runInNewContext(expression, { $json: scheduledBatch.json }));
  assert.equal(batchUrl.searchParams.has('memory'), false);
  assert.equal(batchUrl.searchParams.get('maxTotalChargeUsd'), '0.25');
});

test('a verified Dataset replaces starter URLs and preserves the selected image column and namespace', () => {
  const config = {
    sourceDatasetId: ' catalogFixtureDataset ',
    sampleUrls: ['https://example.com/demo.png'],
    datasetUrlFields: 'Image Src\r\n\r\n images[].url ',
    watchStateKey: 'supplier-a-catalog',
    maxTotalChargeUsd: 0.45,
  };
  const [prepared] = executeCode('Prepare Bulk Input', config);
  assert.equal(prepared.json.input.sourceDatasetId, 'catalogFixtureDataset');
  assert.deepEqual(prepared.json.input.urlFieldPaths, ['Image Src', 'images[].url']);
  assert.equal(prepared.json.input.urlsText, undefined);
  assert.equal(prepared.json.input.watchNamespace, 'supplier-a-catalog');
  assert.equal(prepared.json.maxTotalChargeUsd, 0.45);
  const [defaults] = executeCode('Prepare Bulk Input', { ...config, datasetUrlFields: '' });
  assert.equal(defaults.json.input.urlFieldPaths, undefined);
  assert.throws(() => executeCode('Prepare Bulk Input', { ...config, sourceDatasetId: 'not/a/dataset' }), /valid Apify Dataset ID/);
  assert.throws(() => executeCode('Prepare Bulk Input', { ...config, sourceDatasetId: '', sampleUrls: [] }), /Dataset ID or at least one URL/);
  assert.throws(() => executeCode('Prepare Bulk Input', { ...config, maxTotalChargeUsd: 0 }), /positive USD cap/);
});

test('Bulk launch accepts a deliberate batch file limit and keeps the legacy default', () => {
  const config = { sampleUrls: ['https://example.com/a.png'], maxTotalChargeUsd: 0.25 };
  const fields = nodes['Media Source Config'].parameters.assignments.assignments;
  assert.equal(fields.find(field => field.name === 'maxFiles')?.value, 1000);
  for (const maxFiles of [1, 1001, 50000]) {
    const [prepared] = executeCode('Prepare Bulk Input', { ...config, maxFiles });
    assert.equal(prepared.json.input.maxFiles, maxFiles);
    assert.equal(prepared.json.maxTotalChargeUsd, 0.25);
  }
  const [legacy] = executeCode('Prepare Bulk Input', config);
  assert.equal(legacy.json.input.maxFiles, 1000);
  for (const maxFiles of [0, -1, 1.5, 50001, '1001']) {
    assert.throws(() => executeCode('Prepare Bulk Input', { ...config, maxFiles }), /maxFiles.*1.*50,000/);
  }
});

test('the ZIP receipt distinguishes a truncated input queue from a complete or budget-limited batch', () => {
  const outputs = { 'Keep Apify Run ID': { runId, runUrl: 'https://console.apify.com/view/runs/' + runId } };
  const summary = {
    status: 'SUCCEEDED', downloadedCount: 1, zipArchiveKey: 'ARCHIVE.zip',
    warnings: ['Discovered 1001 unique URLs; truncated to maxFiles=1000.'],
  };
  const [receipt] = executeCode('Keep Bulk ZIP Receipt', response(summary), outputs);
  assert.equal(receipt.json.batchStatus, 'FILE_LIMIT');
  assert.equal(receipt.json.zipArchiveKey, 'ARCHIVE.zip');
  assert.deepEqual(receipt.json.fileLimit, { uniqueUrlsDiscovered: 1001, maxFiles: 1000 });
  outputs['Keep Bulk ZIP Receipt'] = receipt.json;
  const [row] = executeCode('Prepare Asset Manifest Row', response([{status: 'downloaded', filename: 'a.webp'}]), outputs);
  assert.deepEqual(row.json.fileLimit, receipt.json.fileLimit);
  const [both] = executeCode('Keep Bulk ZIP Receipt', response({ ...summary, budgetLimitReached: true }), outputs);
  assert.equal(both.json.batchStatus, 'BUDGET_LIMIT');
  assert.deepEqual(both.json.fileLimit, receipt.json.fileLimit);
  const [full] = executeCode('Keep Bulk ZIP Receipt', response({ ...summary, warnings: [] }), outputs);
  assert.equal(full.json.batchStatus, 'SUCCEEDED');
  assert.equal(full.json.fileLimit, null);
});

test('polling retains the ID through pending and terminal states', () => {
  const [receipt] = executeCode('Keep Apify Run ID', { data: { id: runId } }, {}, 1_000);
  const outputs = { 'Keep Apify Run ID': receipt.json };
  assert.equal(receipt.json.pollUntil, 601_000);
  assert.throws(() => executeCode('Keep Apify Run ID', {}), /bulk-file-media-downloader\/runs.*before retrying/);
  const [pending] = executeCode('Check Apify Run Status', response({ data: { id: runId, actId, status: 'RUNNING' } }), outputs);
  assert.equal(pending.json.runId, runId);
  assert.equal(pending.json.shouldPoll, true);
  const [complete] = executeCode('Check Apify Run Status', response({ data: { id: runId, actId, status: 'SUCCEEDED' } }), outputs, 650_000);
  assert.equal(complete.json.shouldPoll, false);
  assert.throws(() => executeCode('Check Apify Run Status', response({ data: { id: runId, actId, status: 'RUNNING' } }), outputs, 601_000), /Stopped waiting.*exampleRunId/);
  assert.throws(() => executeCode('Check Apify Run Status', response({ data: { id: runId, actId, status: 'ABORTED' } }), outputs), /ABORTED.*exampleRunId/);
  assert.throws(() => executeCode('Check Apify Run Status', response({ data: { id: 'other', actId, status: 'SUCCEEDED' } }), outputs), /expected run/);
  assert.throws(() => executeCode('Check Apify Run Status', response({ data: { id: runId, actId: 'anotherActor', status: 'SUCCEEDED' } }), outputs), /StructMint Bulk Media/);
});

test('the ZIP comes from OUTPUT while partial batches retain every downloaded file', () => {
  const outputs = {
    'Keep Apify Run ID': { runId, runUrl: 'https://console.apify.com/view/runs/' + runId },
  };
  const summary = {
    status: 'PARTIAL', downloadedCount: 2, budgetLimitReached: true, budgetSkippedCount: 1,
    zipArchiveKey: 'inventory December.zip', zipArchiveUrl: 'https://example.com/ARCHIVE.zip',
    zipEntryCount: 2, zipArchiveBytes: 6229375,
  };
  const [receipt] = executeCode('Keep Bulk ZIP Receipt', response(summary), outputs);
  outputs['Keep Bulk ZIP Receipt'] = receipt.json;
  assert.equal(receipt.json.zipEntryCount, 2);
  assert.equal(receipt.json.zipArchiveBytes, 6229375);
  assert.equal(receipt.json.zipRecordUrl, 'https://api.apify.com/v2/actor-runs/exampleRunId/key-value-store/records/inventory%20December.zip');
  const rows = [
    { status: 'downloaded', filename: 'one.webp', zipEntryPath: 'one.webp', kvsUrl: 'https://example.com/one.webp' },
    { status: 'downloaded', filename: 'two.pdf', zipEntryPath: 'files/two.pdf',
      cloudProvider: 'r2', cloudBucket: 'private-catalog', cloudKey: 'catalog/áo xanh.pdf',
      cloudUrl: 'https://example.com/two.pdf', kvsUrl: 'https://example.com/apify/two.pdf',
      metadata: { sku: '00105', datasetItemIndex: 0, title: 'Supplier title' } },
    { status: 'budget_skipped', filename: 'three.webp' },
  ];
  const result = executeCode('Prepare Asset Manifest Row', response(rows), outputs).map(item => item.json);
  assert.deepEqual(result.map(row => row.filename), ['one.webp', 'two.pdf']);
  assert.deepEqual(result.map(row => row.targetUrl), ['https://example.com/one.webp', 'https://example.com/two.pdf']);
  assert.equal(result[0].cloudBucket, null);
  assert.equal(result[0].kvsUrl, 'https://example.com/one.webp');
  assert.equal(result[1].cloudProvider, 'r2');
  assert.equal(result[1].cloudBucket, 'private-catalog');
  assert.equal(result[1].cloudKey, 'catalog/áo xanh.pdf');
  assert.equal(result[1].sourceSku, '00105');
  assert.equal(result[1].sourceDatasetItemIndex, 0);
  assert.equal(result[0].sourceSku, null);
  assert.equal(result[0].sourceDatasetItemIndex, null);
  assert.equal(Object.hasOwn(result[1], 'metadata'), false);
  assert.equal(Object.hasOwn(result[1], 'title'), false);
  const [, numericSku] = executeCode('Prepare Asset Manifest Row', response([
    { ...rows[0], metadata: { sku: { invalid: true }, datasetItemIndex: -1 } },
    { ...rows[1], metadata: { sku: 105, datasetItemIndex: 2 } },
  ]), outputs).map(item => item.json);
  assert.equal(numericSku.sourceSku, '105');
  assert.equal(numericSku.sourceDatasetItemIndex, 2);
  assert.equal(result[1].cloudUrl, 'https://example.com/two.pdf');
  assert.equal(result[1].kvsUrl, 'https://example.com/apify/two.pdf');
  for (const row of result) {
    assert.equal(row.runId, runId);
    assert.equal(row.zipArchiveUrl, 'https://example.com/ARCHIVE.zip');
    assert.equal(row.zipArchiveKey, 'inventory December.zip');
    assert.equal(row.zipRecordUrl, receipt.json.zipRecordUrl);
    assert.equal(row.actorOutputStatus, 'PARTIAL');
    assert.equal(row.budgetLimitReached, true);
    assert.equal(row.budgetSkippedCount, 1);
  }
  assert.throws(() => executeCode('Prepare Asset Manifest Row', response(rows.slice(1)), outputs), /different download totals/);
  const [empty] = executeCode('Keep Bulk ZIP Receipt', response({ status: 'SUCCEEDED', downloadedCount: 0 }), outputs);
  outputs['Keep Bulk ZIP Receipt'] = empty.json;
  assert.equal(empty.json.zipRecordUrl, null);
  assert.deepEqual(executeCode('Prepare Asset Manifest Row', response([]), outputs), []);
  const [failed] = executeCode('Keep Bulk ZIP Receipt', response({ status: 'FAILED' }), outputs);
  outputs['Keep Bulk ZIP Receipt'] = failed.json;
  assert.throws(() => executeCode('Prepare Asset Manifest Row', response([]), outputs), /reported failure/);
  assert.throws(() => executeCode('Keep Bulk ZIP Receipt', response({ status: 'SUCCEEDED' }), outputs), /OUTPUT could not be read/);
});

test('Bulk keeps a partial ZIP and flags budget-limited results even after Apify succeeds', () => {
  const runUrl = 'https://console.apify.com/view/runs/' + runId;
  const outputs = { 'Keep Apify Run ID': { runId, runUrl } };
  const [receipt] = executeCode('Keep Bulk ZIP Receipt', response({
    status: 'SUCCEEDED', downloadedCount: 1, budgetLimitReached: true, budgetSkippedCount: 2,
    failedCount: 0, rejectedCount: 0, watchSkippedCount: 1, zipArchiveKey: 'ARCHIVE.zip',
  }), outputs);
  assert.equal(receipt.json.actorOutputStatus, 'SUCCEEDED');
  assert.equal(receipt.json.batchStatus, 'BUDGET_LIMIT');
  assert.equal(receipt.json.budgetSkippedCount, 2);
  assert.equal(receipt.json.watchSkippedCount, 1);
  assert.match(receipt.json.zipRecordUrl, /ARCHIVE\.zip$/);

  outputs['Keep Bulk ZIP Receipt'] = receipt.json;
  const rows = [{ status: 'downloaded', filename: 'one.webp' }, { status: 'budget_skipped' }];
  const assets = executeCode('Prepare Asset Manifest Row', response(rows), outputs);
  assert.equal(assets.length, 1);
  assert.equal(assets[0].json.batchStatus, 'BUDGET_LIMIT');
  assert.equal(assets[0].json.runId, runId);
});

test('the receipt distinguishes zero downloads from a budget stop, without adding fake asset rows', () => {
  const runUrl = 'https://console.apify.com/view/runs/' + runId;
  const outputs = { 'Keep Apify Run ID': { runId, runUrl } };
  const scenarios = [
    [{ status: 'SUCCEEDED', downloadedCount: 0, watchSkippedCount: 3 }, 'NO_DOWNLOADS'],
    [{ status: 'SUCCEEDED', downloadedCount: 0, budgetSkippedCount: 3 }, 'BUDGET_LIMIT'],
    [{ status: 'SUCCEEDED', downloadedCount: 0, budgetLimitReached: true, budgetSkippedCount: 0 }, 'BUDGET_LIMIT'],
    [{ status: 'PARTIAL', downloadedCount: 0, failedCount: 1, watchSkippedCount: 1 }, 'PARTIAL'],
  ];
  for (const [summary, expected] of scenarios) {
    const [receipt] = executeCode('Keep Bulk ZIP Receipt', response(summary), outputs);
    assert.equal(receipt.json.batchStatus, expected);
    assert.equal(receipt.json.runUrl, runUrl);
    assert.equal(receipt.json.zipRecordUrl, null);
    outputs['Keep Bulk ZIP Receipt'] = receipt.json;
    assert.deepEqual(executeCode('Prepare Asset Manifest Row', response([]), outputs), []);
  }
  const [failed] = executeCode('Keep Bulk ZIP Receipt', response({
    status: 'FAILED', downloadedCount: 0, budgetLimitReached: true, rejectedCount: 2,
  }), outputs);
  assert.equal(failed.json.batchStatus, 'FAILED');
  assert.equal(failed.json.rejectedCount, 2);
});
