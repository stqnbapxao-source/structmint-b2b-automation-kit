import { serializeCommaRows } from './csv-rows.mjs?v=3';

// PDF Table Watch 1.0.12 reports up to this many detailed changes per document.
const CELL_DETAIL_LIMIT = 200;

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
 * Explain why a Dataset entry cannot supply verified before-and-after values.
 * @param {object | null} item One exported PDF Watch Dataset entry.
 * @returns {string} The reason for review, or an empty string for a verified comparison.
 */
function getComparisonReview(item) {
  const diff = item?.reportDiff;
  if (!diff) return 'No Watch comparison was supplied for this entry.';
  const note = typeof diff.note === 'string' ? diff.note.trim() : '';
  if (diff.diffGated === true || item.extractionComplete === false) {
    return note || 'The Actor did not read all pages needed for a complete comparison.';
  }
  if (diff.hasPreviousBaseline !== true) return note || 'This edition has no earlier baseline.';
  if (diff.diffGated !== false) return 'The export does not say whether the comparison was complete.';
  if (diff.baselineMode !== 'cell_values') {
    return 'This baseline does not contain literal cell values. Use the Dataset to review reported row and table changes.';
  }
  return note;
}

/**
 * Export the cell values reported for completed, ungated comparisons in a PDF Watch Dataset.
 * @param {unknown} data Parsed Apify Dataset from a JSON export.
 * @returns {{csv: string, cells: number, compared: number, skipped: number, reviews: {entry: number, reason: string}[], cappedEntries: number[]}} CSV, document counts and notes for skipped entries.
 * @throws {Error} If the input is empty, is not a PDF comparison Dataset, or has malformed cell changes.
 */
