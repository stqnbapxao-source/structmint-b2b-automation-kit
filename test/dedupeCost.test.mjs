import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
const script = html.match(/<script id="dedupe-cost-script">([\s\S]*?)<\/script>/)[1];
const cells = [...html.matchAll(/data-row-rate-micros="(\d+)">([^<]+)/g)];

test('the Dedupe estimator includes one start event and prices the expected Dataset rows by tier', () => {
  const displays = cells.map(([, rowRateMicros, textContent]) => ({ dataset: { rowRateMicros }, textContent }));
  const rows = { valueAsNumber: 1000 };
  const listeners = {};
  const form = {
    elements: { rows },
    hidden: true,
    checkValidity: () => rows.valueAsNumber >= 0 && rows.valueAsNumber <= 50000,
    addEventListener: (name, listener) => { listeners[name] = listener; },
  };
  const error = { hidden: true };
  runInNewContext(script, {
    document: {
      querySelector: selector => selector === '#dedupe-cost-form' ? form : error,
      querySelectorAll: () => displays,
    },
  });

  assert.equal(form.hidden, false);
  assert.deepEqual(displays.map(cell => cell.textContent), ['$0.30005', '$0.25005', '$0.20005']);
  for (const [count, charges] of [
    [0, ['$0.00005', '$0.00005', '$0.00005']],
    [33, ['$0.00995', '$0.00830', '$0.00665']],
    [34, ['$0.01025', '$0.00855', '$0.00685']],
    [7200, ['$2.16005', '$1.80005', '$1.44005']],
    [50000, ['$15.00005', '$12.50005', '$10.00005']],
  ]) {
    rows.valueAsNumber = count;
    listeners.input();
    assert.deepEqual(displays.map(cell => cell.textContent), charges);
    assert.equal(error.hidden, true);
  }
  for (const invalidCount of [NaN, -1, 1.5, 50001]) {
    rows.valueAsNumber = invalidCount;
    listeners.input();
    assert.equal(error.hidden, false);
    assert.deepEqual(displays.map(cell => cell.textContent), ['—', '—', '—']);
  }

  let submitted = true;
  listeners.submit({ preventDefault: () => { submitted = false; } });
  assert.equal(submitted, false);
});
