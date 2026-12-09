import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { preparePdfEditionInput } from '../docs/pdf-edition-input.mjs';

const path = new URL('../workflows/n8n/09-pdf-structured-tables-change-watch.json', import.meta.url);
const workflow = JSON.parse(readFileSync(path, 'utf8'));
const makePath = new URL('../workflows/make/pdf-structured-tables-watch-make-blueprint.json', import.meta.url);
const makeBlueprint = JSON.parse(readFileSync(makePath, 'utf8'));
const makeRecovery = JSON.parse(readFileSync(new URL('../workflows/make/pdf-structured-tables-watch-results-make-blueprint.json', import.meta.url), 'utf8'));
const requestNode = workflow.nodes.find(node => node.id === 'apify-pdf-tables-watch');
const preparationNode = workflow.nodes.find(node => node.id === 'prepare-pdf-watch-input');
const digestNode = workflow.nodes.find(node => node.id === 'format-pdf-change-digest');
const statusNode = workflow.nodes.find(node => node.id === 'check-run-status');
const summaryReadNode = workflow.nodes.find(node => node.id === 'read-pdf-watch-summary');
const summaryCheckNode = workflow.nodes.find(node => node.id === 'check-pdf-watch-summary');
const unpackNode = workflow.nodes.find(node => node.id === 'unpack-pdf-watch-documents');
const receipt = {
  runId: 'PdfWatchSample',
  runUrl: 'https://console.apify.com/view/runs/PdfWatchSample',
  recoveryHint: 'Open https://console.apify.com/view/runs/PdfWatchSample and enter PdfWatchSample in Manual Recovery Config → existingRunId to retry the read.',
  pollUntil: Date.now() + 60_000,
};

/**
 * Evaluate the n8n launch preparation and HTTP expressions for one trigger path.
 * @param {object} config Values from the Watch Config node.
 * @param {object|null} manualInput Values from the manual node, or null for a schedule.
 * @returns {{input: object, url: URL}} The prepared request body and URL.
 * @throws {Error} If the run input is invalid or a scheduled run contains a trial pair.
 */
function prepareWatchRequest(config, manualInput = {}) {
  const prepared = runInNewContext(`(function () {\n${preparationNode.parameters.jsCode}\n})()`, {
    $input: { first: () => ({ json: config }) },
    $: name => {
      assert.equal(name, 'Manual Recovery Config');
      return { isExecuted: manualInput !== null, first: () => ({ json: manualInput }) };
    },
  })[0].json;
  const evaluate = expression => runInNewContext(expression.slice(3, -2).trim(), { $json: prepared });
  return {
    input: JSON.parse(evaluate(requestNode.parameters.jsonBody)),
    url: new URL(evaluate(requestNode.parameters.url)),
  };
}

/**
 * Prepare a legacy Watch Config request and return its parsed Actor input.
 * @param {object} config Values from the Watch Config node.
 * @returns {object} Request body using the current Actor field names.
 * @throws {Error} If the n8n launch preparation fails.
 */
function prepareWatchInput(config) {
  return prepareWatchRequest(config).input;
}

/**
 * Runs the unchanged n8n Code node script using given Apify records.
 * @param {object[]} records Records returned by the Actor run.
 * @param {number} documentsFailed Number of failed PDFs in the run summary.
 * @returns {object[]} Output digests with n8n item linkage.
 * @throws {Error} If the exported Code node fails to execute.
 */
function formatDigests(records, documentsFailed = 0) {
  return runInNewContext(`(function () {\n${digestNode.parameters.jsCode}\n})()`, {
    $input: { all: () => records.map(json => ({ json })) },
    $: name => ({ first: () => ({ json: name === 'Check PDF Watch Summary' ? { documentsFailed } : receipt }) }),
  });
}

