import { readCsvRows, readSpreadsheetCsvSource } from './csv-rows.mjs?v=4';
import { bulkMediaPrices } from './bulk-media-prices.mjs?v=2';

const ID_FIELDS = ['sku','variant sku','product id','record id','id','part number','handle','url handle'];
const IMAGE_FIELDS = ['image src','product image url','variant image url','variant image','image url','photo url','asset url','url'];
const OK = new Set(['verified', 'legacy']);
const PER_BATCH = 500;

/**
 * Locate a single column without guessing between alternate image sources.
 * @param {string[]} headers Lowercase normalized headings.
 * @param {string} requested Optional header from the user's sheet.
 * @param {string[]} aliases Supported headings in preference order.
 * @param {string} label Human-readable column role.
 * @returns {number} Column index.
 * @throws {Error} If the column cannot be identified unambiguously.
 */
function columnIndex(headers, requested, aliases, label) {
  const candidates = requested ? [normalizeHeader(requested)] : aliases.filter(name => headers.includes(name));
  if (!requested && candidates.length > 1 && label === 'image') {
    throw new Error('Multiple image columns found. Select one URL column or arrange images in separate rows.');
  }
  const index = headers.indexOf(candidates[0]);
  if (index < 0 || headers.lastIndexOf(candidates[0]) !== index) {
    throw new Error('Select a single ' + label + ' column. Check duplicate headers and the separator.');
  }
  return index;
}

/**
 * Normalize common CSV header styles, leaving all data values untouched.
 * @param {string} value Column title.
 * @returns {string} Canonical title.
 * @throws {TypeError} For a non-string header.
 */
function normalizeHeader(value) {
  return value.trim().toLowerCase().replace(/[_\s-]+/g, ' ');
}

/**
 * Check obvious private, credentialed or malformed references without contacting the host.
 * The Actor still performs DNS and redirect checks. A URL passing here needs owner authorization.
 * @param {string} value Trimmed image URL.
 * @returns {string} Local reason code, or empty for an eligible source.
 * @throws {never} URL parse failures are reported as invalid rows.
 */
function urlIssue(value) {
  if (!value) return 'missing_url';
  if (!/^https?:\/\/[^/\\]/i.test(value) || /[\x00-\x20\\\s]/.test(value)) return 'invalid_url';
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/\.+$/, '');
    if (url.username || url.password || url.hash || host.startsWith('[') ||
        !host.includes('.') || /^(?:\d+\.){3}\d+$/.test(host) || /\.(local|internal|localhost)$/.test(host)) return 'private_url';
    for (const key of url.searchParams.keys()) {
      if (/(?:token|signature|signed|credential|secret|password|auth|policy|accesskey|apikey|^key$|keypairid|^sig$|hmac|xamz|xgoog)/i.test(key.replace(/[^a-z0-9]/gi,''))) return 'private_url';
    }
    return '';
  } catch {
    return 'invalid_url';
  }
}

/**
 * Read a one-reference-per-record customer sheet. Keep identifiers local and treat them as text.
 * @param {string} csv Original UTF-8 data, including headings.
 * @param {{delimiter?:string,idColumn?:string,imageColumn?:string}} options Source column choices.
 * @returns {{rows:object[],idColumn:string,imageColumn:string}} Ordered rows with local exception codes.
 * @throws {Error} For malformed sheets, ambiguous columns or more than 50,000 records.
 */
