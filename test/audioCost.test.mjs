import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { formatActorCharge } from '../docs/actor-charge-format.mjs';

const page = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
const script = page.match(/<script id="audio-cost-script" type="module">\s*import \{ formatActorCharge \} from '\.\/actor-charge-format\.mjs';([\s\S]*?)<\/script>/)?.[1];
assert.ok(script, 'The published Audio estimator imports its formatter');

/**
 * Runs the published Audio estimator with a minimal form and table representation.
 * @param {object} options Values for one Audio run estimate and optional file URLs.
 * @returns {object} Displayed charges and the prepared Audio input if requested.
 * @throws {Error} If the estimator cannot render with the supplied controls.
 */
function estimate({ durations, engine = 'local', tier = 'free', memoryGb = '2', includeRag = false, maxDurationMinutes = '60', largestFileMiB = '', timeoutSecs = '', urls, provider = 'groq', nextDurations, audioSource = 'files', watchNamespace = '', useVerifiedExample = false, hash = '', exampleAction, rssExport }) {
  const rows = ['start', 'minute', 'rag'].map(event => ({ dataset: { event }, cells: [null, {}, {}, {}] }));
  const listeners = {};
  const form = {
    hidden: true,
    elements: {
      durations: { value: durations }, engine: { value: engine }, tier: { value: tier },
      memoryGb: { value: memoryGb }, includeRag: { checked: includeRag },
      maxDurationMinutes: { value: maxDurationMinutes },
      largestFileMiB: { value: largestFileMiB }, timeoutSecs: { value: timeoutSecs },
      mediaUrls: { value: urls ?? '' }, audioSource: { value: audioSource }, provider: { value: provider }, runInput: { value: '' },
      watchNamespace: { value: watchNamespace }, makeUrl: { value: '' }, mcpInput: { value: '' },
    },
    addEventListener: (type, handler) => { listeners[type] = handler; },
    requestSubmit() { listeners.submit({ preventDefault() {} }); },
  };
  const total = {};
  const error = {};
  const runStatus = {};
  const runResult = {};
  const mcpResult = {};
  const runOptions = {};
  const runProvider = {};
  const openAiRetirement = {};
  const runUrlsLabel = {};
  const runSourceNotes = {};
  const runConfig = { open: false };
  const rssSource = { value: rssExport ?? '' };
  const rssStatus = {};
  const rssLoad = { addEventListener: (type, handler) => { listeners.rssLoad = handler; } };
  const verifiedExample = { addEventListener: (type, handler) => { listeners.verifiedExample = handler; } };
  const clipLoad = { hidden: true, addEventListener: (type, handler) => { listeners.clipLoad = handler; } };
  const runCopy = { addEventListener: () => {} };
  const selectors = new Map([
    ['#audio-cost-form', form], ['#audio-cost-total', total], ['#audio-cost-error', error],
    ['#audio-run-status', runStatus], ['#audio-run-result', runResult], ['#audio-run-options', runOptions],
    ['#audio-run-provider', runProvider], ['#audio-run-copy', runCopy],
    ['#audio-openai-retirement', openAiRetirement],
    ['#audio-make-copy', runCopy], ['#audio-mcp-copy', runCopy], ['#audio-mcp-result', mcpResult],
    ['#audio-run-urls-label', runUrlsLabel], ['#audio-run-source-notes', runSourceNotes],
    ['#audio-rss-export', rssSource], ['#audio-rss-export-status', rssStatus],
    ['#audio-rss-export-load', rssLoad], ['#audio-run-config', runConfig], ['#audio-verified-example', verifiedExample], ['#audio-clip-load', clipLoad],
  ]);
  const window = { location: { hash }, addEventListener: (type, handler) => { listeners[type] = handler; } };
  runInNewContext(script, {
    formatActorCharge,
    document: { querySelector: selector => selectors.get(selector), querySelectorAll: () => rows },
    URL,
    window,
  });
  assert.equal(form.hidden, false);
  assert.equal(clipLoad.hidden, false);
  if (rssExport !== undefined) listeners.rssLoad();
  else if (useVerifiedExample) listeners.verifiedExample();
  else if (exampleAction === 'clip-button') listeners.clipLoad();
  else if (exampleAction === 'clip-link') {
    window.location.hash = '#audio-clip-example';
    listeners.hashchange();
  } else if (urls !== undefined && hash !== '#audio-clip-example') form.requestSubmit();
  if (nextDurations !== undefined) {
    form.elements.durations.value = nextDurations;
    listeners.input();
  }
  return {
    total: total.textContent,
    valid: error.hidden,
    error: error.textContent,
    input: form.elements.runInput.value ? JSON.parse(form.elements.runInput.value) : null,
    makeUrl: form.elements.makeUrl.value,
    mcpInput: form.elements.mcpInput.value ? JSON.parse(form.elements.mcpInput.value) : null,
    mcpHidden: mcpResult.hidden,
    runHidden: runResult.hidden,
    runConfigOpen: runConfig.open,
    providerHidden: runProvider.hidden,
    openAiRetirementHidden: openAiRetirement.hidden,
    runStatus: runStatus.textContent,
    rssStatus: rssStatus.textContent,
    runOptions: runOptions.textContent,
    runUrlsLabel: runUrlsLabel.textContent,
    rows: Object.fromEntries(rows.map(row => [row.dataset.event, row.cells.slice(1).map(cell => cell.textContent)])),
  };
}