test('the two launch paths share one capped POST and manual recovery bypasses it', () => {
  const manual = workflow.nodes.find(node => node.type === 'n8n-nodes-base.manualTrigger');
  const daily = workflow.nodes.filter(node => node.type === 'n8n-nodes-base.scheduleTrigger');
  assert.equal(daily.length, 1);
  assert.equal(workflow.connections[manual.name].main[0][0].node, 'Manual Recovery Config');
  assert.equal(workflow.connections[daily[0].name].main[0][0].node, 'Watch Config');
  assert.equal(workflow.connections['Manual Recovery Config'].main[0][0].node, 'Existing Apify Run?');
  assert.equal(workflow.connections['Existing Apify Run?'].main[0][0].node, 'Keep Apify Run ID');
  assert.equal(workflow.connections['Existing Apify Run?'].main[1][0].node, 'Watch Config');
  assert.equal(workflow.connections['Watch Config'].main[0][0].node, preparationNode.name);
  assert.equal(workflow.connections[preparationNode.name].main[0][0].node, 'Start PDF Watch Run');
  assert.equal(workflow.connections['Still Running?'].main[0][0].node, 'Wait Before Checking Again');
  assert.equal(workflow.connections['Wait Before Checking Again'].main[0][0].node, 'Read Apify Run Status');
  assert.equal(workflow.connections['Still Running?'].main[1][0].node, summaryReadNode.name);
  assert.equal(workflow.connections[summaryReadNode.name].main[0][0].node, summaryCheckNode.name);
  assert.equal(workflow.connections[summaryCheckNode.name].main[0][0].node, 'Read PDF Watch Dataset');
  assert.match(summaryReadNode.parameters.url, /\$json\.runId.*\/key-value-store\/records\/OUTPUT/);
  assert.equal(summaryReadNode.parameters.options.response.response.outputPropertyName, 'body');
  const requests = workflow.nodes.filter(node => node.type === 'n8n-nodes-base.httpRequest');
  assert.deepEqual(requests.filter(node => node.parameters.method === 'POST'), [requestNode]);
  assert.ok(requests.every(node => node.parameters.genericAuthType === 'httpHeaderAuth' && !node.credentials));
  const launchUrl = prepareWatchRequest({}).url;
  assert.match(launchUrl.pathname, /\/runs$/);
  assert.equal(launchUrl.searchParams.get('maxTotalChargeUsd'), '0.05');
  assert.equal(launchUrl.searchParams.get('waitForFinish'), '0');
});

test('the edition pair sets the live series option only when needed', () => {
  const base = { pdfUrl: 'https://example.com/current.pdf', watchStateKey: 'supplier-fees', matchBaselineByWatchKey: false, rowKeyColumns: ['Code'], mergeWrappedContinuationRows: true };
  const standard = prepareWatchInput(base);
  assert.deepEqual(standard.pdfUrls, [base.pdfUrl]);
  assert.equal(standard.matchBaselineAcrossSeries, false);
  assert.equal(standard.watchNamespace, base.watchStateKey);
  assert.equal(standard.watchStateKey, undefined);
  assert.equal(standard.watchMode, true);

  const previousPdfUrl = 'https://example.com/previous.pdf';
  const comparison = prepareWatchInput({ ...base, previousPdfUrl });
  assert.deepEqual(comparison.pdfUrls, [previousPdfUrl, base.pdfUrl]);
  assert.equal(comparison.matchBaselineAcrossSeries, true);
  assert.equal(comparison.matchBaselineByWatchKey, undefined);
  assert.deepEqual(comparison.rowKeyColumns, ['Code']);
  assert.equal(comparison.mergeWrappedContinuationRows, true);
});

test('manual n8n trial uses the same prepared pair and options as the browser form', () => {
  const input = preparePdfEditionInput({
    previousUrl: 'https://example.com/2025.pdf', currentUrl: 'https://example.com/2026.pdf',
    keyColumns: 'Section\nCode', tableStrategy: 'text', storeValues: true, ignoreFootnotes: true, mergeWrappedRows: true,
  }, '9c47719b-8205-4ba3-9c56-1a806db62abd');

  const request = prepareWatchRequest({ pdfUrl: 'https://example.com/scheduled.pdf', previousPdfUrl: 'https://example.com/legacy.pdf' }, {
    comparisonInputJson: JSON.stringify(input),
  });
  assert.deepEqual(request.input, input);
  assert.equal(request.url.searchParams.get('maxTotalChargeUsd'), '0.02');
  assert.equal(request.url.searchParams.get('memory'), '512');
  assert.throws(() => prepareWatchRequest({}, { comparisonInputJson: '{' }), /Paste the comparison JSON/);
  assert.throws(() => prepareWatchRequest({}, { comparisonInputJson: JSON.stringify({ ...input, watchNamespace: 'production' }) }), /fresh comparison/);
  assert.throws(() => prepareWatchRequest({}, { comparisonInputJson: JSON.stringify({ ...input, pdfUrls: [input.pdfUrls[0], input.pdfUrls[0]] }) }), /two public PDFs/);
});

