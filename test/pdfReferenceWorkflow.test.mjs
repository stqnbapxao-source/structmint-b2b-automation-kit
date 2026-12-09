import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const workflow = JSON.parse(readFileSync(new URL('../workflows/n8n/19-pdf-reference-lookup.json', import.meta.url), 'utf8'));
const runId = 'SamplePdfRunId001';
const settings = { existingRunId: runId, reference: '003', referenceColumn: 'Code', valueColumn: 'Rate' };
const run = { id: runId, actId: 'DCkQiVeERzDAvz1VC', status: 'SUCCEEDED' };
const sourceUrl = 'https://example.org/synthetic-fees.pdf';
const table = { pageNumber: 1, records: [{ Code: '003', Rate: '19.00' }, { Code: '3', Rate: '2.00' }] };
const document = {
  sourceUrl,
  extractionComplete: true,
  scannedPagesDetected: [],
  tables: [table],
};
const completeSummary = {
  status: 'SUCCEEDED', urlsRequested: 1, urlsProcessed: 1, documentsEmitted: 1, documentsFailed: 0,
};

/**
 * Executes an embedded n8n Code node with plain JSON and named upstream results.
 * @param {string} name Workflow node name.
 * @param {object} input Current input data.
 * @param {Record<string, object>} upstream Earlier nodes' outputs.
 * @returns {object} The first returned JSON item.
 */
function execute(name, input, upstream = {}) {
  const node = workflow.nodes.find(entry => entry.name === name);
  const result = runInNewContext(`(() => {${node.parameters.jsCode}})()`, {
    $input: { first: () => ({ json: input }) },
    $: name => ({ first: () => ({ json: upstream[name] }) }),
  });
  return JSON.parse(JSON.stringify(result[0].json));
}

/**
 * Evaluates the lookup using a wrapped HTTP Dataset response.
 * @param {object[]} documents Apify Dataset items.
 * @param {object} [config] Lookup settings.
 * @param {object} [summaryResponse] Existing run summary HTTP response.
 * @returns {object} Lookup status and data.
 */
function lookup(documents, config = settings, summaryResponse = { statusCode: 200, body: JSON.stringify(completeSummary) }) {
  const validated = execute('Validate Lookup', config);
  const verified = execute('Verify PDF Run', { data: run }, { 'Validate Lookup': validated });
  const verifiedSummary = execute('Verify PDF Summary', summaryResponse, { 'Verify PDF Run': verified });
  return execute('Match PDF Reference', { body: documents }, { 'Verify PDF Summary': verifiedSummary });
}