test('matches the no-key clip and the D-04 4 GB RAG quote at each tier', () => {
  assert.equal(estimate({ durations: '0:12' }).total, '$0.00560');
  for (const [tier, total] of [['free', '$0.34020'], ['bronze', '$0.33920'], ['silver', '$0.30870'], ['gold', '$0.27820']]) {
    assert.equal(estimate({ durations: '59:07', tier, memoryGb: '4', includeRag: true }).total, total);
  }
});

test('links the captions preview to the capped single-episode RSS example', () => {
  const preview = page.split('id="audio-example-output"')[1].split('</li>')[0];
  assert.match(preview, /href="#audio-rss-example"/);
  const rss = page.split('id="audio-rss-example"')[1].split('</p>')[0];
  assert.match(rss, /audio-podcast-transcriber\/examples\/podcast-rss-to-transcript-and-rag-chunks/);
  assert.match(rss, /\$0\.02/);
  assert.match(rss, /3-minute run timeout/);
  assert.ok(rss.includes(estimate({ durations: '0:12', includeRag: true }).total));
});

test('loads the verified 59-minute run at the selected pricing tier', () => {
  assert.match(page, /href="#audio-cost" id="audio-verified-example"/);
  const result = estimate({
    durations: '12:00', engine: 'byok', tier: 'silver', memoryGb: '1', largestFileMiB: '300',
    audioSource: 'feed', watchNamespace: 'other-podcast', useVerifiedExample: true,
  });
  assert.equal(result.runConfigOpen, true);
  assert.equal(result.runHidden, false);
  assert.deepEqual(result.input.mediaUrls, [
    'https://archive.org/download/iliad_of_homer_1011_librivox/theiliadofhomer_02_homer.mp3',
  ]);
  assert.equal(result.input.modelSize, 'base');
  assert.equal(result.input.byokProvider, 'none');
  assert.equal(result.input.maxDurationMinutes, 70);
  assert.equal(result.input.maxFileSizeMb, undefined);
  assert.equal(result.input.includeSrt && result.input.includeVtt && result.input.includeRagChunks, true);
  assert.equal(result.input.watchMode, false);
  assert.equal(result.input.watchNamespace, undefined);
  assert.equal(result.total, '$0.30870');
  const launcher = new URL(result.makeUrl);
  assert.equal(launcher.searchParams.get('memory'), '4096');
  assert.equal(launcher.searchParams.get('maxTotalChargeUsd'), '0.31');
  assert.equal(launcher.searchParams.get('timeout'), '2400');
  assert.match(result.runOptions, /Timeout to 2400 seconds/);
  const free = estimate({ durations: '60:00', useVerifiedExample: true });
  assert.equal(free.total, '$0.34020');
  assert.equal(new URL(free.makeUrl).searchParams.get('maxTotalChargeUsd'), '0.35');
  assert.equal(free.mcpHidden, false);
  assert.deepEqual(free.mcpInput, {
    actor: 'structmint/audio-podcast-transcriber',
    input: free.input,
    waitSecs: 0,
    callOptions: { memory: 4096, maxTotalChargeUsd: 0.35, timeout: 2400 },
  });
  assert.deepEqual(result.mcpInput.callOptions, { memory: 4096, maxTotalChargeUsd: 0.31, timeout: 2400 });
});

