import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { estimateCatalogDataset } from '../docs/catalog-csv-input.mjs';

const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
const script = html.match(/<script type="module" id="dedupe-cost-script">([\s\S]*?)<\/script>/)[1]
  .replace(/^\s*import .*;/m, '');
const cells = [...html.matchAll(/data-row-rate-micros="(\d+)"><span data-dedupe-charge>([^<]+)<\/span><br><small>Min\. cap <span data-dedupe-min-cap>([^<]+)/g)];

test('the Dedupe estimator displays the full charge, minimum cap, and rows that fit', () => {
  const displays = cells.map(([, rowRateMicros, charge, minCap]) => ({
    dataset: { rowRateMicros },
    charge: { textContent: charge },
    minCap: { textContent: minCap },
    nextElementSibling: {},
    querySelector(selector) {
      return selector === '[data-dedupe-charge]' ? this.charge : this.minCap;
    },
  }));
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
    estimateCatalogDataset,
    mountCatalogCsvInput() {},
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
  assert.deepEqual(displays.map(cell => cell.charge.textContent), ['$0.30005', '$0.25005', '$0.20005']);
  assert.deepEqual(displays.map(cell => cell.minCap.textContent), ['$0.31', '$0.26', '$0.21']);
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
    assert.deepEqual(displays.map(cell => cell.charge.textContent), charges);
    assert.equal(error.hidden, true);
  }
  rows.valueAsNumber = 7200;
  capUsd.value = '0.35';
  capUsd.valueAsNumber = 0.35;
  listeners.input();
  assert.deepEqual(displays.map(cell => cell.charge.textContent), ['$2.16005', '$1.80005', '$1.44005']);
  assert.deepEqual(displays.map(cell => cell.minCap.textContent), ['$2.17', '$1.81', '$1.45']);
  assert.deepEqual(displays.map(cell => cell.nextElementSibling.textContent), ['1,166 of 7,200', '1,399 of 7,200', '1,749 of 7,200']);
  assert.equal(capError.hidden, true);
  capUsd.value = '2.17';
  capUsd.valueAsNumber = 2.17;
  listeners.input();
  assert.equal(displays[0].nextElementSibling.textContent, '7,200 of 7,200');

  rows.valueAsNumber = 33;
  capUsd.value = '0.01';
  capUsd.valueAsNumber = 0.01;
  listeners.input();
  assert.deepEqual(displays.map(cell => cell.nextElementSibling.textContent), ['33 of 33', '33 of 33', '33 of 33']);
  assert.deepEqual(displays.map(cell => cell.minCap.textContent), ['$0.01', '$0.01', '$0.01']);

  capUsd.value = '0.005';
  capUsd.valueAsNumber = 0.005;
  capUsd.validity.valid = false;
  listeners.input();
  assert.equal(capError.hidden, false);
  assert.deepEqual(displays.map(cell => cell.nextElementSibling.textContent), ['—', '—', '—']);
  assert.equal(displays[0].charge.textContent, '$0.00995');
  for (const invalidCount of [NaN, -1, 1.5, 50001]) {
    rows.valueAsNumber = invalidCount;
    listeners.input();
    assert.equal(error.hidden, false);
    assert.deepEqual(displays.map(cell => cell.charge.textContent), ['—', '—', '—']);
    assert.deepEqual(displays.map(cell => cell.minCap.textContent), ['—', '—', '—']);
  }

  let submitted = true;
  listeners.submit({ preventDefault: () => { submitted = false; } });
  assert.equal(submitted, false);
});
