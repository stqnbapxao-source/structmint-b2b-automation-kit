/**
 * Use the sheet's explicit Excel separator when it declares one on the first line.
 * @param {string} csv Sheet text with an optional BOM and separator declaration.
 * @param {string} delimiter Default separator when the sheet has no declaration.
 * @returns {{source: string, separator: string}} Sheet without the declaration and its separator.
 */
export function readSpreadsheetCsvSource(csv, delimiter) {
  const declaration = /^(?:\uFEFF)?sep=([,;\t])(?:\r\n|\n|\r)/i.exec(csv);
  return {
    source: declaration ? csv.slice(declaration[0].length) : csv,
    separator: declaration?.[1] ?? delimiter,
  };
}

/**
 * Serialize rows as comma-separated text, preserving quotes and line breaks.
 * @param {string[][]} rows Header and data rows.
 * @returns {string} CSV with CRLF row separators.
 */
export function serializeCommaRows(rows) {
  return rows.map(row => row.map(cell => (
    /[,"\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell
  )).join(',')).join('\r\n');
}

/**
 * Read delimited spreadsheet rows using CSV quote and newline rules.
 * @param {string} source CSV text, optionally beginning with a UTF-8 BOM.
 * @param {string} delimiter Column separator, comma by default.
 * @returns {string[][]} Parsed CSV rows in their original order.
 * @throws {Error} If a quoted field is malformed or incomplete.
 */
export function readCsvRows(source, delimiter = ',') {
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
    if (character === delimiter || character === '\r' || character === '\n') {
      row.push(field);
      field = '';
      closedQuote = false;
      if (character !== delimiter) {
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
