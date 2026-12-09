import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const launcher = JSON.parse(readFileSync(new URL('../workflows/make/catalog-csv-to-excel-make-blueprint.json', import.meta.url)));
const lookup = JSON.parse(readFileSync(new URL('../workflows/make/catalog-csv-to-excel-results-make-blueprint.json', import.meta.url)));

test('the catalog sample launches once with a cap and records uncertain outcomes', () => {
  const [launch, receipt] = launcher.flow;
  assert.deepEqual(launcher.flow.filter(node => node.mapper.method), [launch]);
  const url = new URL(launch.mapper.url);
  assert.equal(url.pathname, '/v2/actors/structmint~dataset-lead-dedupe-normalizer/runs');
  assert.equal(url.searchParams.get('maxTotalChargeUsd'), '0.01');
  assert.equal(url.searchParams.get('waitForFinish'), '0');
  const payload = JSON.parse(launch.mapper.data);
  assert.deepEqual(payload.dedupeKeys, ['sku']);
  assert.equal(payload.exportFormat, 'xlsx');
  assert.match(payload.csvText, /00105,Cotton Tee,\n00105,Cotton Tee,220$/);
  assert.deepEqual(launch.onerror.map(node => node.module), ['util:SetVariables', 'builtin:Ignore']);
  assert.equal(launch.onerror[0].mapper.variables[0].value, 'UNKNOWN');
  assert.equal(launch.parameters.handleErrors, true);
  assert.equal(receipt.mapper.variables.find(field => field.name === 'runId').value, '{{1.data.data.id}}');
});

