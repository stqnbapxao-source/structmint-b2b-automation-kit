import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCsvRows } from '../docs/csv-rows.mjs';
import { exportPdfCellChanges } from '../docs/pdf-cell-changes.mjs';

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
  assert.deepEqual(exportPdfCellChanges(entries), { csv: '', cells: 0, compared: 1, skipped: 2 });
});

test('keeps quoted text and accounting negatives while neutralizing spreadsheet formulas', () => {
  const cell = { ...changes[0], rowKey: '=1+1', column: 'Rate, "after"\nUSD', previousValue: '-12.50', currentValue: ' =3+4' };
  const { csv } = exportPdfCellChanges([{ sourceUrl: after, reportDiff: { ...verifiedDiff, cellChanges: [cell] } }]);
  assert.deepEqual(readCsvRows(csv)[1], [
    after, '1', '0', "'=1+1", 'Rate, "after"\nUSD', '-12.50', "' =3+4",
  ]);
});

test('rejects summary JSON and partial projections without cell locations', () => {
  assert.throws(() => exportPdfCellChanges({ status: 'SUCCEEDED' }), /nonempty PDF Table Watch Dataset/);
  assert.throws(() => exportPdfCellChanges([{
    sourceUrl: after,
    reportDiff: { ...verifiedDiff, cellChanges: [{ ...changes[0], pageNumber: undefined }] },
  }]), /missing its location or value/);
});