test('the inactive manual template reads only the confirmed run and at most two Dataset items', () => {
  assert.equal(workflow.active, false);
  assert.deepEqual(workflow.nodes.filter(node => node.type.endsWith('Trigger')).map(node => node.type), ['n8n-nodes-base.manualTrigger']);
  const requests = workflow.nodes.filter(node => node.type.endsWith('.httpRequest'));
  assert.equal(requests.length, 3);
  assert.ok(requests.every(node => !node.credentials && node.parameters.method === 'GET' && node.parameters.genericAuthType === 'httpHeaderAuth'));
  assert.match(requests[0].parameters.url, /actor-runs\/' \+ \$json\.runId/);
  assert.match(requests[1].parameters.url, /key-value-store\/records\/OUTPUT/);
  assert.equal(requests[1].parameters.options.response.response.neverError, true);
  assert.match(requests[2].parameters.url, /actor-runs\/' \+ \$json\.runId \+ '\/dataset\/items\?format=json&limit=2/);
  assert.equal(requests[2].parameters.options.response.response.fullResponse, true);
  assert.deepEqual(workflow.connections['One Complete PDF?'].main.map(branch => branch[0].node),
    ['Read PDF Dataset', 'Match PDF Reference']);
});

test('invalid inputs and a different, wrong-ID or unfinished run fail before the Dataset read', () => {
  assert.throws(() => execute('Validate Lookup', { ...settings, existingRunId: '../bad' }), /run ID/);
  assert.throws(() => execute('Validate Lookup', { ...settings, reference: 3 }), /text reference/);
  assert.throws(() => execute('Validate Lookup', { ...settings, valueColumn: ' ' }), /table headers/);
  const upstream = { 'Validate Lookup': execute('Validate Lookup', settings) };
  for (const data of [{ ...run, id: 'DifferentRun' }, { ...run, actId: 'DifferentActor' }]) {
    assert.throws(() => execute('Verify PDF Run', { data }, upstream), /StructMint PDF Table Watch/);
  }
  assert.throws(() => execute('Verify PDF Run', { data: { ...run, status: 'RUNNING' } }, upstream), /successful/);
});

test('a unique match preserves the text reference and verbatim value with source and PDF page', () => {
  assert.deepEqual(lookup([document]), {
    runId, runUrl: 'https://console.apify.com/view/runs/' + runId,
    reference: '003', status: 'MATCHED', sourceUrl, page: 1, value: '19.00',
  });
  assert.equal(lookup([document], { ...settings, reference: '3' }).value, '2.00');
  const custom = { ...document, tables: [{ pageNumber: 2, records: [{ Referencia: '0004', Importe: '5,20' }] }] };
  assert.equal(lookup([custom], { ...settings, reference: '0004', referenceColumn: 'Referencia', valueColumn: 'Importe' }).value, '5,20');
});

test('absent and duplicate matches are distinguished from incomplete, scanned or malformed sources', () => {
  assert.equal(lookup([document], { ...settings, reference: '999' }).count, 0);
  const duplicate = lookup([{ ...document, tables: [table, { ...table, pageNumber: 2 }] }]);
  assert.deepEqual([duplicate.status, duplicate.count, duplicate.value], ['REVIEW_MATCH', 2, undefined]);
  assert.equal(lookup([]).reason, 'EXPECTED_ONE_DOCUMENT');
  assert.equal(lookup([document, document]).reason, 'EXPECTED_ONE_DOCUMENT');
  for (const variant of [
    { ...document, extractionComplete: false },
    { ...document, scannedPagesDetected: [2] },
    { ...document, wasPageTruncated: true },
    { ...document, tables: [{ ...table, records: [null] }] },
  ]) {
    assert.equal(lookup([variant]).status, 'REVIEW_SOURCE');
  }
  assert.equal(lookup([document], { ...settings, referenceColumn: 'Wrong' }).reason, 'REFERENCE_COLUMN_MISSING');
  assert.equal(lookup([document], { ...settings, valueColumn: 'Wrong' }).reason, 'MISSING_VALUE_OR_PAGE');
});

test('an otherwise matching row cannot pass when the existing PDF run summary is incomplete', () => {
  const cases = [
    [200, { ...completeSummary, status: 'PARTIAL_SUCCESS', urlsRequested: 2, urlsProcessed: 2, documentsFailed: 1 }, 'PDF_RUN_INCOMPLETE'],
    [200, { ...completeSummary, urlsRequested: 2 }, 'EXPECTED_ONE_PROCESSED_DOCUMENT'],
    [200, { ...completeSummary, documentsEmitted: 0 }, 'NO_DOCUMENT_EMITTED'],
    [200, { ...completeSummary, documentsFailed: '0' }, 'PDF_SUMMARY_UNAVAILABLE'],
    [200, '<html>not a PDF summary</html>', 'PDF_SUMMARY_UNAVAILABLE'],
    [404, completeSummary, 'PDF_SUMMARY_UNAVAILABLE'],
  ];
  for (const [statusCode, body, reason] of cases) {
    const actual = lookup([document], settings, { statusCode, body });
    assert.deepEqual(actual, {
      runId, runUrl: 'https://console.apify.com/view/runs/' + runId,
      reference: '003', status: 'REVIEW_SOURCE', reason,
    });
  }
});
