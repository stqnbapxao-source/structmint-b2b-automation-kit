import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const workflowPath = new URL('../workflows/n8n/11-podcast-rss-whisper-to-rag-markdown.json', import.meta.url);
const workflow = JSON.parse(readFileSync(workflowPath, 'utf8'));
const nodes = new Map(workflow.nodes.map(node => [node.name, node]));
const runId = 'PodSampleExistingRun';
const runUrl = `https://console.apify.com/view/runs/${runId}`;
const actId = 'Dc3moxoOnHkdwRRAI';

/**
 * Execute the embedded script of an n8n Code node against a test context.
 * @param {string} name Node name from the exported workflow.
 * @param {object} context n8n inputs and previous-node outputs.
 * @returns {object[]} Normalized n8n output items.
 * @throws {Error} If the node fails or produces a non-serializable output.
 */
function runCode(name, context) {
  const result = runInNewContext(`(function () {\n${nodes.get(name).parameters.jsCode}\n})()`, context);
  return JSON.parse(JSON.stringify(result));
}

/**
 * Prepare the exported request as a scheduled or manually triggered invocation.
 * @param {object} config Podcast Feed Config values.
 * @param {object} [manual] Optional Manual Recovery Config values.
 * @returns {{launchUrl: string, actorInput: object}} URL and JSON passed to the Actor.
 * @throws {Error} If the launch inputs are invalid.
 */
function buildLaunch(config, manual) {
  return runCode('Prepare Audio Launch', {
    $input: { first: () => ({ json: { maxTotalChargeUsd: 0.5, ...config } }) },
    $: name => {
      assert.equal(name, 'Manual Recovery Config');
      return {
        isExecuted: manual !== undefined,
        first: () => {
          assert.notEqual(manual, undefined);
          return { json: manual };
        },
      };
    },
  })[0].json;
}

/**
 * Read the parsed Actor request body from a launch.
 * @param {object} config Podcast Feed Config values.
 * @param {object} [manual] Optional Manual Recovery Config values.
 * @returns {object} The Actor input JSON.
 * @throws {Error} If the launch inputs are invalid.
 */
function buildLaunchInput(config, manual) {
  return buildLaunch(config, manual).actorInput;
}

/**
 * Replay an Audio Dataset through both output nodes.
 * @param {object[]} episodes Rows returned by the Audio Dataset endpoint.
 * @param {object} [summary] Actor OUTPUT fields.
 * @param {object} [readFailures] Simulated n8n results for failed HTTP reads.
 * @returns {{receipt: object, expand: function(): object[]}} Caption receipt and deferred vector step.
 * @throws {Error} If the receipt node rejects the supplied output.
 */
function checkEpisodeOutput(episodes, summary = {}, readFailures = {}) {
  const previous = {
    'Keep Apify Run ID': { runId, runUrl },
    'Read Audio Run Output': readFailures.summary ?? { status: 'SUCCEEDED', ...summary },
    'Read Dataset Rows': readFailures.dataset ?? { body: episodes },
  };
  const lookup = name => ({ first: () => ({ json: previous[name] }) });
  const [receipt] = runCode('Keep Audio Caption Receipt', {
    $: lookup,
    $input: lookup('Read Dataset Rows'),
  });
  return {
    receipt: receipt.json,
    expand: () => runCode('Expand Vector-Ready RAG Chunks', {
      $: lookup,
      $input: { first: () => receipt },
    }),
  };
}

test('imports inactive, uses Header Auth and sends one asynchronous launch with a positive cap', () => {
  const requests = workflow.nodes.filter(node => node.type === 'n8n-nodes-base.httpRequest');
  assert.equal(workflow.active, false);
  assert.equal(workflow.nodes.filter(node => node.type === 'n8n-nodes-base.scheduleTrigger').length, 1);
  assert.equal(requests.length, 4);
  assert.ok(requests.every(node => node.parameters.genericAuthType === 'httpHeaderAuth' && !node.credentials));
  const launches = requests.filter(node => node.parameters.method === 'POST');
  assert.equal(launches.length, 1);
  assert.equal(launches[0].retryOnFail, false);
  const { url, jsonBody } = launches[0].parameters;
  const values = { rssFeedUrl: 'https://example.test/feed.xml', maxEpisodesPerFeed: 1, maxTotalChargeUsd: 0.5, watchNamespace: 'example-feed' };
  const prepared = buildLaunch(values);
  const launchUrl = new URL(runInNewContext(url.slice(3, -2), { $json: prepared }));
  assert.match(launchUrl.pathname, /audio-podcast-transcriber\/runs$/);
  assert.equal(launchUrl.searchParams.get('waitForFinish'), '0');
  assert.equal(launchUrl.searchParams.get('maxTotalChargeUsd'), '0.5');
  assert.equal(launchUrl.searchParams.get('memory'), '2048');
  assert.throws(() => buildLaunch({ maxTotalChargeUsd: 0 }), /positive USD cap/);
  const input = JSON.parse(runInNewContext(jsonBody.slice(3, -2), { $json: prepared }));
  assert.equal(input.maxEpisodesPerFeed, 1);
  assert.equal(input.maxDurationMinutes, 60);
  assert.equal(input.watchNamespace, values.watchNamespace);
  assert.equal(input.onlyNew, true);
  assert.ok(input.includeRagChunks);
});

