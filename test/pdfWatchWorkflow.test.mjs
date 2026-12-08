import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const path = new URL('../workflows/n8n/09-pdf-structured-tables-change-watch.json', import.meta.url);
const workflow = JSON.parse(readFileSync(path, 'utf8'));
const makePath = new URL('../workflows/make/pdf-structured-tables-watch-make-blueprint.json', import.meta.url);
const makeBlueprint = JSON.parse(readFileSync(makePath, 'utf8'));
const requestNode = workflow.nodes.find(node => node.id === 'apify-pdf-tables-watch');
const digestNode = workflow.nodes.find(node => node.id === 'format-pdf-change-digest');

/**
 * Evaluates the JSON expression n8n will send to the Actor.
 * @param {object} config Values passed from the Watch Config node.
 * @returns {object} Parsed Apify request body.
 * @throws {Error} If the exported n8n expression or resulting JSON is invalid.
 */
function prepareWatchInput(config) {
  const expression = requestNode.parameters.jsonBody.match(/^=\{\{\s*([\s\S]+?)\s*\}\}$/)?.[1];
  assert.ok(expression);
  return JSON.parse(runInNewContext(expression, { $json: config }));
}

/**
 * Runs the unchanged n8n Code node script using given Apify records.
 * @param {object[]} records Records returned by the Actor run.
 * @returns {object[]} Output digests with n8n item linkage.
 * @throws {Error} If the exported Code node fails to execute.
 */
function formatDigests(records) {
  return runInNewContext(`(function () {\n${digestNode.parameters.jsCode}\n})()`, {
    $input: { all: () => records.map(json => ({ json })) },
  });
}

test('both triggers use one charged request and the edition pair sets series mode only when needed', () => {
  const manual = workflow.nodes.find(node => node.type === 'n8n-nodes-base.manualTrigger');
  const daily = workflow.nodes.filter(node => node.type === 'n8n-nodes-base.scheduleTrigger');
  assert.equal(daily.length, 1);
  assert.equal(workflow.connections[manual.name].main[0][0].node, 'Watch Config');
  assert.equal(workflow.connections[daily[0].name].main[0][0].node, 'Watch Config');
  assert.equal(new URL(requestNode.parameters.url).searchParams.get('maxTotalChargeUsd'), '0.05');

  const base = { pdfUrl: 'https://example.com/current.pdf', watchStateKey: 'supplier-fees', matchBaselineByWatchKey: false, rowKeyColumns: ['Code'], mergeWrappedContinuationRows: true };
  const standard = prepareWatchInput(base);
  assert.deepEqual(standard.pdfUrls, [base.pdfUrl]);
  assert.equal(standard.matchBaselineByWatchKey, false);
  assert.equal(standard.watchMode, true);

  const previousPdfUrl = 'https://example.com/previous.pdf';
  const comparison = prepareWatchInput({ ...base, previousPdfUrl });
  assert.deepEqual(comparison.pdfUrls, [previousPdfUrl, base.pdfUrl]);
  assert.equal(comparison.matchBaselineByWatchKey, true);
  assert.deepEqual(comparison.rowKeyColumns, ['Code']);
  assert.equal(comparison.mergeWrappedContinuationRows, true);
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
  assert.match(results[2].json.summaryMarkdown, /changed 1/);
  assert.match(results[2].json.summaryMarkdown, /stores hashes/);
  assert.doesNotMatch(results[2].json.summaryMarkdown, /hash-before|hash-after/);
  assert.equal(results[2].json.reportDiff.cellChanges.length, 1);
});
