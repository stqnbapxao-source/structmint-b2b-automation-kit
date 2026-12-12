import { bulkMediaPrices, projectBulkMediaSample } from './bulk-media-prices.mjs?v=2';
import { readCsvRows, readSpreadsheetCsvSource } from './csv-rows.mjs?v=4';

const PRODUCT_IMAGE_HEADERS = new Set(['product image url', 'image src']);
const IMAGE_HEADERS = new Set([...PRODUCT_IMAGE_HEADERS, 'variant image url', 'variant image']);
import { readZipEntryPaths } from './zip-entry-paths.mjs';

const MAX_FILES = 50_000;

/**
 * Locate one selected supplier column or the standard Shopify image columns.
 * @param {string} csv The exported CSV text.
 * @param {string} [imageColumn] Optional exact supplier header, ignoring case and surrounding spaces.
 * @param {string} [delimiter] Column separator when the CSV has no Excel declaration.
 * @returns {{headers: string[], rows: string[][], columns: number[]}} Image columns and source rows.
 * @throws {Error} If the CSV syntax or its image headers are invalid.
 */
function readShopifyRows(csv, imageColumn = '', delimiter = ',') {
  const { source, separator } = readSpreadsheetCsvSource(csv, delimiter);
  if (![',', ';', '\t'].includes(separator)) throw new Error('Choose comma, semicolon or tab as the column separator.');
  const [header = [], ...rows] = readCsvRows(source, separator).filter(row => row.some(cell => cell.trim()));
  const headers = header.map(cell => cell.trim().toLowerCase());
  const wanted = imageColumn.trim().toLowerCase();
  const acceptedHeaders = wanted ? new Set([wanted]) : IMAGE_HEADERS;
  const columns = headers.flatMap((cell, index) => acceptedHeaders.has(cell) ? [index] : []);
  if (wanted && columns.length !== 1) throw new Error('Enter the header of exactly one column in this CSV and check the column separator.');
  if (!columns.length) throw new Error('Include the Product image URL, Variant image URL, Image Src or Variant Image column, or enter your supplier image URL column name. Check the column separator.');
  return { headers, rows, columns };
}

/**
 * Index an exported Bulk Media dataset by its original image URLs.
 * @param {unknown} dataset Parsed run dataset JSON.
 * @returns {Map<string, object>} Run records keyed by URL, preferring downloaded records.
 * @throws {Error} If the input is not a Bulk Media dataset array.
 */
function indexArchiveDataset(dataset) {
  if (!Array.isArray(dataset) || dataset.some(row => typeof row?.sourceUrl !== 'string' || typeof row?.status !== 'string')) {
    throw new Error('Use the JSON array exported from the Bulk Media run dataset.');
  }
  const byUrl = new Map();
  for (const record of dataset) {
    if (record.status === 'downloaded' || !byUrl.has(record.sourceUrl)) byUrl.set(record.sourceUrl, record);
  }
  return byUrl;
}

/**
 * Find the stored file for an image, following the original URL for a duplicate.
 * @param {Map<string, object>} byUrl Run records keyed by source URL.
 * @param {string} sourceUrl Image URL from the CSV.
 * @returns {object|null} Downloaded record with a ZIP entry, or null when absent.
 */
function archiveFileForUrl(byUrl, sourceUrl) {
  const record = byUrl.get(sourceUrl);
  const file = record?.status === 'deduplicated' ? byUrl.get(record.duplicateOfUrl) : record;
  return file?.status === 'downloaded' && typeof file.zipEntryPath === 'string' && file.zipEntryPath ? file : null;
}

/**
 * Match the intended archive format using the output file's MIME type or a legacy ZIP path.
 * @param {object} file Downloaded Bulk Media record with a ZIP path.
 * @param {'webp'|'original'|null} archiveMode Requested archive mode, or null for any file.
 * @returns {boolean} Whether this file covers the requested mode.
 */
function matchesArchiveMode(file, archiveMode) {
  if (archiveMode === 'original') return file.imageOptimized === false;
  if (archiveMode === null) return true;
  if (file.metadata?.shopifyArchiveMode === 'original') return false;
  const mimeType = typeof file.mimeType === 'string' ? file.mimeType.split(';')[0].trim().toLowerCase() : '';
  if (mimeType && mimeType !== 'application/octet-stream' && mimeType !== 'binary/octet-stream') return mimeType === 'image/webp';
  return /\.webp$/i.test(file.zipEntryPath);
}

/**
 * Index one legacy dataset or multiple named exports, resolving duplicates within each ZIP.
 * @param {unknown} source A dataset array, or an object containing named archive exports.
 * @param {'webp'|'original'|null} archiveMode Expected archive mode, or null to match any archived file.
 * @returns {{entries: Map<string, {status: string, zipEntry: string, archive: string, imageWidth: unknown, imageHeight: unknown}>, lastResponse: Map<string, {time: number, missing: boolean}>, named: boolean}} ZIP entries and most recent known source responses.
 * @throws {Error} If any included export is malformed.
 */
