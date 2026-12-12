import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { crc32 as referenceCrc, deflateRawSync, inflateRawSync } from 'node:zlib';
import { crc32, verifyWebpZip } from '../docs/verify-zip.mjs';

const pixel = Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64');

/**
 * Load a retained Actor fixture.
 * @param {string} name Local archive name.
 * @returns {Buffer} ZIP file bytes.
 * @throws {Error} If a fixture is missing.
 */
function sample(name) {
  try {
    return readFileSync(new URL('../docs/sample-outputs/' + name, import.meta.url));
  } catch (cause) {
    throw new Error('Cannot load ZIP sample ' + name, { cause });
  }
}

/**
 * Create small test containers independently of the verification code.
 * @param {{name:string, data?:Buffer, method?:number, size?:number, crc?:number, mode?:number}[]} members ZIP fixtures and intentional faults.
 * @returns {Buffer} ZIP without data descriptors.
 * @throws {RangeError} If fixture sizes exceed classic ZIP limits.
 */
function zip(members) {
  const files = [];
  const directory = [];
  let offset = 0;
  for (const { name, data = pixel, method = 0, size = data.length, crc = referenceCrc(data), mode = 0 } of members) {
    const path = Buffer.from(name);
    const compressed = method === 8 ? deflateRawSync(data) : data;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(path.length, 26);
    files.push(local, path, compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    local.copy(central, 6, 4);
    central.writeUInt32LE(mode * 65536, 38);
    central.writeUInt32LE(offset, 42);
    directory.push(central, path);
    offset += local.length + path.length + compressed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(members.length, 8);
  end.writeUInt16LE(members.length, 10);
  const central = Buffer.concat(directory);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, central, end]);
}

/**
 * Run verification and preserve failures with fixture size context.
 * @param {Buffer} data ZIP bytes.
 * @param {number[][]} [events] Optional progress records.
 * @returns {Promise<Awaited<ReturnType<typeof verifyWebpZip>>>} Verification results.
 * @throws {Error} If the archive is invalid.
 */
async function check(data, events) {
  try {
    return await verifyWebpZip(new Blob([data]), (done, total) => events?.push([done, total]));
  } catch (cause) {
    throw new Error('ZIP of ' + data.length + ' bytes. ' + cause.message, { cause });
  }
}

/** Verify retained DEFLATE entries. @returns {Promise<void>} @throws {Error} On a mismatch. */
test('reads actual Actor descriptors and preserves raw DEFLATE slices for delivery', async () => {
  try {
    const progress = [];
    const result = await check(sample('catalog-webp-preview.zip'), progress);
    assert.deepEqual(progress, [[1, 2], [2, 2]]);
    const image = result.get('structmint-hub-screenshot.webp');
    assert.equal(image.error, null);
    assert.equal(image.method, 8);
    assert.deepEqual([image.width, image.height, image.bytes], [1200, 750, 71184]);
    assert.equal(image.sha256, '1c4db96bb7621fa3203b49b6835635db1be18e3f4b6d4455cb3b3d3549e9c4f1');
    const unpacked = inflateRawSync(Buffer.from(await image.compressed.arrayBuffer()));
    assert.equal(createHash('sha256').update(unpacked).digest('hex'), image.sha256);
    assert.equal(referenceCrc(unpacked), image.crc32);
    assert.equal(crc32(unpacked), image.crc32);
  } catch (cause) {
    throw new Error('Retained Actor ZIP failed verification.', { cause });
  }
});

/** Verify mixed outputs. @returns {Promise<void>} @throws {Error} On a mismatch. */
test('keeps valid images when the neighboring entry is a PDF or an altered descriptor', async () => {
  try {
    const sampleZip = sample('bulk-webp-and-pdf-sample.zip');
    const result = await check(sampleZip);
    const pdf = result.get('public-cloud-fee-schedule-q4-2026.pdf');
    assert.match(pdf.error, /WebP/);
    assert.equal(pdf.compressed, undefined);
    assert.equal(result.get('bulk-file-media-downloader.webp').width, 512);
    sampleZip[sampleZip.indexOf(Buffer.from('504b0708', 'hex')) + 4] ^= 1;
    assert.match((await check(sampleZip)).get('public-cloud-fee-schedule-q4-2026.pdf').error, /descriptor/);
  } catch (cause) {
    throw new Error('Mixed Actor ZIP reported unexpected exceptions.', { cause });
  }
});

