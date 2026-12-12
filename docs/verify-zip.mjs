import { readZipDirectory, readZipRange } from './zip-entry-paths.mjs';

const MIB = 1024 * 1024;
const MAX_ARCHIVE = 512 * MIB;
const MAX_IMAGE = 32 * MIB;
const MAX_FILES = 500;
const LOCAL = 30;
const DESCRIPTOR = 0x08;

/** @typedef {{name:string, offset:number, end:number, method:number, flags:number, crc:number, size:number, packed:number}} Member */
/** @typedef {{width:number, height:number}} Dimensions */
/** @typedef {Dimensions & {bytes:number, sha256:string, compressed:Blob, method:number, crc32:number, error:null}} VerifiedImage */
/** @typedef {{bytes:null, width:null, height:null, sha256:null, error:string}} InvalidImage */

const crcTable = new Uint32Array(256);
for (let i = 0; i < crcTable.length; i++) {
  let crc = i;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  crcTable[i] = crc;
}

/**
 * Compute the ZIP checksum over uncompressed bytes.
 * @param {Uint8Array} data Complete entry contents.
 * @returns {number} Unsigned CRC-32.
 * @throws {TypeError} If data is missing.
 */
export function crc32(data) {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ data[i]) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Reject alternate path records and unsupported ZIP64 members in a bounded batch.
 * @param {DataView} record Local or central header including extra fields.
 * @param {number} start First extra field.
 * @param {number} length Total extra bytes.
 * @returns {void}
 * @throws {Error} If a field is truncated or could override the original name or sizes.
 */
function checkExtras(record, start, length) {
  const end = start + length;
  for (let pos = start; pos < end;) {
    if (end - pos < 4) throw new Error('Incomplete ZIP extra field.');
    const tag = record.getUint16(pos, true);
    pos += 4 + record.getUint16(pos + 2, true);
    if (pos > end || tag === 1 || tag === 0x7075) throw new Error('Unsupported ZIP extra field.');
  }
}

/**
 * Select only unambiguous, portable file names and regular files or directories.
 * @param {string} name Full central path.
 * @param {DataView} header Central directory record.
 * @returns {string} Normalized collision key, without a trailing slash.
 * @throws {Error} For traversal, ambiguous names, multi-disk archives and links.
 */
