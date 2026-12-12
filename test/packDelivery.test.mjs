import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';
import { buildDeliveryZip } from '../docs/pack-delivery.mjs';
import { readZipEntryPaths } from '../docs/zip-entry-paths.mjs';

const payload = Buffer.from('already verified image bytes');
const manifest = 'SKU,Path\r\n001,images/001.webp\r\nĐỏ,images/Đỏ.webp\r\n';

/**
 * Construct a minimal verified entry from known bytes for the ZIP writer.
 * @param {string} path Output image filename.
 * @param {number} [method] ZIP compression method.
 * @returns {object} Input row containing a stored or raw deflate slice.
 * @throws {Error} If local compression fails.
 */
function fixture(path = 'images/001.webp', method = 8) {
  const bytes = method === 8 ? deflateRawSync(payload) : payload;
  return {
    status: 'verified', deliveryPath: path,
    file: {
      compressed: new Blob([bytes]), method, bytes: payload.length, error: null,
      crc32: crc32(payload), sha256: createHash('sha256').update(payload).digest('hex'),
    },
  };
}

/**
 * Extract one member using its central offset and Node's independent inflater and CRC.
 * @param {Buffer} zip Generated ZIP bytes.
 * @param {number} cursor Central directory entry offset.
 * @param {string} path Expected path.
 * @param {number} method Expected compression method.
 * @param {Buffer} contents Expected raw payload.
 * @returns {number} Next directory entry offset.
 * @throws {Error} If the archive is malformed or disagrees with the payload.
 */
function checkMember(zip, cursor, path, method, contents) {
  assert.equal(zip.readUInt32LE(cursor), 0x02014b50);
  const start = zip.readUInt32LE(cursor + 42);
  assert.equal(zip.readUInt32LE(start), 0x04034b50);
  assert.deepEqual(zip.subarray(start + 4, start + 30), zip.subarray(cursor + 6, cursor + 32));
  assert.equal(zip.readUInt16LE(start + 6), 0x0800);
  assert.equal(zip.readUInt16LE(start + 8), method);
  const length = zip.readUInt16LE(start + 26);
  const data = start + 30 + length;
  assert.equal(zip.toString('utf8', start + 30, data), path);
  assert.equal(zip.toString('utf8', cursor + 46, cursor + 46 + length), path);
  const compressed = zip.subarray(data, data + zip.readUInt32LE(start + 18));
  assert.deepEqual(compressed, method ? deflateRawSync(contents) : contents);
  const raw = method ? inflateRawSync(compressed) : compressed;
  assert.deepEqual(raw, contents);
  assert.equal(zip.readUInt32LE(start + 14), crc32(raw));
  assert.equal(zip.readUInt32LE(start + 22), raw.length);
  return cursor + 46 + length;
}

test('packs deflated and stored files with an exact UTF-8 manifest and valid offsets', async () => {
  const legacy = { ...fixture('images/Đỏ.webp', 0), status: 'legacy' };
  const archive = buildDeliveryZip([fixture(), legacy], manifest);
  assert.equal(archive.type, 'application/zip');
  let zip, paths;
  try {
    zip = Buffer.from(await archive.arrayBuffer());
    paths = await readZipEntryPaths(archive);
  } catch (cause) {
    throw new Error('Could not inspect test delivery ZIP.', { cause });
  }
  assert.deepEqual([...paths], ['images/001.webp', 'images/Đỏ.webp', 'manifest.csv']);
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  const start = zip.readUInt32LE(end + 16);
  assert.equal(start + zip.readUInt32LE(end + 12), end);
  let cursor = checkMember(zip, start, 'images/001.webp', 8, payload);
  cursor = checkMember(zip, cursor, 'images/Đỏ.webp', 0, payload);
  assert.equal(checkMember(zip, cursor, 'manifest.csv', 0, Buffer.from(manifest)), end);
});

test('never packages partial deliveries or invalid verification metadata', () => {
  const row = fixture();
  assert.throws(() => buildDeliveryZip([], manifest), /complete delivery/);
  assert.throws(() => buildDeliveryZip([row], ' '), /manifest/);
  assert.throws(() => buildDeliveryZip([{ ...row, status: 'missing_zip' }], manifest), /Resolve/);
  assert.throws(() => buildDeliveryZip([{ ...row, file: null }], manifest), /Resolve/);
  for (const changes of [{ error: 'bad CRC' }, { crc32: -1 }, { bytes: 0 }, { compressed: new Blob() },
    { method: 9 }, { method: 0, bytes: 1 }, { sha256: 'invalid' }]) {
    const invalid = { ...row, file: { ...row.file, ...changes } };
    assert.throws(() => buildDeliveryZip([row, invalid], manifest), /Resolve/);
  }
});

test('rejects traversal, reserved names, controls, ambiguous Unicode and case collisions', () => {
  for (const path of ['x.webp', 'images/.webp', 'images/../x.webp', 'images/x\\y.webp', 'images/aux.webp',
    'images/thumbs:n.webp', 'images/one.png', 'images/x\u202e.webp', 'images/ space.webp',
    'images/' + 'é'.repeat(128) + '.webp']) {
    assert.throws(() => buildDeliveryZip([fixture(path)], manifest), /Unsafe/);
  }
  for (const name of ['É.webp', 'é.WEBP', 'E\u0301.webp']) {
    assert.throws(() => buildDeliveryZip([fixture('images/é.webp'), fixture('images/' + name)], manifest), /Duplicate/);
  }
});

test('applies classic ZIP entry and byte limits including the manifest and directory', () => {
  assert.throws(() => buildDeliveryZip(Array(65534), manifest), /Split the catalog/);
  const huge = fixture();
  huge.file.bytes = 1024 ** 3;
  assert.throws(() => buildDeliveryZip([huge], manifest), /1 GiB/);
  const chunk = new Blob([Buffer.alloc(1024 ** 2)]);
  const rows = [];
  for (let i = 0; i < 1024; i++) {
    const row = fixture(`images/${i}.webp`, 0);
    row.file.compressed = chunk;
    row.file.bytes = chunk.size;
    rows.push(row);
  }
  assert.throws(() => buildDeliveryZip(rows, manifest), /1 GiB/);
});
