"use strict";

/**
 * Parse UTF-8 CSV with an exact schema, quoted commas and doubled quotes.
 * @throws {Error} On unsupported values, malformed records or excess size.
 */
class InventoryCSV {
  static columns = Object.freeze(["source", "sku", "warehouse", "bin", "stock"]);
  static maxBytes = 2 * 1024 * 1024;
  static maxRows = 10000;
  static sample = [
    "source,sku,warehouse,bin,stock",
    "erp,00412,North,A1,4",
    "feed,00412,North,A1,3",
    "erp,00412,South,A1,4",
    "feed,00412,South,A1,7",
    "erp,412,North,B2,4",
    "feed,412,North,B1,4",
    "erp,031,South,C5,0",
    "feed,031,South,C5,9",
    "erp,999,West,R4,3",
    "feed,999,West,R4,2"
  ].join("\n");

  /**
   * Validate all records before returning any output. Leading zeros are data.
   * @param {string} text Decoded CSV, with an optional UTF-8 BOM.
   * @returns {Array<Record<string,string>>} Accepted input records in source order.
   * @throws {Error} When the header, data types or CSV syntax is invalid.
   */
  static parse(text) {
    if (typeof text !== "string" || text.length > this.maxBytes ||
        new TextEncoder().encode(text).length > this.maxBytes) {
      throw new Error("Choose a UTF-8 CSV file up to 2 MiB.");
    }
    const lines = text.replace(/^\uFEFF/, "").split(/\r\n?|\n/);
    if (lines.length > this.maxRows + 2) throw new Error("Use at most 10,000 rows.");
    const header = this.readLine(lines[0], 1);
    if (header.join(",") !== this.columns.join(",") || header.length !== this.columns.length) {
      throw new Error("Use the header " + this.columns.join(","));
    }
    const records = [];
    for (let index = 1; index < lines.length; index++) {
      if (!lines[index]) continue;
      const number = index + 1;
      const row = this.readLine(lines[index], number);
      if (row.length !== 5) throw new Error("Line " + number + " must have five columns.");
      const [source, sku, warehouse, bin, stock] = row;
      if (!["erp", "feed"].includes(source) || !sku || !warehouse) {
        throw new Error("Line " + number + " needs source erp or feed, an SKU and a warehouse.");
      }
      if (stock && !/^\d{1,30}$/.test(stock)) {
        throw new Error("Line " + number + " needs a non-negative whole stock count or a blank.");
      }
      if (records.length >= this.maxRows) throw new Error("Use at most 10,000 rows.");
      records.push({source, sku, warehouse, bin, stock});
    }
    if (!records.length) throw new Error("Add inventory records below the header.");
    return records;
  }