test('launches with the selected RAM and captions-only budget without requesting RAG packs', () => {
  const config = nodes.get('Podcast Feed Config').parameters.assignments.assignments;
  assert.equal(config.find(entry => entry.name === 'memoryMbytes').value, 2048);
  assert.equal(config.find(entry => entry.name === 'includeRagChunks').value, true);
  const values = { memoryMbytes: 4096, maxTotalChargeUsd: 0.34, includeRagChunks: false };
  const url = new URL(buildLaunch(values).launchUrl);
  assert.equal(url.searchParams.get('memory'), '4096');
  assert.equal(url.searchParams.get('maxTotalChargeUsd'), '0.34');
  for (const body of [buildLaunchInput(values), buildLaunchInput(values, { manualEpisodeUrls: 'https://example.test/archive.mp3' })]) {
    assert.equal(body.includeRagChunks, false);
    assert.equal(body.includeSrt, true);
    assert.equal(body.includeVtt, true);
    assert.equal(body.includeMarkdown, true);
    assert.equal(body.saveFilesToKvs, true);
  }
  assert.throws(() => buildLaunch({ ...values, memoryMbytes: 2000 }), /1024, 2048, or 4096/);
  assert.throws(() => buildLaunchInput({ includeRagChunks: 'false' }), /true or false/);
});

test('forwards the configured per-episode limit and rejects invalid values before launch', () => {
  const config = nodes.get('Podcast Feed Config').parameters.assignments.assignments;
  assert.equal(config.find(entry => entry.name === 'maxDurationMinutes').value, 60);
  for (const maxDurationMinutes of [61, 180]) {
    const result = buildLaunchInput({ maxDurationMinutes });
    assert.equal(result.maxDurationMinutes, maxDurationMinutes);
  }
  for (const maxDurationMinutes of [0, 10.5, 181, '60']) {
    assert.throws(() => buildLaunchInput({ maxDurationMinutes }), /whole number from 1 to 180/);
  }
});

test('shares the Actor download size limit across scheduled and manual launches', () => {
  const config = nodes.get('Podcast Feed Config').parameters.assignments.assignments;
  assert.equal(config.find(entry => entry.name === 'maxFileSizeMb').value, 150);
  assert.equal(buildLaunchInput({}).maxFileSizeMb, undefined);
  assert.equal(buildLaunchInput({ maxFileSizeMb: 231 }).maxFileSizeMb, 231);
  assert.equal(buildLaunchInput({ maxFileSizeMb: 500 }, { manualEpisodeUrls: 'https://example.test/episode.wav' }).maxFileSizeMb, 500);
  for (const maxFileSizeMb of [0, 230.5, 501, '231']) {
    assert.throws(() => buildLaunchInput({ maxFileSizeMb }), /whole number from 1 to 500/);
  }
});

