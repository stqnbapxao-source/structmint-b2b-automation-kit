/**
 * Read comma-delimited CSV rows using the quote and newline rules of the kit's spreadsheet parser.
 * @param {string} source CSV text, optionally beginning with a UTF-8 BOM.
 * @returns {string[][]} Parsed CSV rows in their original order.
 * @throws {Error} If a quoted field is malformed or incomplete.
 */
export function readCsvRows(source) {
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
      throw new Error('The CSV contains an unexpected quote. Check the quoted fields or use the original CSV export.');
    }
    if (character === '"') quoted = true;
    else field += character;
  }
  if (quoted) throw new Error('The CSV ends inside a quoted field. Check that you copied or exported the whole file.');
  if (field || row.length) rows.push([...row, field]);
  return rows;
}
