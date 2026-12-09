import { readCsvRows } from './csv-rows.mjs?v=2';
import { stableSheetsUrlKey } from './sheets-url-key.mjs';

/** @typedef {{rowsChecked: number, duplicateGroups: number[][], blankRows: number[], invalidRows: number[], storedKeyIssueRows?: number[], urlKeyColumn?: string}} SheetAudit */

/**
 * Scan CSV keys without coercing values such as 00105 to numbers.
 * @param {string} csv Google Sheets CSV export with headers in row 1.
 * @param {string} column Header of the existing key column.
 * @param {'exact'|'url'} mode Trimmed text matching or the kit's tracking-only URL comparison.
 * @param {boolean} [allowEmpty] Allow a header-only destination for a new tab.
 * @returns {{report: SheetAudit, groups: Map<string, number[]>}} Audit report and the physical rows per key.
 * @throws {Error} If the CSV has a missing or ambiguous key header or disallowed empty body.
 */
function scanSheetKeys(csv, column, mode, allowEmpty = false) {
  if (mode !== 'exact' && mode !== 'url') throw new Error('Choose an exact text or URL key.');
  const header = column.trim();
  const [headers = [], ...rows] = readCsvRows(csv);
  const indexes = headers.flatMap((cell, index) => cell.trim() === header ? [index] : []);
  if (!header || indexes.length !== 1) throw new Error('Enter a key column that appears exactly once in row 1.');

  const keyIndex = indexes[0];
  const groups = new Map();
  const blankRows = [];
  const invalidRows = [];
  const storedKeyIndexes = mode === 'url'
    ? headers.flatMap((cell, index) => cell.trim().toLowerCase() === 'stableurlkey' ? [index] : [])
    : [];
  const [storedKeyIndex] = storedKeyIndexes;
  if (storedKeyIndexes.length && (
    storedKeyIndexes.length !== 1 || headers[storedKeyIndex].trim() !== 'stableUrlKey'
  )) {
    throw new Error('Use exactly one stableUrlKey header, with this spelling.');
  }
  const storedKeyIssueRows = [];
  const urlKeys = mode === 'url' && storedKeyIndex === undefined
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
    if (storedKeyIndex !== undefined && (row[storedKeyIndex] ?? '').trim() !== key) {
      storedKeyIssueRows.push(rowNumber);
    }
  }
  if (!rowsChecked && !allowEmpty) throw new Error('Include a header row and at least one data row.');
  const duplicateGroups = [...groups.values()].filter(rows => rows.length > 1);
  /** @type {SheetAudit} */
  const report = { rowsChecked, duplicateGroups, blankRows, invalidRows };
  if (storedKeyIssueRows.length) report.storedKeyIssueRows = storedKeyIssueRows;
  if ((rowsChecked || allowEmpty) && urlKeys && !hasKeyIssues(report)) {
    report.urlKeyColumn = urlKeys.join('\n');
  }
  return { report, groups };
}

/**
 * Determine whether an audit found an ambiguous or incorrect key.
 * @param {SheetAudit} report Parsed key audit.
 * @returns {boolean} Whether comparison or copying should be withheld.
 */
function hasKeyIssues(report) {
  return Boolean(report.duplicateGroups.length || report.blankRows.length ||
    report.invalidRows.length || report.storedKeyIssueRows?.length);
}

/**
 * Find rows with key issues in a Sheet export.
 * @param {string} csv Google Sheets CSV export with headers in row 1.
 * @param {string} column Key column to check.
 * @param {'exact'|'url'} mode Key comparison mode.
 * @returns {SheetAudit} Physical Sheet rows grouped by issue and an optional URL key column.
 * @throws {Error} If a unique key header or data row is missing.
 */
export function inspectSheetKeys(csv, column, mode) {
  return scanSheetKeys(csv, column, mode).report;
}

/**
 * Compare destination and incoming keys without opening or writing to a Sheet.
 * @param {string} destinationCsv CSV from the current destination tab.
 * @param {string} incomingCsv CSV for the next sync batch.
 * @param {string} column Key header shared by both exports.
 * @param {'exact'|'url'} mode Compare exact keys or locally normalized URL keys.
 * @returns {{destination: SheetAudit, incoming: SheetAudit, matches: Array<{incomingRow:number,destinationRow:number}> | null, newKeys: number[] | null}} Key matches and new keys, or null when ambiguous.
 * @throws {Error} If an export does not contain a valid key column.
 */
export function compareSheetKeys(destinationCsv, incomingCsv, column, mode) {
  const destination = scanSheetKeys(destinationCsv, column, mode, true);
  const incoming = scanSheetKeys(incomingCsv, column, mode);
  const result = { destination: destination.report, incoming: incoming.report };
  if ([result.destination, result.incoming].some(hasKeyIssues)) {
    return { ...result, matches: null, newKeys: null };
  }

  const matches = [];
  const newKeys = [];
  for (const [key, [incomingRow]] of incoming.groups) {
    const destinationRow = destination.groups.get(key)?.[0];
    if (destinationRow === undefined) newKeys.push(incomingRow);
    else matches.push({ incomingRow, destinationRow });
  }
  return { ...result, matches, newKeys };
}