function indexArchiveExports(source, archiveMode = null) {
  const named = Array.isArray(source?.archives);
  const archives = named ? source.archives : [{ name: '', rows: source }];
  const entries = new Map();
  const lastResponse = new Map();
  for (const [index, archive] of archives.entries()) {
    const byUrl = indexArchiveDataset(archive.rows);
    for (const [url, record] of byUrl) {
      if (Number.isInteger(record.httpStatus)) {
        const time = Date.parse(record.processedAt) || 0;
        if (time >= (lastResponse.get(url)?.time ?? 0)) {
          lastResponse.set(url, { time, missing: record.status === 'failed' && [404, 410].includes(record.httpStatus) });
        }
      }
      const file = archiveFileForUrl(byUrl, url);
      const zipEntry = file && matchesArchiveMode(file, archiveMode) ? file.zipEntryPath : '';
      const status = file && !zipEntry ? 'different_archive_mode' : record.status;
      const existing = entries.get(url);
      if (!existing || (!existing.zipEntry && (zipEntry || status === 'different_archive_mode'))) {
        entries.set(url, {
          status,
          zipEntry,
          archive: named && zipEntry ? `${index + 1}. ${archive.name}` : '',
          imageWidth: zipEntry ? file.imageWidth : null,
          imageHeight: zipEntry ? file.imageHeight : null,
        });
      }
    }
  }
  return { entries, lastResponse, named };
}

/**
 * Resolve destination objects from Bulk Media exports without asking for bucket credentials.
 * @param {unknown} source One Dataset or a list of named run exports.
 * @returns {{entries: Map<string, object>, named: boolean}} Reported destinations by original URL.
 * @throws {Error} If an included export is invalid.
 */
function indexBucketExports(source) {
  const named = Array.isArray(source?.archives);
  const archives = named ? source.archives : [{ name: '', rows: source }];
  const entries = new Map();
  for (const [index, archive] of archives.entries()) {
    const byUrl = indexArchiveDataset(archive.rows);
    for (const [url, record] of byUrl) {
      const file = record.status === 'deduplicated' ? byUrl.get(record.duplicateOfUrl) : record;
      const previous = entries.get(url);
      if (previous?.status === 'ambiguous_bucket') continue;
      if (!file || !['downloaded', 'bucket_skipped'].includes(file.status)
        || ![file.cloudProvider, file.cloudBucket, file.cloudKey].every(value => typeof value === 'string' && value.trim())) {
        if (!previous) entries.set(url, { status: record.status });
        continue;
      }
      if (previous?.cloudKey) {
        if (previous.cloudProvider !== file.cloudProvider || previous.cloudBucket !== file.cloudBucket || previous.cloudKey !== file.cloudKey) {
          entries.set(url, { status: 'ambiguous_bucket' });
        }
        continue;
      }
      entries.set(url, {
        status: record.status,
        cloudProvider: file.cloudProvider,
        cloudBucket: file.cloudBucket,
        cloudKey: file.cloudKey,
        imageWidth: file.imageWidth,
        imageHeight: file.imageHeight,
        archive: named ? `${index + 1}. ${archive.name}` : '',
      });
    }
  }
  return { entries, named };
}

/**
 * Match each successful Output export with one retained ZIP by its complete set of file paths.
 * @param {{name: string, rows: object[]}[]} archives Parsed run exports.
 * @param {Set<string>[]} zipListings File paths from the selected ZIPs.
 * @returns {number} Total matched paths across the archive and export pairs.
 * @throws {Error} If a ZIP is missing, differs from its export, is unused, or matches more than one possible pair.
 */
function checkRetainedArchives(archives, zipListings) {
  if (!archives.length) throw new Error('Select the previous run Output JSON for each retained ZIP.');
  const usedListings = new Set();
  let checked = 0;
  for (const { name, rows } of archives) {
    const byUrl = indexArchiveDataset(rows);
    const expected = new Set();
    for (const url of byUrl.keys()) {
      const file = archiveFileForUrl(byUrl, url);
      if (file) expected.add(file.zipEntryPath);
    }
    if (!expected.size) {
      if (rows.length > 0 && rows.every(row =>
        row.status === 'failed' || (row.status === 'budget_skipped' && row.zipEntryPath == null),
      )) continue;
      throw new Error(`${name} contains no ZIP paths. Export All fields from the run that produced the ZIP.`);
    }

    const paths = [...expected];
    const containing = zipListings.filter(listing => paths.every(path => listing.has(path)));
    const matches = containing.filter(listing => listing.size === expected.size);
    if (!matches.length) {
      if (containing.length) {
        throw new Error(`A selected ZIP lists more files than ${name} accounts for. Export every row with All fields from the run that produced the ZIP before continuing.`);
      }
      if (archives.length === 1 && zipListings.length === 1) {
        const missing = paths.filter(path => !zipListings[0].has(path)).length;
        throw new Error(`The selected ZIP is missing ${missing.toLocaleString('en-US')} of ${expected.size.toLocaleString('en-US')} files listed in the Output JSON. Open the earlier run and select its ZIP before continuing.`);
      }
      throw new Error(`No selected ZIP lists every path in ${name}. Find the ZIP for that run before continuing.`);
    }
    if (matches.length !== 1 || usedListings.has(matches[0])) {
      throw new Error(`The file listing cannot uniquely match ${name} to one ZIP. Check the run IDs and choose one distinct ZIP and Output JSON for each run.`);
    }

    usedListings.add(matches[0]);
    checked += expected.size;
  }
  if (usedListings.size !== zipListings.length) {
    throw new Error('Some selected ZIPs have no matching Output JSON. Select the exports for those ZIPs or remove the extra ZIPs.');
  }
  return checked;
}

