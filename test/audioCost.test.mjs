import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const page = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
const script = page.match(/<script id="audio-cost-script">([\s\S]*?)<\/script>/)?.[1];
const formatCharge = page.match(/function formatActorCharge\(microdollars\) \{[^}]*\}/)?.[0];
assert.ok(script && formatCharge, 'The published audio estimator and formatter are present');

/**
 * Runs the published Audio estimator with a minimal form and table representation.
 * @param {object} options Values for one Audio run estimate.
 * @returns {{total: string, valid: boolean, error: string, rows: Record<string, string[]>}} Displayed charges.
 * @throws {Error} If the estimator cannot render with the supplied controls.
 */
function estimate({ durations, engine = 'local', tier = 'free', memoryGb = '2', includeRag = false, maxDurationMinutes = '60' }) {
  const rows = ['start', 'minute', 'rag'].map(event => ({ dataset: { event }, cells: [null, {}, {}, {}] }));
  const form = {
    hidden: true,
    elements: {
      durations: { value: durations }, engine: { value: engine }, tier: { value: tier },
      memoryGb: { value: memoryGb }, includeRag: { checked: includeRag },
      maxDurationMinutes: { value: maxDurationMinutes },
    },
    addEventListener: () => {},
  };
  const total = {};
  const error = {};
  const selectors = new Map([
    ['#audio-cost-form', form], ['#audio-cost-total', total], ['#audio-cost-error', error],
  ]);
  runInNewContext(`${formatCharge}\n${script}`, {
    document: { querySelector: selector => selectors.get(selector), querySelectorAll: () => rows },
  });
  assert.equal(form.hidden, false);
  return {
    total: total.textContent,
    valid: error.hidden,
    error: error.textContent,
    rows: Object.fromEntries(rows.map(row => [row.dataset.event, row.cells.slice(1).map(cell => cell.textContent)])),
  };
}

test('matches the no-key clip and the D-04 4 GB RAG quote at each tier', () => {
  assert.equal(estimate({ durations: '0:12' }).total, '$0.00560');
  for (const [tier, total] of [['free', '$0.34020'], ['bronze', '$0.33920'], ['silver', '$0.30870'], ['gold', '$0.27820']]) {
    assert.equal(estimate({ durations: '59:07', tier, memoryGb: '4', includeRag: true }).total, total);
  }
});

test('rounds each file separately and prices BYOK, high accuracy, and opt-in packs', () => {
  const byok = estimate({ durations: '0:12\n 0:12 \r\n\n1:01', engine: 'byok', tier: 'silver', includeRag: true });
  assert.deepEqual(byok.rows.minute, ['4', '$0.00220', '$0.00880']);
  assert.deepEqual(byok.rows.rag, ['3', '$0.00850', '$0.02550']);
  assert.equal(byok.total, '$0.03440');
  assert.equal(estimate({ durations: '1:00', engine: 'hq', tier: 'gold', memoryGb: '4' }).total, '$0.01820');
});

test('rejects incomplete or invalid durations rather than quoting a partial batch', () => {
  for (const durations of ['', '0:00', '0:12\n1:60', '0:12\nbad', '-1:00']) {
    const result = estimate({ durations });
    assert.equal(result.valid, false);
    assert.equal(result.total, '—');
  }
});

test('enforces the Free Small ceiling per file without pricing a partial batch', () => {
  assert.equal(estimate({ durations: '9:59\n10:00', engine: 'hq' }).total, '$0.40010');
  const rejected = estimate({ durations: '0:12\n10:01', engine: 'hq', maxDurationMinutes: '180' });
  assert.equal(rejected.valid, false);
  assert.equal(rejected.total, '—');
  assert.match(rejected.error, /Apify Free accepts up to 10 minutes per file/);
  assert.equal(estimate({ durations: '10:01', engine: 'hq', tier: 'bronze' }).total, '$0.22010');
  assert.equal(estimate({ durations: '10:01', engine: 'byok' }).total, '$0.02760');
});

test('checks the configured per-file limit and supports eligible 180-minute episodes', () => {
  const rejected = estimate({ durations: '60:01' });
  assert.equal(rejected.valid, false);
  assert.equal(rejected.total, '—');
  assert.match(rejected.error, /exceeds the 60-minute limit/);
  assert.equal(estimate({ durations: '60:01', maxDurationMinutes: '61' }).total, '$0.33560');
  assert.equal(estimate({ durations: '180:00', maxDurationMinutes: '180' }).total, '$0.99010');
  assert.equal(estimate({ durations: '180:01', maxDurationMinutes: '180' }).valid, false);
  for (const maxDurationMinutes of ['', '0', '1.5', '181']) {
    const invalid = estimate({ durations: '0:12', maxDurationMinutes });
    assert.equal(invalid.valid, false);
    assert.match(invalid.error, /from 1 to 180 minutes/);
  }
});
