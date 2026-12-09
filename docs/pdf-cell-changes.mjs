import { serializeCommaRows } from './csv-rows.mjs?v=3';

const headers = ['Current PDF', 'Page', 'Table index (0-based)', 'Row key', 'Column', 'Previous value', 'Current value'];

/**
 * Protect spreadsheet exports from formula interpretation while preserving ordinary signed values.
 * @param {string | number | null} value One reported cell or its locator.
 * @returns {string} Text for a spreadsheet field.
 */
function spreadsheetText(value) {
  const text = String(value ?? '');
  const trimmed = text.trim();
  const signedNumber = /^[+-]\d+(?:[.,]\d+)*%?$/.test(trimmed);
  return /^(?:[\t\r\n]|\s*[=+@＝＋＠－-])/.test(text) && !signedNumber ? `'${text}` : text;
}

/**
 * Export the cell values reported for completed, ungated comparisons in a PDF Watch Dataset.
 * @param {unknown} data Parsed Apify Dataset from a JSON export.
 * @returns {{csv: string, cells: number, compared: number, skipped: number}} CSV and document counts.
 * @throws {Error} If the input is empty, is not a PDF comparison Dataset, or has malformed cell changes.
 */
export function exportPdfCellChanges(data) {
  if (!Array.isArray(data) || !data.length || !data.some(item => item?.reportDiff)) {
    throw new Error('Choose a nonempty PDF Table Watch Dataset JSON export from a Watch run.');
  }
  const rows = [];
  let compared = 0;
  for (const item of data) {
    const diff = item?.reportDiff;
    if (diff?.hasPreviousBaseline !== true || diff.diffGated !== false || diff.baselineMode !== 'cell_values') continue;
    if (typeof item.sourceUrl !== 'string' || !Array.isArray(diff.cellChanges)) {
      throw new Error('A comparison is missing its PDF link or cell changes. Export the full Dataset as JSON.');
    }
    compared++;
    for (const cell of diff.cellChanges) {
      if (!Number.isInteger(cell?.pageNumber) || cell.pageNumber < 1 || !Number.isInteger(cell.tableIndex)
        || cell.tableIndex < 0 || typeof cell.rowKey !== 'string' || typeof cell.column !== 'string'
        || ![cell.previousValue, cell.currentValue].every(value => value === null || typeof value === 'string')) {
        throw new Error('A reported change is missing its location or value. Export the full Dataset as JSON.');
      }
      rows.push([
        item.sourceUrl, cell.pageNumber, cell.tableIndex, cell.rowKey, cell.column, cell.previousValue, cell.currentValue,
      ].map(spreadsheetText));
    }
  }
  return { csv: rows.length ? serializeCommaRows([headers, ...rows]) : '', cells: rows.length, compared, skipped: data.length - compared };
}

/**
 * Bind the local PDF Dataset file picker and CSV download control.
 * @param {HTMLFormElement} form PDF cell export form.
 * @returns {void}
 */
export function mountPdfCellChanges(form) {
  const input = form.elements.datasetFile;
  const status = form.querySelector('#pdf-cell-export-status');
  const download = form.querySelector('#pdf-cell-export-download');
  let revision = 0;

  /** Clear the previous download before a new source is read. @returns {void} */
  function clear() {
    revision++;
    if (!download.hidden) URL.revokeObjectURL(download.href);
    download.removeAttribute('href');
    download.hidden = true;
    status.textContent = '';
  }

  input.addEventListener('change', clear);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    clear();
    const started = revision;
    const file = input.files[0];
    try {
      if (!file) throw new Error('Choose a Dataset JSON file.');
      const source = await file.text();
      if (started !== revision) return;
      const result = exportPdfCellChanges(JSON.parse(source));
      const skipped = result.skipped ? ` Skipped ${result.skipped} entries without a verified cell-value comparison.` : '';
      if (!result.cells) {
        status.textContent = `No changed cell values to export. Check the Dataset for added or removed rows or tables.${skipped}`;
        return;
      }
      download.href = URL.createObjectURL(new Blob(['\uFEFF', result.csv], { type: 'text/csv;charset=utf-8' }));
      download.hidden = false;
      status.textContent = `${result.cells} reported cell changes from ${result.compared} verified comparisons.${skipped}`;
    } catch (error) {
      if (started === revision) {
        status.textContent = error instanceof SyntaxError ? 'Choose a valid Dataset JSON export.'
          : error instanceof Error ? error.message : 'Could not read the Dataset file.';
      }
    }
  });
  form.hidden = false;
}