/**
 * Build input for one Bulk Media run from current and legacy Shopify image columns.
 * @param {string} csv CSV text with its header row.
 * @param {number|null} [batchLimit=null] Limit on unique image URLs selected in export order, or null for the whole catalog.
 * @param {unknown} [previousDataset=null] One prior dataset or {archives: [{name, rows}]} for ZIPs the user has kept.
 * @param {'webp'|'original'} [archiveMode='webp'] Convert to WebP or archive the downloaded file as served.
 * @param {number|null} [maxTotalChargeUsd=null] Optional Actor event cap in whole cents.
 * @param {boolean} [retryMissingUrls=false] Include URLs whose last recorded source response was HTTP 404 or 410.
 * @param {string} [imageColumn] Optional supplier CSV column with one image URL per cell.
 * @param {string} [delimiter] Column separator when the CSV has no Excel declaration.
 * @returns {{input: object|null, count: number, deferred: number, completed: number, otherFormat: number, unavailable: number, duplicates: number, invalid: number}} Actor input and URL counts. Input is null if there are no eligible files.
 * @throws {Error} If the CSV, prior dataset, batch size, archive mode, or optional Actor event cap is invalid.
 */
export function prepareShopifyBulkInput(csv, batchLimit = null, previousDataset = null, archiveMode = 'webp', maxTotalChargeUsd = null, retryMissingUrls = false, imageColumn = '', delimiter = ',') {
  if (batchLimit !== null && (!Number.isInteger(batchLimit) || batchLimit < 1 || batchLimit > MAX_FILES)) {
    throw new Error('Choose a batch size from 1 to 50,000 image URLs.');
  }
  if (archiveMode !== 'webp' && archiveMode !== 'original') throw new Error('Choose WebP or original files.');
  if (maxTotalChargeUsd !== null && (
    !Number.isFinite(maxTotalChargeUsd) || maxTotalChargeUsd < 0.01 || maxTotalChargeUsd > 1000
    || Math.round(maxTotalChargeUsd * 100) / 100 !== maxTotalChargeUsd
  )) {
    throw new Error('Enter an Actor charge limit from $0.01 to $1,000 in whole cents.');
  }
  const { rows, columns } = readShopifyRows(csv, imageColumn, delimiter);
  const urls = new Set();
  let invalid = 0;
  let duplicates = 0;
  for (const row of rows) {
    for (const column of columns) {
      const value = (row[column] ?? '').trim();
      if (!value) continue;
      try {
        const url = new URL(value);
        if (!/^https?:\/\//i.test(value) || /[\s\x00-\x1f]/.test(value) || url.username || url.password) {
          invalid++;
          continue;
        }
      } catch {
        invalid++;
        continue;
      }
      if (urls.has(value)) duplicates++;
      else urls.add(value);
    }
  }
  if (!urls.size) throw new Error('No HTTP or HTTPS image URLs found in the supported columns.');
  const previous = previousDataset === null ? null : indexArchiveExports(previousDataset, archiveMode);
  const catalog = [...urls];
  if (previous && !catalog.some(url => previous.entries.has(url))) {
    throw new Error('The previous run exports have no image URLs from this catalog. Choose the Output JSON for this catalog.');
  }
  const pending = catalog.filter(url => !previous?.entries.get(url)?.zipEntry);
  const remaining = retryMissingUrls ? pending : pending.filter(url => !previous?.lastResponse.get(url)?.missing);
  if (batchLimit === null && remaining.length > MAX_FILES) {
    throw new Error('Bulk Media accepts up to 50,000 files per run. Choose a smaller batch or split the CSV.');
  }

  const selected = remaining.slice(0, batchLimit ?? remaining.length);
  const mediaInput = archiveMode === 'original' ? {
    urls: selected.map(url => ({ url, metadata: { shopifyArchiveMode: 'original' } })),
    optimizeImages: false,
  } : {
    urlsText: selected.join('\n'),
    optimizeImages: true,
    imageFormat: 'webp',
    maxWidth: 1200,
  };
  return {
    input: selected.length ? {
      ...mediaInput,
      extractFromWebpages: false,
      createZipArchive: true,
      storeInKvs: true,
      maxFiles: selected.length,
      ...(maxTotalChargeUsd === null ? {} : { maxTotalChargeUsd }),
    } : null,
    count: selected.length,
    deferred: remaining.length - selected.length,
    completed: catalog.length - pending.length,
    otherFormat: pending.filter(url => previous?.entries.get(url)?.status === 'different_archive_mode').length,
    unavailable: pending.length - remaining.length,
    duplicates,
    invalid,
  };
}

/**
 * Format a value for a CSV that may be opened in a spreadsheet.
 * @param {string} value Original cell text.
 * @returns {string} Quoted CSV cell with formula prefixes neutralized.
 */
