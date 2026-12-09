const fixtureUrl = /^https:\/\/raw\.githubusercontent\.com\/stqnbapxao-source\/structmint-b2b-automation-kit\/(?:main|[a-f0-9]{40})\/samples\/rotated-table-reordered-text\.pdf$/;
const expectedHeaders = ['Code', 'Service', 'Rate USD'];
const expectedRows = [
  ['001', 'North Dock', '12.50'],
  ['007', 'East Gate', '19.75'],
  ['019', 'South Yard', '31.25'],
];
const pageNumbers = [1, 2, 3];

/**
 * Compare the ordered cell strings and header for each page of the public rotation fixture.
 * @param {unknown} dataset The full Apify Dataset JSON export for the fixture.
 * @returns {{pages: {page: number, matchingCells: number, layoutMatches: boolean}[], unexpectedTables: number}} Per-page results and extra tables.
 * @throws {Error} If the export does not contain exactly one copy of the public fixture.
 */
export function checkPdfRotation(dataset) {
  if (!Array.isArray(dataset)) throw new Error('Choose the full Dataset JSON export from PDF Table Watch.');
  const matchingItems = dataset.filter(item => typeof item?.sourceUrl === 'string' && fixtureUrl.test(item.sourceUrl));
  if (matchingItems.length !== 1 || !Array.isArray(matchingItems[0].tables)) {
    throw new Error('Choose a Dataset with one result for the three-page rotated PDF sample.');
  }
  const { tables } = matchingItems[0];
  const unexpectedTables = tables.filter(table => !pageNumbers.includes(table?.pageNumber)).length;
  const pages = pageNumbers.map(page => {
    const pageTables = tables.filter(table => table?.pageNumber === page);
    if (pageTables.length !== 1) return { page, matchingCells: 0, layoutMatches: false };
    const { headers, rows } = pageTables[0];
    const cells = Array.isArray(rows) ? rows : [];
    let matchingCells = 0;
    expectedRows.forEach((expected, row) => {
      if (!Array.isArray(cells[row])) return;
      expected.forEach((value, column) => { if (cells[row][column] === value) matchingCells++; });
    });
    const layoutMatches = Array.isArray(headers) && headers.length === expectedHeaders.length &&
      expectedHeaders.every((name, index) => headers[index] === name) && cells.length === expectedRows.length &&
      cells.every(row => Array.isArray(row) && row.length === expectedHeaders.length);
    return { page, matchingCells, layoutMatches };
  });
  return { pages, unexpectedTables };
}

/**
 * Read a Dataset export locally and report the ordered-cell check in the page.
 * @param {HTMLFormElement} form Form with the local Dataset file and output element.
 * @returns {void}
 */
export function mountPdfRotationCheck(form) {
  const input = form.elements.datasetFile;
  const status = form.querySelector('#pdf-rotation-status');
  let revision = 0;
  input.addEventListener('change', () => {
    revision++;
    status.textContent = '';
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const current = ++revision;
    status.textContent = '';
    try {
      const file = input.files[0];
      if (!file || file.size > 5 * 1024 * 1024) throw new Error('Choose a Dataset JSON file up to 5 MiB.');
      const raw = await file.text();
      if (current !== revision) return;
      const { pages, unexpectedTables } = checkPdfRotation(JSON.parse(raw));
      const lines = pages.map(({ page, matchingCells, layoutMatches }) =>
        `Page ${page}: ${matchingCells}/9 cells match in order. ${layoutMatches ? 'Headers and dimensions match.' : 'Table count, headers or dimensions differ.'}`);
      if (unexpectedTables) lines.push(`Tables outside the three sample pages: ${unexpectedTables}.`);
      status.textContent = lines.join('\n');
    } catch (error) {
      if (current !== revision) return;
      status.textContent = error instanceof SyntaxError ? 'Choose a valid Dataset JSON export.' : error.message;
    }
  });
  form.hidden = false;
}
