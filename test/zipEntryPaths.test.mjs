import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readZipEntryPaths } from '../docs/zip-entry-paths.mjs';

const sampleZip = readFileSync(new URL('../docs/sample-outputs/catalog-webp-preview.zip', import.meta.url));
const expected = ['pdf-structured-tables-watch.webp', 'structmint-hub-screenshot.webp'];

test('reads the actual sample ZIP paths from bounded file slices', async () => {
  const slices = [];
  const file = new Blob([sampleZip]);
  const observedFile = {
    size: file.size,
    slice(start, end) {
      slices.push([start, end]);
      return file.slice(start, end);
    },
  };
  const result = await readZipEntryPaths(observedFile);
  assert.deepEqual([...result].sort(), expected);
  assert.equal(slices.length, 2);
  assert.ok(slices[1][1] - slices[1][0] < sampleZip.length / 2);
});

test('reads a ZIP64 directory with a file comment', async () => {
  const endOffset = sampleZip.length - 22;
  const end = Buffer.from(sampleZip.subarray(endOffset));
  assert.equal(end.readUInt32LE(), 0x06054b50);
  assert.equal(end.readUInt16LE(20), 0);
  const zip64 = Buffer.alloc(56);
  zip64.writeUInt32LE(0x06064b50);
  zip64.writeBigUInt64LE(44n, 4);
  zip64.writeBigUInt64LE(BigInt(end.readUInt16LE(8)), 24);
  zip64.writeBigUInt64LE(BigInt(end.readUInt16LE(10)), 32);
  zip64.writeBigUInt64LE(BigInt(end.readUInt32LE(12)), 40);
  zip64.writeBigUInt64LE(BigInt(end.readUInt32LE(16)), 48);
  const locator = Buffer.alloc(20);
  locator.writeUInt32LE(0x07064b50);
  locator.writeBigUInt64LE(BigInt(endOffset), 8);
  locator.writeUInt32LE(1, 16);
  end.writeUInt16LE(0xffff, 8);
  end.writeUInt16LE(0xffff, 10);
  end.writeUInt32LE(0xffffffff, 12);
  end.writeUInt32LE(0xffffffff, 16);
  const comment = Buffer.from('A retained Bulk Media archive.');
  end.writeUInt16LE(comment.length, 20);
  const file = new Blob([sampleZip.subarray(0, endOffset), zip64, locator, end, comment]);
  assert.deepEqual([...(await readZipEntryPaths(file))].sort(), expected);
});

test('rejects an incomplete ZIP or a directory with an invalid offset', async () => {
  await assert.rejects(readZipEntryPaths(new Blob([sampleZip.subarray(0, -5)])), /complete ZIP directory/);
  const corrupted = Buffer.from(sampleZip);
  corrupted.writeUInt32LE(sampleZip.length, sampleZip.length - 22 + 16);
  await assert.rejects(readZipEntryPaths(new Blob([corrupted])), /outside the selected file/);
});