test('loads the caption clip from a direct link, an in-page link, or the sample button', () => {
  const clipInput = page.match(/id="audio-sample-input"[^>]*>([\s\S]*?)<\/textarea>/)?.[1];
  assert.ok(clipInput);
  for (const action of [{ hash: '#audio-clip-example' }, { exampleAction: 'clip-link' }, { exampleAction: 'clip-button' }]) {
    const result = estimate({
      durations: '75:00', urls: 'https://example.com/feed.xml', engine: 'byok',
      audioSource: 'feed', watchNamespace: 'previous-podcast', includeRag: true,
      memoryGb: '4', largestFileMiB: '400', ...action,
    });
    assert.equal(result.runConfigOpen, true);
    assert.equal(result.runHidden, false);
    assert.equal(result.total, '$0.00560');
    assert.deepEqual(result.input, {
      ...JSON.parse(clipInput),
      maxEpisodesPerFeed: 1,
      maxDurationMinutes: 1,
      saveFilesToKvs: true,
      watchMode: false,
    });
    const launcher = new URL(result.makeUrl);
    assert.equal(launcher.searchParams.get('memory'), '2048');
    assert.equal(launcher.searchParams.get('maxTotalChargeUsd'), '0.01');
    assert.deepEqual(result.mcpInput.input, result.input);
    assert.equal(launcher.searchParams.get('timeout'), '180');
    assert.match(result.runOptions, /Timeout to 180 seconds/);
    assert.deepEqual(result.mcpInput.callOptions, { memory: 2048, maxTotalChargeUsd: 0.01, timeout: 180 });
  }
});