function safePath(name, header) {
  const path = name.replace(/\/$/, '').normalize('NFKC').toLowerCase();
  const type = header.getUint32(38, true) >>> 28;
  if (header.getUint16(34, true) || (type && type !== (name.endsWith('/') ? 4 : 8))) {
    throw new Error('Choose a single ZIP containing regular files only.');
  }
  if (name.length > 1024 || /[\p{Cc}\p{Cf}\\:*?"<>|]/u.test(path)) throw new Error('Unsafe ZIP path.');
  for (const part of path.split('/')) {
    if (!part || /[. ]$/.test(part) || /^(con|prn|aux|nul|com\d|lpt\d) *(\.|$)/.test(part)) {
      throw new Error('Unsafe ZIP path.');
    }
  }
  checkExtras(header, 46 + header.getUint16(28, true), header.getUint16(30, true));
  return path;
}

/**
 * Inspect every name and declared size before decompressing the first file.
 * @param {Awaited<ReturnType<typeof readZipDirectory>>} directory Strict central directory.
 * @returns {Member[]} Files ordered by physical location, with a hard end for each.
 * @throws {Error} If the metadata is ambiguous, unsafe or over the batch limits.
 */
function planBatch(directory) {
  const names = new Map();
  const members = [];
  let bytes = 0;
  let files = 0;
  for (const { name, header } of directory.entries) {
    const key = safePath(name, header);
    const folder = name.endsWith('/');
    if (names.has(key)) throw new Error('Duplicate ZIP paths. Choose the original Bulk Media ZIP.');
    names.set(key, folder);
    const packed = header.getUint32(20, true);
    const size = header.getUint32(24, true);
    if (folder && size) throw new Error('Unexpected data in a ZIP folder.');
    if (!folder && ++files > MAX_FILES) throw new Error('Choose a ZIP of up to 500 files.');
    bytes += size;
    if (bytes > MAX_ARCHIVE || size > MAX_IMAGE || packed > MAX_IMAGE + MIB) {
      throw new Error('Choose a ZIP of up to 512 MiB expanded and 32 MiB per image.');
    }
    members.push({
      name, packed, size, offset: header.getUint32(42, true), end: directory.offset,
      flags: header.getUint16(8, true), method: header.getUint16(10, true), crc: header.getUint32(16, true),
    });
  }
  for (const key of names.keys()) {
    for (let i = key.indexOf('/'); i >= 0; i = key.indexOf('/', i + 1)) {
      if (names.get(key.slice(0, i)) === false) throw new Error('A ZIP path names both a file and a folder.');
    }
  }
  members.sort((a, b) => a.offset - b.offset);
  for (let i = 0; i < members.length; i++) {
    const entry = members[i];
    entry.end = members[i + 1]?.offset ?? directory.offset;
    if (entry.offset + LOCAL + entry.packed > entry.end) throw new Error('Overlapping or invalid ZIP file ranges.');
  }
  return members.filter(entry => !entry.name.endsWith('/'));
}

/**
 * Check both the local header and, for streaming writers, the trailing data descriptor.
 * @param {Blob} zip Original immutable ZIP.
 * @param {Member} entry Central metadata and physical bounds.
 * @returns {Promise<Blob>} Raw compressed data without ZIP headers or descriptors.
 * @throws {Error} If the two records conflict or data falls outside the member.
 */
async function compressedSlice(zip, entry) {
  try {
    const header = await readZipRange(zip, entry.offset, LOCAL);
    const { flags, method, size, packed, crc } = entry;
    if ((flags & ~0x080e) || ![0, 8].includes(method) || (method === 0 && packed !== size)) {
      throw new Error('Unsupported or encrypted ZIP entry.');
    }
    if (header.getUint32(0, true) !== 0x04034b50 || header.getUint16(6, true) !== flags ||
        header.getUint16(8, true) !== method) throw new Error('Conflicting ZIP local header.');
    const nameLength = header.getUint16(26, true);
    const extraLength = header.getUint16(28, true);
    const fieldsStart = entry.offset + LOCAL;
    const start = fieldsStart + nameLength + extraLength;
    const end = start + packed;
    if (end > entry.end) throw new Error('ZIP data exceeds its file boundary.');
    const fields = await readZipRange(zip, fieldsStart, nameLength + extraLength);
    const name = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(new Uint8Array(fields.buffer, 0, nameLength));
    if (name !== entry.name) throw new Error('Conflicting ZIP path in the local header.');
    checkExtras(fields, nameLength, extraLength);
    const expected = [crc, packed, size];
    for (let i = 0; i < expected.length; i++) {
      const field = header.getUint32(14 + 4 * i, true);
      if (field !== expected[i] && (!(flags & DESCRIPTOR) || field !== 0)) throw new Error('ZIP size or CRC mismatch.');
    }
    if (flags & DESCRIPTOR) {
      const length = entry.end - end;
      if (length !== 12 && length !== 16) throw new Error('Incomplete ZIP data descriptor.');
      const descriptor = await readZipRange(zip, end, length);
      if ((length === 16 && descriptor.getUint32(0, true) !== 0x08074b50) ||
          expected.some((value, i) => descriptor.getUint32(length - 12 + 4 * i, true) !== value)) {
        throw new Error('ZIP size or CRC mismatch in the data descriptor.');
      }
    }
    return zip.slice(start, end);
  } catch (cause) {
    throw new Error('Cannot read this ZIP entry. ' + cause.message, { cause });
  }
}

/**
 * Expand one file at a time into a fixed-size buffer. Cancel on the first oversized chunk.
 * @param {Blob} compressed Stored bytes or raw DEFLATE stream.
 * @param {Member} entry Checked byte and compression metadata.
 * @returns {Promise<Uint8Array>} Actual uncompressed bytes with matching CRC.
 * @throws {Error} If the stream fails, overflows or does not match its declared size and CRC.
 */
async function unpack(compressed, entry) {
  let reader;
  try {
    const source = compressed.stream();
    reader = (entry.method === 0 ? source : source.pipeThrough(new DecompressionStream('deflate-raw'))).getReader();
    const bytes = new Uint8Array(entry.size);
    let cursor = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.length > bytes.length - cursor) throw new Error('Expanded data exceeds its declared size.');
      bytes.set(value, cursor);
      cursor += value.length;
    }
    if (cursor !== entry.size || crc32(bytes) !== entry.crc) throw new Error('ZIP size or CRC mismatch.');
    return bytes;
  } catch (cause) {
    try { await reader?.cancel(); } catch { /* Keep the original stream error. */ }
    throw new Error('Cannot unpack this file. ' + cause.message, { cause });
  } finally {
    reader?.releaseLock();
  }
}