export function parseCatalog(csv, {delimiter = ',', idColumn = '', imageColumn = ''} = {}) {
  const {source, separator} = readSpreadsheetCsvSource(csv, delimiter);
  if (![',',';', '\t'].includes(separator)) throw new Error('Choose comma, semicolon or tab.');
  const [labels = [], ...records] = readCsvRows(source, separator);
  const headers = labels.map(normalizeHeader);
  const idIndex = columnIndex(headers, idColumn, ID_FIELDS, 'SKU or ID');
  const imageIndex = columnIndex(headers, imageColumn, IMAGE_FIELDS, 'image');
  const positionIndex = headers.indexOf('image position');
  if (idIndex === imageIndex) throw new Error('Choose different ID and URL columns.');
  if (positionIndex !== headers.lastIndexOf('image position')) throw new Error('Keep one Image position column.');
  if (!records.length || records.length > 50000) throw new Error('Provide 1 to 50,000 rows, with one image per row.');
  const rows = [];
  const slots = new Map();
  for (const [index, record] of records.entries()) {
    const id = (record[idIndex] ?? '').trim();
    const url = (record[imageIndex] ?? '').trim();
    const position = (record[positionIndex] ?? '').trim();
    const issue = !id ? 'missing_id' : urlIssue(url) ||
      (record.length !== headers.length ? 'row_length' : '');
    const row = {number: index + 1, id, url, position, issue};
    rows.push(row);
    if (issue || !position) continue;
    const slot = JSON.stringify([id, position]);
    const prior = slots.get(slot);
    if (prior && (prior.url !== url || prior.issue)) prior.issue = row.issue = 'position_conflict';
    else if (!prior) slots.set(slot, row);
  }
  // Apply a late conflict to all repeated references, including earlier identical ones.
  for (const row of rows) {
    if (!row.issue && row.position && slots.get(JSON.stringify([row.id,row.position]))?.issue) row.issue = 'position_conflict';
  }
  return {rows, idColumn: labels[idIndex], imageColumn: labels[imageIndex]};
}

/**
 * Resolve one reference within its own Dataset and ZIP. A source digest never authenticates WebP bytes.
 * @param {object} row Actor outcome.
 * @param {Map<string,object>} byUrl Dataset for the same run.
 * @param {Map<string,object>} files Verified archive entries.
 * @returns {object} Outcome with optional verified file and retry information.
 * @throws {never} Missing or damaged files produce actionable row statuses.
 */
function checkFile(row, byUrl, files) {
  const shared = row.status === 'deduplicated';
  const target = shared ? byUrl.get(row.duplicateOfUrl) : row;
  if (shared && (!target || target.status !== 'downloaded' ||
    (row.sha256 && target.sha256 && row.sha256 !== target.sha256))) return {status:'unresolved_duplicate'};
  if (target.status !== 'downloaded') {
    const code = target.httpStatus;
    const retryable = target.status === 'budget_skipped' ||
      (target.status === 'failed' && (!code || code === 408 || code === 429 || code >= 500));
    const status = ['failed','budget_skipped','rejected_mime','rejected_size','rejected_ssrf'].includes(target.status)
      ? target.status : 'skipped';
    return {status, retryable, httpStatus:Number.isInteger(code) ? code : null};
  }
  const file = files.get(target.zipEntryPath);
  if (!file) return {status:'missing_file'};
  if (file.error || !file.sha256 || !file.width || !file.height || !file.bytes) return {status:'damaged_file'};
  if ((target.finalBytes != null && file.bytes !== target.finalBytes) ||
      (target.imageWidth != null && target.imageWidth !== file.width) ||
      (target.imageHeight != null && target.imageHeight !== file.height) ||
      (target.mimeType && target.mimeType.split(';')[0].trim().toLowerCase() !== 'image/webp')) return {status:'metadata_mismatch'};
  if (target.outputSha256 != null && target.outputSha256 !== file.sha256) return {status:'hash_mismatch'};
  if (!target.outputSha256 && (!target.imageWidth || !target.imageHeight)) return {status:'incomplete_export'};
  return {status: target.outputSha256 ? 'verified' : 'legacy', file, shared};
}

/**
 * Index a single explicitly paired export. Reject conflicting URL or path ownership.
 * @param {{rows:object[],files:Map<string,object>}} pair Full Dataset array and verified local ZIP.
 * @returns {Map<string,object>} Outcomes keyed by exact input URL.
 * @throws {Error} For projected, empty or ambiguous exports.
 */