test('shows the OpenAI retirement note only for OpenAI BYOK without changing the quote', () => {
  const options = { durations: '0:12', urls: 'https://example.test/episode.mp3' };
  for (const provider of ['groq', 'openai', 'deepgram']) {
    const result = estimate({ ...options, engine: 'byok', provider });
    assert.equal(result.openAiRetirementHidden, provider !== 'openai');
    assert.equal(result.total, '$0.00260');
    assert.equal(result.input.byokProvider, provider);
    assert.equal(result.mcpHidden, true);
    assert.equal(result.mcpInput, null);
  }
  assert.equal(estimate({ ...options, provider: 'openai' }).openAiRetirementHidden, true);
  assert.match(page, /id="audio-openai-retirement"[^>]+hidden>.*February 26, 2027/);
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

test('retains the default limit or includes sufficient download size for a declared larger source', () => {
  const options = { durations: '60:00', urls: 'https://example.test/hour.wav' };
  assert.equal(estimate({ ...options, largestFileMiB: '149.99' }).input.maxFileSizeMb, undefined);
  const larger = estimate({ ...options, largestFileMiB: '230.25' });
  assert.equal(larger.input.maxFileSizeMb, 231);
  assert.match(larger.runOptions, /231 MiB/);
  assert.equal(larger.total, '$0.33010');
  assert.equal(estimate({ ...options, largestFileMiB: '500' }).input.maxFileSizeMb, 500);
});

test('rejects unprocessable or invalid size before generating a launch configuration', () => {
  const options = { durations: '60:00', urls: 'https://example.test/hour.wav' };
  for (const largestFileMiB of ['500.01', '-1', 'not-a-number', '0']) {
    const result = estimate({ ...options, largestFileMiB });
    assert.equal(result.input, null);
    assert.equal(result.makeUrl, '');
    assert.match(result.runStatus, /file size.*500 MiB/);
  }
});

test('prepares the run using the same duration ceiling, model, RAG selection and RAM as the quote', () => {
  const urls = 'https://example.com/episode.mp3';
  const result = estimate({ durations: '59:07', urls, memoryGb: '4', includeRag: true });
  assert.equal(result.total, '$0.34020');
  assert.equal(result.runHidden, false);
  assert.equal(result.providerHidden, true);
  assert.deepEqual(result.input, {
    mediaUrls: [urls], maxEpisodesPerFeed: 1, modelSize: 'base', byokProvider: 'none', maxDurationMinutes: 60,
    includeSrt: true, includeVtt: true, includeMarkdown: true, saveFilesToKvs: true,
    includeRagChunks: true, watchMode: false,
  });
  assert.match(result.runOptions, /4 GB.*\$0\.35/);

  const small = estimate({ engine: 'hq', durations: '9:59', urls, maxDurationMinutes: '120' });
  assert.equal(small.input.modelSize, 'small');
  assert.equal(small.input.maxDurationMinutes, 10);
  assert.equal(small.input.includeRagChunks, false);

  const byok = estimate({ engine: 'byok', provider: 'deepgram', durations: '0:12', urls });
  assert.equal(byok.providerHidden, false);
  assert.equal(byok.input.byokProvider, 'deepgram');
  assert.equal(Object.hasOwn(byok.input, 'byokApiKey'), false);
  assert.match(byok.runOptions, /\$0\.01.*Enter your provider key in Apify/);
});

test('makes a trial reusable in the same watch history only when a namespace is supplied', () => {
  const options = { durations: '0:12', urls: 'https://example.com/show.xml', audioSource: 'feed' };
  const oneTime = estimate(options);
  const recurring = estimate({ ...options, watchNamespace: '  Example.Show_001  ' });
  assert.equal(oneTime.input.watchMode, false);
  assert.equal(oneTime.input.watchNamespace, undefined);
  assert.equal(recurring.total, oneTime.total);
  assert.equal(recurring.input.watchMode, true);
  assert.equal(recurring.input.onlyNew, true);
  assert.equal(recurring.input.watchNamespace, 'Example.Show_001');
  assert.deepEqual(recurring.input.rssFeedUrls, [options.urls]);
  assert.match(recurring.runStatus, /Keep this namespace/);
  assert.equal(estimate({ ...options, watchNamespace: 'x' }).input.watchNamespace, 'x');
  assert.equal(estimate({ ...options, watchNamespace: 'x'.repeat(64) }).input.watchNamespace.length, 64);
  for (const watchNamespace of ['my show', 'x'.repeat(65), 'bad/name', '-']) {
    const rejected = estimate({ ...options, watchNamespace });
    assert.equal(rejected.input, null);
    assert.equal(rejected.runHidden, true);
    assert.match(rejected.runStatus, /watch namespace/);
  }
});

test('transfers the quoted memory and cap to a credential-free Make launch URL', () => {
  const urls = 'https://example.com/show.xml';
  for (const [memoryGb, memory] of [['1', '1024'], ['2', '2048'], ['4', '4096']]) {
    const result = estimate({ urls, durations: '59:07', audioSource: 'feed', memoryGb, includeRag: true, watchNamespace: 'show-001' });
    const request = new URL(result.makeUrl);
    assert.equal(request.origin, 'https://api.apify.com');
    assert.equal(request.pathname, '/v2/actors/structmint~audio-podcast-transcriber/runs');
    assert.deepEqual([...request.searchParams], [['memory', memory], ['maxTotalChargeUsd', '0.35']]);
    assert.equal(result.input.watchNamespace, 'show-001');
    assert.equal(result.input.includeRagChunks, true);
    assert.deepEqual(result.mcpInput.input, result.input);
    assert.deepEqual(result.mcpInput.callOptions, { memory: Number(memory), maxTotalChargeUsd: 0.35 });
  }
  const clip = estimate({ urls, durations: '0:12', engine: 'byok' });
  assert.equal(new URL(clip.makeUrl).searchParams.get('maxTotalChargeUsd'), '0.01');
  assert.equal(estimate({ urls: 'bad', durations: '0:12' }).makeUrl, '');
});

test('prepares an optional Actor timeout consistently without changing its event estimate', () => {
  const source = { urls: 'https://example.test/audio.mp3', durations: '59:07' };
  const existing = estimate(source);
  assert.equal(new URL(existing.makeUrl).searchParams.has('timeout'), false);
  const configured = estimate({ ...source, timeoutSecs: '1500' });
  assert.equal(configured.total, existing.total);
  assert.equal(configured.input.timeout, undefined);
  assert.equal(configured.mcpInput.callOptions.timeout, 1500);
  assert.equal(new URL(configured.makeUrl).searchParams.get('timeout'), '1500');
  assert.match(configured.runOptions, /Timeout to 1500 seconds/);

  const unlimited = estimate({ ...source, timeoutSecs: '0' });
  assert.equal(new URL(unlimited.makeUrl).searchParams.get('timeout'), '0');
  assert.equal(unlimited.mcpInput.callOptions.timeout, 0);
  assert.match(unlimited.runOptions, /Timeout to 0 for no run time limit/);
  for (const timeoutSecs of ['-120', '10.5']) {
    const result = estimate({ ...source, timeoutSecs });
    assert.equal(result.valid, false);
    assert.match(result.runStatus, /timeout in whole seconds/i);
    assert.equal(result.makeUrl, '');
    assert.equal(result.mcpInput, null);
  }
});

test('rejects mismatched or duplicate file URLs and clears prepared input when the quote changes', () => {
  const urls = 'https://example.com/episode.mp3';
  assert.match(estimate({ durations: '0:12\n0:12', urls }).runStatus, /exactly 2/);
  assert.match(estimate({ durations: '0:12\n0:12', urls: urls + '\n' + urls + '#chapter' }).runStatus, /once/);
  assert.match(estimate({ durations: '0:12', urls: 'https://user:password@example.com/file.mp3' }).runStatus, /without credentials/);
  const changed = estimate({ durations: '0:12', urls, nextDurations: '1:12' });
  assert.equal(changed.input, null);
  assert.equal(changed.makeUrl, '');
  assert.equal(changed.mcpInput, null);
  assert.equal(changed.mcpHidden, true);
  assert.equal(changed.runHidden, true);
});

test('prepares an Apple Podcasts show as a feed with the quoted number of episodes', () => {
  const show = 'https://podcasts.apple.com/us/podcast/example/id1200361736';
  const options = { durations: '0:12\n1:01', urls: show };
  const result = estimate({ ...options, audioSource: 'feed' });
  assert.match(result.runUrlsLabel, /Apple Podcasts show/);
  assert.deepEqual(result.input.rssFeedUrls, [show]);
  assert.equal(result.input.maxEpisodesPerFeed, 2);
  const wrongMode = estimate({ durations: '0:12', urls: show });
  assert.equal(wrongMode.input, null);
  assert.match(wrongMode.runStatus, /select Apple Podcasts show/);
});

test('prepares one Apple Podcasts episode and prevents quoting it as multiple episodes', () => {
  const episode = 'https://podcasts.apple.com/us/podcast/example/id1200361736?i=1000675092345';
  const single = estimate({ durations: '0:12', urls: episode });
  assert.deepEqual(single.input.mediaUrls, [episode]);
  assert.equal(new URL(single.makeUrl).searchParams.get('maxTotalChargeUsd'), '0.01');
  const previousSingleFeed = estimate({ durations: '0:12', urls: episode, audioSource: 'feed' });
  assert.equal(previousSingleFeed.input.maxEpisodesPerFeed, 1);
  const multiple = estimate({ durations: '0:12\n1:01', urls: episode, audioSource: 'feed' });
  assert.equal(multiple.input, null);
  assert.equal(multiple.makeUrl, '');
  assert.match(multiple.runStatus, /a single episode/);
  for (const badUrl of [episode.replace('i=1000675092345', 'i=wrong'), 'https://podcasts.apple.com/us/browse']) {
    const invalid = estimate({ durations: '0:12', urls: badUrl });
    assert.equal(invalid.input, null);
    assert.match(invalid.runStatus, /Copy an Apple Podcasts show or episode link/);
  }
});

test('uses the quoted episode count as the limit for a single RSS or Atom feed', () => {
  const feed = 'https://example.test/podcast.xml';
  const result = estimate({ audioSource: 'feed', durations: '0:12\n1:01', urls: feed, includeRag: true });
  assert.equal(result.total, '$0.03660');
  assert.match(result.runUrlsLabel, /RSS or Atom feed URL/);
  assert.deepEqual(result.input, {
    rssFeedUrls: [feed], maxEpisodesPerFeed: 2, modelSize: 'base', byokProvider: 'none', maxDurationMinutes: 60,
    includeSrt: true, includeVtt: true, includeMarkdown: true, saveFilesToKvs: true,
    includeRagChunks: true, watchMode: false,
  });
  assert.match(result.runOptions, /\$0\.04/);
  assert.equal(estimate({ audioSource: 'feed', durations: '0:12', urls: feed }).input.maxEpisodesPerFeed, 1);
  assert.equal(estimate({ audioSource: 'feed', durations: '0:12\n'.repeat(50), urls: feed }).input.maxEpisodesPerFeed, 50);
  const oversized = estimate({ audioSource: 'feed', durations: '0:12\n'.repeat(51), urls: feed });
  assert.equal(oversized.total, '—');
  assert.match(oversized.runStatus, /up to 50 episode durations/);
  const multiple = estimate({ audioSource: 'feed', durations: '0:12', urls: feed + '\nhttps://example.test/other.xml' });
  assert.equal(multiple.input, null);
  assert.match(multiple.runStatus, /one public podcast feed URL/);
});


test('loads saved RSS episode URLs and their exact quoted durations without fetching the feed', () => {
  const clip = 'https://example.test/clip.mp3';
  const episode = 'https://example.test/episode.mp3';
  const rssExport = JSON.stringify([
    { enclosureAudioUrl: null, durationRaw: null },
    { enclosureAudioUrl: clip, durationRaw: '00:00:11' },
    { enclosureAudioUrl: episode, durationRaw: '3601' },
    { enclosureAudioUrl: clip, durationRaw: '11' },
    { enclosureAudioUrl: 'https://example.test/unknown.mp3', durationRaw: null },
  ]);
  const result = estimate({ durations: '0:12', rssExport, audioSource: 'feed', maxDurationMinutes: '90', tier: 'bronze' });
  assert.deepEqual(result.input.mediaUrls, [clip, episode]);
  assert.equal(result.input.rssFeedUrls, undefined);
  assert.equal(result.total, '$0.34110');
  assert.equal(new URL(result.makeUrl).searchParams.get('maxTotalChargeUsd'), '0.35');
  assert.match(result.rssStatus, /Loaded 2 episodes.*1 entry needs a valid URL or duration/);
  const limited = estimate({ durations: '0:12', rssExport, maxDurationMinutes: '60' });
  assert.equal(limited.input, null);
  assert.match(limited.runStatus, /exceeds the 60-minute limit/);
  const noAudio = estimate({ durations: '0:12', rssExport: '[{"enclosureAudioUrl":null}]' });
  assert.equal(noAudio.input, null);
  assert.match(noAudio.rssStatus, /No episodes with a usable enclosure URL and duration/);
});

test('quotes one episode at its longest reported duration when RSS export rows disagree', () => {
  const clip = 'https://example.test/repeated.mp3';
  const second = 'https://example.test/second.mp3';
  const rssExport = JSON.stringify([
    { enclosureAudioUrl: clip + '#player', durationRaw: '11' },
    { enclosureAudioUrl: second, durationRaw: '0:12' },
    { enclosureAudioUrl: clip, durationRaw: '2:01' },
    { enclosureAudioUrl: clip, durationRaw: '55' },
    { enclosureAudioUrl: null, durationRaw: null },
    { enclosureAudioUrl: 'https://example.test/unknown.mp3', durationRaw: null },
  ]);
  const result = estimate({ durations: '0:12', rssExport, includeRag: true });
  assert.deepEqual(result.input.mediaUrls, [clip, second]);
  assert.equal(result.total, '$0.04210');
  assert.equal(new URL(result.makeUrl).searchParams.get('maxTotalChargeUsd'), '0.05');
  assert.equal(result.mcpInput.callOptions.maxTotalChargeUsd, 0.05);
  assert.match(result.rssStatus, /Loaded 2 episodes/);
  assert.match(result.rssStatus, /1 entry without an audio URL/);
  assert.match(result.rssStatus, /1 entry needs a valid URL or duration/);
  assert.match(result.rssStatus, /longest listed duration for 1 repeated URL/);
});

test('prices hour-format and bare-second durations per file', () => {
  const quote = estimate({ durations: '1:00:00\n1:00:01\n11', maxDurationMinutes: '90' });
  assert.equal(quote.total, '$0.67110');
  assert.equal(estimate({ durations: '1:61:00' }).valid, false);
});