function quoteArchiveMapCell(value) {
  const safe = /^\s*[=+@-]|^[\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/**
 * Check that an exported image dimension or minimum represents a positive pixel count.
 * @param {unknown} value Value from an Actor export or the local form.
 * @returns {boolean} Whether the value can be compared as pixels.
 */
function isPixelCount(value) {
  return Number.isSafeInteger(value) && value > 0;
}

/**
 * Join Shopify image references to ZIP paths or bucket objects reported by Bulk Media runs.
 * @param {string} csv Shopify product export used to prepare the run.
 * @param {unknown} dataset One Bulk Media dataset or {archives: [{name, rows}]}.
 * @param {'webp'|'original'|null} [archiveMode=null] Desired archived bytes, or null to map all prior archives.
 * @param {string} [imageColumn] Optional supplier CSV column used to prepare the run.
 * @param {number|null} [minimumPixels=null] Minimum allowed width and height, when reviewing size.
 * @param {Set<string>|null} [zipPaths=null] File paths from the selected local ZIP.
 * @param {'zip'|'bucket'} [destination='zip'] Save a map of ZIP paths or of reported bucket keys.
 * @param {string} [delimiter] Column separator used to prepare the run.
 * @returns {{csv: string, matched: number, unmatched: number, ambiguous?: number, sizeReview?: {below: number, unknown: number}, zipReview?: {present: number, missing: number}}} Downloadable CSV and reference counts.
 * @throws {Error} If the Shopify headers, dataset shape, or minimum dimensions are invalid.
 */
export function buildShopifyArchiveMap(csv, dataset, archiveMode = null, imageColumn = '', minimumPixels = null, zipPaths = null, destination = 'zip', delimiter = ',') {
  if (minimumPixels !== null && !isPixelCount(minimumPixels)) throw new Error('Enter a positive whole number of pixels.');
  const { headers, rows, columns } = readShopifyRows(csv, imageColumn, delimiter);
  const bucketMode = destination === 'bucket';
  const { entries, named } = bucketMode ? indexBucketExports(dataset) : indexArchiveExports(dataset, archiveMode);
  const handle = headers.findIndex(key => key === 'url handle' || key === 'handle');
  const sku = headers.findIndex(key => key === 'sku' || key === 'variant sku');
  if (handle === -1 && sku === -1) throw new Error('Include a SKU or Shopify handle column in your original CSV to map images to products.');

  const imageMetadata = [
    { label: 'Image position', index: headers.indexOf('image position') },
    { label: 'Image alt text', index: headers.indexOf('image alt text') },
  ].filter(field => field.index !== -1);
  const output = [['Handle', 'SKU', 'Image column', 'Source URL',
    ...(bucketMode ? ['Cloud provider', 'Bucket', 'Object key'] : ['ZIP entry']), 'Status']];
  if (named) output[0].push('Dataset export');
  output[0].push(...imageMetadata.map(field => field.label));
  const sizeReview = minimumPixels === null ? null : { below: 0, unknown: 0 };
  if (sizeReview) output[0].push('Image width (px)', 'Image height (px)', 'Minimum (px)', 'Image size');
  const zipReview = bucketMode || zipPaths === null ? null : { present: 0, missing: 0 };
  if (zipReview) output[0].push('ZIP listing');
  let matched = 0;
  let unmatched = 0;
  let ambiguous = 0;
  for (const row of rows) {
    // A blank optional variant slot is normal. A product with no image in
    // any selected column still needs one explicit exception in the export.
    const noImage = !columns.some(column => row[column]?.trim());
    for (const column of columns) {
      const sourceUrl = (row[column] ?? '').trim();
      if (!sourceUrl && !(noImage && column === columns[0])) continue;
      const record = sourceUrl ? entries.get(sourceUrl) : { status: 'missing_url' };
      const zipEntry = record?.zipEntry ?? '';
      if (bucketMode ? record?.cloudKey : zipEntry) matched++;
      else unmatched++;
      if (record?.status === 'ambiguous_bucket') ambiguous++;
      const destinationReference = bucketMode
        ? [record?.cloudProvider ?? '', record?.cloudBucket ?? '', record?.cloudKey ?? '']
        : [zipEntry];
      const reference = [row[handle] ?? '', row[sku] ?? '', headers[column], sourceUrl,
        ...destinationReference, record?.status ?? 'not_in_dataset'];
      if (named) reference.push(record?.archive ?? '');
      const isProductImage = PRODUCT_IMAGE_HEADERS.has(headers[column]) || (imageColumn.trim() && !IMAGE_HEADERS.has(headers[column]));
      for (const field of imageMetadata) reference.push(isProductImage ? (row[field.index] ?? '') : '');
      if (sizeReview) {
        const width = isPixelCount(record?.imageWidth) ? record.imageWidth : null;
        const height = isPixelCount(record?.imageHeight) ? record.imageHeight : null;
        const known = width !== null && height !== null;
        const below = known && (width < minimumPixels || height < minimumPixels);
        sizeReview.below += Number(below);
        sizeReview.unknown += Number(!known);
        reference.push(String(width ?? ''), String(height ?? ''), String(minimumPixels),
          known ? (below ? 'Below minimum' : 'Meets minimum') : 'Unknown');
      }
      if (zipReview) {
        const present = Boolean(zipEntry && zipPaths.has(zipEntry));
        if (zipEntry) zipReview[present ? 'present' : 'missing']++;
        reference.push(zipEntry ? (present ? 'Listed in ZIP' : 'Path missing from ZIP') : 'No path reported');
      }
      output.push(reference);
    }
  }
  if (matched + unmatched === 0) throw new Error('No image references found in the selected CSV columns.');
  return {
    csv: output.map(row => row.map(quoteArchiveMapCell).join(',')).join('\r\n') + '\r\n', matched, unmatched,
    ...(bucketMode ? { ambiguous } : {}),
    ...(sizeReview ? { sizeReview } : {}),
    ...(zipReview ? { zipReview } : {}),
  };
}

/**
 * Quote plan charges and compare the cap against the Free rates used by Bulk Media.
 * @param {number} files Planned successful file downloads.
 * @param {boolean} webp Whether each selected file is expected to be converted to WebP.
 * @param {number} capUsd Chosen event cap in USD.
 * @param {object|null} sample Representative successful ZIP run summary when supplied.
 * @param {keyof typeof bulkMediaPrices} tier Charge tier for the selected Apify plan.
 * @param {string} planName Display name for the selected plan.
 * @returns {{minimumUsd: string, warning: string, smallerBatch: number, storedMiB: number|null, storageLabel: string, recommendedCapUsd: string}} Estimated charge, cap, storage and suggested file count.
 * @throws {Error} If the sample is not from a matching ZIP run.
 */
function estimateShopifyBudget(files, webp, capUsd, sample, tier, planName) {
  const capUnits = Math.round(capUsd * 1_000_000);
  if (sample !== null && (typeof sample?.zipArchiveKey !== 'string' || !sample.zipArchiveKey ||
      !Number.isSafeInteger(sample.zipArchiveBytes) || sample.zipArchiveBytes <= 0 ||
      !(sample.billing?.totalStoredBytes > 0) || sample.billing.totalCloudBytes !== 0 ||
      sample.optimizedImagesCount !== (webp ? sample.downloadedCount : 0))) {
    throw new Error('Choose an OUTPUT summary from a ZIP run with the same image format and Apify storage only.');
  }

  /** Estimate Apify storage for this number of completed files. @param {number} count Planned files. @returns {number} Projected MiB. */
  function storageFor(count) {
    return sample === null ? (count > 0 ? 10 : 0) : projectBulkMediaSample(sample, count).storedMiB;
  }

  const estimatedStorage = storageFor(files);
  const storedMiB = sample === null ? null : estimatedStorage;
  const storageBlocks = Math.ceil(estimatedStorage / 10);
  const storageLabel = `${storageBlocks} storage ${storageBlocks === 1 ? 'block' : 'blocks'}`;
  /**
   * Price one batch with an explicit schedule of event rates.
   * @param {number} count Number of files.
   * @param {number} blocks Billable storage blocks.
   * @param {typeof bulkMediaPrices.free} rates Event rates in microdollars.
   * @returns {number} Estimated event charge in microdollars.
   */
  function chargeFor(count, blocks, rates) {
    return rates.start + count * (rates.download + (webp ? rates.optimize : 0)) + blocks * rates.store;
  }

  const plannedCharge = chargeFor(files, storageBlocks, bulkMediaPrices[tier]);
  const guardCharge = chargeFor(files, storageBlocks, bulkMediaPrices.free);
  const minimumUsd = (plannedCharge / 1_000_000).toFixed(5);
  const recommendedCapUsd = (Math.ceil(guardCharge / 10_000) / 100).toFixed(2);
  const estimate = { minimumUsd, recommendedCapUsd, storedMiB, storageLabel };
  if (capUnits >= guardCharge) return { ...estimate, warning: '', smallerBatch: 0 };

  let low = 0;
  let high = files - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    const charge = chargeFor(middle, Math.ceil(storageFor(middle) / 10), bulkMediaPrices.free);
    if (charge <= capUnits) low = middle;
    else high = middle - 1;
  }
  if (tier !== 'free') {
    const storage = storedMiB === null
      ? 'assuming up to 10 MiB of billed storage'
      : `using the sample estimate of ${storageLabel}`;
    const warning = `Bulk Media checks the cap at Free rates. Your $${capUsd.toFixed(2)} cap can stop this ZIP early. Use at least $${recommendedCapUsd} for this batch, ${storage}, or prepare fewer files.`;
    return { ...estimate, warning, smallerBatch: low };
  }

  const workload = webp ? 'downloading and converting' : 'downloading';
  const warning = sample === null
    ? `At ${planName} rates and 1 GB, ${workload} all ${files.toLocaleString('en-US')} selected files would cost at least $${minimumUsd} with one storage block. Your $${capUsd.toFixed(2)} cap can stop the ZIP early. The smaller batch assumes up to 10 MiB of billed storage. For more, estimate storage and reduce the batch further.`
    : `At ${planName} rates and 1 GB, ${workload} the selected files is estimated at $${minimumUsd} with ${storageLabel} projected from the sample. Your $${capUsd.toFixed(2)} cap can stop the ZIP early. The smaller batch uses the same sample; larger files can increase storage costs.`;
  return { ...estimate, warning, smallerBatch: low };
}

/**
 * Bind the local CSV form to Console and MCP previews and the existing cost estimator.
 * @param {Document} page Public kit document.
 * @param {Clipboard|undefined} [clipboard=globalThis.navigator?.clipboard] Clipboard for copying prepared arguments.
 * @returns {void}
 */
export function setupShopifyBulkInput(page, clipboard = globalThis.navigator?.clipboard) {
  const form = page.querySelector('#shopify-csv-form');
  const result = page.querySelector('#shopify-csv-result');
  const output = page.querySelector('#shopify-csv-json');
  const consoleCap = page.querySelector('#shopify-csv-console-cap');
  const mcpOutput = page.querySelector('#shopify-csv-mcp-json');
  const status = page.querySelector('#shopify-csv-status');
  const budgetEstimate = page.querySelector('#shopify-csv-budget-estimate');
  const budgetWarning = page.querySelector('#shopify-csv-budget-warning');
  const smallerBatchButton = page.querySelector('#shopify-csv-smaller-batch');
  const copy = page.querySelector('#shopify-csv-copy');
  const mcpCopy = page.querySelector('#shopify-csv-mcp-copy');
  const estimate = page.querySelector('#shopify-csv-estimate');
  const sample = page.querySelector('#shopify-csv-sample');
  const prepareButton = form.querySelector('button[type="submit"]');
  const sampleFile = page.querySelector('#shopify-csv-sample-file');
  const { batchSize, customBatchSize, eventCapUsd, pricingTier, retryMissingUrls, imageColumn, csvSeparator } = form.elements;
  /**
   * Read the selected separator, converting the HTML option label for tab to a control character.
   * @returns {string} Column separator for the current sheet.
   */
  const selectedCsvDelimiter = () => csvSeparator.value === 'tab' ? '\t' : csvSeparator.value;
  const customLimit = page.querySelector('#shopify-csv-custom-limit');
  const mappingForm = page.querySelector('#shopify-archive-map-form');
  const mappingStatus = page.querySelector('#shopify-map-status');
  let generation = 0;
  let mappingGeneration = 0;
  let count = 0;
  let optimized = 0;
  let smallerBatch = 0;
  let projectedStoredMiB = null;
  let quotedTier = 'free';

  /** Read the Shopify export selected above. @returns {Promise<string>} CSV text. */
  async function readSource() {
    const file = form.elements.productCsv.files[0];
    return file ? file.text() : form.elements.pastedCsv.value;
  }

  /**
   * Read local dataset files and preserve their selection order in the map.
   * @param {FileList} files Selected Output JSON files.
   * @returns {Promise<{archives: {name: string, rows: object[]}[]}>} Parsed exports.
   * @throws {Error} If a selected file does not contain a JSON array.
   */
  async function readArchiveExports(files) {
    const archives = await Promise.all(Array.from(files, async (file) => {
      try {
        const rows = JSON.parse(await file.text());
        if (!Array.isArray(rows)) throw new Error('Expected a JSON array.');
        return { name: file.name, rows };
      } catch {
        throw new Error(`Choose a Bulk Media Output JSON array for ${file.name}.`);
      }
    }));
    return { archives };
  }

  /**
   * Disable competing prepare actions while the public sample is loading.
   * @param {boolean} loading Whether a sample request is active.
   * @returns {void}
   */
  function setSampleLoading(loading) {
    sample.disabled = loading;
    prepareButton.disabled = loading;
  }

  /** Clear derived data when the CSV changes. @returns {void} */
  function clearOutput() {
    generation++;
    setSampleLoading(false);
    count = 0;
    optimized = 0;
    smallerBatch = 0;
    projectedStoredMiB = null;
    quotedTier = 'free';
    output.value = '';
    consoleCap.textContent = '';
    mcpOutput.value = '';
    result.hidden = true;
    budgetEstimate.hidden = true;
    budgetEstimate.textContent = '';
    budgetWarning.hidden = true;
    budgetWarning.textContent = '';
    smallerBatchButton.hidden = true;
    status.textContent = '';
    mappingStatus.textContent = '';
  }

  /**
   * Build the preview from the selected local input or from the public sample.
   * @param {SubmitEvent|MouseEvent} event The form submit or sample button click.
   * @returns {Promise<void>} Settles after updating the preview or error message.
   */
  async function prepare(event) {
    event.preventDefault();
    if (sample.disabled) return;
    clearOutput();
    const started = generation;
    const isSample = event.currentTarget === sample;
    try {
      let csv;
      let previousDataset = null;
      let costSample = null;
      let checkedZipPaths = 0;
      let checkedZipCount = 0;
      if (isSample) {
        setSampleLoading(true);
        status.textContent = 'Loading the public sample CSV…';
        const response = await fetch(sampleFile.href, { credentials: 'omit', signal: AbortSignal.timeout(8000) });
        if (!response.ok) throw new Error('Could not load the public sample. Open View the sample CSV and paste its contents.');
        csv = await response.text();
      } else {
        const previousFiles = form.elements.previousDataset.files;
        const sampleSummary = form.elements.storageSample.files[0];
        const retainedZips = Array.from(form.elements.previousZip?.files ?? []);
        if (retainedZips.length > previousFiles.length) {
          throw new Error('Select the previous run Output JSON for each retained ZIP.');
        }
        csv = await readSource();
        if (previousFiles.length) previousDataset = await readArchiveExports(previousFiles);
        if (retainedZips.length) {
          const zipListings = await Promise.all(retainedZips.map(readZipEntryPaths));
          checkedZipPaths = checkRetainedArchives(previousDataset.archives, zipListings);
          checkedZipCount = retainedZips.length;
        }
        if (sampleSummary) {
          try {
            costSample = JSON.parse(await sampleSummary.text());
            if (!costSample) throw new Error('Empty summary.');
          } catch {
            throw new Error('Choose the OUTPUT summary JSON from a completed Bulk Media ZIP run.');
          }
        }
      }
      if (generation !== started) return;
      const selectedLimit = batchSize.value;
      const limit = selectedLimit === 'custom' ? customBatchSize.value : selectedLimit;
      const mode = form.elements.archiveMode.value;
      const prepared = isSample
        ? prepareShopifyBulkInput(csv, 2, null, 'webp', 0.01)
        : prepareShopifyBulkInput(
          csv, selectedLimit === '' ? null : Number(limit), previousDataset, mode,
          Number(eventCapUsd.value), retryMissingUrls.checked, imageColumn.value, selectedCsvDelimiter(),
        );
      const missing = prepared.unavailable
        ? ` ${prepared.unavailable.toLocaleString('en-US')} ${prepared.unavailable === 1 ? 'URL returned' : 'URLs returned'} 404 or 410 in an earlier run. Review the links before choosing to retry them.`
        : '';
      const archiveLabel = checkedZipCount === 1 ? 'ZIP lists' : `${checkedZipCount.toLocaleString('en-US')} ZIPs list`;
      const zipNote = checkedZipPaths
        ? ` The selected ${archiveLabel} all ${checkedZipPaths.toLocaleString('en-US')} reported file paths.`
        : '';
      if (!prepared.input) {
        status.textContent = (missing
          ? `No eligible URLs for this batch. ${prepared.completed.toLocaleString('en-US')} already have a matching ZIP entry.${missing}`
          : `The selected ZIP exports cover all ${prepared.completed.toLocaleString('en-US')} unique images in this catalog.`) + zipNote;
        return;
      }
      const tier = isSample ? 'free' : pricingTier.value;
      const planName = isSample ? 'Free' : pricingTier.selectedOptions[0].textContent;
      const budget = estimateShopifyBudget(
        prepared.count, prepared.input.optimizeImages, prepared.input.maxTotalChargeUsd, costSample, tier, planName,
      );
      quotedTier = tier;
      count = prepared.count;
      optimized = prepared.input.optimizeImages ? count : 0;
      output.value = JSON.stringify(prepared.input, null, 2);
      const { maxTotalChargeUsd, ...actorInput } = prepared.input;
      consoleCap.textContent = `$${maxTotalChargeUsd.toFixed(2)}`;
      mcpOutput.value = JSON.stringify({
        actor: 'structmint/bulk-file-media-downloader',
        input: actorInput,
        waitSecs: 0,
        callOptions: { memory: 1024, maxTotalChargeUsd },
      }, null, 2);
      const deferred = prepared.deferred ? ` ${prepared.deferred.toLocaleString('en-US')} other unique URLs are outside this batch.` : '';
      const completed = previousDataset ? ` Skipped ${prepared.completed.toLocaleString('en-US')} unique images covered by the selected ZIP exports.` : '';
      const otherFormat = prepared.otherFormat
        ? ` Review the archived format for ${prepared.otherFormat.toLocaleString('en-US')} URLs before starting another run.`
        : '';
      const imageLabel = count === 1 ? 'unique image URL' : 'unique image URLs';
      status.textContent = `${count.toLocaleString('en-US')} ${imageLabel} in this batch.${completed}${deferred}${missing}${otherFormat} Skipped ${prepared.duplicates} duplicates and ${prepared.invalid} invalid entries in the CSV.${zipNote}`;
      smallerBatch = budget.smallerBatch;
      projectedStoredMiB = budget.storedMiB;
      const storageNote = budget.storedMiB === null
        ? 'one 10 MiB storage block. Use the cost calculator for larger ZIPs.'
        : `${budget.storageLabel} projected from the sample (${budget.storedMiB.toFixed(2)} MiB). Larger files can increase storage costs.`;
      budgetEstimate.hidden = tier === 'free' && Boolean(budget.warning);
      const capNote = tier !== 'free' && !budget.warning
        ? ` Bulk Media checks the cap at Free rates. For this batch, set a cap of at least $${budget.recommendedCapUsd}.`
        : '';
      budgetEstimate.textContent = budgetEstimate.hidden ? '' :
        `Estimated Actor charge: $${budget.minimumUsd} if all selected files complete at ${planName} rates with 1 GB RAM and ${storageNote}${capNote}`;
      budgetWarning.textContent = budget.warning;
      budgetWarning.hidden = !budget.warning;
      smallerBatchButton.hidden = !smallerBatch;
      if (smallerBatch) smallerBatchButton.textContent = `Prepare first ${smallerBatch.toLocaleString('en-US')} images`;
      result.hidden = false;
    } catch (error) {
      if (generation === started) status.textContent = error instanceof Error ? error.message : 'Could not read the CSV.';
    } finally {
      if (isSample && generation === started) setSampleLoading(false);
    }
  }

  /**
   * Copy the selected preview or select its text when clipboard access fails.
   * @param {MouseEvent} event Click from either preview's Copy button.
   * @returns {Promise<void>} Settles after copying or selecting the arguments.
   */
  async function copyInput(event) {
    const isMcp = event.currentTarget === mcpCopy;
    const field = isMcp ? mcpOutput : output;
    const label = isMcp ? 'Apify MCP arguments' : 'Bulk Media JSON';
    const started = generation;
    try {
      await clipboard.writeText(field.value);
      if (generation === started) status.textContent = `${label} copied.`;
    } catch {
      if (generation !== started) return;
      field.focus();
      field.select();
      status.textContent = `${label} selected. Use your device’s Copy command.`;
    }
  }

  /** Apply the Shopify batch counts and any matching storage projection. @returns {void} */
  function applyCounts() {
    const calculator = page.querySelector('#bulk-media-cost-form');
    const { downloaded, optimized: converted, storedMiB, uploadedMiB, tier, memoryGb } = calculator.elements;
    downloaded.value = String(count);
    converted.value = String(optimized);
    storedMiB.value = projectedStoredMiB === null ? '' : String(projectedStoredMiB);
    uploadedMiB.value = '0';
    tier.value = quotedTier;
    memoryGb.value = '1';
    storedMiB.dispatchEvent(new Event('input', { bubbles: true }));
    status.textContent = projectedStoredMiB === null
      ? 'File counts added. Enter the estimated Apify storage size or apply a sample run with matching ZIP settings.'
      : 'File counts and estimated storage from the sample added.';
    page.querySelector('#bulk-media-cost-title').scrollIntoView();
  }

  /**
   * Download a product map for ZIP entries or reported bucket objects.
   * @param {SubmitEvent} event Mapping form submission.
   * @returns {Promise<void>} Settles when the download or validation message is ready.
   */
  async function downloadArchiveMap(event) {
    event.preventDefault();
    const started = generation;
    const request = ++mappingGeneration;
    const destination = event.submitter?.value === 'bucket' ? 'bucket' : 'zip';
    try {
      const datasetFiles = mappingForm.elements.bulkDataset.files;
      const minimumField = mappingForm.elements.minimumPixels;
      const minimum = minimumField.value ? minimumField.valueAsNumber : null;
      const zip = destination === 'zip' ? mappingForm.elements.retainedZip?.files[0] : null;
      if (zip && datasetFiles.length !== 1) throw new Error('Select the one Dataset JSON that belongs to this ZIP.');
      const [csv, datasets, zipPaths] = await Promise.all([
        readSource(), readArchiveExports(datasetFiles), zip ? readZipEntryPaths(zip) : null,
      ]);
      if (generation !== started || mappingGeneration !== request) return;
      const mapped = buildShopifyArchiveMap(
        csv, datasets, form.elements.archiveMode.value, imageColumn.value, minimum, zipPaths, destination, selectedCsvDelimiter(),
      );
      const fileUrl = URL.createObjectURL(new Blob([mapped.csv], { type: 'text/csv;charset=utf-8' }));
      const link = page.createElement('a');
      link.href = fileUrl;
      link.download = `shopify-image-${destination}-map.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(fileUrl), 1000);
      const sizes = mapped.sizeReview
        ? ` ${mapped.sizeReview.below} references below ${minimum} px. ${mapped.sizeReview.unknown} have no complete dimensions.`
        : '';
      const zipCheck = mapped.zipReview
        ? ` The selected ZIP lists ${mapped.zipReview.present} of those references. ${mapped.zipReview.missing} mapped paths are absent from this ZIP.`
        : '';
      const summary = destination === 'bucket'
        ? `${mapped.matched} references have a reported bucket and object key. ${mapped.unmatched} need review, including ${mapped.ambiguous} with conflicting destinations.`
        : `${mapped.matched} references have paths in the Dataset. ${mapped.unmatched} have no path in the selected exports.`;
      mappingStatus.textContent = summary + zipCheck + sizes;
    } catch (error) {
      if (generation === started && mappingGeneration === request) {
        mappingStatus.textContent = error instanceof Error ? error.message : 'Could not read the dataset JSON.';
      }
    }
  }

  /** Show and enable the required custom limit when the user selects that option. @returns {void} */
  function updateCustomLimit() {
    const isCustom = batchSize.value === 'custom';
    customLimit.hidden = !isCustom;
    customBatchSize.disabled = !isCustom;
  }

  /** Apply the suggested count and rebuild the JSON with the current CSV, mode and cap. @returns {void} */
  function prepareSmallerBatch() {
    if (!smallerBatch) return;
    batchSize.value = 'custom';
    updateCustomLimit();
    customBatchSize.value = String(smallerBatch);
    form.requestSubmit();
  }

  batchSize.addEventListener('change', updateCustomLimit);
  updateCustomLimit();
  form.addEventListener('input', clearOutput);
  form.addEventListener('submit', prepare);
  sample.addEventListener('click', prepare);
  smallerBatchButton.addEventListener('click', prepareSmallerBatch);
  copy.addEventListener('click', copyInput);
  mcpCopy.addEventListener('click', copyInput);
  estimate.addEventListener('click', applyCounts);
  mappingForm.addEventListener('input', () => { mappingGeneration++; mappingStatus.textContent = ''; });
  mappingForm.addEventListener('submit', downloadArchiveMap);
  mappingForm.hidden = false;
  form.hidden = false;
}
