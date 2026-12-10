import { readCsvRows, serializeCommaRows } from './csv-rows.mjs?v=3';

const DATASET_START_MICROS = 50;
const MAX_INPUT_ROWS = 50_000;
const MAX_INPUT_BYTES = 9 * 1024 * 1024;
const MAX_MATCH_COLUMNS = 20;
const GROUP_PREVIEW_LIMIT = 5;
const KEY_PREVIEW_LENGTH = 80;
const DIFY_CATALOG_MAX_LENGTH = 20_000;
const DIFY_MATCH_COLUMNS_MAX_LENGTH = 500;
const TRACKING_PARAMETER_PREFIXES = ['utm_', 'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref_src'];
const SCIENTIFIC_NOTATION = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)[eE][+-]\d+$/;
const encoder = new TextEncoder();
const separators = { comma: ',', semicolon: ';', tab: '\t', auto: 'auto' };
const mergePriorities = new Set(['most-complete', 'first-seen', 'last-seen']);
const sampleSupplierFiles = [
  'Supplier,sku,Title\nNorth,00105,"Cotton Tee, Blue"',
  'sku;Price;Supplier\n00105;19.99;North\n00105;20.99;South',
];

/**
 * Check the CSV format and expose column names and a conservative charge row count.
 * @param {string} csv Sheet data with its header row and optional Excel separator declaration.
 * @param {string} delimiter Column separator or auto if there is no declaration.
 * @returns {{csv: string, columns: string[], rows: string[][], rowCount: number, hasUnnamedColumns: boolean}} Actor-ready CSV, parsed rows and dimensions.
 * @throws {Error} If the input exceeds the Actor's limits or has ambiguous columns.
 */
export function inspectCatalogCsv(csv, delimiter = ',') {
  if (csv.startsWith('PK\u0003\u0004') || csv.includes('\u0000')) {
    throw new Error('Save the worksheet as CSV UTF-8, or paste the cells with their headers and select Tab (copied cells).');
  }
  if (encoder.encode(csv).length > MAX_INPUT_BYTES) {
    throw new Error('This CSV is too large to paste into the Actor. Use an Apify Dataset or a public CSV URL.');
  }
  const declaration = /^(?:\uFEFF)?sep=([,;\t])(?:\r\n|\n|\r)/i.exec(csv);
  const source = declaration ? csv.slice(declaration[0].length) : csv;
  const separator = declaration?.[1] ?? delimiter;
  return separator === 'auto' ? detectCatalogCsv(source) : parseCatalogCsv(source, separator);
}

/**
 * Reads one CSV with a known delimiter and creates an equivalent Actor input.
 * @param {string} source CSV without the Excel separator declaration.
 * @param {string} separator Column separator.
 * @returns {{csv: string, columns: string[], rows: string[][], rowCount: number, hasUnnamedColumns: boolean}} Actor-ready CSV and parsed rows.
 * @throws {Error} If the rows or columns cannot be read unambiguously.
 */
function parseCatalogCsv(source, separator) {
  const [header = [], ...rows] = readCsvRows(source, separator).filter(row => row.some(value => value.trim()));
  if (!rows.length) throw new Error('Include a header row and at least one data row.');
  if (rows.length > MAX_INPUT_ROWS) throw new Error('Dataset Merger accepts up to 50,000 input rows per run. Split this CSV first.');
  const columns = header.map((value, index) => value.trim() || `column_${index + 1}`);
  if (new Set(columns).size !== columns.length || columns.includes('__proto__')) {
    throw new Error('Give every CSV column a unique, usable header before preparing the run.');
  }
  if (rows.some(row => row.slice(columns.length).some(value => value.trim()))) {
    throw new Error('Some rows have values beyond the header. Check the column count and quoted fields.');
  }
  const actorCsv = separator === ',' ? source : serializeCommaRows([header, ...rows]);
  return { csv: actorCsv, columns, rows, rowCount: rows.length, hasUnnamedColumns: header.some(value => !value.trim()) };
}