test('scheduled runs use one report and reject a leftover previous edition before HTTP', () => {
  const config = { pdfUrl: 'https://example.com/scheduled.pdf', watchStateKey: 'current-watch' };
  const request = prepareWatchRequest(config, null);

  assert.deepEqual(request.input.pdfUrls, [config.pdfUrl]);
  assert.equal(request.input.watchNamespace, 'current-watch');
  assert.equal(request.url.searchParams.get('maxTotalChargeUsd'), '0.05');
  assert.throws(() => prepareWatchRequest({ ...config, previousPdfUrl: 'https://example.com/old.pdf' }, null), /Clear previousPdfUrl/);
  assert.equal(prepareWatchRequest({ ...config, previousPdfUrl: 'https://example.com/old.pdf' }).input.pdfUrls.length, 2);
});

test('Watch Config passes through the selected layout and defaults to automatic', () => {
  const config = workflow.nodes.find(node => node.name === 'Watch Config');
  const layout = config.parameters.assignments.assignments.find(field => field.name === 'tableStrategy');
  assert.equal(layout.value, 'auto');
  assert.equal(layout.type, 'string');
  assert.equal(prepareWatchInput({}).tableStrategy, 'auto');
  assert.equal(prepareWatchInput({ tableStrategy: '' }).tableStrategy, 'auto');
  assert.equal(prepareWatchInput({ tableStrategy: 'text' }).tableStrategy, 'text');
});

test('only the expected Actor and a successful terminal status reach Dataset reads', () => {
  /** Runs the status node with an Apify response. @param {object} run Apify run. @returns {object} Check output. @throws {Error} For a mismatched or failed run. */
  function checkRun(run) {
    return runInNewContext(`(function () {${statusNode.parameters.jsCode}})()`, {
      $input: { first: () => ({ json: { statusCode: 200, body: { data: run } } }) },
      $: () => ({ first: () => ({ json: receipt }) }),
    })[0].json;
  }
  const run = { id: receipt.runId, actId: 'DCkQiVeERzDAvz1VC' };
  assert.equal(checkRun({ ...run, status: 'RUNNING' }).shouldPoll, true);
  assert.equal(checkRun({ ...run, status: 'SUCCEEDED' }).shouldPoll, false);
  assert.throws(() => checkRun({ ...run, status: 'FAILED' }), /FAILED.*view\/runs\/PdfWatchSample/);
  assert.throws(() => checkRun({ ...run, actId: 'anotherActor', status: 'SUCCEEDED' }), /PDF Table Watch/);
  assert.throws(() => checkRun({ ...run, id: 'anotherRun', status: 'SUCCEEDED' }), /expected run/);
});

test('read failures at each stage identify the original run and the read-only recovery field', () => {
  const readers = [
    ['Read Apify Run Status', statusNode, 'status'],
    ['Read PDF Watch Summary', summaryCheckNode, 'OUTPUT summary'],
    ['Read PDF Watch Dataset', unpackNode, 'Dataset'],
  ];
  for (const [name, code, stage] of readers) {
    const node = workflow.nodes.find(entry => entry.name === name);
    assert.equal(node.onError, 'continueRegularOutput');
    assert.equal(node.parameters.options.response.response.fullResponse, true);
    assert.equal(node.parameters.options.response.response.neverError, true);
    for (const response of [{ statusCode: 503, body: { error: 'upstream' } }, { error: 'socket closed' }]) {
      assert.throws(() => runInNewContext(`(function () {${code.parameters.jsCode}})()`, {
        $input: { first: () => ({ json: response }) },
        $: () => ({ first: () => ({ json: receipt }) }),
      }), error => {
        assert.ok(error.message.includes(stage));
        assert.ok(error.message.includes(receipt.runUrl));
        assert.match(error.message, /existingRunId/);
        if (response.statusCode) assert.match(error.message, /HTTP 503/);
        else assert.doesNotMatch(error.message, /undefined|socket closed|HTTP/);
        return true;
      });
    }
  }
});

