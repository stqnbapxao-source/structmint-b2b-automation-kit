import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareSheetKeys, inspectSheetKeys } from '../docs/sheets-key-audit.mjs';

test('reports existing Sheet row numbers and keeps leading zeros distinct', () => {
  const csv = '\uFEFFsku,label\r\n00105,"original\r\nlabel"\r\n105,different\r\n\r\n 00105 ,second\r\n,label only\r\n';
  assert.deepEqual(inspectSheetKeys(csv, 'sku', 'exact'), {
    rowsChecked: 4,
    duplicateGroups: [[2, 5]],
    blankRows: [6],
    invalidRows: [],
  });
});

test('flags tracking-only collisions while preserving resource IDs and reporting invalid URLs', () => {
  const csv = [
    'url,title',
    'https://example.test/item?id=7&tag=A&tag=B&utm_source=mail,first',
    'https://example.test/item?id=8&tag=A&tag=B&utm_source=mail,other item',
    'https://example.test/item?id=7&tag=A&tag=B&GCLID=x,first again',
    'https://example.test/item?id=7&tag=B&tag=A,other parameter order',
    '/item?id=7,relative',
    'https://user:pass@example.test/item?id=7,credentials',
    ',unknown',
  ].join('\n');
  assert.deepEqual(inspectSheetKeys(csv, 'url', 'url'), {
    rowsChecked: 7,
    duplicateGroups: [[2, 4]],
    blankRows: [8],
    invalidRows: [6, 7],
  });
  assert.deepEqual(inspectSheetKeys(csv, 'url', 'exact').duplicateGroups, []);
});

test('requires an unambiguous header and rejects empty or malformed exports', () => {
  for (const csv of ['sku,sku\nfoo,bar\n', 'id,title\n00105,item\n']) {
    assert.throws(() => inspectSheetKeys(csv, 'sku', 'exact'), /exactly once in row 1/);
  }
  assert.throws(() => inspectSheetKeys('sku,label\n,\n', 'sku', 'exact'), /at least one data row/);
  assert.throws(() => inspectSheetKeys('sku,label\n00105,"unfinished', 'sku', 'exact'), /quoted field/);
});

test('prepares one paste-ready key per Sheet row and keeps different IDs separate', () => {
  const existing = 'url,label\r\nhttps://example.test/item?id=7&utm_source=old,"a\r\nb"\r\n\r\nhttps://example.test/item?id=8,other';
  const report = inspectSheetKeys(existing, 'url', 'url');
  assert.equal(report.rowsChecked, 2);
  assert.deepEqual(report.urlKeyColumn.split('\n'), [
    'stableUrlKey', 'https://example.test/item?id=7', '', 'https://example.test/item?id=8',
  ]);
  const incoming = inspectSheetKeys('url\nhttps://example.test/item?id=7&gclid=campaign', 'url', 'url');
  assert.equal(incoming.urlKeyColumn.split('\n')[1], report.urlKeyColumn.split('\n')[1]);
  assert.equal(inspectSheetKeys(existing, 'url', 'exact').urlKeyColumn, undefined);
});

test('blocks a pasteable column for missing or invalid URLs, collisions, and an existing key header', () => {
  for (const csv of [
    'url,label\n,missing',
    'url\n/item',
    'url\nhttps://example.test/?utm_source=x\nhttps://example.test/?utm_source=y',
    'url, stableURLkey \nhttps://example.test/,saved-key',
  ]) {
    assert.equal(inspectSheetKeys(csv, 'url', 'url').urlKeyColumn, undefined);
  }
});

test('shows the exact Sheet row for each matching key and preserves SKU leading zeros', () => {
  const existing = 'sku,label\n00105,current\n\n105,other';
  const incoming = 'sku,label\n105,incoming\n00105,also incoming\n00106,new';
  const plan = compareSheetKeys(existing, incoming, 'sku', 'exact');
  assert.deepEqual(plan.matches, [{ incomingRow: 2, destinationRow: 4 }, { incomingRow: 3, destinationRow: 2 }]);
  assert.deepEqual(plan.newKeys, [4]);
});

test('matches only the same resource after ignoring URL tracking on both sides', () => {
  const existing = 'url,title\nhttps://example.test/item?id=7&variant=A&utm_source=old,existing';
  const incoming = 'url,title\nhttps://example.test/item?id=7&variant=A&gclid=campaign,same\nhttps://example.test/item?id=7&variant=B&gclid=campaign,different';
  const plan = compareSheetKeys(existing, incoming, 'url', 'url');
  assert.deepEqual(plan.matches, [{ incomingRow: 2, destinationRow: 2 }]);
  assert.deepEqual(plan.newKeys, [3]);
  assert.deepEqual(compareSheetKeys(existing, incoming, 'url', 'exact').newKeys, [2, 3]);
});

test('withholds the comparison if either CSV contains ambiguous keys', () => {
  const existing = 'sku,title\n00105,first\n 00105 ,another';
  const incoming = 'sku,title\n,blank\n00106,new';
  const plan = compareSheetKeys(existing, incoming, 'sku', 'exact');
  assert.deepEqual(plan.destination.duplicateGroups, [[2, 3]]);
  assert.deepEqual(plan.incoming.blankRows, [2]);
  assert.equal(plan.matches, null);
  assert.equal(plan.newKeys, null);
});

test('accepts a destination with a key header and no existing rows', () => {
  const plan = compareSheetKeys('sku,title', 'sku,title\n00105,new', 'sku', 'exact');
  assert.deepEqual(plan.matches, []);
  assert.deepEqual(plan.newKeys, [2]);
});