/**
 * Detects a delimiter only when exactly one parse yields multiple named columns.
 * @param {string} source CSV without the Excel separator declaration.
 * @returns {ReturnType<typeof parseCatalogCsv>} Actor-ready CSV and parsed rows.
 * @throws {Error} If the file has multiple viable interpretations or cannot be read.
 */
function detectCatalogCsv(source) {
  let detected;
  let singleColumn;
  let commaError;
  for (const separator of [separators.comma, separators.semicolon, separators.tab]) {
    let parsed;
    try {
      parsed = parseCatalogCsv(source, separator);
    } catch (cause) {
      if (separator === separators.comma) commaError = cause;
      continue;
    }
    if (parsed.columns.length === 1) {
      if (separator === separators.comma) singleColumn = parsed;
      continue;
    }
    if (detected) {
      throw new Error('More than one separator fits. Choose the column separator or add an Excel sep= line to this file.');
    }
    detected = parsed;
  }
  if (detected || singleColumn) return detected ?? singleColumn;
  throw new Error('Could not detect the column separator. Choose it explicitly and check the CSV.', { cause: commaError });
}

/**
 * Align local supplier CSV files by header name and preserve their data rows as text.
 * @param {string[]} csvFiles CSV text in selection order.
 * @param {string} delimiter A separator or auto for files without an Excel separator declaration.
 * @returns {ReturnType<typeof inspectCatalogCsv>} One catalog and its normalized CSV for the Actor.
 * @throws {Error} If a source is invalid or the combined catalog exceeds the supported limits.
 */
export function combineCatalogCsv(csvFiles, delimiter = ',') {
  if (csvFiles.length === 1) return inspectCatalogCsv(csvFiles[0], delimiter);
  if (!csvFiles.length) throw new Error('Choose CSV files or paste CSV text.');
  const catalogs = csvFiles.map((csv, index) => {
    try {
      const catalog = inspectCatalogCsv(csv, delimiter);
      if (catalog.hasUnnamedColumns) throw new Error('Name every column before combining files.');
      return catalog;
    } catch (cause) {
      throw new Error(`CSV file ${index + 1}: ${cause.message}`, { cause });
    }
  });
  const rowCount = catalogs.reduce((sum, catalog) => sum + catalog.rowCount, 0);
  if (rowCount > MAX_INPUT_ROWS) throw new Error('The combined CSV exceeds 50,000 input rows. Split the files into smaller batches.');
  const columns = [...new Set(catalogs.flatMap(catalog => catalog.columns))];
  if ((rowCount + 1) * (columns.length - 1) > MAX_INPUT_BYTES) {
    throw new Error('The combined CSV exceeds 9 MiB. Use an Apify Dataset or public CSV URLs.');
  }
  const destination = new Map(columns.map((column, index) => [column, index]));
  const rows = catalogs.flatMap(catalog => {
    const indexes = catalog.columns.map(column => destination.get(column));
    return catalog.rows.map(row => {
      const aligned = Array(columns.length).fill('');
      indexes.forEach((index, source) => { aligned[index] = row[source] ?? ''; });
      return aligned;
    });
  });
  const csv = serializeCommaRows([columns, ...rows]);
  if (encoder.encode(csv).length > MAX_INPUT_BYTES) {
    throw new Error('The combined CSV exceeds 9 MiB. Use an Apify Dataset or public CSV URLs.');
  }
  return { csv, columns, rows, rowCount, hasUnnamedColumns: false };
}

/**
 * Validate the selected headers against the Actor's supported key inputs.
 * @param {string[]} columns Headers in the CSV.
 * @param {string|string[]} selection One or more selected headers.
 * @returns {string[]} Columns to pass to Dataset Merger.
 * @throws {Error} If a chosen column is absent or exceeds the Actor's limit.
 */
function matchColumns(columns, selection) {
  const keys = typeof selection === 'string' ? [selection] : selection;
  if (!keys.length || keys.some(key => !columns.includes(key))) throw new Error('Choose matching columns from the CSV.');
  if (keys.length > MAX_MATCH_COLUMNS) throw new Error('Choose up to 20 matching columns.');
  return keys;
}