test('an empty Dataset reaches the formatter only when PDF processing failed', () => {
  /** Runs the import’s Dataset reader. @param {unknown} body Dataset response body. @param {number} documentsFailed Failed PDFs in OUTPUT. @param {number} [documentsEmitted] Reported document count. @returns {object[]} Extracted rows or an item to report the failure. @throws {Error} If the body or count is inconsistent. */
  function unpack(body, documentsFailed = 0, documentsEmitted) {
    return runInNewContext(`(function () {${unpackNode.parameters.jsCode}})()`, {
      $input: { first: () => ({ json: { statusCode: 200, body } }) },
      $: name => ({ first: () => ({ json: name === 'Check PDF Watch Summary' ? { documentsFailed, documentsEmitted } : receipt }) }),
    });
  }
  assert.equal(unpack([]).length, 0);
  assert.equal(unpack([], 0, 0).length, 0);
  assert.equal(unpack([{ documentId: 'same-run-fees' }], 0, 1).length, 1);
  assert.throws(() => unpack([], 0, 1), /0 of 1 expected.*view\/runs\/PdfWatchSample/);
  assert.throws(() => unpack([{ documentId: 'earlier' }], 0, 2), /1 of 2 expected.*view\/runs\/PdfWatchSample/);
  assert.throws(() => unpack([{ documentId: 'earlier' }, null], 0, 2), /1 of 2 expected/);
  const partial = unpack([], 1);
  assert.equal(partial.length, 1);
  assert.equal(partial[0].pairedItem.item, 0);
  assert.throws(() => formatDigests(partial.map(item => item.json), 1), /1 failed PDF.*view\/runs\/PdfWatchSample/);
  const [document] = unpack([null, { documentId: 'fees' }]);
  assert.equal(document.json.documentId, 'fees');
  assert.equal(document.pairedItem.item, 0);
  assert.throws(() => unpack({}), /Dataset rows.*view\/runs\/PdfWatchSample/);
});

test('unchanged PDF runs pass the summary check while total processing failures surface the same run', () => {
  /** Runs the summary check with the HTTP response. @param {number} statusCode HTTP status. @param {unknown} body Response body. @returns {object} Processing status for the same run. @throws {Error} When the Actor could not process any PDF or OUTPUT is unavailable. */
  function checkSummary(statusCode, body) {
    return runInNewContext(`(function () {${summaryCheckNode.parameters.jsCode}})()`, {
      $input: { first: () => ({ json: { statusCode, body } }) },
      $: () => ({ first: () => ({ json: receipt }) }),
    })[0].json;
  }
  const unchanged = { status: 'SUCCEEDED', documentsEmitted: 0, documentsUnchanged: 1, documentsFailed: 0 };
  assert.equal(checkSummary(200, JSON.stringify(unchanged)).processingStatus, 'SUCCEEDED');
  assert.equal(checkSummary(200, JSON.stringify(unchanged)).documentsEmitted, 0);
  assert.equal(checkSummary(200, { ...unchanged, documentsEmitted: 2 }).documentsEmitted, 2);
  assert.throws(() => checkSummary(200, { ...unchanged, documentsEmitted: '2' }), /invalid.*document count/);
  assert.equal(checkSummary(200, { status: 'PARTIAL_SUCCESS', documentsFailed: 1 }).documentsFailed, 1);
  assert.throws(() => checkSummary(200, { status: 'COMPLETED_WITH_ERRORS', documentsFailed: 2 }), /COMPLETED_WITH_ERRORS.*2 failed PDFs.*view\/runs\/PdfWatchSample/);
  assert.throws(() => checkSummary(200, { status: 'NO_INPUT_URLS', documentsFailed: 0 }), /NO_INPUT_URLS.*view\/runs\/PdfWatchSample/);
  assert.throws(() => checkSummary(404, 'Missing record'), /HTTP 404.*view\/runs\/PdfWatchSample/);
  assert.throws(() => checkSummary(200, 'Not JSON'), /not valid JSON.*view\/runs\/PdfWatchSample/);
});

