import { readCsvRows } from './csv-rows.mjs';

const MAX_INPUT_ROWS = 50_000;
const MAX_INPUT_BYTES = 9 * 1024 * 1024;
const encoder = new TextEncoder();

/**
 * Check the CSV format and expose column names and a conservative charge row count.
 * @param {string} csv CSV text in the form accepted by Dataset Merger.
 * @returns {{csv: string, columns: string[], rowCount: number}} CSV and dimensions.
 * @throws {Error} If the input exceeds the Actor's limits or has ambiguous columns.
 */
export function inspectCatalogCsv(csv) {
  if (encoder.encode(csv).length > MAX_INPUT_BYTES) {
    throw new Error('This CSV is too large to paste into the Actor. Use an Apify Dataset or a public CSV URL.');
  }
  const [header = [], ...rows] = readCsvRows(csv).filter(row => row.some(value => value.trim()));
  if (!rows.length) throw new Error('Include a header row and at least one data row.');
  if (rows.length > MAX_INPUT_ROWS) throw new Error('Dataset Merger accepts up to 50,000 input rows per run. Split this CSV first.');
  const columns = header.map((value, index) => value.trim() || `column_${index + 1}`);
  if (new Set(columns).size !== columns.length || columns.includes('__proto__')) {
    throw new Error('Give every CSV column a unique, usable header before preparing the run.');
  }
  if (rows.some(row => row.slice(columns.length).some(value => value.trim()))) {
    throw new Error('Some rows have values beyond the header. Check the column count and quoted fields.');
  }
  return { csv, columns, rowCount: rows.length };
}

/**
 * Serialize a Dataset Merger run using one exact-match column and Excel output.
 * @param {{csv: string, columns: string[]}} catalog Previously checked CSV.
 * @param {string} column Column to use as the match key.
 * @returns {string} Actor input to paste into Apify Console.
 * @throws {Error} If the column is absent or the serialized JSON is too large.
 */
export function catalogWorkbookJson(catalog, column) {
  if (!catalog.columns.includes(column)) throw new Error('Choose a matching column from the CSV.');
  const body = JSON.stringify({
    records: [],
    csvText: catalog.csv,
    mode: 'generic',
    dedupeKeys: [column],
    caseSensitive: true,
    normalizeUrls: false,
    exportFormat: 'xlsx',
  }, null, 2);
  if (encoder.encode(body).length > MAX_INPUT_BYTES) {
    throw new Error('This input JSON exceeds 9 MiB. Use an Apify Dataset or a public CSV URL.');
  }
  return body;
}

/**
 * Connect the local CSV form to the existing Dataset Merger cost estimator.
 * @param {Document} page Page containing the CSV and estimate forms.
 * @returns {void}
 */
export function mountCatalogCsvInput(page) {
  const form = page.querySelector('#catalog-csv-form');
  const fields = page.querySelector('#catalog-csv-fields');
  const key = page.querySelector('#catalog-csv-key');
  const json = page.querySelector('#catalog-csv-json');
  const actions = page.querySelector('#catalog-csv-actions');
  const status = page.querySelector('#catalog-csv-status');
  const copy = page.querySelector('#catalog-csv-copy');
  const estimateRows = page.querySelector('#dedupe-cost-form input[name="rows"]');
  if (!form || !fields || !key || !json || !actions || !status || !copy || !estimateRows) return;

  let catalog;
  let revision = 0;

  /** Clear the last preview when the source changes. @returns {void} */
  function clearPreview() {
    revision++;
    catalog = undefined;
    fields.hidden = true;
    actions.hidden = true;
    json.value = '';
    status.textContent = '';
  }

  form.elements.csvFile.addEventListener('change', clearPreview);
  form.elements.csvText.addEventListener('input', clearPreview);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    clearPreview();
    const current = revision;
    try {
      const file = form.elements.csvFile.files[0];
      const pasted = form.elements.csvText.value;
      if (!pasted.trim() && file?.size > MAX_INPUT_BYTES) {
        throw new Error('This CSV exceeds 9 MiB. Use an Apify Dataset or a public CSV URL.');
      }
      const csv = pasted.trim() ? pasted : await file?.text();
      if (current !== revision) return;
      if (!csv) throw new Error('Choose a CSV file or paste CSV text.');
      catalog = inspectCatalogCsv(csv);
      key.replaceChildren(new Option('Choose a column', ''), ...catalog.columns.map(column => new Option(column, column)));
      const rows = catalog.rowCount.toLocaleString('en-US');
      estimateRows.value = catalog.rowCount;
      estimateRows.dispatchEvent(new Event('input', { bubbles: true }));
      fields.hidden = false;
      status.textContent = `${rows} input rows. The table estimates the charge if all rows are kept.`;
      key.focus();
    } catch (error) {
      if (current === revision) status.textContent = error.message;
    }
  });

  key.addEventListener('change', () => {
    json.value = '';
    actions.hidden = true;
    if (!catalog) return;
    if (!key.value) {
      status.textContent = 'Choose a column to prepare workbook input.';
      return;
    }
    try {
      json.value = catalogWorkbookJson(catalog, key.value);
      actions.hidden = false;
      status.textContent = `Workbook input ready. The estimate above uses all ${catalog.rowCount.toLocaleString('en-US')} input rows.`;
    } catch (error) {
      status.textContent = error.message;
    }
  });

  copy.addEventListener('click', async () => {
    const input = json.value;
    try {
      await navigator.clipboard.writeText(input);
      if (json.value === input) status.textContent = 'Copied. Paste into the Apify Actor in JSON mode and review the run limit.';
    } catch {
      if (json.value !== input) return;
      json.focus();
      json.select();
      status.textContent = 'Select and copy the JSON, then paste it into the Apify Actor.';
    }
  });

  form.hidden = false;
}