/**
 * Apply the serving Dataset Merger's default comparison rules used by the Dify workflow.
 * @param {string} value Trimmed key value.
 * @returns {string} Lowercase key. Malformed URLs are compared as text.
 */
function normalizeDifyMatchValue(value) {
  let normalized = value;
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      const host = url.hostname.toLowerCase().replace(/^www\./, '');
      const path = url.pathname.replace(/\/+$/, '');
      const params = [...url.searchParams].filter(([name]) => {
        const lowerName = name.toLowerCase();
        return !TRACKING_PARAMETER_PREFIXES.some(prefix => lowerName.startsWith(prefix));
      });
      params.sort(([leftName, leftValue], [rightName, rightValue]) =>
        leftName === rightName ? leftValue.localeCompare(rightValue) : leftName.localeCompare(rightName));
      const query = new URLSearchParams(params).toString();
      normalized = host + path + (query ? '?' + query : '');
    } catch {
      // The Dataset Merger treats invalid URL keys as text.
    }
  }
  return normalized.toLowerCase();
}

/**
 * Preview row counts for the chosen CSV match columns.
 * @param {{columns: string[], rows: string[][]}} catalog Previously checked CSV.
 * @param {string|string[]} selection Column or columns that must match together.
 * @param {boolean} [caseSensitive=true] Whether to keep values that differ in letter case separate.
 * @param {boolean} [includeGroupExamples=false] Include at most five examples of repeated keys.
 * @returns {{outputRows: number, partialKeyRows: number, blankKeyRows: number, scientificKeyRows: number, duplicateGroupCount?: number, duplicateGroups?: {values: string[], rowCount: number}[]}} Counts and optional repeated-key examples in CSV order.
 * @throws {Error} If the key selection is unsupported.
 */