function indexPair({rows,files}) {
  if (!Array.isArray(rows) || !rows.length || !(files instanceof Map)) throw new Error('Select the full Dataset JSON array and matching ZIP.');
  const byUrl = new Map();
  const paths = new Set();
  for (const item of rows) {
    if (typeof item?.sourceUrl !== 'string' || !item.sourceUrl || typeof item.status !== 'string') {
      throw new Error('Export the run Dataset as JSON with All fields, including sourceUrl and status.');
    }
    if (byUrl.has(item.sourceUrl)) throw new Error('Duplicate source URL in one export. Add separate runs individually.');
    byUrl.set(item.sourceUrl, item);
    if (item.status !== 'downloaded' || !item.zipEntryPath) continue;
    if (paths.has(item.zipEntryPath)) throw new Error('Two downloads claim the same ZIP path. Recheck the export.');
    paths.add(item.zipEntryPath);
  }
  const results = new Map();
  for (const [url, record] of byUrl) results.set(url, checkFile(record, byUrl, files));
  return results;
}

/**
 * Derive a safe, stable, collision-resistant client path with the source ordinal as tie breaker.
 * @param {object} row Source row.
 * @returns {string} Relative WebP path.
 * @throws {never} Unusable labels fall back to an ordinal.
 */
function clientPath(row) {
  const label = [row.id, row.position].filter(Boolean).join('-').normalize('NFKC')
    .replace(/[^\p{L}\p{N}_-]+/gu,'-').replace(/^-+|-+$/g,'');
  return 'images/' + (Array.from(label).slice(0,48).join('') || 'id') + '--' +
    String(row.number).padStart(5,'0') + '.webp';
}

/**
 * Match all runs against the immutable source order, preferring a successful retry only when unambiguous.
 * @param {{rows:object[]}} catalog Parsed source.
 * @param {object[]} pairs Independently verified Dataset / ZIP pairs in import order.
 * @param {number} minimum Minimum required width and height in pixels, zero to disable.
 * @returns {{rows:object[],uniqueFiles:number,ready:number,legacy:number,exceptions:number,pending:number}} Full audit.
 * @throws {Error} On invalid pixel threshold, unrelated data or ambiguous Dataset structure.
 */
export function reconcileCatalog(catalog, pairs = [], minimum = 0) {
  if (!Number.isSafeInteger(minimum) || minimum < 0 || minimum > 16384) throw new Error('Set the minimum edge to 0–16,384 pixels.');
  const sources = new Set(catalog.rows.map(row => row.url));
  const outcomes = new Map();
  for (const [i, pair] of pairs.entries()) {
    let overlap = false;
    for (const [url, value] of indexPair(pair)) {
      if (!sources.has(url)) continue;
      overlap = true;
      const previous = outcomes.get(url);
      if (previous?.status === 'conflict') continue;
      if (previous?.file && value.file && previous.file.sha256 !== value.file.sha256) {
        outcomes.set(url, {status:'conflict'});
        continue;
      }
      if (previous?.file && (!value.file || previous.status === 'verified')) continue;
      outcomes.set(url, {...value, batch:i + 1});
    }
    if (!overlap) throw new Error('Run ' + (i + 1) + ' has no matching URLs in this sheet. Check the selected files.');
  }
  const hashes = new Set();
  const rows = [];
  let ready = 0, legacy = 0, pending = 0;
  for (const source of catalog.rows) {
    const outcome = source.issue ? {status:source.issue} : outcomes.get(source.url) ?? {status:'pending'};
    const row = {...source,...outcome};
    if (row.file && Math.min(row.file.width,row.file.height) < minimum) row.status = 'too_small';
    if (row.status === 'pending') pending++;
    if (OK.has(row.status)) {
      row.shared = Boolean(row.shared || hashes.has(row.file.sha256));
      hashes.add(row.file.sha256);
      row.deliveryPath = clientPath(row);
      if (row.status === 'legacy') legacy++;
      ready++;
    }
    rows.push(row);
  }
  return {rows, uniqueFiles:hashes.size, ready, legacy, pending, exceptions:rows.length - ready - pending};
}