/**
 * Bind a local CSV scan that reports row numbers without sending Sheet values.
 * @param {HTMLFormElement} form Public Kit form.
 * @returns {void}
 */
export function mountSheetKeyAudit(form) {
  const { csvFile, incomingCsvFile, pastedCsv, keyColumn, keyMode, auditResult, urlKeyOutput, urlKeySource } = form.elements;
  const result = form.querySelector('#sheets-key-audit-result');
  const status = form.querySelector('#sheets-key-audit-status');
  const keyPreview = form.querySelector('#sheets-key-column-preview');
  const copyKeys = form.querySelector('#sheets-key-column-copy');
  const copyStatus = form.querySelector('#sheets-key-column-status');
  let revision = 0;
  let keyColumns = new Map();

  /** Display the key column for the file selected in the results. @returns {void} */
  function showSelectedKeys() {
    urlKeyOutput.value = keyColumns.get(urlKeySource.value) ?? '';
    copyStatus.textContent = '';
  }

  /** Clear the visible report when the selected input changes. @returns {void} */
  function clear() {
    revision++;
    result.hidden = true;
    auditResult.value = '';
    keyPreview.hidden = true;
    keyColumns.clear();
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

  /** Reset results only when an actual audit input changes. @param {Event} event Input or change event. @returns {void} */
  function clearForSourceInput(event) {
    if (event.target !== urlKeySource && event.target !== urlKeyOutput && event.target !== auditResult) clear();
  }

  form.addEventListener('input', clearForSourceInput);
  form.addEventListener('change', clearForSourceInput);
  urlKeySource.addEventListener('change', () => {
    revision++;
    showSelectedKeys();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    clear();
    const started = revision;
    const file = csvFile.files[0];
    const incomingFile = incomingCsvFile.files[0];
    const pasted = pastedCsv.value;
    try {
      if (file && pasted.trim()) throw new Error('Choose a destination CSV file or paste it in the box.');
      const [csv, incomingCsv] = await Promise.all([file ? file.text() : pasted, incomingFile?.text()]);
      if (started !== revision) return;
      const comparison = incomingFile ? compareSheetKeys(csv, incomingCsv, keyColumn.value, keyMode.value) : null;
      const destination = comparison?.destination ?? inspectSheetKeys(csv, keyColumn.value, keyMode.value);
      const { rowsChecked, duplicateGroups, blankRows, invalidRows, storedKeyIssueRows } = destination;
      const lines = duplicateGroups.map(rows => `Repeated key in rows ${rows.join(', ')}`);
      if (blankRows.length) lines.push(`Blank keys in rows ${blankRows.join(', ')}`);
      if (invalidRows.length) lines.push(`Invalid URL keys in rows ${invalidRows.join(', ')}`);
      if (storedKeyIssueRows?.length) lines.push(`Destination stableUrlKey is blank or incorrect in rows ${storedKeyIssueRows.join(', ')}.`);
      status.textContent = `Rows checked ${rowsChecked} · Repeated key groups ${duplicateGroups.length} · Blank keys ${blankRows.length} · Invalid URLs ${invalidRows.length}`;
      if (comparison) {
        const { incoming, matches, newKeys } = comparison;
        if (matches) {
          status.textContent = `Incoming rows ${incoming.rowsChecked} · Match an existing key ${matches.length} · New keys ${newKeys.length}`;
          lines.push(...matches.slice(0, 10).map(({ incomingRow, destinationRow }) => `Incoming row ${incomingRow} matches destination row ${destinationRow}.`));
          if (newKeys.length) lines.push(`New keys at incoming rows ${newKeys.slice(0, 10).join(', ')}.`);
          if (matches.length > 10 || newKeys.length > 10) lines.push('Showing up to ten examples of each result.');
        } else {
          status.textContent = 'Resolve the key issues before comparing the incoming batch.';
          lines.push(...incoming.duplicateGroups.map(rows => `Incoming repeated key in rows ${rows.join(', ')}`));
          if (incoming.blankRows.length) lines.push(`Incoming blank keys in rows ${incoming.blankRows.join(', ')}`);
          if (incoming.invalidRows.length) lines.push(`Incoming invalid URLs in rows ${incoming.invalidRows.join(', ')}`);
          if (incoming.storedKeyIssueRows?.length) lines.push(`Incoming stableUrlKey is blank or incorrect in rows ${incoming.storedKeyIssueRows.join(', ')}.`);
        }
      }
      if (lines.length) {
        auditResult.value = lines.join('\n');
        result.hidden = false;
      }
      if (hasKeyIssues(destination) || (comparison && !comparison.matches)) return;
      keyColumns = new Map([
        ['destination', destination.urlKeyColumn],
        ['incoming', comparison?.incoming.urlKeyColumn],
      ].filter(([, column]) => column));
      for (const option of urlKeySource.options) option.disabled = !keyColumns.has(option.value);
      if (keyColumns.size) {
        urlKeySource.value = keyColumns.keys().next().value;
        showSelectedKeys();
        keyPreview.hidden = false;
      }
    } catch (error) {
      if (started === revision) status.textContent = error instanceof Error ? error.message : 'Could not read the CSV.';
    }
  });
  copyKeys.addEventListener('click', copyUrlKeys);
  form.hidden = false;
}
