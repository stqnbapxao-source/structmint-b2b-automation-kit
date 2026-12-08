import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const path = new URL('../workflows/n8n/08-remote-jobs-watch-only-new-alerts.json', import.meta.url);
const workflow = JSON.parse(readFileSync(path, 'utf8'));
const formatter = workflow.nodes.find(node => node.id === 'format-alert-digest');
const notify = workflow.nodes.find(node => node.id === 'notify-digest');
const runId = 'RemoteWatchExample';
const runUrl = 'https://console.apify.com/view/runs/' + runId;
const healthy = {
  actorSlug: 'remote-jobs-watch-aggregator',
  status: 'SUCCEEDED',
  stagedCount: 19,
  deliveredCount: 0,
  deferredCount: 0,
  checkpointStatus: 'verified',
  warnings: [],
};
const listing = {
  jobId: 'example-job',
  title: 'Backend Developer',
  companyName: 'Example',
  sourceBoard: 'jobicy',
  sourceAttribution: 'Jobicy',
  canonicalJobUrl: 'https://example.com/jobs/backend',
  salaryMinUsd: 90000,
  salaryMaxUsd: 110000,
  salaryOriginal: 'EUR 85,000–105,000 yearly',
};

/**
 * Evaluate the exported n8n formatter using linked node inputs.
 * @param {object} summary Actual Actor OUTPUT shape.
 * @param {object[]} records Dataset records from that same run.
 * @param {object} options Optional simulated HTTP and run statuses.
 * @returns {object} Plain JSON for a digest or diagnostics.
 * @throws {Error} When required responses fail validation.
 */
function format(summary, records, options = {}) {
  const linked = {
    'Check Apify Run Status': { runId, runUrl, apifyStatus: options.apifyStatus ?? 'SUCCEEDED' },
    'Read Remote Jobs OUTPUT': { statusCode: options.summaryStatus ?? 200, body: JSON.stringify(summary) },
  };
  const script = '(() => {\n' + formatter.parameters.jsCode + '\n})()';
  const result = runInNewContext(script, {
    $: name => ({
      itemMatching: () => ({ json: linked[name] }),
      first: () => ({ json: linked[name] }),
    }),
    $input: { first: () => ({ json: { statusCode: options.datasetStatus ?? 200, body: records } }) },
  });
  return JSON.parse(JSON.stringify(result[0].json));
}

test('keeps one capped launch for the schedule and lets manual recovery bypass launch', () => {
  const requests = workflow.nodes.filter(node => node.type === 'n8n-nodes-base.httpRequest');
  const launches = requests.filter(node => node.parameters.method === 'POST');
  assert.equal(requests.length, 4);
  assert.equal(launches.length, 1);
  assert.ok(requests.every(node => node.parameters.genericAuthType === 'httpHeaderAuth' && !node.credentials && !node.retryOnFail));
  const launch = new URL(launches[0].parameters.url);
  assert.match(launch.pathname, /\/runs$/);
  assert.equal(launch.searchParams.get('maxTotalChargeUsd'), '0.05');
  const next = name => workflow.connections[name].main.map(branch => branch.map(item => item.node));
  assert.deepEqual(next('Every Hour (Watch Schedule)'), [['1. Configure Watch Filters']]);
  assert.deepEqual(next('Existing Apify Run?'), [['Keep Apify Run ID'], ['1. Configure Watch Filters']]);
  assert.deepEqual(next('Still Running?'), [['Wait Before Checking Again'], ['Read Remote Jobs OUTPUT']]);
  assert.deepEqual(next('Read Remote Jobs OUTPUT'), [['Read Remote Jobs Dataset']]);
  assert.deepEqual(next(formatter.name), [[notify.name]]);
  assert.equal(notify.parameters.conditions.conditions[0].leftValue, '={{ $json.shouldNotify }}');
});