test('manual recovery uses the existing Audio run without entering the launch branch', () => {
  const branch = nodes.get('Existing Apify Run?').parameters.conditions.conditions[0].leftValue.slice(3, -2);
  assert.equal(runInNewContext(branch, { $json: { existingRunId: runId, tryShortClip: true } }), true);
  assert.equal(runInNewContext(branch, { $json: { existingRunId: '   ' } }), false);
  assert.equal(workflow.connections['Try Sample Feed Manually'].main[0][0].node, 'Manual Recovery Config');
  assert.equal(workflow.connections['Manual Recovery Config'].main[0][0].node, 'Existing Apify Run?');
  assert.equal(workflow.connections['Existing Apify Run?'].main[1][0].node, 'Podcast Feed Config');
  assert.equal(workflow.connections['Every 6 Hours'].main[0][0].node, 'Podcast Feed Config');
  assert.equal(workflow.connections['Podcast Feed Config'].main[0][0].node, 'Prepare Audio Launch');
  assert.equal(workflow.connections['Prepare Audio Launch'].main[0][0].node, 'Start Audio Run');

  const pending = [workflow.connections['Existing Apify Run?'].main[0][0].node];
  const visited = new Set();
  while (pending.length) {
    const name = pending.pop();
    if (visited.has(name)) continue;
    visited.add(name);
    for (const edge of (workflow.connections[name]?.main ?? []).flat()) pending.push(edge.node);
  }
  assert.ok(visited.has('Keep Audio Caption Receipt'));
  assert.ok(visited.has('Expand Vector-Ready RAG Chunks'));
  assert.ok([...visited].every(name => nodes.get(name).parameters.method !== 'POST'));
  assert.equal(workflow.connections['Read Dataset Rows'].main[0][0].node, 'Keep Audio Caption Receipt');
  assert.equal(workflow.connections['Keep Audio Caption Receipt'].main[0][0].node, 'Expand Vector-Ready RAG Chunks');
  const [receipt] = runCode('Keep Apify Run ID', {
    $input: { first: () => ({ json: { existingRunId: ` ${runId} ` } }) },
  });
  assert.equal(receipt.json.runId, runId);
});

test('manually transcribes exact episode files within the existing watch history while the schedule stays on RSS', () => {
  const config = { rssFeedUrl: 'https://example.test/feed.xml', maxEpisodesPerFeed: 3, maxDurationMinutes: 90,
    watchNamespace: 'show-watch' };
  const recent = 'https://example.test/latest.mp3';
  const older = 'https://example.test/old.mp3?version=001';
  const manual = buildLaunchInput(config, { manualEpisodeUrls: `\n  ${recent}\r\n${older}\n${older}\n` });
  assert.deepEqual(manual.mediaUrls, [recent, older]);
  assert.equal(manual.rssFeedUrls, undefined);
  assert.equal(manual.maxEpisodesPerFeed, 1);
  assert.equal(manual.watchMode, true);
  assert.equal(manual.onlyNew, true);
  assert.equal(manual.watchNamespace, config.watchNamespace);
  assert.equal(manual.maxDurationMinutes, 90);
  const normal = buildLaunchInput(config, { manualEpisodeUrls: '   ' });
  assert.deepEqual(normal, buildLaunchInput(config));
  assert.deepEqual(normal.rssFeedUrls, [config.rssFeedUrl]);
  assert.equal(normal.mediaUrls, undefined);
  assert.equal(normal.maxEpisodesPerFeed, 3);
  for (const manualEpisodeUrls of ['/relative.mp3', 'https://name:password@example.test/episode.mp3',
    Array.from({ length: 51 }, (_, i) => `https://example.test/${i}.mp3`).join('\n')]) {
    assert.throws(() => buildLaunchInput(config, { manualEpisodeUrls }), /up to 50 public HTTP/);
  }
  const recovery = nodes.get('Existing Apify Run?').parameters.conditions.conditions[0].leftValue.slice(3, -2);
  assert.equal(runInNewContext(recovery, { $json: { existingRunId: runId, manualEpisodeUrls: older } }), true);
});

test('prefilled short clip has a fixed event cap and leaves RSS watch settings alone', () => {
  const fields = nodes.get('Manual Recovery Config').parameters.assignments.assignments;
  const importedDefaults = Object.fromEntries(fields.map(field => [field.name, field.value]));
  assert.equal(importedDefaults.tryShortClip, true);
  const config = {
    rssFeedUrl: 'https://example.test/feed.xml',
    maxEpisodesPerFeed: 3,
    watchNamespace: 'customer-feed',
    maxTotalChargeUsd: 0.5,
    memoryMbytes: 4096,
    maxDurationMinutes: 90,
    maxFileSizeMb: 300,
    includeRagChunks: true,
  };
  const { launchUrl, actorInput } = buildLaunch(config, importedDefaults);
  const options = new URL(launchUrl).searchParams;
  assert.equal(options.get('maxTotalChargeUsd'), '0.01');
  assert.equal(options.get('memory'), '2048');
  assert.deepEqual(actorInput.mediaUrls, [
    'https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/samples/sample-podcast-clip.mp3',
  ]);
  assert.equal(actorInput.rssFeedUrls, undefined);
  assert.equal(actorInput.maxEpisodesPerFeed, 1);
  assert.equal(actorInput.maxDurationMinutes, 1);
  assert.equal(actorInput.maxFileSizeMb, 1);
  assert.equal(actorInput.byokProvider, 'none');
  assert.equal(actorInput.modelSize, 'base');
  assert.equal(actorInput.includeRagChunks, false);
  assert.equal(actorInput.watchMode, false);
  assert.equal(actorInput.onlyNew, false);
  assert.equal(actorInput.watchNamespace, undefined);
  assert.equal(actorInput.includeSrt, true);
  assert.equal(actorInput.includeVtt, true);
  assert.equal(actorInput.includeMarkdown, true);
  assert.equal(actorInput.saveFilesToKvs, true);
  assert.deepEqual(buildLaunch(config, { tryShortClip: false }), buildLaunch(config));
  assert.throws(() => buildLaunch(config, {
    tryShortClip: true,
    manualEpisodeUrls: 'https://example.test/episode.mp3',
  }), /Clear manualEpisodeUrls/);
});

