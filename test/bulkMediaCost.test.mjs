import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const page = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
const script = page.match(/<script id="bulk-media-cost-script">([\s\S]*?)<\/script>/)?.[1];
assert.ok(script, 'The published estimator script is present');

/**
 * Runs the published script against a small representation of the estimator form and table.
 * @param {object} options Overrides for the default example.
 * @returns {{total: string, message: string|undefined, rows: Record<string, string[]>}} Rendered values.
 * @throws {Error} If a required element referenced by the published script is absent.
 */
function renderEstimate({ tier = 'free', memoryGb = 1, downloaded = 100, optimized = 100, storedMiB = 20, uploadedMiB = 0, inputsValid = true } = {}) {
  const selectors = new Map();
  const rows = ['start', 'download', 'optimize', 'store', 'upload'].map(event => ({
    dataset: { event },
    cells: [null, {}, {}, {}],
  }));
  const form = {
    hidden: true,
    elements: {
      tier: { value: tier },
      memoryGb: { value: String(memoryGb) },
      downloaded: { valueAsNumber: downloaded },
      optimized: { valueAsNumber: optimized },
      storedMiB: { valueAsNumber: storedMiB },
      uploadedMiB: { valueAsNumber: uploadedMiB },
    },
    checkValidity: () => inputsValid,
    addEventListener: () => {},
  };
  const total = {};
  const error = {};
  selectors.set('#bulk-media-cost-form', form);
  selectors.set('#bulk-media-cost-total', total);
  selectors.set('#bulk-media-cost-error', error);

  runInNewContext(script, {
    document: {
      querySelector: selector => selectors.get(selector),
      querySelectorAll: selector => {
        assert.equal(selector, '#bulk-media-cost [data-event]');
        return rows;
      },
    },
  });
  assert.equal(form.hidden, false);
  return {
    total: total.textContent,
    message: error.hidden ? undefined : error.textContent,
    rows: Object.fromEntries(rows.map(row => [row.dataset.event, row.cells.slice(1).map(cell => cell.textContent)])),
  };
}

test('applies the published rates to the reference batch at each tier', () => {
  for (const [tier, total] of [['free', '$0.33505'], ['bronze', '$0.32485'], ['silver', '$0.29465'], ['gold', '$0.26445']]) {
    assert.equal(renderEstimate({ tier }).total, total);
  }
});

test('matches the one-image ZIP sample and charges nothing for unused cloud upload', () => {
  const free = renderEstimate({ downloaded: 1, optimized: 1, storedMiB: 0.08 });
  assert.equal(free.total, '$0.00585');
  assert.deepEqual(free.rows.upload, ['0', '$0.00500', '$0.00000']);
  const bronze = renderEstimate({ tier: 'bronze', downloaded: 1, optimized: 1, storedMiB: 0.08 });
  assert.equal(bronze.total, '$0.00565');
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
