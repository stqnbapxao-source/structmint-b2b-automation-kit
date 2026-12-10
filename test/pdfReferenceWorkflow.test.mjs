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
 * @param {object|object[]} input Current input data or a batch of n8n items.
 * @param {Record<string, object>} upstream Earlier nodes' outputs.
 * @returns {object[]} The returned JSON items.
 */
function executeAll(name, input, upstream = {}) {
  const incoming = (Array.isArray(input) ? input : [input]).map(json => ({ json }));
  const node = workflow.nodes.find(entry => entry.name === name);
  const result = runInNewContext(`(() => {${node.parameters.jsCode}})()`, {
    $input: { first: () => incoming[0], all: () => incoming },
    $: name => ({ first: () => ({ json: upstream[name] }) }),
  });
  return JSON.parse(JSON.stringify(result.map(item => item.json)));
}

/**
 * Runs a node expected to produce exactly one item.
 * @param {string} name Workflow node name.
 * @param {object|object[]} input Input data.
 * @param {Record<string, object>} upstream Earlier node outputs.
 * @returns {object} The single JSON item.
 */
function execute(name, input, upstream = {}) {
  const results = executeAll(name, input, upstream);
  assert.equal(results.length, 1);
  return results[0];
}

/**
 * Evaluates the lookup using a wrapped HTTP Dataset response.
 * @param {object[]} documents Apify Dataset items.
 * @param {object|object[]} config Lookup settings for one or more references.
 * @param {object} [summaryResponse] Existing run summary HTTP response.
 * @returns {object[]} Lookup statuses and data.
 */
function lookupAll(documents, config, summaryResponse = { statusCode: 200, body: JSON.stringify(completeSummary) }) {
  const validated = execute('Validate Lookup', config);
  const verified = execute('Verify PDF Run', { statusCode: 200, body: JSON.stringify({ data: run }) }, { 'Validate Lookup': validated });
  const verifiedSummary = execute('Verify PDF Summary', summaryResponse, { 'Verify PDF Run': verified });
  return executeAll('Match PDF Reference', { statusCode: 200, body: JSON.stringify(documents) }, { 'Verify PDF Summary': verifiedSummary });
}

/**
 * Evaluates the manual one-reference setup.
 * @param {object[]} documents Apify Dataset items.
 * @param {object} [config] Lookup settings.
 * @param {object} [summaryResponse] Existing run summary HTTP response.
 * @returns {object} The reference's lookup result.
 */
function lookup(documents, config = settings, summaryResponse) {
  const results = lookupAll(documents, config, summaryResponse);
  assert.equal(results.length, 1);
  return results[0];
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
  assert.equal(requests[2].parameters.options.response.response.neverError, true);
  assert.equal(requests[2].onError, 'continueRegularOutput');
  assert.deepEqual(workflow.connections['One Complete PDF?'].main.map(branch => branch[0].node),
    ['Read PDF Dataset', 'Match PDF Reference']);
});

test('a failed run status read keeps the original run link before reading PDF output', () => {
  const request = workflow.nodes.find(node => node.name === 'Read Apify Run');
  assert.equal(request.onError, 'continueRegularOutput');
  assert.equal(request.parameters.options.response.response.neverError, true);
  assert.equal(request.parameters.options.response.response.responseFormat, 'text');
  const context = { 'Validate Lookup': execute('Validate Lookup', settings) };
  for (const [response, message] of [
    [{ statusCode: 403, body: 'Forbidden' }, /Could not read the PDF run status \(HTTP 403\)/],
    [{ statusCode: 429, body: JSON.stringify({ data: run }) }, /Could not read the PDF run status \(HTTP 429\)/],
    [{ statusCode: 200, body: '<html>Upstream error</html>' }, /Could not read the PDF run status/],
    [{ error: 'ETIMEDOUT' }, /Could not read the PDF run status/],
  ]) {
    assert.throws(() => execute('Verify PDF Run', response, context), error => {
      assert.match(error.message, message);
      assert.ok(error.message.includes('https://console.apify.com/view/runs/' + runId));
      assert.match(error.message, /same run ID/);
      return true;
    });
  }
});