test('retains the same receipt through pending, success, terminal failure and a wait timeout', () => {
  const receipt = runCode('Keep Apify Run ID', {
    $input: { first: () => ({ json: { data: { id: runId } } }) },
    Date: { now: () => 0 },
  })[0].json;
  assert.deepEqual(receipt, { runId, runUrl, pollUntil: 3_600_000 });
  assert.equal(nodes.get('Wait Before Checking Again').parameters.amount, 75);
  assert.equal(workflow.connections['Wait Before Checking Again'].main[0][0].node, 'Read Apify Run Status');
  const checkStatus = (id, status, now = 1) => runCode('Check Apify Run Status', {
    $: () => ({ first: () => ({ json: receipt }) }),
    $input: { first: () => ({ json: { data: { id, actId, status } } }) },
    Date: { now: () => now },
  })[0].json;
  assert.deepEqual(checkStatus(runId, 'RUNNING'), { runId, runUrl, shouldPoll: true });
  assert.deepEqual(checkStatus(runId, 'SUCCEEDED'), { runId, runUrl, shouldPoll: false });
  assert.throws(() => checkStatus(runId, 'RUNNING', receipt.pollUntil), /Stopped waiting.*PodSampleExistingRun/);
  assert.throws(() => checkStatus(runId, 'ABORTED'), /ABORTED.*PodSampleExistingRun/);
  assert.throws(() => checkStatus('wrong', 'SUCCEEDED'), /expected run/);
  assert.throws(() => runCode('Check Apify Run Status', {
    $: () => ({ first: () => ({ json: receipt }) }),
    $input: { first: () => ({ json: { data: { id: runId, actId: 'wrongActor', status: 'SUCCEEDED' } } }) },
  }), /StructMint Audio/);
});

test('keeps successful chunks and the partial-run flag while ordinary skipped episodes yield no output', () => {
  const expand = (episodes, summary) => checkEpisodeOutput(episodes, summary).expand();
  assert.deepEqual(expand([]), []);
  assert.deepEqual(expand([{ status: 'skipped_watch', ragChunks: [{ text: 'skip' }] }]), []);
  const [result] = expand([{
    status: 'transcribed', title: 'Episode',
    ragChunks: [{ chunkIndex: 0, startSec: 2, endSec: 5, text: 'Transcript' }],
    kvsArtifacts: { vttUrl: 'https://example.test/episode.vtt' },
  }], { chargeLimitReached: true });
  assert.equal(result.json.runId, runId);
  assert.equal(result.json.runUrl, runUrl);
  assert.equal(result.json.chunkId, `${runId}:0:0`);
  assert.equal(result.json.chargeLimitReached, true);
  assert.equal(result.json.text, 'Transcript');
  assert.equal(result.json.startSec, 2);
  assert.equal(result.json.vttUrl, 'https://example.test/episode.vtt');
  const twoEpisodes = [
    { status: 'transcribed', ragChunks: [{ chunkIndex: 0, text: 'First' }] },
    { status: 'transcribed', ragChunks: [{ chunkIndex: 0, text: 'Second' }, { chunkIndex: 1, text: 'Third' }] },
  ];
  const ids = expand(twoEpisodes).map(row => row.json.chunkId);
  assert.deepEqual(ids, [`${runId}:0:0`, `${runId}:1:0`, `${runId}:1:1`]);
  assert.deepEqual(expand(twoEpisodes).map(row => row.json.chunkId), ids);
});

