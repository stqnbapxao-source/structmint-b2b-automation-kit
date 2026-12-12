import { crc32 } from './verify-zip.mjs';

const MAX_BYTES = 1024 ** 3;
const SPLIT = 'Split the catalog into smaller deliveries. Each ZIP must fit within 1 GiB and 65,533 image rows.';
const encoder = new TextEncoder();

/**
 * @typedef {{compressed: Blob, method: 0|8, crc32: number, bytes: number,
 *   sha256: string, error: null}} VerifiedImage Payload from verifyWebpZip.
 * @typedef {{status: string, deliveryPath: string, file: VerifiedImage}} DeliveryRow
 */

/**
 * Check one flat filename against common desktop extraction rules.
 * @param {string} path Requested ZIP path, including images/.
 * @returns {string} Normalized name for collision detection only.
 * @throws {Error} If the path is not a portable image name.
 */
function imageKey(path) {
  const name = typeof path === 'string' && path.startsWith('images/') ? path.slice(7) : '';
  const normalized = name.normalize('NFKC');
  if (!/\.webp$/i.test(name) || !name.isWellFormed() || encoder.encode(name).length > 255 ||
      /^[.\s]|[<>:"/\\|?*\p{Cc}\p{Cf}]/u.test(normalized) ||
      /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])\s*\./i.test(normalized)) {
    throw new Error('Unsafe delivery filename. Use a single portable WebP name under images/.');
  }
  return normalized.toUpperCase();
}

/**
 * Assemble a classic, single-volume ZIP from already verified, immutable slices.
 * All timestamps are fixed to 1980-01-01 and no original names or comments survive.
 */
class DeliveryArchive {
  #parts = [];
  #directory = [];
  #offset = 0;
  #directoryBytes = 0;
  #extractedBytes = 0;

  /**
   * Append one stored or raw-deflate payload with its known sizes and checksum.
   * @param {string} path Safe UTF-8 path.
   * @param {Blob|Uint8Array} payload Original compressed slice or stored CSV bytes.
   * @param {number} method ZIP method number.
   * @param {number} checksum Unsigned CRC-32 over uncompressed data.
   * @param {number} bytes Extracted size.
   * @returns {void}
   * @throws {Error} If the archived or expanded delivery exceeds the size limit.
   */
  append(path, payload, method, checksum, bytes) {
    const name = encoder.encode(path);
    const size = payload instanceof Blob ? payload.size : payload.byteLength;
    const nextOffset = this.#offset + 30 + name.length + size;
    this.#directoryBytes += 46 + name.length;
    this.#extractedBytes += bytes;
    if (nextOffset + this.#directoryBytes + 22 > MAX_BYTES || this.#extractedBytes > MAX_BYTES) {
      throw new Error(SPLIT);
    }

    const local = new DataView(new ArrayBuffer(30 + name.length));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8, no data descriptor.
    local.setUint16(8, method, true);
    local.setUint16(12, 0x0021, true); // DOS date.
    local.setUint32(14, checksum, true);
    local.setUint32(18, size, true);
    local.setUint32(22, bytes, true);
    local.setUint16(26, name.length, true);
    new Uint8Array(local.buffer, 30).set(name);

    const central = new DataView(new ArrayBuffer(46 + name.length));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(local.buffer, 4, 26));
    central.setUint32(42, this.#offset, true);
    new Uint8Array(central.buffer, 46).set(name);
    this.#parts.push(local.buffer, payload);
    this.#directory.push(central.buffer);
    this.#offset = nextOffset;
  }

  /**
   * Close the ZIP directory without inflating or re-encoding any image.
   * @returns {Blob} Downloadable ZIP.
   * @throws {Error} If the browser cannot assemble the Blob.
   */
  finish() {
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, this.#directory.length, true);
    end.setUint16(10, this.#directory.length, true);
    end.setUint32(12, this.#directoryBytes, true);
    end.setUint32(16, this.#offset, true);
    try {
      return new Blob([...this.#parts, ...this.#directory, end.buffer], { type: 'application/zip' });
    } catch (cause) {
      throw new Error('Could not assemble the delivery ZIP on this device. Split the catalog and retry.', { cause });
    }
  }
}

/**
 * Assemble one WebP per approved catalog reference and its customer-facing manifest.
 * Pass only payloads returned by verifyWebpZip, including for reviewed legacy runs.
 * @param {DeliveryRow[]} rows Full set of resolved catalog rows.
 * @param {string} manifestCsv Spreadsheet-safe CSV prepared from those same rows.
 * @returns {Blob} Complete ZIP with images/ and manifest.csv.
 * @throws {Error} On missing evidence, unsafe/colliding paths, size limits or assembly failure.
 */
export function buildDeliveryZip(rows, manifestCsv) {
  if (!Array.isArray(rows) || !rows.length || typeof manifestCsv !== 'string' || !manifestCsv.trim()) {
    throw new Error('Provide the complete delivery rows and their CSV manifest.');
  }
  if (rows.length + 1 >= 0xffff || manifestCsv.length > MAX_BYTES) throw new Error(SPLIT);
  const archive = new DeliveryArchive();
  const names = new Set();
  for (const row of rows) {
    const file = row?.file;
    if (!['verified', 'legacy'].includes(row?.status) || file?.error !== null ||
        !(file.compressed instanceof Blob) || !file.compressed.size || ![0, 8].includes(file.method) ||
        !Number.isSafeInteger(file.bytes) || file.bytes <= 0 ||
        (file.method === 0 && file.bytes !== file.compressed.size) ||
        !Number.isInteger(file.crc32) || file.crc32 < 0 || file.crc32 > 0xffffffff ||
        !/^[0-9a-f]{64}$/i.test(file.sha256)) {
      throw new Error('Resolve all image exceptions and verify each ZIP before packaging.');
    }
    const key = imageKey(row.deliveryPath);
    if (names.has(key)) throw new Error('Duplicate delivery filename. Assign each image a unique position.');
    names.add(key);
    archive.append(row.deliveryPath, file.compressed, file.method, file.crc32, file.bytes);
  }
  const manifest = encoder.encode(manifestCsv);
  archive.append('manifest.csv', manifest, 0, crc32(manifest), manifest.length);
  return archive.finish();
}
