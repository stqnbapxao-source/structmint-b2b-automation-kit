import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readCsvRows } from '../docs/csv-rows.mjs';
import { checkPdfRotation } from '../docs/pdf-rotation-check.mjs';

const url = 'https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/bfa1453490f08096c74a2688a09ab1c768640026/samples/rotated-table-reordered-text.pdf';

/** Build one Dataset item using the fixture's published expected CSV. @returns {object} Synthetic Dataset item. */
function expectedItem() {
  const [header, ...rows] = readCsvRows(readFileSync(new URL('../samples/rotated-table-expected-rows.csv', import.meta.url), 'utf8'));
  return {
    sourceUrl: url,
    tables: [1, 2, 3].map(pageNumber => ({
      pageNumber,
      headers: header.slice(1),
      rows: rows.filter(([page]) => Number(page) === pageNumber).map(row => row.slice(1)),
    })),
  };
}

test('checks 27 ordered cells and all headers by page number', () => {
  const item = expectedItem();
  item.tables.reverse();
  assert.deepEqual(checkPdfRotation([item]), {
    pages: [1, 2, 3].map(page => ({ page, matchingCells: 9, layoutMatches: true })),
    unexpectedTables: 0,
  });
});

test('the downloadable local extraction is a complete input for the public checker', () => {
  const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  assert.match(html, /href="\.\/sample-outputs\/pdf-rotation-local-output\.json" download/);
  const local = JSON.parse(readFileSync(new URL('../docs/sample-outputs/pdf-rotation-local-output.json', import.meta.url), 'utf8'));
  assert.equal(local[0].sourceUrl, url);
  assert.deepEqual(local[0].tables, expectedItem().tables);
  assert.deepEqual(checkPdfRotation(local), {
    pages: [1, 2, 3].map(page => ({ page, matchingCells: 9, layoutMatches: true })),
    unexpectedTables: 0,
  });
});

test('detects reversed rows and numeric keys even when the table shape matches', () => {
  const item = expectedItem();
  item.tables[1].rows.reverse();
  item.tables[2].rows[0][0] = 1;
  assert.deepEqual(checkPdfRotation([item]).pages, [
    { page: 1, matchingCells: 9, layoutMatches: true },
    { page: 2, matchingCells: 3, layoutMatches: true },
    { page: 3, matchingCells: 8, layoutMatches: true },
  ]);
});

test('reports missing, extra and duplicate tables instead of passing a partial extraction', () => {
  const item = expectedItem();
  item.tables[0].headers.reverse();
  item.tables.push({ ...item.tables[2] }, { ...item.tables[1], pageNumber: 4 });
  item.tables.splice(1, 1);
  assert.deepEqual(checkPdfRotation([item]), {
    pages: [
      { page: 1, matchingCells: 9, layoutMatches: false },
      { page: 2, matchingCells: 0, layoutMatches: false },
      { page: 3, matchingCells: 0, layoutMatches: false },
    ],
    unexpectedTables: 1,
  });
});

test('rejects other PDFs, the wrong export shape and ambiguous duplicate fixture items', () => {
  const item = expectedItem();
  assert.throws(() => checkPdfRotation(item), /full Dataset JSON/);
  assert.throws(() => checkPdfRotation([{ ...item, sourceUrl: 'https://example.com/rotated-table-reordered-text.pdf' }]), /one result/);
  assert.throws(() => checkPdfRotation([item, item]), /one result/);
});