/**
 * Inspect the image frame header, independently of the optional extended canvas.
 * @param {DataView} frame Complete lossy VP8 or lossless VP8L chunk payload.
 * @param {boolean} lossless Whether to parse a VP8L header.
 * @returns {Dimensions} Static frame dimensions in pixels.
 * @throws {Error} For truncated frames or invalid signatures, versions and dimensions.
 */
function frameDimensions(frame, lossless) {
  if (lossless) {
    if (frame.byteLength <= 5 || frame.getUint8(0) !== 0x2f || frame.getUint8(4) >> 5) throw new Error('Invalid VP8L header.');
    const bits = frame.getUint32(1, true);
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
  }
  if (frame.byteLength <= 10 || (frame.getUint8(0) & 0x19) !== 0x10 || frame.getUint16(3) !== 0x9d01 || frame.getUint8(5) !== 0x2a ||
      ((frame.getUint32(0, true) & 0xffffff) >>> 5) > frame.byteLength - 10) throw new Error('Invalid VP8 header.');
  const width = frame.getUint16(6, true) & 0x3fff;
  const height = frame.getUint16(8, true) & 0x3fff;
  if (!width || !height) throw new Error('Invalid WebP dimensions.');
  return { width, height };
}

/**
 * Check static RIFF WebP structure and dimensions. This does not decode individual pixels.
 * @param {Uint8Array} bytes Verified ZIP payload.
 * @returns {Dimensions} Frame width and height, checked against VP8X if present.
 * @throws {Error} For non-WebP, animated, incomplete or conflicting containers.
 */
function webpDimensions(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (bytes.length < 20 || view.getUint32(0) !== 0x52494646 || view.getUint32(8) !== 0x57454250 ||
      view.getUint32(4, true) !== bytes.length - 8) throw new Error('Expected a complete RIFF WebP image.');
  let canvas;
  let frame;
  let chunks = 0;
  for (let pos = 12; pos < bytes.length;) {
    if (++chunks > 256) throw new Error('Unexpected number of chunks in a static WebP image.');
    if (bytes.length - pos < 8) throw new Error('Incomplete WebP chunk header.');
    const tag = String.fromCharCode(...bytes.subarray(pos, pos + 4));
    const size = view.getUint32(pos + 4, true);
    const start = pos + 8;
    const end = start + size + (size & 1);
    if (end > bytes.length || ((size & 1) && bytes[end - 1])) throw new Error('Invalid WebP chunk size or padding.');
    if (tag === 'VP8X') {
      if (pos !== 12 || size !== 10 || (view.getUint32(start, true) & 0xffffffc3)) throw new Error('Expected a static WebP canvas.');
      canvas = { width: 1 + (view.getUint32(start + 4, true) & 0xffffff), height: 1 + (view.getUint32(start + 6, true) >>> 8) };
    } else if (tag === 'VP8 ' || tag === 'VP8L') {
      if (frame) throw new Error('Multiple WebP frames.');
      frame = frameDimensions(new DataView(bytes.buffer, bytes.byteOffset + start, size), tag === 'VP8L');
    } else if (!canvas || tag === 'ANIM' || tag === 'ANMF') {
      throw new Error('Unsupported WebP container.');
    }
    pos = end;
  }
  if (!frame || (canvas && (canvas.width !== frame.width || canvas.height !== frame.height))) {
    throw new Error('Missing WebP frame or conflicting dimensions.');
  }
  return frame;
}

