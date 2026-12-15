"use strict";

/**
 * Local UI controller. All customer text is rendered through textContent.
 * @throws {Error} If mandatory browser APIs or controls are absent.
 */
class CatalogView {
  #version = 0;
  #checked = null;

  /**
   * Wire static DOM controls and show the initial synthetic data.
   * @throws {TypeError} If the page does not contain the required controls.
   */
  constructor() {
    this.editor = document.getElementById("editor");
    this.file = document.getElementById("file");
    this.download = document.getElementById("download");
    this.erp = document.getElementById("erp");
    this.workbook = document.getElementById("workbook");
    this.copy = document.getElementById("copy");
    this.feedback = document.getElementById("feedback");
    this.erp.addEventListener("change", this.prepare.bind(this));
    this.copy.addEventListener("click", this.copyJson.bind(this));
    this.editor.addEventListener("input", this.invalidate.bind(this));
    this.file.addEventListener("change", this.openFile.bind(this));
    this.download.addEventListener("click", this.save.bind(this));
    document.getElementById("example").addEventListener("click", this.demo.bind(this));
    document.getElementById("pick").addEventListener("click", this.file.click.bind(this.file));
    document.getElementById("run").addEventListener("click", this.check.bind(this));
    this.demo();
  }

  /**
   * Update the live status badge.
   * @param {string} text Short status label.
   * @param {string} kind Visual state.
   * @returns {void} No return value.
   * @throws {TypeError} If the status element is missing.
   */
  status(text, kind = "") {
    const badge = document.getElementById("status");
    badge.textContent = text;
    badge.dataset.kind = kind;
  }

  /**
   * Invalidate pending file reads and stale downloads after an edit.
   * @returns {void} No return value.
   * @throws {TypeError} If a required control is missing.
   */
  invalidate() {
    this.#version++;
    this.#checked = null;
    this.download.disabled = true;
    this.resetProposal(false);
    document.getElementById("result").hidden = true;
    document.getElementById("message").hidden = true;
    document.getElementById("rows").replaceChildren();
    document.getElementById("issues").replaceChildren();
    this.status("Run check");
  }

  /**
   * Remove previous JSON and require a new decision for each checked snapshot.
   * @param {boolean} ready Whether a new choice can be made.
   * @returns {void} Clears the proposal controls.
   * @throws {TypeError} If the controls are missing.
   */
  resetProposal(ready) {
    this.erp.disabled = !ready;
    this.erp.checked = false;
    this.workbook.value = "";
    this.copy.disabled = true;
    document.getElementById("prepared").hidden = true;
    this.feedback.textContent = ready ? "Confirm ERP priority to preview the JSON." :
      "Check inventory and resolve all holds first.";
  }