test('the Dataset read reports transient errors with the original run and no Sheet key', () => {
  const config = { ...settings, expectedPdfUrl: sourceUrl, reportKey: 'monthly-fees' };
  const validated = execute('Validate Lookup', config);
  const verified = execute('Verify PDF Run', { statusCode: 200, body: JSON.stringify({ data: run }) }, { 'Validate Lookup': validated });
  const summary = execute('Verify PDF Summary', { statusCode: 200, body: JSON.stringify(completeSummary) }, { 'Verify PDF Run': verified });
  for (const response of [
    { error: 'ETIMEDOUT' },
    { statusCode: 403, body: 'Forbidden' },
    { statusCode: 429, body: JSON.stringify([document]) },
    { statusCode: 200, body: '<html>Upstream error</html>' },
  ]) {
    const row = execute('Match PDF Reference', response, { 'Verify PDF Summary': summary });
    assert.deepEqual(row, {
      runId, runUrl: 'https://console.apify.com/view/runs/' + runId, reference: '003',
      status: 'REVIEW_SOURCE', reason: 'PDF_DATASET_UNAVAILABLE',
    });
  }
});

test('invalid inputs and a different, wrong-ID or unfinished run fail before the Dataset read', () => {
  assert.throws(() => execute('Validate Lookup', { ...settings, existingRunId: '../bad' }), /run ID/);
  assert.throws(() => execute('Validate Lookup', { ...settings, reference: 3 }), /text reference/);
  assert.throws(() => execute('Validate Lookup', { ...settings, valueColumn: ' ' }), /table headers/);
  const upstream = { 'Validate Lookup': execute('Validate Lookup', settings) };
  for (const data of [{ ...run, id: 'DifferentRun' }, { ...run, actId: 'DifferentActor' }]) {
    assert.throws(() => execute('Verify PDF Run', { statusCode: 200, body: { data } }, upstream), /StructMint PDF Table Watch/);
  }
  assert.throws(() => execute('Verify PDF Run', { statusCode: 200, body: { data: { ...run, status: 'RUNNING' } } }, upstream), /successful/);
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

test('returns the same Sheet key across verified editions and separates different reports', () => {
  const oldConfig = { ...settings, expectedPdfUrl: sourceUrl, reportKey: 'monthly-fees' };
  const earlier = lookup([document], oldConfig);
  assert.equal(earlier.upsertKey, '["monthly-fees","","003"]');
  const laterUrl = 'https://example.org/synthetic-fees-next.pdf';
  const next = { ...document, sourceUrl: laterUrl, tables: [{ ...table, records: [{ Code: '003', Rate: '21.00' }] }] };
  const later = lookup([next], { ...oldConfig, expectedPdfUrl: laterUrl });
  const another = lookup([next], { ...oldConfig, expectedPdfUrl: laterUrl, reportKey: 'other-fees' });
  assert.equal(later.upsertKey, earlier.upsertKey);
  assert.notEqual(another.upsertKey, earlier.upsertKey);
  const sheet = new Map([earlier, later, another].map(row => [row.upsertKey, row.value]));
  assert.deepEqual([...sheet.values()], ['21.00', '21.00']);
  const wrongSource = lookup([next], oldConfig);
  assert.equal(wrongSource.upsertKey, undefined);
  assert.equal(wrongSource.status, 'REVIEW_SOURCE');
});

test('withholds keys for ambiguous rows and preserves a qualifying section in a matched key', () => {
  const config = { ...settings, expectedPdfUrl: sourceUrl, reportKey: 'monthly-fees', qualifierColumn: 'section', qualifier: 'South depot' };
  const section = { ...table, sectionTitle: 'South depot' };
  const matched = lookup([{ ...document, tables: [section] }], config);
  assert.equal(matched.upsertKey, '["monthly-fees","South depot","003"]');
  const duplicate = lookup([{ ...document, tables: [section, section] }], config);
  assert.equal(duplicate.status, 'REVIEW_MATCH');
  assert.equal(duplicate.upsertKey, undefined);
});

test('requires one text report key and an exact edition URL for a shared Sheet key', () => {
  const config = { ...settings, reportKey: 'monthly-fees', expectedPdfUrl: sourceUrl };
  assert.throws(() => execute('Validate Lookup', { ...config, expectedPdfUrl: '' }), /expected PDF URL.*report key/i);
  assert.throws(() => execute('Validate Lookup', { ...config, reportKey: 2 }), /report key must be text/i);
  assert.throws(() => execute('Validate Lookup', [config, { ...config, reference: '3', reportKey: 'other' }]), /same report key/i);
});

test('routes an otherwise valid match from a different PDF to source review', () => {
  const expectedPdfUrl = 'https://example.org/fees-edition-b.pdf';
  assert.equal(lookup([document]).value, '19.00');
  const config = { ...settings, expectedPdfUrl };
  const mismatched = lookup([document], config);
  assert.equal(mismatched.status, 'REVIEW_SOURCE');
  assert.equal(mismatched.reason, 'PDF_SOURCE_URL_MISMATCH');
  assert.equal(mismatched.value, undefined);
  assert.equal(mismatched.runId, runId);

  const intended = {
    ...document,
    sourceUrl: expectedPdfUrl,
    tables: [{ ...table, records: [{ Code: '003', Rate: '21.00' }] }],
  };
  const matched = lookup([intended], config);
  assert.deepEqual([matched.status, matched.reference, matched.value, matched.sourceUrl], [
    'MATCHED', '003', '21.00', expectedPdfUrl,
  ]);
});

test('requires one expected PDF URL throughout a Sheets batch when configured', () => {
  const config = { ...settings, expectedPdfUrl: sourceUrl };
  assert.throws(() => execute('Validate Lookup', [config, {
    ...settings, reference: '009', expectedPdfUrl: 'https://example.org/other.pdf',
  }]), /same expected PDF URL/);
  assert.throws(() => execute('Validate Lookup', [config, { ...settings, reference: '009' }]), /same expected PDF URL/);
  assert.throws(() => execute('Validate Lookup', { ...settings, expectedPdfUrl: 7 }), /expected PDF URL must be text/);
});

test('checks the PDF edition when a publisher reuses the same URL', () => {
  const before = { ...document, contentSha256: 'a'.repeat(64) };
  const after = {
    ...document,
    contentSha256: 'b'.repeat(64),
    tables: [{ ...table, records: [{ Code: '003', Rate: '21.00' }] }],
  };
  const config = { ...settings, expectedPdfUrl: sourceUrl, expectedPdfSha256: 'B'.repeat(64), reportKey: 'monthly-fees' };
  assert.equal(lookup([before], { ...config, expectedPdfSha256: '' }).value, '19.00');
  for (const source of [before, document, { ...document, contentSha256: 'unverified' }]) {
    const review = lookup([source], config);
    assert.equal(review.status, 'REVIEW_SOURCE');
    assert.equal(review.reason, 'PDF_CONTENT_SHA256_MISMATCH');
    assert.equal(review.upsertKey, undefined);
    assert.equal(review.value, undefined);
    assert.equal(review.runId, runId);
  }
  const match = lookup([after], config);
  assert.equal(match.status, 'MATCHED');
  assert.equal(match.value, '21.00');
  assert.equal(match.upsertKey, '["monthly-fees","","003"]');
  assert.equal(match.contentSha256, after.contentSha256);
});

test('accepts one valid optional SHA-256 across the entire lookup batch', () => {
  const digest = 'a'.repeat(64);
  const config = { ...settings, expectedPdfSha256: digest };
  for (const expectedPdfSha256 of [123, 'x'.repeat(64), digest.slice(1)]) {
    assert.throws(() => execute('Validate Lookup', { ...settings, expectedPdfSha256 }), /64 hexadecimal characters/);
  }
  for (const expectedPdfSha256 of [undefined, 'b'.repeat(64)]) {
    assert.throws(() => execute('Validate Lookup', [config, { ...settings, reference: '3', expectedPdfSha256 }]), /same expected PDF SHA-256/);
  }
  assert.equal(execute('Validate Lookup', [
    config, { ...settings, reference: '3', expectedPdfSha256: digest.toUpperCase() },
  ]).expectedPdfSha256, digest);
});

test('checks every Sheet reference against one verified PDF and routes repeated inputs to review', () => {
  const config = ['003', '3', '003', '009', '999'].map(reference => ({ ...settings, reference }));
  const withAnotherPayment = {
    ...document,
    tables: [table, { pageNumber: 2, records: [{ Code: '009', Rate: '21.00' }] }],
  };
  const results = lookupAll([withAnotherPayment], config);
  assert.deepEqual(results.map(result => [result.reference, result.status]), [
    ['003', 'REVIEW_MATCH'], ['3', 'MATCHED'], ['009', 'MATCHED'], ['999', 'REVIEW_MATCH'],
  ]);
  assert.equal(results[0].reason, 'REPEATED_LOOKUP_REFERENCE');
  assert.equal(results[0].inputCount, 2);
  assert.equal(results[0].value, undefined);
  assert.equal(results[1].value, '2.00');
  assert.equal(results[2].value, '21.00');
  assert.equal(results[2].page, 2);
  assert.equal(results[3].count, 0);
  for (const result of lookupAll([withAnotherPayment], config, { statusCode: 404 })) {
    assert.equal(result.status, 'REVIEW_SOURCE');
    assert.equal(result.reason, 'PDF_SUMMARY_UNAVAILABLE');
  }
});

test('rejects mixed PDF runs, mixed schemas, and numeric references anywhere in the input', () => {
  for (const override of [{ existingRunId: 'DifferentRunID' }, { referenceColumn: 'Another Column' }]) {
    assert.throws(() => execute('Validate Lookup', [settings, { ...settings, ...override }]), /same existing PDF run ID and table headers/);
  }
  assert.throws(() => execute('Validate Lookup', [settings, { ...settings, reference: 3 }]), /text reference for every item/);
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

test('matches the same reference in different PDF sections and keeps repeated pairs in review', () => {
  const north = { sectionTitle: 'North depot', pageNumber: 1, records: [{ Code: '001', Rate: '12.00' }] };
  const south = { sectionTitle: 'South depot', pageNumber: 2, records: [{ Code: '001', Rate: '18.00' }] };
  const qualified = { ...settings, reference: '001', qualifierColumn: 'section' };
  const source = { ...document, tables: [south, north] };
  const rows = lookupAll([source], ['North depot', 'South depot', 'Other depot'].map(qualifier => ({ ...qualified, qualifier })));
  assert.deepEqual(rows.map(row => [row.reference, row.qualifier, row.status, row.value, row.page]), [
    ['001', 'North depot', 'MATCHED', '12.00', 1],
    ['001', 'South depot', 'MATCHED', '18.00', 2],
    ['001', 'Other depot', 'REVIEW_MATCH', undefined, undefined],
  ]);
  const repeated = lookupAll([source], ['North depot', 'North depot', 'South depot'].map(qualifier => ({ ...qualified, qualifier })));
  assert.equal(repeated[0].reason, 'REPEATED_LOOKUP_REFERENCE');
  assert.equal(repeated[0].value, undefined);
  assert.equal(repeated[1].value, '18.00');
  const bare = lookup([source], { ...settings, reference: '001' });
  assert.equal(bare.status, 'REVIEW_MATCH');
  assert.equal(bare.count, 2);
});

test('supports a real second column and withholds a match if a competing row lacks that qualifier', () => {
  const config = { ...settings, reference: '001', qualifierColumn: 'Account', qualifier: '010' };
  const records = [{ Code: '001', Account: '10', Rate: '12.00' }, { Code: '001', Account: '010', Rate: '18.00' }];
  assert.equal(lookup([{ ...document, tables: [{ ...table, records }] }], config).value, '18.00');
  const mixed = { ...table, records: [...records, { Code: '001', Account: '', Rate: '80.00' }] };
  const checked = lookup([{ ...document, tables: [mixed] }], config);
  assert.equal(checked.reason, 'QUALIFIER_VALUE_MISSING');
  assert.equal(checked.value, undefined);
  assert.equal(lookup([document], config).reason, 'QUALIFIER_COLUMN_MISSING');
});

test('requires a text qualifier only when a consistent distinct qualifier column is configured', () => {
  for (const item of [
    { ...settings, qualifierColumn: 'Account' },
    { ...settings, qualifier: '010' },
    { ...settings, qualifierColumn: 'Account', qualifier: 10 },
    { ...settings, qualifierColumn: 'Code', qualifier: '010' },
  ]) {
    assert.throws(() => execute('Validate Lookup', item), /qualifier column/);
  }
  const qualified = { ...settings, qualifierColumn: 'Account', qualifier: '010' };
  assert.throws(() => execute('Validate Lookup', [qualified, { ...qualified, qualifierColumn: 'section' }]), /same existing PDF run ID/);
});