test('includes partial processing failures on valid change digests without adding a change alert', () => {
  const changed = { documentId: 'fees', watchStatus: 'CHANGED', reportDiff: { hasPreviousBaseline: true, tablesChanged: 1 } };
  const unchanged = { documentId: 'rates', watchStatus: 'UNCHANGED', reportDiff: { hasPreviousBaseline: true } };
  const digests = formatDigests([changed, unchanged], 1);
  assert.equal(digests.length, 1);
  assert.equal(digests[0].json.documentsFailed, 1);
  assert.match(digests[0].json.summaryMarkdown, /PDFs with processing errors: 1.*view\/runs\/PdfWatchSample/);
  assert.equal(formatDigests([changed])[0].json.documentsFailed, undefined);
});

test('exports an inactive workflow that authenticates with a user-selected Header Auth credential', () => {
  assert.equal(workflow.active, false);
  assert.equal(requestNode.parameters.authentication, 'genericCredentialType');
  assert.equal(requestNode.parameters.genericAuthType, 'httpHeaderAuth');
  assert.equal(requestNode.parameters.headerParameters, undefined);
  assert.equal(requestNode.credentials, undefined);
  assert.equal(requestNode.retryOnFail, false);
});

test('both imports store hashes by default and n8n requires explicit opt-in for literal values', () => {
  const config = workflow.nodes.find(node => node.id === 'set-watch-config');
  const setting = config.parameters.assignments.assignments.find(assignment => assignment.name === 'storeCellValuesForDiff');
  const sample = { pdfUrl: 'https://example.com/current.pdf', previousPdfUrl: 'https://example.com/previous.pdf' };
  assert.equal(setting.value, false);
  assert.equal(setting.type, 'boolean');
  assert.equal(prepareWatchInput(sample).storeCellValuesForDiff, false);
  assert.equal(prepareWatchInput({ ...sample, storeCellValuesForDiff: 'false' }).storeCellValuesForDiff, false);
  assert.equal(prepareWatchInput({ ...sample, storeCellValuesForDiff: true }).storeCellValuesForDiff, true);
  assert.equal(JSON.parse(makeBlueprint.flow[0].mapper.data).storeCellValuesForDiff, false);
});

test('Make PDF Watch uses one capped launch, keeps the run ID, and skips uncertain launches', () => {
  const [request, receipt, summary, dataset] = makeBlueprint.flow;
  const iterator = makeBlueprint.flow.find(node => node.module === 'builtin:BasicFeeder');
  const input = JSON.parse(request.mapper.data);
  assert.equal(input.watchNamespace, 'public-cloud-fee-schedule');
  assert.equal(input.watchStateKey, undefined);
  assert.equal(input.onlyChanged, true);
  assert.equal(request.mapper.method, 'post');
  const launchUrl = new URL(request.mapper.url);
  assert.match(launchUrl.pathname, /\/runs$/);
  assert.equal(launchUrl.searchParams.get('maxTotalChargeUsd'), '0.05');
  assert.equal(launchUrl.searchParams.get('waitForFinish'), '20');
  assert.deepEqual(makeBlueprint.flow.filter(node => node.mapper.method === 'post'), [request]);
  assert.equal(receipt.mapper.variables.find(variable => variable.name === 'runId').value, '{{1.data.data.id}}');
  assert.equal(request.parameters.handleErrors, true);
  assert.equal(request.onerror[0].mapper.variables.find(variable => variable.name === 'launchState').value, 'UNKNOWN');
  assert.equal(request.onerror.at(-1).module, 'builtin:Ignore');
  assert.match(summary.mapper.url, /\/actor-runs\/\{\{6\.runId\}\}\/key-value-store\/records\/OUTPUT$/);
  assert.deepEqual(summary.filter.conditions, [[
    { a: '{{6.runStatus}}', b: 'SUCCEEDED', o: 'text:equal' },
    { a: '{{1.data.data.actId}}', b: 'DCkQiVeERzDAvz1VC', o: 'text:equal' },
  ]]);
  assert.match(dataset.mapper.url, /\/actor-runs\/\{\{6\.runId\}\}\/dataset\/items/);
  assert.equal(iterator.mapper.array, '{{8.data}}');
});

