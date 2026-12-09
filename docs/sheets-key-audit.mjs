import { readCsvRows } from './csv-rows.mjs?v=2';
import { stableSheetsUrlKey } from './sheets-url-key.mjs';

/**
 * Find existing Sheet rows whose keys would be ambiguous or missing on an upsert.
 * @param {string} csv Google Sheets CSV export with headers in row 1.
 * @param {string} column Header of the existing key column.
 * @param {'exact'|'url'} mode Trimmed text matching or the kit's tracking-only URL comparison.
 * @returns {{rowsChecked: number, duplicateGroups: number[][], blankRows: number[], invalidRows: number[], urlKeyColumn?: string}} Physical Sheet rows grouped by issue and a paste-ready URL key column for a clean export.
 * @throws {Error} If the CSV does not have an unambiguous header and data rows.
 */
export function inspectSheetKeys(csv, column, mode) {
  if (mode !== 'exact' && mode !== 'url') throw new Error('Choose an exact text or URL key.');
  const header = column.trim();
  const [headers = [], ...rows] = readCsvRows(csv);
  const indexes = headers.flatMap((cell, index) => cell.trim() === header ? [index] : []);
  if (!header || indexes.length !== 1) throw new Error('Enter a key column that appears exactly once in row 1.');

  const keyIndex = indexes[0];
  const groups = new Map();
  const blankRows = [];
  const invalidRows = [];
  const urlKeys = mode === 'url' && !headers.some(cell => cell.trim().toLowerCase() === 'stableurlkey')
    ? ['stableUrlKey', ...rows.map(() => '')] : null;
  let rowsChecked = 0;
  for (const [index, row] of rows.entries()) {
    if (row.every(cell => !cell.trim())) continue;
    rowsChecked++;
    const rowNumber = index + 2;
    const value = (row[keyIndex] ?? '').trim();
    if (!value) {
      blankRows.push(rowNumber);
      continue;
    }
    let key = value;
    if (mode === 'url') {
      try {
        key = stableSheetsUrlKey(value);
      } catch {
        invalidRows.push(rowNumber);
        continue;
      }
    }
    const group = groups.get(key) ?? [];
    group.push(rowNumber);
    groups.set(key, group);
    if (urlKeys) urlKeys[index + 1] = key;
  }
  if (!rowsChecked) throw new Error('Include a header row and at least one data row.');
  const duplicateGroups = [...groups.values()].filter(rows => rows.length > 1);
  const report = { rowsChecked, duplicateGroups, blankRows, invalidRows };
  if (urlKeys && !duplicateGroups.length && !blankRows.length && !invalidRows.length) {
    return { ...report, urlKeyColumn: urlKeys.join('\n') };
  }
  return report;
}

/**
 * Bind a local CSV scan that reports row numbers without sending Sheet values.
 * @param {HTMLFormElement} form Public Kit form.
 * @returns {void}
 */
export function mountSheetKeyAudit(form) {
  const { csvFile, pastedCsv, keyColumn, keyMode, auditResult, urlKeyOutput } = form.elements;
  const result = form.querySelector('#sheets-key-audit-result');
  const status = form.querySelector('#sheets-key-audit-status');
  const keyPreview = form.querySelector('#sheets-key-column-preview');
  const copyKeys = form.querySelector('#sheets-key-column-copy');
  const copyStatus = form.querySelector('#sheets-key-column-status');
  let revision = 0;

  /** Clear the visible report when the selected input changes. @returns {void} */
  function clear() {
    revision++;
    result.hidden = true;
    auditResult.value = '';
    keyPreview.hidden = true;
    urlKeyOutput.value = '';
    copyStatus.textContent = '';
    status.textContent = '';
  }

  /** Copy the latest checked URL column or select it for manual copying. @returns {Promise<void>} Copy outcome is shown in the form. */
  async function copyUrlKeys() {
    const started = revision;
    try {
      await navigator.clipboard.writeText(urlKeyOutput.value);
      if (started === revision) copyStatus.textContent = 'Key column copied.';
    } catch {
      if (started !== revision) return;
      urlKeyOutput.focus();
      urlKeyOutput.select();
      copyStatus.textContent = 'Key column selected. Use your device’s Copy command.';
    }
  }

  form.addEventListener('input', clear);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    clear();
    const started = revision;
    const file = csvFile.files[0];
    const pasted = pastedCsv.value;
    try {
      if (file && pasted.trim()) throw new Error('Choose a CSV file or paste CSV in the box.');
      const csv = file ? await file.text() : pasted;
      if (started !== revision) return;
      const { rowsChecked, duplicateGroups, blankRows, invalidRows, urlKeyColumn } = inspectSheetKeys(csv, keyColumn.value, keyMode.value);
      const lines = duplicateGroups.map(rows => `Repeated key in rows ${rows.join(', ')}`);
      if (blankRows.length) lines.push(`Blank keys in rows ${blankRows.join(', ')}`);
      if (invalidRows.length) lines.push(`Invalid URL keys in rows ${invalidRows.join(', ')}`);
      status.textContent = `Rows checked ${rowsChecked} · Repeated key groups ${duplicateGroups.length} · Blank keys ${blankRows.length} · Invalid URLs ${invalidRows.length}`;
      if (lines.length) {
        auditResult.value = lines.join('\n');
        result.hidden = false;
      }
      if (urlKeyColumn) {
        urlKeyOutput.value = urlKeyColumn;
        keyPreview.hidden = false;
      } else if (keyMode.value === 'url' && !lines.length) {
        status.textContent += ' The CSV already has a stableUrlKey column.';
      }
    } catch (error) {
      if (started === revision) status.textContent = error instanceof Error ? error.message : 'Could not read the CSV.';
    }
  });
  copyKeys.addEventListener('click', copyUrlKeys);
  form.hidden = false;
}
