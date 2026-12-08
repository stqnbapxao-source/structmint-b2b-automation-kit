import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
const script = html.match(/<script id="dedupe-cost-script">([\s\S]*?)<\/script>/)[1];
const cells = [...html.matchAll(/data-row-rate-micros="(\d+)">([^<]+)/g)];

test('the Dedupe estimator prices the full Dataset and shows how many rows fit under the cap', () => {
  const displays = cells.map(([, rowRateMicros, textContent]) => ({ dataset: { rowRateMicros }, textContent, nextElementSibling: {} }));
  const rows = {
    valueAsNumber: 1000,
    get validity() { return { valid: this.valueAsNumber >= 0 && this.valueAsNumber <= 50000 }; },
  };
  const capUsd = { valueAsNumber: NaN, value: '', validity: { valid: true, badInput: false } };
  const listeners = {};
  const form = {
    elements: { rows, capUsd },
    hidden: true,
    addEventListener: (name, listener) => { listeners[name] = listener; },
  };
  const error = { hidden: true };
  const capError = { hidden: true };
  runInNewContext(script, {
    document: {
      querySelector: selector => ({
        '#dedupe-cost-form': form,
        '#dedupe-cost-error': error,
        '#dedupe-cap-error': capError,
      })[selector],
      querySelectorAll: () => displays,
    },
  });

  assert.equal(form.hidden, false);
  assert.deepEqual(displays.map(cell => cell.textContent), ['$0.30005', '$0.25005', '$0.20005']);
  assert.deepEqual(displays.map(cell => cell.nextElementSibling.textContent), ['—', '—', '—']);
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
  rows.valueAsNumber = 7200;
  capUsd.value = '0.35';
  capUsd.valueAsNumber = 0.35;
  listeners.input();
  assert.deepEqual(displays.map(cell => cell.textContent), ['$2.16005', '$1.80005', '$1.44005']);
  assert.deepEqual(displays.map(cell => cell.nextElementSibling.textContent), ['1,166 of 7,200', '1,399 of 7,200', '1,749 of 7,200']);
  assert.equal(capError.hidden, true);

  rows.valueAsNumber = 33;
  capUsd.value = '0.01';
  capUsd.valueAsNumber = 0.01;
  listeners.input();
  assert.deepEqual(displays.map(cell => cell.nextElementSibling.textContent), ['33 of 33', '33 of 33', '33 of 33']);

  capUsd.value = '0.005';
  capUsd.valueAsNumber = 0.005;
  capUsd.validity.valid = false;
  listeners.input();
  assert.equal(capError.hidden, false);
  assert.deepEqual(displays.map(cell => cell.nextElementSibling.textContent), ['—', '—', '—']);
  assert.equal(displays[0].textContent, '$0.00995');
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