export function previewCatalogMatches(catalog, selection, caseSensitive = true, includeGroupExamples = false) {
  const indexes = matchColumns(catalog.columns, selection).map(key => catalog.columns.indexOf(key));
  const groups = new Map();
  let partialKeyRows = 0;
  let blankKeyRows = 0;
  let scientificKeyRows = 0;
  for (const row of catalog.rows) {
    const parts = indexes.map(index => row[index]?.trim() ?? '');
    if (parts.every(part => part === '')) {
      blankKeyRows++;
      continue;
    }
    if (parts.includes('')) partialKeyRows++;
    if (parts.some(part => SCIENTIFIC_NOTATION.test(part))) scientificKeyRows++;
    const key = JSON.stringify(caseSensitive ? parts : parts.map(part => part.toLowerCase()));
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  const counts = { outputRows: groups.size + blankKeyRows, partialKeyRows, blankKeyRows, scientificKeyRows };
  if (!includeGroupExamples) return counts;

  const duplicateGroups = [];
  let duplicateGroupCount = 0;
  for (const [key, rowCount] of groups) {
    if (rowCount < 2) continue;
    duplicateGroupCount++;
    if (duplicateGroups.length < GROUP_PREVIEW_LIMIT) duplicateGroups.push({ values: JSON.parse(key), rowCount });
  }
  return { ...counts, duplicateGroupCount, duplicateGroups };
}

/**
 * Detect distinct CSV keys that serialize identically in the serving Catalog build (1.0.17).
 * Rows without a key must stay separate. Remove this check when the Actor uses structural keys.
 * @param {string[][]} rows Non-empty CSV data records, excluding the header.
 * @param {number[]} indexes Indexes of matching headers, in key order.
 * @param {boolean} caseSensitive Whether case is retained in match values.
 * @returns {void}
 * @throws {Error} If these columns would make the Actor merge distinct records.
 */
export function assertDistinctActorKeys(rows, indexes, caseSensitive) {
  const seen = new Map();
  for (const [index, row] of rows.entries()) {
    const values = indexes.map(column => row[column]?.trim() ?? '');
    const parts = caseSensitive ? values : values.map(value => value.toLowerCase());
    const hasKey = parts.some(Boolean);
    const actorKey = hasKey ? parts.join('\u001f') : `__unkeyed_${index}__`;
    const exactKey = hasKey ? JSON.stringify(parts) : index;
    const previous = seen.get(actorKey);
    if (!previous) {
      seen.set(actorKey, { exactKey, index });
    } else if (previous.exactKey !== exactKey) {
      throw new Error(`Catalog data rows ${previous.index + 1} and ${index + 1} would merge despite different keys. Choose different matching columns or fix those values in the source CSV.`);
    }
  }
}

/**
 * Preview a catalog with Dify's default case and URL rules.
 * @param {{columns: string[], rows: string[][]}} catalog Previously checked CSV.
 * @param {string|string[]} selection Matching columns from the catalog.
 * @returns {number} Expected cleaned row count.
 * @throws {Error} If the key selection is invalid or distinct keys would merge.
 */
export function previewDifyCatalogMatches(catalog, selection) {
  const columns = matchColumns(catalog.columns, selection);
  const indexes = columns.map(key => catalog.columns.indexOf(key));
  const rows = catalog.rows.map(row => indexes.map(index =>
    normalizeDifyMatchValue(row[index]?.trim() ?? '')));
  assertDistinctActorKeys(rows, columns.map((_, index) => index), true);
  return previewCatalogMatches({ columns, rows }, columns).outputRows;
}

/**
 * Serialize a Dataset Merger run using exact-match columns and Excel output.
 * @param {{csv: string, columns: string[], rows?: string[][]}} catalog Previously checked CSV.
 * @param {string|string[]} selection Column or columns to use as the match key.
 * @param {string} [priority='most-complete'] Which source rows supply conflicting values first.
 * @returns {string} Actor input to paste into Apify Console.
 * @throws {Error} If keys are invalid, distinct records would merge, or the JSON exceeds the size limit.
 */
export function catalogWorkbookJson(catalog, selection, priority = 'most-complete') {
  if (!mergePriorities.has(priority)) throw new Error('Choose a supported duplicate row priority.');
  const keys = matchColumns(catalog.columns, selection);
  const body = JSON.stringify({
    records: [],
    csvText: catalog.csv,
    mode: 'generic',
    dedupeKeys: keys,
    caseSensitive: true,
    normalizeUrls: false,
    survivorship: priority,
    exportFormat: 'xlsx',
  }, null, 2);
  if (encoder.encode(body).length > MAX_INPUT_BYTES) {
    throw new Error('This input JSON exceeds 9 MiB. Use an Apify Dataset or a public CSV URL.');
  }
  assertDistinctActorKeys(catalog.rows ?? inspectCatalogCsv(catalog.csv).rows,
    keys.map(key => catalog.columns.indexOf(key)), true);
  return body;
}

/**
 * Estimate Actor event charges and Dataset coverage at the selected tier.
 * @param {number} rows Expected Dataset rows.
 * @param {number} rowRateMicros Microdollars charged for each output row.
 * @param {number} [capUsd=NaN] Optional run cap in dollars, in whole cents.
 * @returns {{chargeMicros: number, minCapCents: number, covered: number}} Charge, cap rounded up to cents, and rows that fit.
 */
export function estimateCatalogDataset(rows, rowRateMicros, capUsd = NaN) {
  const chargeMicros = DATASET_START_MICROS + rows * rowRateMicros;
  const availableMicros = Math.max(0, Math.round(capUsd * 100) * 10000 - DATASET_START_MICROS);
  return {
    chargeMicros,
    minCapCents: Math.ceil(chargeMicros / 10000),
    covered: Math.min(rows, Math.floor(availableMicros / rowRateMicros)),
  };
}

/**
 * Build a credential-free asynchronous Make launch URL with the customer's chosen cap.
 * @param {number} capUsd Maximum charge in USD, as a whole number of cents.
 * @returns {string} Launch endpoint, or an empty string for invalid or absent caps.
 */
export function catalogLaunchUrl(capUsd) {
  const cents = Math.round(capUsd * 100);
  if (!Number.isSafeInteger(cents) || cents < 1 || cents / 100 !== capUsd) return '';
  const url = new URL('https://api.apify.com/v2/actors/structmint~dataset-lead-dedupe-normalizer/runs');
  url.searchParams.set('waitForFinish', '0');
  url.searchParams.set('maxTotalChargeUsd', capUsd.toFixed(2));
  return url.href;
}

/**
 * Connect the local CSV form to the existing Dataset Merger cost estimator.
 * @param {Document} page Page containing the CSV and estimate forms.
 * @returns {void}
 */
export function mountCatalogCsvInput(page) {
  const form = page.querySelector('#catalog-csv-form');
  const fields = page.querySelector('#catalog-csv-fields');
  const keys = page.querySelector('#catalog-csv-key-options');
  const groupPreview = page.querySelector('#catalog-csv-group-preview');
  const groupSummary = page.querySelector('#catalog-csv-group-summary');
  const groupList = page.querySelector('#catalog-csv-group-list');
  const priority = page.querySelector('#catalog-csv-priority');
  const sourceOrder = page.querySelector('#catalog-csv-source-order');
  const json = page.querySelector('#catalog-csv-json');
  const actions = page.querySelector('#catalog-csv-actions');
  const status = page.querySelector('#catalog-csv-status');
  const copy = page.querySelector('#catalog-csv-copy');
  const sample = page.querySelector('#catalog-csv-sample');
  const difyCopy = page.querySelector('#catalog-csv-dify-copy');
  const difyFallback = page.querySelector('#catalog-csv-dify-fallback');
  const difyCsv = page.querySelector('#catalog-csv-dify-text');
  const difyKeysPanel = page.querySelector('#catalog-csv-dify-keys-panel');
  const difyKeys = page.querySelector('#catalog-csv-dify-keys');
  const difyKeysCopy = page.querySelector('#catalog-csv-dify-keys-copy');
  const difyKeysStatus = page.querySelector('#catalog-csv-dify-keys-status');
  const difyMatchNote = page.querySelector('#catalog-csv-dify-match');
  const estimateRows = page.querySelector('#dedupe-cost-form input[name="rows"]');
  const estimateCap = page.querySelector('#dedupe-cost-form input[name="capUsd"]');
  const capNote = page.querySelector('#catalog-csv-cap-note');
  const quoteTier = page.querySelector('#catalog-csv-tier');
  const quoteNote = page.querySelector('#catalog-csv-quote');
  const useQuote = page.querySelector('#catalog-csv-use-quote');
  const makeOptions = page.querySelector('#catalog-csv-make');
  const makeUrl = page.querySelector('#catalog-csv-make-url');
  const makeCopy = page.querySelector('#catalog-csv-make-copy');
  const makeStatus = page.querySelector('#catalog-csv-make-status');
  const mcpOptions = page.querySelector('#catalog-csv-mcp');
  const mcpJson = page.querySelector('#catalog-csv-mcp-json');
  const mcpCopy = page.querySelector('#catalog-csv-mcp-copy');
  const mcpStatus = page.querySelector('#catalog-csv-mcp-status');
  if (!form || !fields || !keys || !priority || !sourceOrder || !json || !actions || !status || !copy || !sample
    || !groupPreview || !groupSummary || !groupList
    || !difyCopy || !difyFallback || !difyCsv || !difyKeysPanel || !difyKeys || !difyKeysCopy
    || !difyKeysStatus || !difyMatchNote || !estimateRows || !estimateCap || !capNote
    || !quoteTier || !quoteNote || !useQuote
    || !makeOptions || !makeUrl || !makeCopy || !makeStatus
    || !mcpOptions || !mcpJson || !mcpCopy || !mcpStatus) return;

  let catalog;
  let matchedRows = 0;
  let revision = 0;

  /**
   * Show examples of repeated CSV keys without submitting the rows.
   * @param {string[]} [selection=[]] Selected column names in key order.
   * @param {{values: string[], rowCount: number}[]} [groups=[]] Sample of repeated keys.
   * @param {number} [total=0] Total number of repeated keys among the input rows.
   * @returns {void}
   */
  function showDuplicateGroups(selection = [], groups = [], total = 0) {
    groupPreview.hidden = total === 0;
    const shown = groups.length;
    groupSummary.textContent = total > shown
      ? `Showing ${shown} of ${total.toLocaleString('en-US')} groups with repeated keys.`
      : `${shown} ${shown === 1 ? 'group' : 'groups'} with repeated keys.`;
    groupList.replaceChildren(...groups.map(({ values, rowCount }) => {
      const entry = page.createElement('li');
      const key = selection.map((column, index) => {
        const value = values[index];
        const display = value.length > KEY_PREVIEW_LENGTH ? `${value.slice(0, KEY_PREVIEW_LENGTH)}…` : value;
        return `${column} = ${JSON.stringify(display)}`;
      }).join(' · ');
      entry.textContent = `${key} (${rowCount.toLocaleString('en-US')} input rows)`;
      return entry;
    }));
  }

  /** Show the current cap and refresh the launch arguments for each client. @returns {void} */
  function updateRunCap() {
    const cap = estimateCap.validity?.valid ? estimateCap.valueAsNumber : NaN;
    makeUrl.value = json.value ? catalogLaunchUrl(cap) : '';
    makeOptions.hidden = !makeUrl.value;
    makeStatus.textContent = '';
    mcpJson.value = makeUrl.value ? JSON.stringify({
      actor: 'structmint/dataset-lead-dedupe-normalizer',
      input: JSON.parse(json.value),
      waitSecs: 0,
      callOptions: { memory: 512, maxTotalChargeUsd: cap },
    }, null, 2) : '';
    mcpOptions.hidden = !mcpJson.value;
    mcpStatus.textContent = '';
    capNote.textContent = makeUrl.value
      ? `In Apify Run options, set Maximum cost per run to $${cap.toFixed(2)}. Make and Apify MCP both use this limit.`
      : 'Choose the estimated cap below or enter your own limit in the cost table.';
    const quote = estimateCatalogDataset(matchedRows, Number(quoteTier.value), cap);
    const formattedCap = (quote.minCapCents / 100).toFixed(2);
    const fullRows = matchedRows.toLocaleString('en-US');
    const covered = quote.covered.toLocaleString('en-US');
    useQuote.value = formattedCap;
    useQuote.disabled = !json.value || Math.round(cap * 100) === quote.minCapCents;
    useQuote.textContent = `Use $${formattedCap} cap`;
    quoteNote.textContent = !json.value ? '' : makeUrl.value
      ? `Estimated Dataset: ${covered} of ${fullRows} rows within the current cap.`
      : `Estimated cap for all ${fullRows} Dataset rows: $${formattedCap}.`;
  }

  /** Clear the last preview when the source changes. @returns {void} */
  function clearPreview() {
    revision++;
    catalog = undefined;
    fields.hidden = true;
    actions.hidden = true;
    json.value = '';
    difyCopy.disabled = true;
    difyFallback.hidden = true;
    difyCsv.value = '';
    difyKeysPanel.hidden = true;
    difyKeys.value = '';
    difyKeysStatus.textContent = '';
    difyMatchNote.textContent = '';
    status.textContent = '';
    showDuplicateGroups();
    updateRunCap();
  }

  /**
   * Feed the checked CSV row count into the existing cost table.
   * @param {number} rows Expected output rows for the estimate.
   * @returns {void}
   */
  function updateEstimate(rows) {
    estimateRows.value = rows;
    estimateRows.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /**
   * Display a prepared catalog's match columns and starting estimate.
   * @param {ReturnType<typeof inspectCatalogCsv>} prepared Validated, Actor-ready catalog.
   * @param {string[]} fileNames Files in merge order. Empty for pasted rows.
   * @param {string[]} selected Columns to check in the form initially.
   * @returns {void}
   */
  function showCatalog(prepared, fileNames, selected = []) {
    catalog = prepared;
    const choices = page.createDocumentFragment();
    for (const column of catalog.columns) {
      const label = page.createElement('label');
      const checkbox = page.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.value = column;
      checkbox.checked = selected.includes(column);
      label.append(checkbox, ' ', column);
      choices.append(label);
    }
    keys.replaceChildren(choices);
    const rows = catalog.rowCount.toLocaleString('en-US');
    const rowLabel = catalog.rowCount === 1 ? 'input row' : 'input rows';
    const multipleFiles = fileNames.length > 1;
    const scope = multipleFiles ? ` across ${fileNames.length.toLocaleString('en-US')} files` : '';
    sourceOrder.hidden = !multipleFiles;
    sourceOrder.textContent = multipleFiles
      ? `Merge order: ${fileNames.map((name, index) => `${index + 1}. ${name}`).join(' → ')}`
      : '';
    updateEstimate(catalog.rowCount);
    fields.hidden = false;
    difyCopy.disabled = catalog.csv.length > DIFY_CATALOG_MAX_LENGTH;
    status.textContent = `${rows} ${rowLabel}${scope}. The table estimates the charge if all rows are kept.`;
    if (difyCopy.disabled) status.textContent += ' This CSV exceeds the Dify sample limit of 20,000 characters. Choose matching columns and use the workbook JSON to process the whole catalog in Apify.';
    keys.querySelector('input').focus();
  }

  form.elements.csvFile.addEventListener('change', clearPreview);
  form.elements.csvText.addEventListener('input', clearPreview);
  form.elements.csvSeparator.addEventListener('change', clearPreview);
  estimateCap.addEventListener('input', updateRunCap);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    clearPreview();
    const current = revision;
    try {
      const pasted = form.elements.csvText.value;
      const files = Array.from(form.elements.csvFile.files);
      const usePasted = Boolean(pasted.trim());
      if (!usePasted && files.reduce((total, file) => total + file.size, 0) > MAX_INPUT_BYTES) {
        throw new Error('Selected CSV files exceed 9 MiB. Use an Apify Dataset or public CSV URLs.');
      }
      const sources = usePasted ? [pasted] : await Promise.all(files.map(file => file.text()));
      if (current !== revision) return;
      const fileNames = usePasted ? [] : files.map(file => file.name);
      showCatalog(combineCatalogCsv(sources, separators[form.elements.csvSeparator.value]), fileNames);
    } catch (error) {
      if (current === revision) status.textContent = error.message;
    }
  });

  /**
   * Build the JSON and update the expected row count for the chosen columns.
   * @param {string[]} selection Checked catalog headers.
   * @returns {void}
   */
  function showMatchingPreview(selection) {
    json.value = '';
    actions.hidden = true;
    difyKeysPanel.hidden = true;
    difyKeys.value = '';
    difyKeysStatus.textContent = '';
    difyMatchNote.textContent = '';
    showDuplicateGroups();
    updateRunCap();
    if (!catalog) return;
    updateEstimate(catalog.rowCount);
    if (!selection.length) {
      status.textContent = 'Choose the columns that should match together.';
      return;
    }
    try {
      json.value = catalogWorkbookJson(catalog, selection, priority.value);
      const { outputRows, partialKeyRows, blankKeyRows, scientificKeyRows, duplicateGroups, duplicateGroupCount } =
        previewCatalogMatches(catalog, selection, true, true);
      showDuplicateGroups(selection, duplicateGroups, duplicateGroupCount);
      matchedRows = outputRows;
      updateEstimate(outputRows);
      actions.hidden = false;
      updateRunCap();
      const notes = [`The preview keeps ${outputRows.toLocaleString('en-US')} of ${catalog.rowCount.toLocaleString('en-US')} rows.`];
      const difySelection = selection.join(',');
      if (difyCopy.disabled) {
        difyMatchNote.textContent = 'Keep the catalog together. Use the workbook JSON to run it in Apify with the selected columns.';
      } else if (selection.some(key => /[,\r\n]/.test(key)) || difySelection.length > DIFY_MATCH_COLUMNS_MAX_LENGTH) {
        difyMatchNote.textContent = 'Dify cannot accept this set of column names in Matching columns. Use the workbook JSON to keep these exact columns.';
      } else {
        try {
          const difyRows = previewDifyCatalogMatches(catalog, selection);
          difyKeys.value = difySelection;
          difyKeysPanel.hidden = false;
          if (difyRows < outputRows) {
            const rowLabel = difyRows === 1 ? 'row' : 'rows';
            difyMatchNote.textContent = `With case and URL normalization, Dify would keep ${difyRows.toLocaleString('en-US')} ${rowLabel}. The exact-match workbook preview keeps ${outputRows.toLocaleString('en-US')}.`;
          }
        } catch (error) {
          difyMatchNote.textContent = 'For Dify, ' + error.message.replace(/^Catalog/, 'catalog') + ' Use the workbook JSON to keep exact keys.';
        }
      }
      if (partialKeyRows) notes.push(`Rows with a partly blank key can still merge (${partialKeyRows.toLocaleString('en-US')}).`);
      if (blankKeyRows) notes.push(`Rows with an entirely blank key stay separate (${blankKeyRows.toLocaleString('en-US')}).`);
      if (scientificKeyRows) notes.push(`Check the original identifiers before running. A matching key looks like scientific notation in ${scientificKeyRows.toLocaleString('en-US')} ${scientificKeyRows === 1 ? 'row' : 'rows'}. If a spreadsheet rounded the IDs, export the matching columns as text from the original data.`);
      status.textContent = notes.join(' ');
    } catch (error) {
      status.textContent = error.message;
    }
  }

  /** Update the run input after a change in matching columns or merge priority. @returns {void} */
  function updateMatchingPreview() {
    showMatchingPreview(Array.from(keys.querySelectorAll('input:checked'), checkbox => checkbox.value));
  }

  keys.addEventListener('change', updateMatchingPreview);
  priority.addEventListener('change', updateMatchingPreview);
  quoteTier.addEventListener('change', updateRunCap);
  useQuote.addEventListener('click', () => {
    if (useQuote.disabled) return;
    estimateCap.value = useQuote.value;
    estimateCap.dispatchEvent(new Event('input', { bubbles: true }));
  });

  sample.addEventListener('click', () => {
    clearPreview();
    const selected = ['Supplier', 'sku'];
    try {
      showCatalog(combineCatalogCsv(sampleSupplierFiles, 'auto'), ['Sample supplier file 1', 'Sample supplier file 2'], selected);
      showMatchingPreview(selected);
      if (!actions.hidden) status.textContent = `Sample from two suppliers. ${status.textContent}`;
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

  /**
   * Copy the prepared launch configuration, with a selection fallback for clipboard denial.
   * @param {HTMLButtonElement} button Button beside the prepared value.
   * @param {HTMLInputElement|HTMLTextAreaElement} field Control holding the current configuration.
   * @param {HTMLElement} feedback Live status for this button.
   * @param {string} label Name of the configuration to copy.
   * @returns {void}
   */
  function bindLaunchCopy(button, field, feedback, label) {
    button.addEventListener('click', async () => {
      const prepared = field.value;
      if (!prepared) return;
      try {
        await navigator.clipboard.writeText(prepared);
        if (field.value === prepared) feedback.textContent = `${label} copied.`;
      } catch {
        if (field.value !== prepared) return;
        field.focus();
        field.select();
        feedback.textContent = `${label} selected. Use your device’s Copy command.`;
      }
    });
  }

  bindLaunchCopy(makeCopy, makeUrl, makeStatus, 'Make URL');
  bindLaunchCopy(mcpCopy, mcpJson, mcpStatus, 'Apify MCP arguments');
  bindLaunchCopy(difyKeysCopy, difyKeys, difyKeysStatus, 'Dify matching columns');

  difyCopy.addEventListener('click', async () => {
    if (!catalog || difyCopy.disabled) return;
    const current = revision;
    const csv = catalog.csv;
    try {
      await navigator.clipboard.writeText(csv);
      if (current === revision) status.textContent = 'Copied. Paste into Catalog CSV in Dify.';
    } catch {
      if (current !== revision) return;
      difyCsv.value = csv;
      difyFallback.hidden = false;
      difyCsv.focus();
      difyCsv.select();
      status.textContent = 'Copy the selected CSV and paste it into Catalog CSV in Dify.';
    }
  });

  form.hidden = false;
}