/** Verify static frames and folder exclusion. @returns {Promise<void>} @throws {Error} On a mismatch. */
test('checks stored VP8L and deflated VP8X, refusing a conflicting canvas or truncated RIFF', async () => {
  try {
    const extended = Buffer.concat([pixel.subarray(0, 12), Buffer.from('VP8X'), Buffer.alloc(14), pixel.subarray(12)]);
    extended.writeUInt32LE(extended.length - 8, 4);
    extended.writeUInt32LE(10, 16);
    extended[20] = 0x10;
    const mismatch = Buffer.from(extended);
    mismatch[24] = 1;
    const result = await check(zip([
      { name: 'a/', data: Buffer.alloc(0) },
      { name: 'a/001.webp' },
      { name: '002.webp', data: extended, method: 8 },
      { name: '003.webp', data: mismatch },
      { name: '004.webp', data: pixel.subarray(0, -1) },
    ]));
    assert.equal(result.size, 4);
    const stored = result.get('a/001.webp');
    assert.equal(stored.method, 0);
    assert.deepEqual(Buffer.from(await stored.compressed.arrayBuffer()), pixel);
    assert.equal(stored.width, 1);
    assert.equal(result.get('002.webp').height, 1);
    assert.match(result.get('003.webp').error, /conflicting dimensions/);
    assert.match(result.get('004.webp').error, /RIFF/);
  } catch (cause) {
    throw new Error('Static WebP header checks failed.', { cause });
  }
});

/** Check corrupted bytes and metadata. @returns {Promise<void>} @throws {Error} On a mismatch. */
test('prevents mismatched paths, sizes, streams or checksums from reaching the delivery ZIP', async () => {
  try {
    const data = zip([
      { name: 'path.webp' },
      { name: 'crc.webp', crc: 0 },
      { name: 'size.webp', method: 8, size: 1, data: Buffer.alloc(1 << 20) },
      { name: 'ok.webp' },
    ]);
    data[30] ^= 1;
    const result = await check(data);
    assert.match(result.get('path.webp').error, /path/);
    assert.match(result.get('crc.webp').error, /CRC/);
    assert.match(result.get('size.webp').error, /exceeds/);
    assert.equal(result.get('size.webp').sha256, null);
    assert.equal(result.get('ok.webp').error, null);
  } catch (cause) {
    throw new Error('An unsafe entry passed verification or concealed its neighbor.', { cause });
  }
});

/** Guard unsafe directories. @returns {Promise<void>} @throws {Error} On a mismatch. */
test('rejects unsafe paths, links, collisions and overlapping ranges before scanning', async () => {
  try {
    for (const name of ['../a.webp', 'a/../x.webp', '/x.webp', 'a\\x.webp', 'C:/x.webp', 'NUL.webp']) {
      await assert.rejects(check(zip([{ name }])), /Unsafe ZIP path/);
    }
    await assert.rejects(check(zip([{ name: 'a.webp', mode: 0xa1ff }])), /regular files/);
    await assert.rejects(check(zip([{ name: 'A.webp' }, { name: 'a.webp' }])), /Duplicate/);
    await assert.rejects(check(zip([{ name: 'a' }, { name: 'a/x.webp' }])), /file and a folder/);
    const overlap = zip([{ name: 'a' }, { name: 'b' }]);
    overlap.writeUInt32LE(0, overlap.length - 22 - 47 + 42);
    await assert.rejects(check(overlap), /Overlapping/);
  } catch (cause) {
    throw new Error('Unsafe ZIP handling failed.', { cause });
  }
});

/** Check resource limits. @returns {Promise<void>} @throws {Error} On a mismatch. */
test('completes a batch of 500 files and stops oversized archives before inflation', async () => {
  try {
    const members = Array.from({ length: 500 }, (_, i) => ({ name: i + '.webp' }));
    assert.equal((await check(zip(members))).size, 500);
    await assert.rejects(check(zip([...members, { name: '501.webp' }])), /500 files/);
    await assert.rejects(check(zip([{ name: 'big.webp', size: (32 << 20) + 1 }])), /32 MiB/);
    const large = members.slice(0, 17).map(entry => ({ ...entry, method: 8, size: 32 << 20 }));
    await assert.rejects(check(zip(large)), /512 MiB/);
  } catch (cause) {
    throw new Error('Batch bounds failed.', { cause });
  }
});