  /**
   * Read a single CSV record. Multiline fields and whitespace-padded identifiers are rejected.
   * @param {string} line Record with no line terminator.
   * @param {number} number One-based physical line number.
   * @returns {string[]} Decoded field values.
   * @throws {Error} On invalid quoting, control codes, dangerous cells or oversized fields.
   */
  static readLine(line, number) {
    const fields = [];
    let field = "", quoted = false, closed = false;
    const invalid = new Error("Check quoting on line " + number + ". Each record must fit on one line.");
    for (let i = 0; i <= line.length; i++) {
      const c = line[i];
      if (quoted) {
        if (c === undefined) throw invalid;
        if (c !== '"') field += c;
        else if (line[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
        continue;
      }
      if (c === "," || c === undefined) {
        this.checkCell(field, number);
        if (fields.length >= 5) throw new Error("Too many columns on line " + number + ".");
        fields.push(field);
        field = "";
        closed = false;
        continue;
      }
      if (closed || (c === '"' && field)) throw invalid;
      if (c === '"') quoted = true;
      else field += c;
    }
    return fields;
  }

  /**
   * Refuse spreadsheet expressions, hidden controls and ambiguous leading or trailing spaces.
   * @param {string} value Field value before encoding.
   * @param {number} number One-based row number.
   * @returns {void} Returns normally for safe cells only.
   * @throws {Error} For risky spreadsheet prefixes or malformed cells.
   */
  static checkCell(value, number) {
    if (typeof value !== "string" || value.length > 512 || value.trim() !== value ||
        /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value) ||
        /^[=+@\-]/u.test(value.normalize("NFKC").trimStart())) {
      throw new Error("Unsafe cell on line " + number +
        ". Remove formula prefixes, outer spaces or control characters. Limit cells to 512 characters.");
    }
  }

  /**
   * Quote every field and enforce safety again at export.
   * @param {ReturnType<typeof InventoryCheck.run>} report Current reconciliation.
   * @returns {string} UTF-8-ready CSV with CRLF line endings and a BOM.
   * @throws {Error} For an incomplete, held, or unsafe report.
   */
  static encode(report) {
    if (!report?.rows?.length || report.holds.length || report.rows.length !== report.keys) {
      throw new Error("Resolve all holds before export.");
    }
    const lines = [this.columns.join(",")];
    for (const row of report.rows) {
      const fields = [];
      for (const key of this.columns) {
        this.checkCell(row[key], lines.length + 1);
        fields.push('"' + row[key].replaceAll('"', '""') + '"');
      }
      lines.push(fields.join(","));
    }
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }
}

/** Reconcile one balance per exact SKU and warehouse. No file or network access. */
class InventoryCheck {
  /**
   * Group by a collision-safe pair. Never coerce SKU to a number.
   * @param {Array<Record<string,string>>} records Inventory rows.
   * @param {"warehouse"|"bin"} second Alternate field of the composite key.
   * @returns {Map<string,Array<Record<string,string>>>} Groups of matching rows.
   * @throws {TypeError} When rows are not iterable.
   */
  static groupBy(records, second) {
    const groups = new Map();
    for (const row of records) {
      const key = JSON.stringify([row.sku, row[second]]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    return groups;
  }

  /**
   * Select nonblank ERP before feed. Conflicts within either source require review.
   * @param {Array<Record<string,string>>} rows One group.
   * @param {"stock"|"bin"} field Field name to resolve.
   * @returns {{value:string,origin:string,conflict:string}} Chosen value, source or issue.
   * @throws {TypeError} For non-iterable input.
   */
  static choose(rows, field) {
    const sources = {erp: new Set(), feed: new Set()};
    for (const row of rows) if (row[field] !== "") sources[row.source].add(row[field]);
    for (const source of ["erp", "feed"]) {
      if (sources[source].size > 1) {
        return {value:"", origin:"", conflict:"Conflicting " + field + " in " + source.toUpperCase()};
      }
    }
    const origin = sources.erp.size ? "erp" : sources.feed.size ? "feed" : "";
    return {value: origin ? sources[origin].values().next().value : "", origin, conflict:""};
  }

  /**
   * Show the risk of substituting a bin for a warehouse, never export by this key.
   * @param {Array<Record<string,string>>} records Validated inputs.
   * @returns {{keys:number,total:string|null,missingBins:boolean,collisions:number,firstCollision:object|null}} Count and optional total.
   * @throws {TypeError} On invalid input records.
   */
  static compareBins(records) {
    const groups = this.groupBy(records, "bin");
    let total = 0n, collisions = 0, missingBins = false, uncertain = false, firstCollision = null;
    for (const rows of groups.values()) {
      const warehouses = new Set();
      for (const row of rows) warehouses.add(row.warehouse);
      if (warehouses.size > 1 && rows[0].bin) {
        collisions++;
        firstCollision ??= {sku:rows[0].sku, bin:rows[0].bin};
      }
      if (!rows[0].bin) missingBins = true;
      // For the diagnostic only, the winning source must agree on stock.
      // Other field ties remain unresolved. No record is constructed by this key.
      const preferred = [];
      for (const row of rows) if (row.source === "erp" && row.stock) preferred.push(row);
      const stock = this.choose(preferred.length ? preferred : rows, "stock");
      if (stock.conflict || stock.value === "") uncertain = true;
      else total += BigInt(stock.value);
    }
    return {keys: groups.size, total: uncertain || missingBins ? null : String(total), missingBins, collisions, firstCollision};
  }

  /**
   * Reconcile inventory without silently resolving same-source conflicts.
   * @param {string} csv Complete inventory file.
   * @returns {object} Records, issue list, exact counts, alternative-key observations and total.
   * @throws {Error} When input validation fails.
   */
  static run(csv) {
    const records = InventoryCSV.parse(csv);
    const groups = this.groupBy(records, "warehouse");
    const rows = [], holds = [];
    let total = 0n, shifts = 0, firstShift = null;
    for (const group of groups.values()) {
      const {sku, warehouse} = group[0];
      const stock = this.choose(group, "stock");
      const bin = this.choose(group, "bin");
      const bins = new Set();
      for (const row of group) if (row.bin) bins.add(row.bin);
      if (bins.size > 1) {
        shifts++;
        firstShift ??= {sku, warehouse};
      }
      const issues = [bin.conflict, stock.conflict].filter(Boolean);
      if (!stock.value && !stock.conflict) issues.push("Missing stock");
      if (issues.length) {
        holds.push({sku, warehouse, reason: issues.join(" · ")});
        continue;
      }
      const source = bin.origin && bin.origin !== stock.origin ? "mixed" : stock.origin;
      rows.push({sku, warehouse, source, bin:bin.value, stock:stock.value,
        stockOrigin:stock.origin, binOrigin:bin.origin});
      total += BigInt(stock.value);
    }
    const alternate = this.compareBins(records);
    const sameTotals = !holds.length && !alternate.missingBins && alternate.keys === groups.size &&
      alternate.total === String(total);
    return {input:records.length, keys:groups.size, rows, holds, shifts, firstShift, alternate,
      hiddenMismatch:sameTotals && (shifts > 0 || alternate.collisions > 0),
      total:holds.length ? null : String(total)};
  }
}

/** Tie an export to the exact CSV that passed the local check. */
class CheckedInventory {
  #csv;
  #ready;

  /**
   * Validate and reconcile a single snapshot.
   * @param {string} csv Current editor contents.
   * @throws {Error} If the CSV cannot be parsed.
   */
  constructor(csv) {
    this.#csv = csv;
    this.report = InventoryCheck.run(csv);
    this.#ready = this.report.holds.length === 0;
  }

  /**
   * Allow export only when all balances are resolved and no edits intervened.
   * @param {string} current Current editor contents.
   * @returns {boolean} Whether this snapshot is eligible for export.
   * @throws {TypeError} For a receiver other than a CheckedInventory instance.
   */
  ready(current) {
    return this.#ready && current === this.#csv;
  }

  /**
   * Prepare an offline input for StructMint's dataset-lead-dedupe-normalizer.
   * The Actor needs all original rows to apply its own per-field precedence.
   * @param {string} current Current editor contents.
   * @param {string} priority User's explicit choice of authoritative source.
   * @returns {string} JSON for review. No connection to Apify is made.
   * @throws {Error} For unresolved balances, stale input or missing confirmation.
   */
  workbookJson(current, priority) {
    if (!this.ready(current)) throw new Error("Check the current CSV and resolve every hold first.");
    if (priority !== "erp") throw new Error("Confirm ERP priority for this inventory.");
    return JSON.stringify({
      mode: "generic",
      dedupeKeys: ["sku", "warehouse"],
      caseSensitive: true,
      normalizeUrls: false,
      priorityField: "source",
      priorityOrder: ["erp", "feed"],
      survivorship: "most-complete",
      exportFormat: "xlsx",
      records: [],
      csvText: this.#csv
    }, null, 2);
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {InventoryCSV, InventoryCheck, CheckedInventory};
}