test('Make recovery checks the identity, status and processing summary of the existing run', () => {
  const recoveredRequests = makeRecovery.flow.filter(node => node.module === 'http:ActionSendData');
  assert.equal(recoveredRequests.length, 3);
  assert.ok(recoveredRequests.every(node => node.mapper.method === 'get' && node.parameters.handleErrors));
  const [status, summary, items] = recoveredRequests;
  assert.match(status.mapper.url, /\/actor-runs\/\{\{1\.runId\}\}/);
  assert.match(summary.mapper.url, /\/actor-runs\/\{\{2\.data\.data\.id\}\}\/key-value-store\/records\/OUTPUT$/);
  assert.match(items.mapper.url, /\/actor-runs\/\{\{2\.data\.data\.id\}\}\/dataset\/items/);
  assert.deepEqual(summary.filter.conditions, [[
    { a: '{{2.data.data.status}}', b: 'SUCCEEDED', o: 'text:equal' },
    { a: '{{2.data.data.actId}}', b: 'DCkQiVeERzDAvz1VC', o: 'text:equal' },
    { a: '{{2.data.data.id}}', b: '{{1.runId}}', o: 'text:equal' },
  ]]);
});

test('Make distinguishes unchanged reports from total processing failures before reading the Dataset', () => {
  for (const [blueprint, summaryId] of [[makeBlueprint, 7], [makeRecovery, 6]]) {
    const summary = blueprint.flow.find(node => node.id === summaryId);
    const dataset = blueprint.flow[blueprint.flow.indexOf(summary) + 1];
    assert.equal(summary.mapper.method, 'get');
    assert.equal(summary.mapper.parseResponse, true);
    assert.equal(summary.parameters.handleErrors, true);
    assert.equal(dataset.mapper.method, 'get');
    assert.deepEqual(dataset.filter.conditions, [
      [{ a: `{{${summaryId}.data.status}}`, b: 'SUCCEEDED', o: 'text:equal' }],
      [{ a: `{{${summaryId}.data.status}}`, b: 'PARTIAL_SUCCESS', o: 'text:equal' }],
    ]);
    const alert = blueprint.flow.at(-1);
    assert.equal(alert.mapper.variables.find(v => v.name === 'documentsFailed').value, `{{${summaryId}.data.documentsFailed}}`);
    assert.equal(alert.mapper.variables.find(v => v.name === 'processingStatus').value, `{{${summaryId}.data.status}}`);
  }
});

test('both Make blueprints expose the PDF counts and forward only a complete Dataset for alerts', () => {
  for (const [blueprint, summaryId, datasetId, runId, existingRun] of [
    [makeBlueprint, 7, 8, 6, false],
    [makeRecovery, 6, 3, 2, true],
  ]) {
    const datasetPosition = blueprint.flow.findIndex(module => module.id === datasetId);
    const receipt = blueprint.flow[datasetPosition + 1];
    const iterator = blueprint.flow[datasetPosition + 2];
    assert.equal(receipt.module, 'util:SetVariables');
    assert.equal(receipt.metadata.designer.name, 'Keep PDF record counts');
    assert.equal(iterator.module, 'builtin:BasicFeeder');
    const values = Object.fromEntries(receipt.mapper.variables.map(field => [field.name, field.value]));
    assert.deepEqual(values, {
      runId: existingRun ? `{{${runId}.data.data.id}}` : `{{${runId}.runId}}`,
      runUrl: existingRun ? `https://console.apify.com/view/runs/{{${runId}.data.data.id}}` : `{{${runId}.runUrl}}`,
      documentsEmitted: `{{${summaryId}.data.documentsEmitted}}`,
      datasetRecords: `{{length(${datasetId}.data)}}`,
    });
    assert.deepEqual(iterator.filter.conditions, [[
      { a: `{{${receipt.id}.datasetRecords}}`, b: '0', o: 'number:greater' },
      { a: `{{${receipt.id}.datasetRecords}}`, b: `{{${receipt.id}.documentsEmitted}}`, o: 'number:equal' },
    ]]);
    assert.equal(iterator.mapper.array, `{{${datasetId}.data}}`);
  }
});

