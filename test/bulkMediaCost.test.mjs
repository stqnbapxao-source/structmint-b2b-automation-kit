import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { formatActorCharge } from '../docs/actor-charge-format.mjs';
import { bulkMediaPrices, projectBulkMediaSample } from '../docs/bulk-media-prices.mjs';

const page = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
const script = page.match(/<script id="bulk-media-cost-script" type="module">\s*import \{ formatActorCharge \} from '\.\/actor-charge-format\.mjs';\s*import \{ bulkMediaPrices, projectBulkMediaSample \} from '\.\/bulk-media-prices\.mjs\?v=2';([\s\S]*?)<\/script>/)?.[1];
assert.ok(script, 'The published estimator script is present');

/**
 * Runs the published script against a small representation of the estimator form and table.
 * @param {object} options Overrides for the default example.
 * @returns {object} Rendered values and a helper for reading locally selected sample JSON.
 * @throws {Error} If a required element referenced by the published script is absent.
 */
function renderEstimate({ tier = 'free', memoryGb = 1, downloaded = 100, optimized = 100, storedMiB = 20, uploadedMiB = 0, inputsValid = true } = {}) {
  const selectors = new Map();
  const rows = ['start', 'download', 'optimize', 'store', 'upload'].map(event => ({
    dataset: { event },
    cells: [null, {}, {}, {}],
  }));
  /**
   * Creates a numeric form control with browser-like value access.
   * @param {number} initial Initial numeric value.
   * @returns {{value: string, valueAsNumber: number}} Numeric input test double.
   */
  function numberInput(initial) {
    return { value: String(initial), get valueAsNumber() { return this.value === '' ? NaN : Number(this.value); } };
  }
  const form = {
    hidden: true,
    elements: {
      tier: { value: tier },
      memoryGb: { value: String(memoryGb) },
      downloaded: numberInput(downloaded),
      optimized: numberInput(optimized),
      storedMiB: numberInput(storedMiB),
      uploadedMiB: numberInput(uploadedMiB),
    },
    checkValidity: () => inputsValid,
    addEventListener(event, listener) {
      if (event === 'input') this.onInput = listener;
    },
  };
  const total = {};
  const runCap = {};
  const error = {};
  const sample = { hidden: true };
  const fileInput = { files: [] };
  const sampleStatus = {};
  let onSampleClick;
  let onBenchmarkClick;
  selectors.set('#bulk-media-cost-form', form);
  selectors.set('#bulk-media-cost-total', total);
  selectors.set('#bulk-media-run-cap', runCap);
  selectors.set('#bulk-media-cost-error', error);
  selectors.set('#bulk-media-sample', sample);
  selectors.set('#bulk-media-sample-output', fileInput);
  selectors.set('#bulk-media-use-sample', { addEventListener: (event, click) => { onSampleClick = click; } });
  selectors.set('#bulk-media-use-benchmark', { addEventListener: (event, click) => { onBenchmarkClick = click; } });
  selectors.set('#bulk-media-sample-status', sampleStatus);

  runInNewContext(script, {
    Error,
    formatActorCharge,
    bulkMediaPrices,
    projectBulkMediaSample,
    document: {
      querySelector: selector => selectors.get(selector),
      querySelectorAll: selector => {
        assert.equal(selector, '#bulk-media-cost [data-event]');
        return rows;
      },
    },
  });
  assert.equal(form.hidden, false);
  assert.equal(sample.hidden, false);
  const snapshot = () => ({
    total: total.textContent,
    runCap: runCap.textContent,
    message: error.hidden ? undefined : error.textContent,
    rows: Object.fromEntries(rows.map(row => [row.dataset.event, row.cells.slice(1).map(cell => cell.textContent)])),
  });
  return {
    ...snapshot(),
    /** Loads the published benchmark and returns the displayed estimate. */
    applyBenchmark() {
      onBenchmarkClick();
      return { ...snapshot(), sampleMessage: sampleStatus.textContent };
    },
    /**
     * Applies a local sample and returns the updated measurements and status.
     * @param {object} output Parsed sample data to serialize as a local file.
     * @returns {Promise<object>} Updated estimate and sample status.
     */
    async applySample(output) {
      fileInput.files = [{ text: async () => JSON.stringify(output) }];
      await onSampleClick();
      return { ...snapshot(), sampleMessage: sampleStatus.textContent };
    },
    /**
     * Changes a calculator field and invokes the form's input listener.
     * @param {string} field Name of the input.
     * @param {string|number} value Pending value from the field.
     * @returns {object} Current displayed estimate.
     */
    changeField(field, value) {
      const target = form.elements[field];
      target.value = String(value);
      form.onInput({ target });
      return { ...snapshot(), sampleMessage: sampleStatus.textContent };
    },
  };
}

test('applies the published rates to the reference batch at each tier', () => {
  for (const [tier, total] of [['free', '$0.33505'], ['bronze', '$0.32485'], ['silver', '$0.29465'], ['gold', '$0.26445']]) {
    assert.equal(renderEstimate({ tier }).total, total);
  }
});

test('suggests a rounded Free-rate cap alongside the selected-tier charge', () => {
  const gold = renderEstimate({ tier: 'gold' });
  assert.equal(gold.total, '$0.26445');
  assert.equal(gold.runCap, '$0.34');
  const free = gold.changeField('tier', 'free');
  assert.equal(free.total, '$0.33505');
  assert.equal(free.runCap, '$0.34');

  const measured = gold.applyBenchmark();
  assert.equal(measured.runCap, '$0.17');
  assert.equal(gold.changeField('downloaded', 1000).runCap, '$3.34');
  assert.equal(gold.changeField('uploadedMiB', 10.01).runCap, '$3.35');
  assert.equal(gold.changeField('storedMiB', '').runCap, '—');
  assert.equal(gold.changeField('storedMiB', 9e15).runCap, '—');
});

