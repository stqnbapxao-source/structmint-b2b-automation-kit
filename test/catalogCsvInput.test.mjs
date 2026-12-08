import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogWorkbookJson, inspectCatalogCsv } from '../docs/catalog-csv-input.mjs';

test('prepares a workbook with exact column names, original CSV text and no sample records', () => {
  const csv = '\uFEFFItem Code, title ,price\r\n00105,"Tee, Blue\nCotton",\r\n00105,Blue,19.99\r\n,,\r\n';
  const catalog = inspectCatalogCsv(csv);
  assert.deepEqual(catalog, { csv, columns: ['Item Code', 'title', 'price'], rowCount: 2 });
  assert.deepEqual(JSON.parse(catalogWorkbookJson(catalog, 'Item Code')), {
    records: [], csvText: csv, mode: 'generic', dedupeKeys: ['Item Code'],
    caseSensitive: true, normalizeUrls: false, exportFormat: 'xlsx',
  });
  assert.throws(() => catalogWorkbookJson(catalog, 'item code'), /matching column/);
});

test('reports malformed and ambiguous CSV before an Actor input can be copied', () => {
  assert.throws(() => inspectCatalogCsv('sku,title'), /at least one data row/);
  assert.throws(() => inspectCatalogCsv('sku, sku\n1,1'), /unique/);
  assert.throws(() => inspectCatalogCsv('sku,__proto__\n1,2'), /unique/);
  assert.throws(() => inspectCatalogCsv('sku,title\n1,shirt,blue'), /beyond the header/);
  assert.throws(() => inspectCatalogCsv('sku,title\n1,"unclosed'), /quoted field/);
  assert.deepEqual(inspectCatalogCsv('sku,\n001,Blue').columns, ['sku', 'column_2']);
});

test('checks the input row limit and the byte size of the serialized request', () => {
  const batch = 'sku\n' + '001\n'.repeat(50_000);
  assert.equal(inspectCatalogCsv(batch).rowCount, 50_000);
  assert.throws(() => inspectCatalogCsv(batch + '002'), /50,000/);
  const quoted = 'sku,title\n001,"' + '""'.repeat(2_500_000) + '"';
  assert.throws(() => catalogWorkbookJson({ csv: quoted, columns: ['sku'] }, 'sku'), /9 MiB/);
});
