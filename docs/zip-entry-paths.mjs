const CENTRAL_HEADER = 0x02014b50;
const DIRECTORY_END = 0x06054b50;
const ZIP64_END = 0x06064b50;
const ZIP64_LOCATOR = 0x07064b50;
const END_BYTES = 22;
const MAX_COMMENT_BYTES = 65535;
const LOCATOR_BYTES = 20;
const ENTRY_BYTES = 46;
const MAX_DIRECTORY_BYTES = 64 * 1024 * 1024;

/**
 * Read a complete byte range from a local ZIP.
 * @param {Blob} zip Selected archive.
 * @param {number} offset First byte.
 * @param {number} length Number of bytes to read.
 * @returns {Promise<DataView>} Metadata bytes.
 * @throws {Error} If the range is outside the ZIP or cannot be read.
 */
export async function readZipRange(zip, offset, length) {
  if (!Number.isSafeInteger(length) || length < 0 || !Number.isSafeInteger(offset) || offset < 0 || offset > zip.size - length) {
    throw new Error('The ZIP directory points outside the selected file.');
  }
  try {
    const buffer = await zip.slice(offset, offset + length).arrayBuffer();
    if (buffer.byteLength !== length) throw new Error('The selected file changed during the read.');
    return new DataView(buffer);
  } catch (cause) {
    throw new Error('Could not read the ZIP file from this device.', { cause });
  }
}

/**
 * Read the directory bounds for a regular ZIP or a single-file ZIP64.
 * @param {Blob} zip Selected archive.
 * @returns {Promise<{offset: number, bytes: number, count: number, endsAt: number}>} Bounds for the central directory.
 * @throws {Error} If a complete single-file ZIP directory cannot be located or read.
 */
async function locateDirectory(zip) {
  const tailOffset = Math.max(0, zip.size - END_BYTES - MAX_COMMENT_BYTES - LOCATOR_BYTES);
  const tail = await readZipRange(zip, tailOffset, zip.size - tailOffset);
  for (let end = tail.byteLength - END_BYTES; end >= 0; end--) {
    if (tail.getUint32(end, true) !== DIRECTORY_END ||
        end + END_BYTES + tail.getUint16(end + 20, true) !== tail.byteLength) continue;

    const disk = tail.getUint16(end + 4, true);
    const startDisk = tail.getUint16(end + 6, true);
    const count = tail.getUint16(end + 10, true);
    const bytes = tail.getUint32(end + 12, true);
    const offset = tail.getUint32(end + 16, true);
    if (disk || startDisk || tail.getUint16(end + 8, true) !== count) {
      throw new Error('Choose a single ZIP file from Bulk Media.');
    }
    if (count !== 0xffff && bytes !== 0xffffffff && offset !== 0xffffffff) {
      return { offset, bytes, count, endsAt: tailOffset + end };
    }
    const locator = end - LOCATOR_BYTES;
    if (locator < 0 || tail.getUint32(locator, true) !== ZIP64_LOCATOR ||
        tail.getUint32(locator + 4, true) !== 0 || tail.getUint32(locator + 16, true) !== 1) {
      throw new Error('Could not read the ZIP64 directory location.');
    }
    const directoryEnd = Number(tail.getBigUint64(locator + 8, true));
    const record = await readZipRange(zip, directoryEnd, 56);
    if (record.getUint32(0, true) !== ZIP64_END || record.getUint32(16, true) !== 0 ||
        record.getUint32(20, true) !== 0 || record.getBigUint64(24, true) !== record.getBigUint64(32, true)) {
      throw new Error('Could not read a single ZIP64 directory.');
    }
    return {
      count: Number(record.getBigUint64(32, true)),
      bytes: Number(record.getBigUint64(40, true)),
      offset: Number(record.getBigUint64(48, true)),
      endsAt: directoryEnd,
    };
  }
  throw new Error('Could not find a complete ZIP directory. Choose the archive from the Bulk Media run.');
}

/**
 * Walk bounded central records without retaining an object per entry in the path-only preview.
 * @param {DataView} directory Bounded central directory.
 * @param {number} count Number of entries from the end record.
 * @param {boolean} strict Require valid UTF-8 names and no unaccounted directory bytes.
 * @returns {Generator<{name: string, header: DataView}>} Names and full central records.
 * @throws {Error} If a record or path is malformed.
 */
function* directoryEntries(directory, count, strict) {
  const decodeName = new TextDecoder('utf-8', { fatal: strict, ignoreBOM: strict });
  let entry = 0;
  for (let index = 0; index < count; index++) {
    if (entry + ENTRY_BYTES > directory.byteLength || directory.getUint32(entry, true) !== CENTRAL_HEADER) {
      throw new Error('A file entry in the ZIP directory is incomplete.');
    }
    const nameBytes = directory.getUint16(entry + 28, true);
    const nameOffset = entry + ENTRY_BYTES;
    const next = nameOffset + nameBytes + directory.getUint16(entry + 30, true) + directory.getUint16(entry + 32, true);
    if (!nameBytes || next > directory.byteLength) throw new Error('A ZIP file path could not be read.');
    const name = decodeName.decode(new Uint8Array(directory.buffer, nameOffset, nameBytes));
    yield { name, header: new DataView(directory.buffer, entry, next - entry) };
    entry = next;
  }
  if (strict && entry !== directory.byteLength) throw new Error('The ZIP directory has unlisted records.');
}

/**
 * Locate the directory once, with optional stricter limits for byte verification.
 * @param {Blob} zip Selected archive.
 * @param {{maxEntries: number, maxBytes: number}} [limits] Strict verification limits.
 * @returns {Promise<{offset: number, entries: Generator<{name: string, header: DataView}>}>} Data boundary and central records.
 * @throws {Error} If the directory cannot be read safely within the specified limits.
 */
export async function readZipDirectory(zip, limits) {
  try {
    const { offset, bytes, count, endsAt } = await locateDirectory(zip);
    if (!Number.isSafeInteger(bytes) || bytes > MAX_DIRECTORY_BYTES || count > Math.floor(bytes / ENTRY_BYTES)) {
      throw new Error('The ZIP directory is too large or malformed for this browser check.');
    }
    if (offset > endsAt - bytes) throw new Error('The ZIP directory points outside the selected file.');
    if (limits && (count > limits.maxEntries || bytes > limits.maxBytes || offset + bytes !== endsAt)) {
      throw new Error('Choose a smaller Bulk Media ZIP with a complete directory.');
    }
    const directory = await readZipRange(zip, offset, bytes);
    return { offset, entries: directoryEntries(directory, count, Boolean(limits)) };
  } catch (cause) {
    throw new Error(`Unable to inspect this ZIP. ${cause.message}`, { cause });
  }
}

/**
 * Read the names listed in a Bulk Media ZIP without opening its compressed image contents.
 * @param {Blob} zip ZIP selected by the user.
 * @returns {Promise<Set<string>>} Paths of the files listed in the archive.
 * @throws {Error} If the directory is incomplete, malformed, or too large to preview locally.
 */
export async function readZipEntryPaths(zip) {
  const paths = new Set();
  try {
    const { entries } = await readZipDirectory(zip);
    for (const { name } of entries) if (!name.endsWith('/')) paths.add(name);
  } catch (cause) {
    throw new Error(`Cannot list ZIP paths. ${cause.message}`, { cause });
  }
  return paths;
}