test('catalog lookup reads only the confirmed Dataset Merger run and exposes Excel only when reported', () => {
  const [, check, receipt, summary, workbook, dataset] = lookup.flow;
  assert.deepEqual(lookup.flow.filter(node => node.mapper.method), [check, summary, dataset]);
  assert.ok([check, summary, dataset].every(node => node.mapper.method === 'get' && node.parameters.handleErrors));
  assert.match(check.mapper.url, /\/actor-runs\/\{\{encodeURL\(1\.runId\)\}\}/);
  assert.deepEqual(receipt.filter.conditions, [[{ a: '{{9.data.data.id}}', b: '{{1.runId}}', o: 'text:equal' }]]);
  assert.deepEqual(summary.filter.conditions, [[
    { a: '{{4.actId}}', b: 'iWnUQnzjymvDBjVAV', o: 'text:equal' },
    { a: '{{4.runStatus}}', b: 'SUCCEEDED', o: 'text:equal' },
  ]]);
  assert.match(summary.mapper.url, /\/actor-runs\/\{\{4\.runId\}\}\/key-value-store\/records\/OUTPUT$/);
  assert.deepEqual(workbook.filter.conditions, [[
    { a: '{{5.data.status}}', b: 'SUCCEEDED', o: 'text:equal' },
  ]]);
  const fields = Object.fromEntries(workbook.mapper.variables.map(({ name, value }) => [name, value]));
  assert.equal(fields.expectedRows, '{{5.data.data.uniqueCount}}');

  /**
   * Evaluate the published mappings with simulated Make values from a saved run.
   * @param {string[]} exportedFiles File keys reported by the Actor's OUTPUT.
   * @param {number} uniqueCount Row count reported by that OUTPUT.
   * @returns {Record<string, unknown>} The workbook receipt and row count.
   * @throws {Error} If a blueprint expression cannot be evaluated by the fixture.
   */
  function receiptFor(exportedFiles, uniqueCount) {
    const symbols = {
      '4.runId': 'exampleRunId', '5.data.data.uniqueCount': uniqueCount,
      '5.data.data.exportedFiles': exportedFiles,
    };
    const bindings = {
      symbols, emptyarray: [], emptystring: '', encodeURL: encodeURIComponent,
      ifempty: (value, fallback) => value ?? fallback,
      contains: (value, needle) => value.includes(needle),
      choose: (flag, value, fallback) => flag ? value : fallback,
      replace: (value, pattern, replacement) => value.replace(pattern, replacement),
    };
    return Object.fromEntries(['expectedRows', 'workbookRows', 'workbookAvailable', 'workbookRecordUrl'].map(name => [name,
      runInNewContext(fields[name].slice(2, -2)
        .replace(/\b[0-9]+(?:\.[a-z][\w]*)+/gi, token => `symbols[${JSON.stringify(token)}]`)
        .replace(/\bif\(/g, 'choose(').replaceAll(';', ','), bindings),
    ]));
  }

  assert.deepEqual(receiptFor([], 2), {
    expectedRows: 2, workbookRows: '', workbookAvailable: false, workbookRecordUrl: '',
  });
  assert.deepEqual(receiptFor(['OUTPUT.csv'], 2), {
    expectedRows: 2, workbookRows: '', workbookAvailable: false, workbookRecordUrl: '',
  });
  assert.deepEqual(receiptFor(['OUTPUT.xlsx'], 1), {
    expectedRows: 1, workbookRows: 1, workbookAvailable: true,
    workbookRecordUrl: 'https://api.apify.com/v2/actor-runs/exampleRunId/key-value-store/records/OUTPUT.xlsx',
  });
});

test('a full nonempty Dataset supplies a handoff ID with or without a workbook', () => {
  const [, , receipt, , workbook, dataset, pass] = lookup.flow;
  assert.equal(receipt.mapper.variables.find(field => field.name === 'datasetId').value, '{{9.data.data.defaultDatasetId}}');
  assert.match(dataset.mapper.url, /^https:\/\/api\.apify\.com\/v2\/datasets\/\{\{encodeURL\(4\.datasetId\)\}\}$/);
  assert.equal(lookup.flow.indexOf(dataset), lookup.flow.indexOf(workbook) + 1);
  assert.deepEqual(dataset.filter.conditions, [[
    { a: '{{length(ifempty(4.datasetId; "")) > 0}}', b: '{{true}}', o: 'boolean:equal' },
  ]]);
  assert.equal(pass.mapper.variables.find(field => field.name === 'sourceDatasetId').value, '{{7.data.data.id}}');
  assert.deepEqual(pass.filter.conditions, [[
    { a: '{{7.data.data.id}}', b: '{{4.datasetId}}', o: 'text:equal' },
    { a: '{{equal(7.data.data.itemCount; 6.expectedRows)}}', b: '{{true}}', o: 'boolean:equal' },
    { a: '{{7.data.data.itemCount > 0}}', b: '{{true}}', o: 'boolean:equal' },
  ]]);

  /**
   * Exercise the exported Make filters with simulated module outputs.
   * @param {number|undefined} expectedRows Expected unique rows from the run's OUTPUT.
   * @param {number|undefined} datasetRows Persisted Dataset row count, when available.
   * @param {string} observedId Dataset ID returned by the metadata request.
   * @returns {boolean} Whether the published filters allow a Dataset handoff.
   */
  function allowsHandoff(expectedRows, datasetRows, observedId = 'OriginalDataset') {
    const symbols = {
      '4.datasetId': 'OriginalDataset', '6.expectedRows': expectedRows,
      '7.data.data.id': observedId, '7.data.data.itemCount': datasetRows,
    };
    const mapping = value => runInNewContext(value.slice(2, -2)
      .replace(/\b[0-9]+(?:\.[a-z][\w]*)+/gi, token => `symbols[${JSON.stringify(token)}]`)
      .replaceAll(';', ','), { symbols, equal: (a, b) => a === b });
    return pass.filter.conditions[0].every(({ a, b }) => mapping(a) === mapping(b));
  }

  assert.equal(allowsHandoff(1, 1), true);
  assert.equal(allowsHandoff(2, 2), true);
  assert.equal(allowsHandoff(7200, 1166), false);
  assert.equal(allowsHandoff(0, 0), false);
  assert.equal(allowsHandoff(1, 2), false);
  assert.equal(allowsHandoff(1, 1, 'DifferentDataset'), false);
  assert.equal(allowsHandoff(undefined, undefined), false);
});