test('Make only forwards verified table changes from both the direct run and the read-only recovery', () => {
  assert.deepEqual(makeBlueprint.flow.at(-1).filter.conditions, [[
    { a: '{{2.watchStatus}}', b: 'CHANGED', o: 'text:equal' },
    { a: '{{2.extractionComplete}}', b: '{{true}}', o: 'boolean:equal' },
    { a: '{{2.reportDiff.hasPreviousBaseline}}', b: '{{true}}', o: 'boolean:equal' },
    { a: '{{2.reportDiff.diffGated}}', b: '{{false}}', o: 'boolean:equal' },
    { a: '{{sum(2.reportDiff.tablesAdded; 2.reportDiff.tablesRemoved; 2.reportDiff.tablesChanged)}}', b: '0', o: 'number:greater' },
  ]]);
  const directOutput = makeBlueprint.flow.at(-1);
  const recoveredOutput = makeRecovery.flow.at(-1);
  assert.deepEqual(recoveredOutput.filter.conditions[0].map(c => ({ ...c, a: c.a.replaceAll('4.', '2.') })), directOutput.filter.conditions[0]);
  assert.equal(directOutput.mapper.variables.find(v => v.name === 'changeKey').value, '{{2.documentId}}:{{2.extractedAt}}');
  assert.equal(recoveredOutput.mapper.variables.find(v => v.name === 'changeKey').value, '{{4.documentId}}:{{4.extractedAt}}');
});

test('both Make outputs pass through cell details, composite keys and baseline mode from the same PDF', () => {
  for (const [blueprint, iterator] of [[makeBlueprint, 2], [makeRecovery, 4]]) {
    const output = blueprint.flow.at(-1);
    const variables = Object.fromEntries(output.mapper.variables.map(({ name, value }) => [name, value]));
    for (const field of ['cellChanges', 'rowKeyColumnsUsed', 'baselineMode']) {
      assert.equal(variables[field], `{{${iterator}.reportDiff.${field}}}`);
    }
  }
});

test('filters baselines, byte-only changes, incomplete extractions and gated diffs', () => {
  const comparable = { hasPreviousBaseline: true, diffGated: false, tablesChanged: 1 };
  const records = [
    { watchStatus: 'NEW', reportDiff: { hasPreviousBaseline: false, tablesAdded: 2 } },
    { watchStatus: 'UNCHANGED', reportDiff: comparable },
    { watchStatus: 'CHANGED', reportDiff: { ...comparable, tablesChanged: 0 } },
    { watchStatus: 'CHANGED', extractionComplete: false, reportDiff: comparable },
    { watchStatus: 'CHANGED', reportDiff: { ...comparable, diffGated: true } },
    { watchStatus: 'CHANGED' },
  ];
  assert.equal(formatDigests(records).length, 0);
  assert.throws(() => formatDigests(records, 2), /2 failed PDF.*view\/runs\/PdfWatchSample/);
});

test('preserves all report changes and links each digest to its source item', () => {
  const doc = { watchStatus: 'CHANGED', extractionComplete: true, pageCount: 2, tablesCount: 1, totalTableRows: 4, tables: [] };
  const results = formatDigests([
    { ...doc, documentId: 'removed-table', reportDiff: { hasPreviousBaseline: true, tablesRemoved: 1 } },
    { watchStatus: 'NEW' },
    { ...doc, documentId: 'new-fee', reportDiff: { hasPreviousBaseline: true, cellChanges: [{ tableIndex: 0, pageNumber: 2, rowKey: '001', column: 'Fee', previousValue: '10.00', currentValue: '12.00' }] } },
    { ...doc, documentId: 'hash-only', reportDiff: { hasPreviousBaseline: true, baselineMode: 'hash_only', tablesChanged: 1, cellChanges: [{ tableIndex: 0, pageNumber: 2, rowKey: 'hash-row', column: 'hash-column', previousValue: 'hash-before', currentValue: 'hash-after' }] } },
  ]);
  assert.equal(results.length, 3);
  assert.equal(results[0].pairedItem.item, 0);
  assert.equal(results[1].pairedItem.item, 2);
  assert.match(results[0].json.summaryMarkdown, /removed 1/);
  assert.match(results[1].json.summaryMarkdown, /\[001 \/ Fee\]: 10\.00 -> 12\.00/);
  assert.equal(results[1].json.runUrl, receipt.runUrl);
  assert.equal(results[1].json.digestId, 'PdfWatchSample:new-fee');
  assert.match(results[2].json.summaryMarkdown, /changed 1/);
  assert.match(results[2].json.summaryMarkdown, /stores hashes/);
  assert.doesNotMatch(results[2].json.summaryMarkdown, /hash-before|hash-after/);
  assert.equal(results[2].json.reportDiff.cellChanges.length, 1);
});