test('matches the one-image ZIP sample and charges nothing for unused cloud upload', () => {
  const free = renderEstimate({ downloaded: 1, optimized: 1, storedMiB: 0.08 });
  assert.equal(free.total, '$0.00585');
  assert.deepEqual(free.rows.upload, ['0', '$0.00500', '$0.00000']);
  const bronze = renderEstimate({ tier: 'bronze', downloaded: 1, optimized: 1, storedMiB: 0.08 });
  assert.equal(bronze.total, '$0.00565');
});

test('loads the recorded 50-image batch at its measured memory and preserves the visitor’s pricing tier', () => {
  const preview = renderEstimate({ memoryGb: 8 });
  const measured = preview.applyBenchmark();
  assert.equal(measured.total, '$0.16760');
  assert.deepEqual(measured.rows.start, ['2', '$0.00005', '$0.00010']);
  assert.deepEqual(measured.rows.download, ['50', '$0.00180', '$0.09000']);
  assert.deepEqual(measured.rows.store, ['1', '$0.00250', '$0.00250']);
  assert.equal(preview.changeField('downloaded', 1000).total, '$3.33010');
  assert.equal(renderEstimate({ tier: 'gold' }).applyBenchmark().total, '$0.13230');
});

test('rounds storage and upload separately and counts one start event per GB', () => {
  const gold = renderEstimate({ tier: 'gold', memoryGb: 2, downloaded: 3, optimized: 2, storedMiB: 10, uploadedMiB: 10.01 });
  assert.deepEqual(gold.rows.start, ['2', '$0.00005', '$0.00010']);
  assert.deepEqual(gold.rows.store, ['1', '$0.00220', '$0.00220']);
  assert.deepEqual(gold.rows.upload, ['2', '$0.00400', '$0.00800']);
  assert.equal(gold.total, '$0.01690');
});

test('shows an explanation and clears the total for invalid estimates', () => {
  const tooManyImages = renderEstimate({ downloaded: 3, optimized: 4 });
  assert.equal(tooManyImages.total, '—');
  assert.match(tooManyImages.message, /more converted images/);
  const incompleteSize = renderEstimate({ storedMiB: Number.NaN, inputsValid: false });
  assert.equal(incompleteSize.total, '—');
  assert.match(incompleteSize.message, /nonnegative sizes/);
});

test('projects the 50-file Bulk Media sample to 1,000 downloads at the selected memory and tier', async () => {
  const result = await renderEstimate({ downloaded: 1000, memoryGb: 2 }).applySample({
    status: 'SUCCEEDED', downloadedCount: 50, optimizedImagesCount: 50, budgetLimitReached: false,
    billing: { totalStoredBytes: 6_220_062, totalCloudBytes: 0 },
  });
  assert.equal(result.total, '$3.33010');
  assert.deepEqual(result.rows.optimize, ['1,000', '$0.00150', '$1.50000']);
  assert.deepEqual(result.rows.store, ['12', '$0.00250', '$0.03000']);
  assert.deepEqual(result.rows.upload, ['0', '$0.00500', '$0.00000']);
  assert.match(result.sampleMessage, /Sample measurements applied/);
});

test('keeps exact whole conversions and ignores samples interrupted by a charge cap', async () => {
  const estimate = renderEstimate({ downloaded: 100 });
  const sample = {
    status: 'SUCCEEDED', downloadedCount: 100, optimizedImagesCount: 7, budgetLimitReached: false,
    billing: { totalStoredBytes: 10_485_760, totalCloudBytes: 0 },
  };
  const measured = await estimate.applySample(sample);
  assert.equal(measured.rows.optimize[0], '7');
  assert.equal(measured.rows.store[0], '1');
  const blocked = await estimate.applySample({ ...sample, budgetLimitReached: true, optimizedImagesCount: 100 });
  assert.equal(blocked.total, measured.total);
  assert.match(blocked.sampleMessage, /no budget stop/);
});

test('reprojects a measured batch as counts change and respects an explicit manual override', async () => {
  const estimate = renderEstimate();
  const sample = {
    status: 'SUCCEEDED', downloadedCount: 50, optimizedImagesCount: 50, budgetLimitReached: false,
    billing: { totalStoredBytes: 6_220_062, totalCloudBytes: 0 },
  };
  assert.equal((await estimate.applySample(sample)).total, '$0.33505');
  const larger = estimate.changeField('downloaded', 1000);
  assert.equal(larger.total, '$3.33005');
  assert.equal(larger.rows.optimize[0], '1,000');
  assert.equal(larger.rows.store[0], '12');
  assert.equal(estimate.changeField('downloaded', '').total, '—');
  assert.equal(estimate.changeField('downloaded', 1000).total, '$3.33005');
  assert.equal(estimate.changeField('downloaded', 0).total, '$0.00005');
  assert.equal(estimate.changeField('downloaded', 1000).total, '$3.33005');
  assert.equal(estimate.changeField('storedMiB', '').total, '—');
  const manual = estimate.changeField('storedMiB', 30);
  assert.match(manual.sampleMessage, /manually entered/);
  assert.equal(estimate.changeField('downloaded', 1400).rows.store[0], '3');
});