  /**
   * Generate JSON on explicit confirmation. Render user data as plain text.
   * @returns {void} Shows the preview or a validation message.
   * @throws {TypeError} If the controls are missing.
   */
  prepare() {
    if (!this.#checked?.ready(this.editor.value)) return this.invalidate();
    if (!this.erp.checked) return this.resetProposal(true);
    try {
      this.workbook.value = this.#checked.workbookJson(this.editor.value, this.erp.value);
      this.copy.disabled = false;
      document.getElementById("prepared").hidden = false;
      this.feedback.textContent = "Review the input before copying. Nothing has been sent.";
    } catch (error) {
      this.resetProposal(false);
      this.feedback.textContent = error.message;
    }
  }

  /**
   * Copy only an approved, matching snapshot. Fall back to manual selection.
   * @returns {Promise<void>} Resolves after the local clipboard operation.
   * @throws {TypeError} If mandatory controls are missing.
   */
  async copyJson() {
    if (this.copy.disabled || !this.erp.checked || this.erp.value !== "erp" ||
        !this.#checked?.ready(this.editor.value)) {
      return this.invalidate();
    }
    const version = this.#version;
    const json = this.workbook.value;
    if (!json || json !== this.#checked.workbookJson(this.editor.value, this.erp.value)) {
      return this.invalidate();
    }
    try {
      await navigator.clipboard.writeText(json);
      if (version === this.#version && this.erp.checked) {
        this.feedback.textContent = "JSON copied to your clipboard. No Actor run started.";
      }
    } catch {
      if (version !== this.#version || !this.erp.checked) return;
      this.workbook.focus();
      this.workbook.select();
      this.feedback.textContent = "Clipboard unavailable. Use your device’s Copy command on the selection.";
    }
  }

  /**
   * Render an accessible error without interpreting input as HTML.
   * @param {string} message Diagnostic to display.
   * @returns {void} No return value.
   * @throws {TypeError} If a required control is missing.
   */
  error(message) {
    this.invalidate();
    const box = document.getElementById("message");
    box.textContent = message;
    box.hidden = false;
    this.status("Needs review", "error");
  }

  /**
   * Load the synthetic example without a network request.
   * @returns {void} No return value.
   * @throws {TypeError} If the editor does not exist.
   */
  demo() {
    this.editor.value = InventoryCSV.sample;
    this.check();
  }

  /**
   * Read one local file. A later edit always wins over a slower file read.
   * @returns {Promise<void>} Resolves after display or cancellation.
   * @throws {TypeError} If the file input does not exist.
   */
  async openFile() {
    const file = this.file.files[0];
    if (!file) return;
    this.file.value = "";
    this.invalidate();
    this.editor.value = "";
    const version = this.#version;
    this.status("Reading file");
    if (file.size > InventoryCSV.maxBytes) {
      this.error("The file is too large. Use a CSV up to 2 MiB.");
      return;
    }
    try {
      const data = await file.arrayBuffer();
      if (version !== this.#version) return;
      this.editor.value = new TextDecoder("utf-8", {fatal:true}).decode(data);
      this.check();
    } catch {
      if (version === this.#version) this.error("Could not open this file. Choose a UTF-8 CSV.");
    }
  }

  /**
   * Explain the alternative key without inventing a balance on a contested row.
   * @param {object} report Validated report.
   * @returns {void} No return value.
   * @throws {TypeError} If a required diagnostic element is absent.
   */
  diagnosis(report) {
    const {alternate, shifts, holds} = report;
    let kind = "", title = "No bin collisions detected";
    let body = "The result keeps one balance per SKU and warehouse. Confirm this rule fits your inventory.";
    if (holds.length) {
      kind = "error";
      title = "Export on hold";
      body = "Correct the conflicts or missing stock below. The table includes only resolved balances.";
    } else if (alternate.collisions || shifts || alternate.missingBins) {
      kind = "warn";
      title = report.hiddenMismatch ? "Same totals, different balances" : "Bin is not a reliable key";
      body = report.hiddenMismatch
        ? "Grouping by SKU + bin also gives " + alternate.keys + " balances and " + alternate.total + " units. "
        : "";
      const collision = alternate.firstCollision;
      if (collision) {
        body += "SKU " + collision.sku + " uses bin " + collision.bin + " across warehouses. ";
      }
      if (report.firstShift) {
        body += "SKU " + report.firstShift.sku + " has different bins in " +
          report.firstShift.warehouse + " and could be counted twice. ";
      }
      if (alternate.missingBins) body += "Some bin values are missing.";
    }
    const heading = document.getElementById("headline");
    heading.parentElement.className = ("notice " + kind).trim();
    heading.textContent = title;
    document.getElementById("diagnostic").textContent = body;
    const issues = document.getElementById("issues");
    issues.hidden = !holds.length;
    for (const hold of holds.slice(0, 50)) {
      const line = document.createElement("li");
      line.textContent = hold.sku + " • " + hold.warehouse + " — " + hold.reason;
      issues.append(line);
    }
    if (holds.length > 50) issues.append("Showing the first 50 holds.");
  }

  /**
   * Limit preview size while retaining all exportable records.
   * @param {Array<object>} rows Reconciled records.
   * @returns {void} No return value.
   * @throws {TypeError} If a rendering target is absent.
   */
  table(rows) {
    const body = document.getElementById("rows");
    for (const row of rows.slice(0,100)) {
      const tr = document.createElement("tr");
      const label = row.source === "mixed" ? "Mixed" : row.source.toUpperCase();
      for (const value of [row.sku, row.warehouse, row.bin || "—", row.stock, label]) {
        const cell = document.createElement("td");
        cell.textContent = value;
        tr.append(cell);
      }
      if (row.source === "mixed") tr.lastChild.textContent =
        "Stock " + row.stockOrigin.toUpperCase() + " · Bin " + row.binOrigin.toUpperCase();
      body.append(tr);
    }
    document.getElementById("caption").textContent =
      "Showing " + Math.min(rows.length, 100) + " of " + rows.length + " resolved balances.";
  }

  /**
   * Validate current text, display reconciled records and set export eligibility.
   * @returns {void} No return value.
   * @throws {TypeError} When a required control is missing.
   */
  check() {
    this.invalidate();
    try {
      this.#checked = new CheckedInventory(this.editor.value);
      const report = this.#checked.report;
      document.getElementById("raw").textContent = report.input;
      document.getElementById("keys").textContent = report.keys;
      document.getElementById("units").textContent = report.total ?? "—";
      this.diagnosis(report);
      this.table(report.rows);
      document.getElementById("result").hidden = false;
      if (report.holds.length) this.status(report.holds.length + " on hold", "error");
      else {
        this.download.disabled = false;
        this.resetProposal(true);
        this.status("Ready to export", "good");
      }
    } catch (error) {
      this.error(error.message || "Cannot validate this inventory.");
    }
  }

  /**
   * Save an in-memory Blob and revoke the private download URL.
   * @returns {void} No return value. Browser errors are displayed in the interface.
   * @throws {TypeError} If the page is missing mandatory elements.
   */
  save() {
    if (!this.#checked?.ready(this.editor.value) || this.download.disabled) return this.invalidate();
    let url;
    try {
      const csv = InventoryCSV.encode(this.#checked.report);
      url = URL.createObjectURL(new Blob([csv], {type:"text/csv;charset=utf-8"}));
      const element = document.createElement("a");
      element.href = url;
      element.download = "structmint-balances.csv";
      element.click();
    } catch {
      this.error("The export could not be created. Check your inventory and try again.");
    } finally {
      if (url) window.setTimeout(URL.revokeObjectURL.bind(URL, url), 10000);
    }
  }
}

new CatalogView();