/**
 * Ensure the browser can actually decode each bounded image before approving delivery.
 * @param {Uint8Array} data WebP bytes verified against the ZIP record.
 * @param {Dimensions} size Dimensions read from the frame header.
 * @returns {Promise<void>} Resolves after the native decoder has released the bitmap.
 * @throws {Error} On unsupported pixel count or a corrupt image stream.
 */
async function validatePixels(data, size) {
  if (size.width * size.height > 24000000) throw new Error('Image exceeds the 24 megapixel limit.');
  // Node checks the container, checksum and digest. The interactive delivery tool also decodes pixels.
  if (typeof globalThis.createImageBitmap !== 'function') return;
  let bitmap;
  try {
    bitmap = await globalThis.createImageBitmap(new Blob([data], {type:'image/webp'}));
    if (bitmap.width !== size.width || bitmap.height !== size.height) throw new Error('Unexpected decoded size.');
  } catch (cause) {
    throw new Error('Cannot decode WebP pixels.', {cause});
  } finally {
    bitmap?.close();
  }
}

/**
 * Verify a single entry and retain its immutable raw slice for repacking.
 * @param {Blob} zip Input archive.
 * @param {Member} entry Bounded ZIP entry.
 * @returns {Promise<VerifiedImage|InvalidImage>} Verified metadata or a per-file exception.
 * @throws {never} Read and verification failures are returned as exceptions in the result map.
 */
async function verifyMember(zip, entry) {
  try {
    const compressed = await compressedSlice(zip, entry);
    const data = await unpack(compressed, entry);
    const dimensions = webpDimensions(data);
    await validatePixels(data, dimensions);
    const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', data));
    const sha256 = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
    return { ...dimensions, sha256, compressed, method: entry.method, crc32: entry.crc, bytes: data.length, error: null };
  } catch (cause) {
    return { sha256: null, bytes: null, width: null, height: null, error: cause.message || 'Invalid ZIP entry.' };
  }
}

/**
 * Check a local Bulk Media archive of up to 500 files and 512 MiB without network access.
 * @param {Blob} blob Original ZIP from one run.
 * @param {(done:number, total:number) => void} [onProgress] Called after each file, including failures.
 * @returns {Promise<Map<string, VerifiedImage|InvalidImage>>} Per-path results. Never reuse a failed entry.
 * @throws {Error} If the directory is ambiguous, resource limits are exceeded or verification is unavailable.
 */
export async function verifyWebpZip(blob, onProgress = undefined) {
  try {
    if (!(blob instanceof Blob) || blob.size > MAX_ARCHIVE) throw new Error('Select one ZIP of up to 512 MiB.');
    if (!globalThis.crypto?.subtle) throw new Error('SHA-256 requires a secure browser context.');
    const directory = await readZipDirectory(blob, { maxEntries: 2 * MAX_FILES, maxBytes: 4 * MIB });
    const files = planBatch(directory);
    const results = new Map();
    for (const entry of files) {
      results.set(entry.name, await verifyMember(blob, entry));
      onProgress?.(results.size, files.length);
    }
    return results;
  } catch (cause) {
    throw new Error('Cannot verify this archive. ' + cause.message, { cause });
  }
}
