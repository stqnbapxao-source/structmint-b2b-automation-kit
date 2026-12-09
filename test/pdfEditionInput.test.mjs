import assert from 'node:assert/strict';
import { test } from 'node:test';
import { preparePdfEditionInput, setupPdfEditionInput } from '../docs/pdf-edition-input.mjs';

const base = {
  previousUrl: 'https://example.com/pricing.pdf?edition=1',
  currentUrl: 'https://example.com/pricing.pdf?edition=2',
  keyColumns: '',
  storeValues: false,
  ignoreFootnotes: false,
  mergeWrappedRows: false,
};

test('keeps edition order and defaults to a separate hash-only baseline', () => {
  const input = preparePdfEditionInput(base, 'a');
  assert.deepEqual(input.pdfUrls, [base.previousUrl, base.currentUrl]);
  assert.equal(input.watchNamespace, 'pdf-edition-a');
  assert.equal(input.matchBaselineAcrossSeries, true);
  assert.equal(input.onlyChanged, false);
  assert.equal(input.storeCellValuesForDiff, false);
  assert.equal(input.tableStrategy, 'auto');
});

test('passes composite keys and opt-in comparison options to the Actor', () => {
  const input = preparePdfEditionInput({
    ...base,
    keyColumns: 'section\n local_code \nsection\n',
    tableStrategy: 'text',
    storeValues: true,
    ignoreFootnotes: true,
    mergeWrappedRows: true,
  }, 'b');
  assert.deepEqual(input.rowKeyColumns, ['section', 'local_code']);
  assert.equal(input.tableStrategy, 'text');
  assert.equal(input.storeCellValuesForDiff, true);
  assert.equal(input.ignoreNumericFootnoteMarkersInDiff, true);
  assert.equal(input.mergeWrappedContinuationRows, true);
});

test('rejects credentials, non-web sources, duplicate editions, and wrapped rows without keys', () => {
  assert.throws(() => preparePdfEditionInput({ ...base, previousUrl: 'https://name:secret@example.com/pricing.pdf' }, 'a'), /without credentials/);
  assert.throws(() => preparePdfEditionInput({ ...base, previousUrl: 'file:///tmp/pricing.pdf' }, 'a'), /HTTP or HTTPS/);
  assert.throws(() => preparePdfEditionInput({ ...base, currentUrl: base.previousUrl + '#page=2' }, 'a'), /distinct URL/);
  assert.throws(() => preparePdfEditionInput({ ...base, mergeWrappedRows: true }, 'a'), /row key column/);
  assert.throws(() => preparePdfEditionInput({ ...base, tableStrategy: 'unknown' }, 'a'), /supported table layout/);
});

test('prepares the same capped comparison for Console, Make, and MCP and clears stale values', () => {
  const result = { hidden: true };
  const status = { textContent: '' };
  const elements = {
    previousUrl: { value: base.previousUrl },
    currentUrl: { value: base.currentUrl },
    keyColumns: { value: '' },
    tableStrategy: { value: 'auto' },
    storeValues: { checked: false },
    ignoreFootnotes: { checked: false },
    mergeWrappedRows: { checked: false },
    editionInput: { value: '' },
    editionMcp: { value: '' },
    editionMakeUrl: { value: '' },
  };
  const form = {
    elements,
    querySelector(id) {
      if (id === '#pdf-edition-result') return result;
      if (id === '#pdf-edition-status') return status;
      return { addEventListener() {} };
    },
    addEventListener(type, handler) { this[type] = handler; },
  };
  setupPdfEditionInput(form);
  form.submit({ preventDefault() {} });
  const first = JSON.parse(elements.editionInput.value);
  assert.deepEqual(JSON.parse(elements.editionMcp.value), {
    actor: 'structmint/pdf-structured-tables-watch',
    input: first,
    waitSecs: 0,
    callOptions: { memory: 512, maxTotalChargeUsd: 0.02 },
  });
  const makeUrl = new URL(elements.editionMakeUrl.value);
  assert.equal(makeUrl.origin, 'https://api.apify.com');
  assert.equal(makeUrl.pathname, '/v2/actors/structmint~pdf-structured-tables-watch/runs');
  assert.deepEqual(Object.fromEntries(makeUrl.searchParams), {
    waitForFinish: '20', memory: '512', maxTotalChargeUsd: '0.02',
  });
  assert.equal(result.hidden, false);
  elements.currentUrl.value = base.currentUrl + '&released=yes';
  elements.tableStrategy.value = 'text';
  form.input();
  assert.equal(elements.editionInput.value, '');
  assert.equal(elements.editionMcp.value, '');
  assert.equal(elements.editionMakeUrl.value, '');
  assert.equal(result.hidden, true);
  form.submit({ preventDefault() {} });
  const second = JSON.parse(elements.editionInput.value);
  assert.notEqual(first.watchNamespace, second.watchNamespace);
  assert.equal(second.pdfUrls[1], elements.currentUrl.value);
  assert.equal(second.tableStrategy, 'text');
  assert.deepEqual(JSON.parse(elements.editionMcp.value).input, second);
  assert.equal(elements.editionMakeUrl.value, makeUrl.href);
  elements.currentUrl.value = base.previousUrl;
  form.submit({ preventDefault() {} });
  assert.equal(elements.editionInput.value, '');
  assert.equal(elements.editionMcp.value, '');
  assert.equal(elements.editionMakeUrl.value, '');
  assert.equal(result.hidden, true);
  assert.match(status.textContent, /distinct URL/);
});