test('distinguishes a quiet watch from a warning in an empty Dataset', () => {
  const quiet = format(healthy, []);
  assert.equal(quiet.status, 'NO_NEW_JOBS');
  assert.equal(quiet.shouldNotify, false);
  assert.deepEqual(quiet.deliveredBySource, { Jobicy: 0, 'Remote OK': 0, 'We Work Remotely': 0 });
  assert.equal(quiet.droppedBySource, null);
  const warning = format({ ...healthy, warnings: ['Remote OK feed unavailable or deferred.'] }, []);
  assert.equal(warning.shouldNotify, true);
  assert.equal(warning.status, 'REVIEW_RUN');
  assert.match(warning.digestMarkdown, /Remote OK feed unavailable or deferred/);
  assert.equal(warning.runId, runId);
});

test('keeps verified delivered jobs when a feed warns or delivery is deferred', () => {
  const result = format({
    ...healthy, deliveredCount: 1, deferredCount: 3, checkpointStatus: 'committed',
    warnings: ['Remote OK feed unavailable or deferred.'],
  }, [listing]);
  assert.equal(result.newJobsCount, 1);
  assert.equal(result.digestId, runId);
  assert.equal(result.deliveredBySource.Jobicy, 1);
  assert.deepEqual(result.bySource, { Jobicy: 1 });
  assert.equal(result.deliveredBySource['Remote OK'], 0);
  assert.equal(result.droppedBySource, null);
  assert.match(result.digestMarkdown, /3 eligible jobs were deferred/);
  assert.match(result.digestMarkdown, /EUR 85,000–105,000 yearly/);
  assert.match(result.digestMarkdown, /Source: Jobicy · https:\/\/example\.com\/jobs\/backend/);
});

test('shows each available feed count, distinguishes an empty feed, and preserves unknown losses', () => {
  const result = format({
    ...healthy, deliveredCount: 1, checkpointStatus: 'committed',
    warnings: ['Remote OK feed unavailable or deferred.'],
    perSourceStats: {
      jobicy: { readStatus: 'partial', unavailableFeeds: 1, candidates: 15, normalized: 12, matched: 8, unique: 7 },
      remoteok: { readStatus: 'unavailable', candidates: null },
      weworkremotely: { readStatus: 'empty', candidates: 0, normalized: 0, matched: 0, unique: 0 },
    },
  }, [listing]);
  assert.deepEqual(result.droppedBySource, { Jobicy: 8, 'Remote OK': null, 'We Work Remotely': 0 });
  assert.match(result.digestMarkdown, /Jobicy \(available pages only\): 8 of 15 dropped before delivery \(3 normalization, 4 filters, 1 duplicates\)/);
  assert.match(result.digestMarkdown, /Remote OK: feed unavailable; dropped count unknown/);
  assert.match(result.digestMarkdown, /We Work Remotely: feed returned 0 listings/);
  assert.equal(result.newJobsCount, 1);
});

test('keeps healthy empty feeds quiet and skips inconsistent optional counts', () => {
  const result = format({ ...healthy, perSourceStats: {
    jobicy: { readStatus: 'empty', candidates: 0, normalized: 0, matched: 0, unique: 0 },
    remoteok: { readStatus: 'ok', candidates: 2, normalized: 3, matched: 2, unique: 1 },
  } }, []);
  assert.deepEqual(result.droppedBySource, { Jobicy: 0 });
  assert.equal(result.shouldNotify, false);
  assert.doesNotMatch(result.digestMarkdown, /Remote OK: .* dropped before delivery/);
});

test('raises errors on unavailable data and warns when delivery cannot be verified', () => {
  assert.throws(() => format(healthy, [], { summaryStatus: 404 }), /OUTPUT.*HTTP 404.*RemoteWatchExample/);
  assert.throws(() => format(healthy, [], { datasetStatus: 500 }), /existing Remote Jobs Dataset.*RemoteWatchExample/);
  const failed = format({
    ...healthy, status: 'RUNTIME_ERROR', checkpointStatus: 'pending', deliveredCount: 1,
    errorMessage: 'Watch delivery failed.',
  }, [listing], { apifyStatus: 'FAILED' });
  assert.equal(failed.shouldNotify, true);
  assert.equal(failed.jobs.length, 0);
  assert.equal(failed.deliveredBySource, null);
  assert.match(failed.digestMarkdown, /Watch delivery failed.*checkpoint needs review/s);
  const mismatch = format({ ...healthy, deliveredCount: 2 }, [listing]);
  assert.equal(mismatch.newJobsCount, 0);
  assert.equal(mismatch.shouldNotify, true);
});
