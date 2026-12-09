import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCsvRows } from '../docs/csv-rows.mjs';
import { exportPdfCellChanges, mountPdfCellChanges } from '../docs/pdf-cell-changes.mjs';

const after = 'https://kit.chcbz.net/collections/print/pdf-section-key-after.pdf';
const verifiedDiff = { hasPreviousBaseline: true, diffGated: false, baselineMode: 'cell_values' };
const changes = [
  { tableIndex: 0, pageNumber: 1, rowKey: 'South depot / 001', column: 'Rate (USD)', previousValue: '20.00', currentValue: '18.00' },
  { tableIndex: 1, pageNumber: 1, rowKey: 'North depot / 001', column: 'Rate (USD)', previousValue: '10.00', currentValue: '12.00' },
];

test('exports both changes and their PDF locations from the reported section/code comparison', () => {
  const result = exportPdfCellChanges([
    { reportDiff: { ...verifiedDiff, hasPreviousBaseline: false, cellChanges: [] } },
    { sourceUrl: after, reportDiff: { ...verifiedDiff, cellChanges: changes } },
  ]);
  assert.deepEqual({ cells: result.cells, compared: result.compared, skipped: result.skipped }, { cells: 2, compared: 1, skipped: 1 });
  assert.deepEqual(readCsvRows(result.csv).slice(1), [
    [after, '1', '0', 'South depot / 001', 'Rate (USD)', '20.00', '18.00'],
    [after, '1', '1', 'North depot / 001', 'Rate (USD)', '10.00', '12.00'],
  ]);
});

test('excludes gated results and hash-only values from the comparison export', () => {
  const entries = [
    { sourceUrl: after, reportDiff: { ...verifiedDiff, baselineMode: 'hash_only', cellChanges: changes } },
    { sourceUrl: after, reportDiff: { ...verifiedDiff, diffGated: true, cellChanges: changes } },
    { sourceUrl: after, reportDiff: { ...verifiedDiff, cellChanges: [], rowsRemovedCount: 1 } },
  ];
  const result = exportPdfCellChanges(entries);
  assert.equal(result.csv, '');
  assert.equal(result.compared, 1);
  assert.equal(result.skipped, 2);
  assert.deepEqual(result.reviews.map(review => review.entry), [1, 2]);
  assert.match(result.reviews[0].reason, /literal cell values/);
  assert.match(result.reviews[1].reason, /complete comparison/);
});

test('separates a settings transition from a completed comparison without cell changes', () => {
  const note = "rowKeyColumns changed from ['code'] to ['code', 'description']; cell-level diff skipped on this transition run and new baseline will be captured.";
  const transition = { sourceUrl: after, reportDiff: { ...verifiedDiff, note, cellChanges: [] } };
  const unchanged = { sourceUrl: after, reportDiff: { ...verifiedDiff, note: null, cellChanges: [] } };
  assert.deepEqual(exportPdfCellChanges([transition]), {
    csv: '', cells: 0, compared: 0, skipped: 1, reviews: [{ entry: 1, reason: note }], cappedEntries: [],
  });
  assert.deepEqual(exportPdfCellChanges([unchanged]), { csv: '', cells: 0, compared: 1, skipped: 0, reviews: [], cappedEntries: [] });
});

test('keeps verified rows when a mixed Dataset also includes a skipped or incomplete entry', () => {
  const note = 'Scanned or low-text page(s) detected on page 2.';
  const gated = { sourceUrl: after, reportDiff: { ...verifiedDiff, diffGated: true, note, cellChanges: changes } };
  const partial = { sourceUrl: after, extractionComplete: false, reportDiff: { ...verifiedDiff, cellChanges: changes } };
  const verified = { sourceUrl: after, extractionComplete: true, reportDiff: { ...verifiedDiff, note: null, cellChanges: changes } };
  const result = exportPdfCellChanges([gated, partial, verified]);
  assert.equal(result.compared, 1);
  assert.equal(result.cells, 2);
  assert.equal(readCsvRows(result.csv).length, 3);
  assert.deepEqual(result.reviews, [
    { entry: 1, reason: note },
    { entry: 2, reason: 'The Actor did not read all pages needed for a complete comparison.' },
  ]);
});

test('keeps quoted text and accounting negatives while neutralizing spreadsheet formulas', () => {
  const cell = { ...changes[0], rowKey: '=1+1', column: 'Rate, "after"\nUSD', previousValue: '-12.50', currentValue: ' =3+4' };
  const { csv } = exportPdfCellChanges([{ sourceUrl: after, reportDiff: { ...verifiedDiff, cellChanges: [cell] } }]);
  assert.deepEqual(readCsvRows(csv)[1], [
    after, '1', '0', "'=1+1", 'Rate, "after"\nUSD', '-12.50', "' =3+4",
  ]);
});

