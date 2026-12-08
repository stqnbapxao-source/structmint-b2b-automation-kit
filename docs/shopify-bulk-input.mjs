const IMAGE_HEADERS = new Set(['product image url', 'variant image url', 'image src', 'variant image']);
const MAX_FILES = 50_000;

/**
 * Read comma-delimited CSV rows using the quote and newline rules of the kit's spreadsheet parser.
 * @param {string} source CSV text, optionally beginning with a UTF-8 BOM.
 * @returns {string[][]} Parsed CSV rows in their original order.
 * @throws {Error} If a quoted field is malformed or incomplete.
 */
function readCsvRows(source) {
  const text = source.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;

  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character !== '"') {
        field += character;
      } else if (text[index + 1] === '"') {
        field += '"';
        index++;
      } else {
        quoted = false;
        closedQuote = true;
      }
      continue;
    }
    if (character === ',' || character === '\r' || character === '\n') {
      row.push(field);
      field = '';
      closedQuote = false;
      if (character !== ',') {
        rows.push(row);
        row = [];
        if (character === '\r' && text[index + 1] === '\n') index++;
      }
      continue;
    }
    if (closedQuote && (character === ' ' || character === '\t')) continue;
    if (closedQuote || (character === '"' && field.length > 0)) {
      throw new Error('The CSV contains an unexpected quote. Use the original Shopify export.');
    }
    if (character === '"') quoted = true;
    else field += character;
  }
  if (quoted) throw new Error('The CSV ends inside a quoted field. Check that you copied or exported the whole file.');
  if (field || row.length) rows.push([...row, field]);
  return rows;
}

/**
 * Build input for one Bulk Media run from current and legacy Shopify image columns.
 * @param {string} csv CSV text with its header row.
 * @returns {{input: object, count: number, duplicates: number, invalid: number}} Actor input and URL counts.
 * @throws {Error} If the export has no supported image columns, contains no usable URLs or exceeds the Actor file limit.
 */
export function prepareShopifyBulkInput(csv) {
  const [header = [], ...rows] = readCsvRows(csv).filter(row => row.some(cell => cell.trim()));
  const columns = header.flatMap((cell, index) => IMAGE_HEADERS.has(cell.trim().toLowerCase()) ? [index] : []);
  if (!columns.length) throw new Error('Include the Product image URL, Variant image URL, Image Src or Variant Image column.');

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
  if (urls.size > MAX_FILES) throw new Error('Bulk Media accepts up to 50,000 files per run. Split the CSV into smaller batches.');

  return {
    input: {
      urlsText: [...urls].join('\n'),
      extractFromWebpages: false,
      optimizeImages: true,
      imageFormat: 'webp',
      maxWidth: 1200,
      createZipArchive: true,
      storeInKvs: true,
      maxFiles: urls.size,
    },
    count: urls.size,
    duplicates,
    invalid,
  };
}

/**
 * Bind the local CSV form to its JSON preview, Copy button and existing cost estimator.
 * @param {Document} page Public kit document.
 * @returns {void}
 */
export function setupShopifyBulkInput(page) {
  const form = page.querySelector('#shopify-csv-form');
  const result = page.querySelector('#shopify-csv-result');
  const output = page.querySelector('#shopify-csv-json');
  const status = page.querySelector('#shopify-csv-status');
  const copy = page.querySelector('#shopify-csv-copy');
  const estimate = page.querySelector('#shopify-csv-estimate');
  const sample = page.querySelector('#shopify-csv-sample');
  const sampleFile = page.querySelector('#shopify-csv-sample-file');
  let generation = 0;
  let count = 0;

  /** Clear derived data when the CSV changes. @returns {void} */
  function clearOutput() {
    generation++;
    count = 0;
    output.value = '';
    result.hidden = true;
    status.textContent = '';
  }

  /**
   * Build the preview from the selected local input or from the public sample.
   * @param {SubmitEvent|MouseEvent} event The form submit or sample button click.
   * @returns {Promise<void>} Settles after updating the preview or error message.
   */
  async function prepare(event) {
    event.preventDefault();
    clearOutput();
    const started = generation;
    try {
      const file = form.elements.productCsv.files[0];
      let csv;
      if (event.currentTarget === sample) {
        status.textContent = 'Loading the public sample CSV…';
        const response = await fetch(sampleFile.href, { credentials: 'omit', signal: AbortSignal.timeout(8000) });
        if (!response.ok) throw new Error('Could not load the public sample. Open View the sample CSV and paste its contents.');
        csv = await response.text();
      } else {
        csv = file ? await file.text() : form.elements.pastedCsv.value;
      }
      if (generation !== started) return;
      const prepared = prepareShopifyBulkInput(csv);
      count = prepared.count;
      output.value = JSON.stringify(prepared.input, null, 2);
      status.textContent = `${count.toLocaleString('en-US')} unique image URLs. Skipped ${prepared.duplicates} duplicates and ${prepared.invalid} invalid entries.`;
      result.hidden = false;
    } catch (error) {
      if (generation === started) status.textContent = error instanceof Error ? error.message : 'Could not read the CSV.';
    }
  }

  /** Copy the JSON or select it so the user can copy it. @returns {Promise<void>} */
  async function copyInput() {
    try {
      await navigator.clipboard.writeText(output.value);
      status.textContent = 'Bulk Media JSON copied.';
    } catch {
      output.focus();
      output.select();
      status.textContent = 'Bulk Media JSON selected. Use your device’s Copy command.';
    }
  }

  /** Apply the prepared file count without changing storage or other estimate inputs. @returns {void} */
  function applyCounts() {
    const calculator = page.querySelector('#bulk-media-cost-form');
    calculator.elements.downloaded.value = String(count);
    calculator.elements.optimized.value = String(count);
    calculator.dispatchEvent(new Event('input', { bubbles: true }));
    status.textContent = 'File counts added to the estimate. Check the storage and upload sizes for your batch.';
    page.querySelector('#bulk-media-cost-title').scrollIntoView();
  }

  form.addEventListener('input', clearOutput);
  form.addEventListener('submit', prepare);
  sample.addEventListener('click', prepare);
  copy.addEventListener('click', copyInput);
  estimate.addEventListener('click', applyCounts);
  form.hidden = false;
}