/**
 * Prepare one user-approved run. Keep untried URLs separate from transient failures.
 * @param {{rows:object[]}} catalog Original parsed sheet.
 * @param {object[]} pairs Previous paired runs, supplying already processed URLs.
 * @param {{limit?:number, cap?:number, retry?:boolean, tier?:string, minimum?:number}} options Run settings in images, USD and pixels.
 * @returns {{input:object|null,count:number,remaining:number,estimate:number,guard:number}} JSON input and modeled charges at 1 GB.
 * @throws {Error} For invalid cap, tier, size, or previous results.
 */
export function planBatch(catalog, pairs = [], {limit=1, cap=0.01, retry=false, tier='bronze', minimum=0} = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > PER_BATCH) throw new Error('Choose 1 to 500 images per run.');
  if (!Number.isFinite(cap) || cap < 0.01 || cap > 1000 || Math.round(cap * 100) / 100 !== cap) {
    throw new Error('Set a charge cap from $0.01 to $1,000 in whole cents.');
  }
  if (!Object.hasOwn(bulkMediaPrices,tier)) throw new Error('Choose a listed Apify plan.');
  const {rows} = reconcileCatalog(catalog,pairs,minimum);
  const urls = new Set();
  for (const row of rows) {
    if (retry ? row.retryable : row.status === 'pending') urls.add(row.url);
  }
  const selected = [...urls].slice(0,limit);
  const count = selected.length;
  const blocks = Math.ceil(count * 12 / 1000);
  /** @param {object} prices Microdollars per event. @returns {number} Projected USD. @throws {never} Validated tier. */
  function estimate(prices) {
    return count ? (prices.start + count * (prices.download + prices.optimize) + blocks * prices.store) / 1e6 : 0;
  }
  const input = count ? {
    urlsText: selected.join('\n'), useSampleAsset:false, extractFromWebpages:false, maxFiles:count,
    allowedMimePrefixes:['image/jpeg','image/png','image/webp','image/avif'],
    filenameStrategy:'hash', deduplicateByHash:true, optimizeImages:true, imageFormat:'webp',
    ...(minimum ? {} : {maxWidth:1200}), stripMetadata:true, storeInKvs:false, createZipArchive:true,
    watchMode:false, maxTotalChargeUsd:cap,
  } : null;
  return {input,count,remaining: urls.size - count,estimate:estimate(bulkMediaPrices[tier]),guard:estimate(bulkMediaPrices.free)};
}

/**
 * Write a client-safe manifest or a filterable exceptions ledger with no source links or run names.
 * @param {object[]} rows Rows to export in original order.
 * @returns {string} Spreadsheet-safe quoted UTF-8 CSV with a BOM.
 * @throws {never} Missing optional file fields are emitted as empty strings.
 */
export function deliveryCsv(rows) {
  const data = [['Row','SKU','Image position','Status','HTTP','Reused','File','Width','Height','Bytes','WebP SHA-256']];
  for (const row of rows) {
    data.push([row.number,row.id,row.position,row.status,row.httpStatus,row.shared ? 'yes':'no',
      row.deliveryPath,row.file?.width,row.file?.height,row.file?.bytes,row.file?.sha256]);
  }
  /** @param {unknown} value Raw cell. @returns {string} Escaped CSV field. @throws {never} Scalar cells only. */
  function quote(value) {
    const text = String(value ?? '');
    const safe = /^\s*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"','""') + '"';
  }
  return '\uFEFF' + data.map(record => record.map(quote).join(',')).join('\r\n') + '\r\n';
}