test('identifies comparisons at the serving Actor detail limit per PDF', () => {
  /** @param {number} count Reported detailed changes. @returns {object} One PDF Dataset entry. */
  const makeComparison = count => ({
    sourceUrl: after,
    reportDiff: {
      ...verifiedDiff,
      cellChanges: Array.from({ length: count }, (_, index) => ({ ...changes[0], rowKey: String(index) })),
    },
  });
  const result = exportPdfCellChanges([makeComparison(199), makeComparison(200)]);
  assert.equal(result.cells, 399);
  assert.equal(result.compared, 2);
  assert.equal(result.skipped, 0);
  assert.deepEqual(result.cappedEntries, [2]);
  assert.equal(readCsvRows(result.csv).length, 400);
});

test('rejects summary JSON and partial projections without cell locations', () => {
  assert.throws(() => exportPdfCellChanges({ status: 'SUCCEEDED' }), /nonempty PDF Table Watch Dataset/);
  assert.throws(() => exportPdfCellChanges([{
    sourceUrl: after,
    reportDiff: { ...verifiedDiff, cellChanges: [{ ...changes[0], pageNumber: undefined }] },
  }]), /missing its location or value/);
});


test('checks the saved PDF run counts before allowing a cell CSV download', async () => {
  const dataset = [
    { reportDiff: { ...verifiedDiff, hasPreviousBaseline: false, cellChanges: [] } },
    { sourceUrl: after, reportDiff: { ...verifiedDiff, cellChanges: changes } },
  ];
  const output = { status: 'SUCCEEDED', documentsEmitted: 2, documentsUnchanged: 0, documentsFailed: 0 };
  const handlers = {};
  const datasetFile = { files: [], addEventListener: (_, listener) => { handlers.dataset = listener; } };
  const summaryFile = { files: [], addEventListener: (_, listener) => { handlers.summary = listener; } };
  const status = { textContent: '' };
  const download = {
    hidden: true,
    /** Removes a URL from the fake download control. @returns {void} */
    removeAttribute() { this.href = ''; },
  };
  const form = {
    elements: { datasetFile, summaryFile },
    hidden: true,
    /** @param {string} selector Form control ID. @returns {object|undefined} Matched control. */
    querySelector(selector) {
      return { '#pdf-cell-export-status': status, '#pdf-cell-export-download': download }[selector];
    },
    /** @param {string} _event Event name. @param {Function} listener Submit handler. @returns {void} */
    addEventListener(_event, listener) { handlers.submit = listener; },
  };
  const submit = { /** @returns {void} */ preventDefault() {} };

  /** @param {unknown} value Contents of a local file. @returns {Blob[]} File picker contents. */
  function file(value) {
    return [new Blob([JSON.stringify(value)])];
  }

  mountPdfCellChanges(form);
  datasetFile.files = file(dataset.slice(1));
  summaryFile.files = file(output);
  await handlers.submit(submit);
  assert.match(status.textContent, /1 PDF record.*OUTPUT reports 2/);
  assert.equal(download.hidden, true);

  datasetFile.files = file(dataset);
  await handlers.submit(submit);
  assert.equal(download.hidden, false);
  assert.match(status.textContent, /2 reported cell changes.*Dataset count matches OUTPUT \(2\)/);
  assert.doesNotMatch(status.textContent, /detail limit/);
  datasetFile.files = file([
    dataset[0],
    { ...dataset[1], reportDiff: { ...dataset[1].reportDiff, cellChanges: Array.from({ length: 200 }, () => changes[0]) } },
  ]);
  await handlers.submit(submit);
  assert.equal(download.hidden, false);
  assert.match(status.textContent, /200 reported cell changes.*200-cell detail limit.*More changes may exist/);
  handlers.summary();
  assert.equal(download.hidden, true);

  summaryFile.files = file({ ...output, status: 'PARTIAL_SUCCESS', documentsFailed: 1 });
  await handlers.submit(submit);
  assert.match(status.textContent, /1 failed PDF/);
  assert.equal(download.hidden, true);

  summaryFile.files = file({ ...output, documentsEmitted: 0, documentsUnchanged: 1 });
  datasetFile.files = file([]);
  await handlers.submit(submit);
  assert.match(status.textContent, /1 unchanged PDF.*no records/);
  assert.equal(download.hidden, true);

  summaryFile.files = [];
  datasetFile.files = file(dataset);
  await handlers.submit(submit);
  assert.match(status.textContent, /Dataset count unchecked/);
  assert.equal(download.hidden, false);
  handlers.dataset();
});