test('recovers transcript text and caption files for an existing episode with RAG disabled', () => {
  const signedUrl = 'https://example.test/caption.srt?signature=fixture';
  const segments = [{ index: 0, startSec: 0, endSec: 2.41, text: 'Hi, please update the CRM record.' }];
  const { receipt, expand } = checkEpisodeOutput([{
    itemId: 'ep1', status: 'transcribed', title: 'Episode 1', ragChunks: [], billedMinutes: 2,
    text: 'Hi, please update the CRM record.',
    segments,
    kvsArtifacts: { srtKey: 'Tập 1.srt', srtUrl: signedUrl, vttKey: 'episode.vtt' },
    markdown: '# Transcript\n',
  }], { itemsTranscribed: 1 });
  const root = `https://api.apify.com/v2/actor-runs/${runId}/key-value-store/records`;
  assert.equal(receipt.runUrl, runUrl);
  assert.equal(receipt.datasetComplete, true);
  assert.deepEqual(receipt.episodes, [{
    itemId: 'ep1', title: 'Episode 1', billedMinutes: 2,
    text: 'Hi, please update the CRM record.',
    segments,
    srt: { key: 'Tập 1.srt', recordUrl: `${root}/T%E1%BA%ADp%201.srt` },
    vtt: { key: 'episode.vtt', recordUrl: `${root}/episode.vtt` },
    markdown: { inlineText: '# Transcript\n' },
    ragChunkCount: 0,
  }]);
  assert.deepEqual(expand(), []);
});

test('explains a verified empty Watch skip using the same namespace', () => {
  const { receipt, expand } = checkEpisodeOutput([], {
    itemsTranscribed: 0, itemsSkippedWatch: 1, itemsFailed: 0, itemsSilent: 0,
    watchStateKey: 'show-weekly', billedEventsTotal: {},
  });

  assert.equal(receipt.watchStateKey, 'show-weekly');
  assert.equal(receipt.itemsSkippedWatch, 1);
  assert.equal(receipt.itemsFailed, 0);
  assert.equal(receipt.itemsSilent, 0);
  assert.deepEqual(receipt.billedEventsTotal, {});
  assert.equal(receipt.datasetComplete, true);
  assert.match(receipt.review, /earlier completed run for this feed and watch namespace/);
  assert.deepEqual(expand(), []);
});

test('keeps delivered caption files and recorded events in a run that hit its cap', () => {
  const events = { 'audio-minute-transcribed': 12 };
  const { receipt, expand } = checkEpisodeOutput([{
    status: 'transcribed', vtt: 'WEBVTT\n', billedMinutes: 12,
  }], {
    itemsTranscribed: 1, itemsFailed: 0, itemsSkippedWatch: 0, itemsSilent: 1,
    chargeLimitReached: true, billedEventsTotal: events,
    totalAudioMinutesTranscribed: 18,
  });

  assert.deepEqual(receipt.billedEventsTotal, events);
  assert.equal(receipt.episodes[0].billedMinutes, 12);
  assert.equal(receipt.episodes[0].text, null);
  assert.equal(receipt.itemsSilent, 1);
  assert.deepEqual(receipt.episodes[0].vtt, { inlineText: 'WEBVTT\n' });
  assert.match(receipt.review, /download any available captions from this run/);
  assert.throws(expand, /charge limit.*PodSampleExistingRun/);
});

test('preserves the absence of billing counts in older Audio records', () => {
  const { receipt } = checkEpisodeOutput([{ status: 'transcribed', billedMinutes: -1 }], {
    itemsTranscribed: 1, billedEventsTotal: { 'audio-minute-transcribed': '15' },
  });
  assert.equal(receipt.itemsSkippedWatch, null);
  assert.equal(receipt.itemsFailed, null);
  assert.equal(receipt.itemsSilent, null);
  assert.equal(receipt.watchStateKey, null);
  assert.equal(receipt.billedEventsTotal, null);
  assert.equal(receipt.episodes[0].billedMinutes, null);
  assert.deepEqual(receipt.episodes[0].segments, []);
  assert.equal(receipt.review, null);
});

test('keeps available captions and rejects vector export when the Dataset is incomplete', () => {
  const { receipt, expand } = checkEpisodeOutput([{
    status: 'transcribed', vtt: 'WEBVTT\n',
    ragChunks: [{ text: 'First episode' }],
  }], { itemsTranscribed: 2 });
  assert.equal(receipt.datasetComplete, false);
  assert.equal(receipt.expectedEpisodes, 2);
  assert.equal(receipt.observedEpisodes, 1);
  assert.deepEqual(receipt.episodes[0].vtt, { inlineText: 'WEBVTT\n' });
  assert.throws(expand, /different episode totals.*PodSampleExistingRun/);
});

