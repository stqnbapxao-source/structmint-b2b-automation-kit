import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogWorkbookJson, inspectCatalogCsv, previewCatalogMatches } from '../docs/catalog-csv-input.mjs';

test('prepares a workbook with exact column names, original CSV text and no sample records', () => {
  const csv = '\uFEFFItem Code, title ,price\r\n00105,"Tee, Blue\nCotton",\r\n00105,Blue,19.99\r\n,,\r\n';
  const catalog = inspectCatalogCsv(csv);
  assert.deepEqual(catalog.columns, ['Item Code', 'title', 'price']);
  assert.equal(catalog.rowCount, 2);
  assert.deepEqual(JSON.parse(catalogWorkbookJson(catalog, 'Item Code')), {
    records: [], csvText: csv, mode: 'generic', dedupeKeys: ['Item Code'],
    caseSensitive: true, normalizeUrls: false, exportFormat: 'xlsx',
  });
  assert.throws(() => catalogWorkbookJson(catalog, 'item code'), /matching columns/);
});

test('previews different photos under one SKU and tracks incomplete keys', () => {
  const csv = 'sku,Image Src,title\n00105,photo-a,first\n00105,photo-b,second\n00105, photo-a ,repeat\n00105,,caption\n00105,,repeat caption\n,,unkeyed first\n,,unkeyed second';
  const catalog = inspectCatalogCsv(csv);
  const selection = ['sku', 'Image Src'];
  assert.deepEqual(previewCatalogMatches(catalog, selection), { outputRows: 5, partialKeyRows: 2, blankKeyRows: 2 });
  assert.deepEqual(previewCatalogMatches(catalog, 'sku'), { outputRows: 3, partialKeyRows: 0, blankKeyRows: 2 });
  assert.deepEqual(JSON.parse(catalogWorkbookJson(catalog, selection)).dedupeKeys, selection);
  assert.throws(() => catalogWorkbookJson(catalog, []), /matching columns/);
  const headers = Array.from({ length: 21 }, (_, index) => `c${index}`);
  assert.throws(() => catalogWorkbookJson({ columns: headers, csv: '' }, headers), /up to 20/);
});

test('converts a semicolon-separated Excel export to Actor CSV without changing values', () => {
  const excel = '\uFEFFSKU;Title;Price\r\n00105;"Tee; Blue";12,50\r\n00105;"New ""title""";12,50\r\n';
  const catalog = inspectCatalogCsv(excel, ';');
  assert.deepEqual(catalog.columns, ['SKU', 'Title', 'Price']);
  assert.deepEqual(catalog.rows, [
    ['00105', 'Tee; Blue', '12,50'],
    ['00105', 'New "title"', '12,50'],
  ]);
  assert.deepEqual(previewCatalogMatches(catalog, 'SKU'), { outputRows: 1, partialKeyRows: 0, blankKeyRows: 0 });
  const input = JSON.parse(catalogWorkbookJson(catalog, 'SKU'));
  assert.equal(input.csvText, 'SKU,Title,Price\r\n00105,Tee; Blue,"12,50"\r\n00105,"New ""title""","12,50"');
  assert.deepEqual(inspectCatalogCsv(input.csvText).rows, catalog.rows);
  assert.deepEqual(inspectCatalogCsv(`\uFEFFsep=;\r\n${excel.slice(1)}`).rows, catalog.rows);
});

test('preserves quoted multiline cells when copying tab-separated spreadsheet rows', () => {
  const catalog = inspectCatalogCsv('SKU\tTitle\n00105\t"First line\nSecond line, quoted"', '\t');
  assert.equal(catalog.csv, 'SKU,Title\r\n00105,"First line\nSecond line, quoted"');
  assert.deepEqual(inspectCatalogCsv(catalog.csv).rows, [['00105', 'First line\nSecond line, quoted']]);
  assert.throws(() => inspectCatalogCsv('SKU;Title\n00105;Tee;Blue', ';'), /beyond the header/);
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