export function exportPdfCellChanges(data) {
  if (!Array.isArray(data) || !data.length || !data.some(item => item?.reportDiff)) {
    throw new Error('Choose a nonempty PDF Table Watch Dataset JSON export from a Watch run.');
  }
  const rows = [];
  const reviews = [];
  const cappedEntries = [];
  let compared = 0;
  for (const [index, item] of data.entries()) {
    const reason = getComparisonReview(item);
    if (reason) {
      reviews.push({ entry: index + 1, reason });
      continue;
    }
    const diff = item.reportDiff;
    if (typeof item.sourceUrl !== 'string' || !Array.isArray(diff.cellChanges)) {
      throw new Error('A comparison is missing its PDF link or cell changes. Export the full Dataset as JSON.');
    }
    compared++;
    if (diff.cellChanges.length === CELL_DETAIL_LIMIT) cappedEntries.push(index + 1);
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
  return { csv: rows.length ? serializeCommaRows([headers, ...rows]) : '', cells: rows.length, compared, skipped: reviews.length, reviews, cappedEntries };
}

/**
 * Cross-check record counts against the OUTPUT summary from the same completed PDF Watch run.
 * @param {unknown} dataset Parsed Apify Dataset export.
 * @param {unknown} summary Parsed OUTPUT record from the run's key-value store.
 * @returns {{emitted: number, unchanged: number}} Reported result and unchanged document counts.
 * @throws {Error} If the files are invalid, processing failed, or the record counts disagree.
 */
function checkPdfExportCount(dataset, summary) {
  if (!Array.isArray(dataset)) throw new Error('Choose the full Dataset export as a JSON array.');
  const { status, documentsEmitted, documentsUnchanged, documentsFailed } = summary ?? {};
  if (typeof status !== 'string' ||
      ![documentsEmitted, documentsUnchanged, documentsFailed].every(count => Number.isSafeInteger(count) && count >= 0)) {
    throw new Error('Choose the PDF Table Watch OUTPUT JSON record from the same run.');
  }
  if (status !== 'SUCCEEDED' || documentsFailed > 0) {
    throw new Error(`OUTPUT reports ${status} and ${documentsFailed} failed PDF${documentsFailed === 1 ? '' : 's'}. Check the existing run before exporting.`);
  }
  if (dataset.length !== documentsEmitted) {
    throw new Error(`This file has ${dataset.length} PDF record${dataset.length === 1 ? '' : 's'}. OUTPUT reports ${documentsEmitted}. Export the full Dataset from that same run before continuing.`);
  }
  return { emitted: documentsEmitted, unchanged: documentsUnchanged };
}

/**
 * Bind the local PDF Dataset file picker and CSV download control.
 * @param {HTMLFormElement} form PDF cell export form.
 * @returns {void}
 */
export function mountPdfCellChanges(form) {
  const input = form.elements.datasetFile;
  const summaryInput = form.elements.summaryFile;
  const status = form.querySelector('#pdf-cell-export-status');
  const download = form.querySelector('#pdf-cell-export-download');
  const reviews = form.querySelector('#pdf-cell-export-reviews');
  let revision = 0;

  /** Clear the previous download before a new source is read. @returns {void} */
  function clear() {
    revision++;
    if (!download.hidden) URL.revokeObjectURL(download.href);
    download.removeAttribute('href');
    download.hidden = true;
    status.textContent = '';
    reviews?.replaceChildren();
  }

  input.addEventListener('change', clear);
  summaryInput.addEventListener('change', clear);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    clear();
    const started = revision;
    const file = input.files[0];
    try {
      if (!file) throw new Error('Choose a Dataset JSON file.');
      const [source, summarySource] = await Promise.all([file.text(), summaryInput.files[0]?.text()]);
      if (started !== revision) return;
      const dataset = JSON.parse(source);
      let countNote = ' Dataset count unchecked. Add the same run’s OUTPUT JSON to compare counts.';
      if (summarySource !== undefined) {
        let summary;
        try {
          summary = JSON.parse(summarySource);
        } catch (cause) {
          throw new Error('Choose a valid OUTPUT JSON record from the same run.', { cause });
        }
        const { emitted, unchanged } = checkPdfExportCount(dataset, summary);
        if (emitted === 0) {
          status.textContent = unchanged
            ? `OUTPUT reports ${unchanged} unchanged PDF${unchanged === 1 ? '' : 's'} and no records to export.`
            : 'OUTPUT reports no records to export.';
          return;
        }
        countNote = ` Dataset count matches OUTPUT (${emitted}).`;
      }
      const result = exportPdfCellChanges(dataset);
      const skipped = result.skipped ? ` Skipped ${result.skipped} Dataset entries.` : '';
      if (reviews) {
        for (const { entry, reason } of result.reviews) {
          const detail = reviews.ownerDocument.createElement('li');
          detail.textContent = `Entry ${entry}. ${reason}`;
          reviews.append(detail);
        }
      }
      if (!result.compared) {
        status.textContent = `No verified cell-value comparison in this export.${skipped}${countNote}`;
        return;
      }
      if (!result.cells) {
        status.textContent = `No changed cell values in the verified comparisons. Check the Dataset for added or removed rows or tables.${skipped}${countNote}`;
        return;
      }
      const limitWarning = result.cappedEntries.length
        ? ` The ${CELL_DETAIL_LIMIT}-cell detail limit was reached for Dataset ${result.cappedEntries.length === 1 ? 'entry' : 'entries'} ${result.cappedEntries.join(', ')}. More changes may exist. Review both editions’ extracted tables for a full comparison.`
        : '';
      download.href = URL.createObjectURL(new Blob(['\uFEFF', result.csv], { type: 'text/csv;charset=utf-8' }));
      download.hidden = false;
      status.textContent = `${result.cells} reported cell change${result.cells === 1 ? '' : 's'} from ${result.compared} verified comparison${result.compared === 1 ? '' : 's'}.${skipped}${countNote}${limitWarning}`;
    } catch (error) {
      if (started === revision) {
        status.textContent = error instanceof SyntaxError ? 'Choose a valid Dataset JSON export.'
          : error instanceof Error ? error.message : 'Could not read the Dataset file.';
      }
    }
  });
  form.hidden = false;
}
