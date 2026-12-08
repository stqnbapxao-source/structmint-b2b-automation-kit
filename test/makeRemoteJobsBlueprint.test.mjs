import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const launcher = JSON.parse(readFileSync(new URL('../workflows/make/remote-jobs-watch-only-new-make-blueprint.json', import.meta.url), 'utf8'));
const reader = JSON.parse(readFileSync(new URL('../workflows/make/remote-jobs-watch-results-make-blueprint.json', import.meta.url), 'utf8'));
const actorId = 'Eqyied705FtGJMpXp';

/**
 * Evaluate the equality filters exported by the two blueprints.
 * @param {object} filter Exported Make filter with OR groups of AND conditions.
 * @param {Record<string, string|number>} outputs Resolved values in a Make execution.
 * @returns {boolean} Whether the simulated bundle satisfies a filter group.
 */
function passes(filter, outputs) {
  return filter.conditions.some(group => group.every(({ a, b, o }) => {
    const value = outputs[a];
    const compare = b.startsWith('{{') ? outputs[b] : b;
    if (o === 'text:equal') return value !== undefined && value === compare;
    if (o === 'number:greater') return Number(value) > Number(compare);
    assert.equal(o, 'number:equal');
    return value !== undefined && compare !== undefined && Number(value) === Number(compare);
  }));
}

test('keeps one capped launch, the same Watch inputs, and an unknown-result receipt', () => {
  const [start, receipt] = launcher.flow;
  assert.deepEqual(launcher.flow.filter(module => module.mapper.method === 'post'), [start]);
  const endpoint = new URL(start.mapper.url);
  assert.equal(endpoint.pathname, '/v2/actors/structmint~remote-jobs-watch-aggregator/runs');
  assert.equal(endpoint.searchParams.get('maxTotalChargeUsd'), '0.05');
  assert.equal(endpoint.searchParams.get('waitForFinish'), '45');
  assert.deepEqual(JSON.parse(start.mapper.data), {
    sources: ['jobicy', 'remoteok', 'weworkremotely'], keywords: ['software engineer', 'backend'],
    remoteEligibility: ['worldwide', 'eu-remote', 'us-remote'], onlyNew: true,
    watchStateKey: 'make-remote-eng-watch', maxJobs: 25, maxPagesPerSource: 1,
  });
  assert.equal(receipt.mapper.variables.find(variable => variable.name === 'runId').value, '{{1.data.data.id}}');
  assert.ok(start.onerror.some(module => module.mapper.variables?.some(variable => variable.value === 'UNKNOWN')));
  assert.equal(start.onerror.at(-1).module, 'builtin:Ignore');
  assert.equal(launcher.metadata.scenario.sequential, true);
});

test('the reader checks the run ID and uses only the three existing-run GET endpoints', () => {
  const reads = reader.flow.filter(module => module.module === 'http:ActionSendData');
  assert.deepEqual(reads.map(module => [module.mapper.method, module.mapper.url]), [
    ['get', 'https://api.apify.com/v2/actor-runs/{{1.runId}}?waitForFinish=0'],
    ['get', 'https://api.apify.com/v2/actor-runs/{{4.runId}}/key-value-store/records/OUTPUT'],
    ['get', 'https://api.apify.com/v2/actor-runs/{{4.runId}}/dataset/items?format=json'],
  ]);
  const receipt = reader.flow.find(module => module.id === 4);
  assert.equal(passes(receipt.filter, { '{{1.runId}}': 'Original', '{{9.data.data.id}}': 'Original' }), true);
  assert.equal(passes(receipt.filter, { '{{1.runId}}': 'Original', '{{9.data.data.id}}': 'Different' }), false);
});

test('both templates expose terminal diagnostics and suppress unverified listings', () => {
  for (const blueprint of [launcher, reader]) {
    const summary = blueprint.flow.find(module => module.id === 5);
    const dataset = blueprint.flow.find(module => module.id === 6);
    const iterator = blueprint.flow.find(module => module.id === 2);
    const alert = blueprint.flow.find(module => module.id === 3);
    assert.equal(summary.mapper.parseResponse, true);
    assert.equal(summary.mapper.method, 'get');
    const status = { '{{4.actId}}': actorId, '{{4.runStatus}}': 'FAILED' };
    assert.equal(passes(summary.filter, status), true);
    assert.equal(passes(summary.filter, { ...status, '{{4.actId}}': 'AnotherActor' }), false);
    assert.equal(passes(summary.filter, { ...status, '{{4.runStatus}}': 'RUNNING' }), false);
    const verified = {
      '{{4.runStatus}}': 'SUCCEEDED', '{{5.data.actorSlug}}': 'remote-jobs-watch-aggregator',
      '{{5.data.status}}': 'SUCCEEDED', '{{5.data.checkpointStatus}}': 'committed', '{{5.data.deliveredCount}}': 2,
    };
    assert.equal(passes(dataset.filter, verified), true);
    assert.equal(passes(dataset.filter, { ...verified, '{{5.data.deliveredCount}}': 0 }), false);
    assert.equal(passes(dataset.filter, { ...verified, '{{4.runStatus}}': 'FAILED' }), false);
    assert.equal(passes(dataset.filter, { ...verified, '{{5.data.checkpointStatus}}': 'pending' }), false);
    assert.equal(passes(iterator.filter, { ...verified, '{{length(6.data)}}': 2 }), true);
    assert.equal(passes(iterator.filter, { ...verified, '{{length(6.data)}}': 1 }), false);
    assert.equal(iterator.mapper.array, '{{6.data}}');
    assert.deepEqual(alert.mapper.variables.slice(1), [
      { name: 'sourceAttribution', value: '{{2.sourceAttribution}}' },
      { name: 'canonicalJobUrl', value: '{{2.canonicalJobUrl}}' },
      { name: 'deliveryKey', value: '{{4.runId}}:{{2.jobId}}' },
    ]);
  }
});