test('Audio recovery preserves the run when a read fails and holds downstream RAG output', () => {
  for (const node of ['Read Apify Run Status', 'Read Audio Run Output', 'Read Dataset Rows']) {
    assert.equal(nodes.get(node).onError, 'continueRegularOutput');
    assert.notEqual(nodes.get(node).retryOnFail, true);
  }
  const error = { error: '403 Forbidden' };
  const status = { runId, runUrl, pollUntil: 100 };
  assert.throws(() => runCode('Check Apify Run Status', {
    $: () => ({ first: () => ({ json: status }) }),
    $input: { first: () => ({ json: error }) },
  }), /Could not read the Audio run status.*PodSampleExistingRun/);

  const summaryFailed = checkEpisodeOutput([{
    status: 'transcribed',
    vtt: 'WEBVTT\n',
    ragChunks: [{ text: 'Unverified transcript' }],
  }], {}, { summary: error });
  assert.equal(summaryFailed.receipt.runUrl, runUrl);
  assert.equal(summaryFailed.receipt.outputReadState, 'UNVERIFIED');
  assert.equal(summaryFailed.receipt.chargeLimitReached, null);
  assert.equal(summaryFailed.receipt.datasetComplete, null);
  assert.equal(summaryFailed.receipt.observedEpisodes, 1);
  assert.deepEqual(summaryFailed.receipt.episodes[0].vtt, { inlineText: 'WEBVTT\n' });
  assert.match(summaryFailed.receipt.review, /OUTPUT summary.*original run/);
  assert.throws(summaryFailed.expand, /verify the Audio output.*PodSampleExistingRun/);

  const datasetFailed = checkEpisodeOutput([], {
    itemsTranscribed: 2,
    billedEventsTotal: { 'audio-minute-transcribed': 2 },
  }, { dataset: { error: '429 Too Many Requests' } });
  assert.equal(datasetFailed.receipt.outputReadState, 'UNVERIFIED');
  assert.equal(datasetFailed.receipt.datasetComplete, null);
  assert.equal(datasetFailed.receipt.expectedEpisodes, 2);
  assert.equal(datasetFailed.receipt.observedEpisodes, null);
  assert.deepEqual(datasetFailed.receipt.episodes, []);
  assert.deepEqual(datasetFailed.receipt.billedEventsTotal, { 'audio-minute-transcribed': 2 });
  assert.match(datasetFailed.receipt.review, /Dataset rows.*original run/);
  assert.throws(datasetFailed.expand, /verify the Audio output.*PodSampleExistingRun/);

  const malformed = checkEpisodeOutput([], {}, { summary: {}, dataset: { body: {} } });
  assert.equal(malformed.receipt.outputReadState, 'UNVERIFIED');
  assert.match(malformed.receipt.review, /OUTPUT summary and Dataset rows/);
});

test('surfaces an empty failed or budget-limited run with the original Apify receipt', () => {
  const expand = summary => checkEpisodeOutput([], summary).expand();
  assert.throws(() => expand({ chargeLimitReached: true }), /charge limit.*PodSampleExistingRun/);
  assert.throws(() => expand({ itemsFailed: 1 }), /reported errors.*PodSampleExistingRun/);
  assert.throws(() => expand({ errors: [{ code: 'RSS_UNAVAILABLE' }] }), /reported errors.*PodSampleExistingRun/);
  assert.throws(() => expand({ status: 'NO_INPUT_URLS' }), /no input audio.*PodSampleExistingRun/);
  const withoutFiles = checkEpisodeOutput([{ status: 'transcribed' }], { itemsTranscribed: 1 });
  assert.throws(withoutFiles.expand, /no RAG chunks or caption files.*PodSampleExistingRun/);
  const capped = checkEpisodeOutput([{ status: 'transcribed', vtt: 'WEBVTT\n' }],
    { itemsTranscribed: 1, chargeLimitReached: true });
  assert.deepEqual(capped.receipt.episodes[0].vtt, { inlineText: 'WEBVTT\n' });
  assert.throws(capped.expand, /charge limit.*PodSampleExistingRun/);
  assert.deepEqual(expand({ itemsSkippedWatch: 3 }), []);
});
