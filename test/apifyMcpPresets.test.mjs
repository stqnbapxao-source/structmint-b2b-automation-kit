import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const sizes = {
  'cursor_mcp.json': 15,
  'cursor_mcp_b2b_core.json': 7,
  'mcp_media_audio_pdf_kit.json': 3,
  'mcp_remote_jobs_addon.json': 1,
  'mcp_entity_graph_addon.json': 1,
};

/**
 * Read the one server from an exported MCP preset.
 * @param {string} name File name under the public kit's mcp directory.
 * @returns {object} The exported server configuration.
 * @throws {Error} If the preset cannot be loaded or has an unexpected shape.
 */
function loadServer(name) {
  const document = JSON.parse(readFileSync(new URL(`../mcp/${name}`, import.meta.url)));
  const servers = Object.values(document.mcpServers);
  assert.equal(servers.length, 1);
  return servers[0];
}

test('the public gateway button copies a Claude Code HTTP config with an environment token', async () => {
  const page = createGatewayPage();
  await page.buttons.get('mcp-copy-btn')();

  const copied = JSON.parse(page.clipboard[0]);
  assert.deepEqual(copied.mcpServers['structmint-media-pdf-kit'], {
    type: 'http',
    url: 'https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp',
    headers: { Authorization: 'Bearer ${APIFY_TOKEN}' },
  });
});

test('the public gateway probe uses only tools/list and distinguishes transport and RPC errors', async () => {
  const cases = [
    { reply: new Response(JSON.stringify({ id: 1, result: { tools: [{ name: 'structmint_bulk_media_download' }] } })), expected: /^Gateway returned 1 tool\./ },
    { reply: new Response('{}', { status: 503 }), expected: /^Tool list check failed\. HTTP 503$/ },
    { reply: new Response(JSON.stringify({ id: 1, error: { code: -32601 } })), expected: /^Tool list check failed\./ },
  ];

  for (const { reply, expected } of cases) {
    const page = createGatewayPage(reply);
    await page.buttons.get('mcp-probe-btn')();
    assert.match(page.status.textContent, expected);
    const [{ headers, body }] = page.requests;
    assert.equal(page.requests.length, 1);
    assert.equal(headers.Authorization, undefined);
    assert.equal(JSON.parse(body).method, 'tools/list');
  }
});

/**
 * Load the landing page's gateway controls with local DOM, clipboard and HTTP substitutes.
 * @param {Response} [reply] Response returned by the simulated gateway.
 * @returns {{buttons: Map, clipboard: string[], requests: object[], status: object}} Controls and observations.
 * @throws {Error} If the page script fails to initialize.
 */
function createGatewayPage(reply) {
  const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  const config = html.match(/<code id="mcp-json-code">([\s\S]*?)<\/code>/)[1];
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  const gatewayScript = scripts.find(([, source]) => source.includes('mcp-probe-btn'))?.[1];
  assert.ok(gatewayScript);
  const buttons = new Map();
  const clipboard = [];
  const requests = [];
  const status = { hidden: true, textContent: '' };
  const registerButton = id => ({ addEventListener: (_event, handler) => buttons.set(id, handler) });
  const nodes = {
    'mcp-probe-btn': registerButton('mcp-probe-btn'),
    'mcp-copy-btn': registerButton('mcp-copy-btn'),
    'mcp-probe-out': status,
    'mcp-json-code': { textContent: config },
  };
  runInNewContext(gatewayScript, {
    document: { getElementById: id => nodes[id] },
    navigator: { clipboard: { writeText: async value => { clipboard.push(value); } } },
    fetch: async (_url, options) => { requests.push(options); return reply; },
    AbortSignal,
  });
  return { buttons, clipboard, requests, status };
}

test('catalog discovery links to the token-free stdio preview and a separate capped Actor trial', () => {
  const guide = readFileSync(new URL('../docs/llms.txt', import.meta.url), 'utf8');
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  const offline = guide.split('## Preview Catalog matches offline\n')[1].split('## Try a capped Apify sample')[0];
  const command = offline.match(/archive\/([a-f0-9]{40})\.tar\.gz/);
  assert.ok(command);
  const stdio = JSON.parse(offline.match(/```json\r?\n([\s\S]*?)```/)[1]).mcpServers.structmint;
  assert.equal(stdio.command, 'npx');
  assert.deepEqual(Object.keys(stdio).sort(), ['args', 'command']);
  assert.deepEqual(stdio.args, ['-y', '--ignore-scripts', `https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/archive/${command[1]}.tar.gz`]);
  assert.match(offline, /structmint_catalog_preview/);
  assert.match(guide, /## Try a capped Apify sample[\s\S]*\$0\.01[\s\S]*deduplicate-ecommerce-product-catalog-csv-xlsx/);
  assert.match(readme.split('## Try a sample or use your own data')[1].split('## Live Community')[0], /#preview-catalog-matches-in-local-mcp/);
  assert.match(readme, /#### Preview Catalog matches in local MCP/);
  assert.match(html.split('id="catalog-csv"')[1].split('<form')[0], /#preview-catalog-matches-in-local-mcp/);
  assert.match(html.split('id="apify-samples"')[1].split('<details')[0], /#preview-catalog-matches-in-local-mcp/);
});

test('Apify OAuth presets use exact Actor selectors and contain no bearer fields', () => {
  for (const [file, size] of Object.entries(sizes)) {
    const config = loadServer(file);
    const endpoint = new URL(config.url);
    assert.equal(config.type, 'http');
    assert.deepEqual(Object.keys(config).sort(), ['type', 'url']);
    assert.equal(endpoint.origin, 'https://mcp.apify.com');
    assert.deepEqual([...endpoint.searchParams.keys()], ['tools']);
    const slugs = endpoint.searchParams.get('tools').split(',');
    assert.equal(new Set(slugs).size, size);
    assert.ok(slugs.every(slug => /^structmint\/[a-z0-9-]+$/.test(slug)));
  }
});

test('Claude Desktop stdio uses the same Actor set as the full OAuth preset', () => {
  const desktop = loadServer('claude_desktop_config.json');
  const remote = loadServer('cursor_mcp.json');
  assert.equal(desktop.command, 'npx');
  assert.match(desktop.args[1], /^@apify\/actors-mcp-server@\d+\.\d+\.\d+$/);
  assert.equal(desktop.args[2], '--tools');
  assert.equal(desktop.args[3], new URL(remote.url).searchParams.get('tools'));
  assert.deepEqual(desktop.env, { APIFY_TOKEN: 'YOUR_APIFY_TOKEN' });
});

test('the capped OAuth preset uses the official run tool and documents a one-file budget', () => {
  const config = loadServer('apify_oauth_capped_runs.json');
  assert.deepEqual(config, {
    type: 'http',
    url: 'https://mcp.apify.com?tools=fetch-actor-details,call-actor',
  });

  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const guide = readme.split('#### Apify OAuth with a run budget\n')[1];
  const example = JSON.parse(guide.match(/```json\r?\n([\s\S]*?)```/)[1]);
  assert.equal(example.actor, 'structmint/bulk-file-media-downloader');
  assert.deepEqual(example.callOptions, { memory: 1024, maxTotalChargeUsd: 0.01 });
  assert.equal(example.input.maxFiles, 1);
  assert.equal(example.input.createZipArchive, true);
  assert.equal(example.input.maxTotalChargeUsd, undefined);
});

test('the benchmark referral reaches the budgeted OAuth route before Actor-specific tools', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const landing = readme.split('#### Apify OAuth sign-in\n')[1]?.split('#### Apify OAuth with a run budget')[0];
  assert.ok(landing);
  const capped = landing.indexOf('https://mcp.apify.com?tools=fetch-actor-details,call-actor');
  const direct = landing.indexOf('https://mcp.apify.com?tools=structmint/');
  assert.ok(capped >= 0 && direct > capped);
  const options = landing.slice(0, direct);
  assert.match(options, /#pdf-edition-compare[^\n]*\$0\.02/);
  assert.match(options, /#try-the-12-second-clip-and-retrieve-the-captions[^\n]*\$0\.01/);
  assert.match(options, /#ocr-hybrid-sample[^\n]*\$0\.01/);
  assert.match(options, /#estimate-the-december-8-scale-examples/);
});

test('the main StructMint skill launches the same capped sample and keeps its run ID', () => {
  const skill = readFileSync(new URL('../skills/structmint-automation/SKILL.md', import.meta.url), 'utf8');
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const sample = skill.split('#### Try one image and retrieve the ZIP\n')[1];
  const skillExample = JSON.parse(sample.match(/```json\r?\n([\s\S]*?)```/)[1]);
  const guide = readme.split('#### Apify OAuth with a run budget\n')[1];
  const guideExample = JSON.parse(guide.match(/```json\r?\n([\s\S]*?)```/)[1]);
  assert.equal(skillExample.waitSecs, 0);
  assert.deepEqual(skillExample, guideExample);
  assert.match(sample, /get-actor-run/);
  assert.match(sample, /storages\.keyValueStores\.default\.id/);
  assert.match(sample, /get-key-value-store-record[^\n]*\{"keyValueStoreId":"YOUR_STORE_ID","recordKey":"OUTPUT"\}[^\n]*zipArchiveUrl/);
});

test('the Audio skill caps the 12-second clip and explains how to retrieve captions', () => {
  const skill = readFileSync(new URL('../skills/structmint-audio-whisper-rag/SKILL.md', import.meta.url), 'utf8');
  const sample = skill.split('## Try the 12-second clip and retrieve the captions\n')[1];
  const example = JSON.parse(sample.match(/```json\r?\n([\s\S]*?)```/)[1]);

  assert.equal(example.actor, 'structmint/audio-podcast-transcriber');
  assert.equal(example.waitSecs, 0);
  assert.deepEqual(example.callOptions, { memory: 2048, maxTotalChargeUsd: 0.01 });
  const { mediaUrls, ...input } = example.input;
  assert.equal(mediaUrls.length, 1);
  assert.match(mediaUrls[0], /\/[a-f0-9]{40}\/samples\/sample-podcast-clip\.mp3$/);
  assert.deepEqual(input, {
    maxEpisodesPerFeed: 1,
    modelSize: 'base',
    byokProvider: 'none',
    maxDurationMinutes: 1,
    includeSrt: true,
    includeVtt: true,
    includeMarkdown: true,
    saveFilesToKvs: true,
    includeRagChunks: false,
    watchMode: false,
  });
  assert.match(sample, /get-actor-run.*runId/);
  assert.match(sample, /get-dataset-items.*SRT\/VTT/);
  assert.match(sample, /kvsArtifacts\.srtUrl.*kvsArtifacts\.vttUrl/);
  assert.match(sample, /storages\.datasets\.default\.id.*datasetId/);
  assert.match(sample, /kvsArtifacts\.srtKey.*kvsArtifacts\.vttKey/);
  assert.match(sample, /storages\.keyValueStores\.default\.id.*keyValueStoreId/);
});

test('the PDF skill uses one capped document and checks page-level rows', () => {
  const skill = readFileSync(new URL('../skills/structmint-pdf-ocr-tables/SKILL.md', import.meta.url), 'utf8');
  const sample = skill.split('## Check row order on one digital PDF\n')[1];
  const example = JSON.parse(sample.match(/```json\r?\n([\s\S]*?)```/)[1]);
  const [document] = example.input.pdfUrls;

  assert.equal(example.actor, 'structmint/pdf-structured-tables-watch');
  assert.equal(example.waitSecs, 0);
  assert.deepEqual(example.callOptions, { memory: 512, maxTotalChargeUsd: 0.01 });
  assert.equal(example.input.pdfUrls.length, 1);
  assert.match(document, /\/[a-f0-9]{40}\/samples\/rotated-table-reordered-text\.pdf$/);
  assert.equal(example.input.maxPagesPerPdf, 3);
  assert.equal(example.input.watchMode, false);
  assert.match(sample, /get-actor-run.*runId/);
  assert.match(sample, /get-dataset-items.*pageNumber/);
  assert.ok(sample.includes(document.replace('rotated-table-reordered-text.pdf', 'rotated-table-expected-rows.csv')));
});

test('each skill pins a read-capable stdio archive and routes recovery by connection', () => {
  const skills = ['automation', 'audio-whisper-rag', 'bulk-media-upscaler', 'pdf-ocr-tables'];
  const archive = 'https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/archive/79d3cbb429b11b6d0d826191e2212998a30e8914.tar.gz';
  const previewArchive = 'https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/archive/0bbf65b243ddea103d3db839006d92127f0c0235.tar.gz';

  for (const slug of skills) {
    const skill = readFileSync(new URL(`../skills/structmint-${slug}/SKILL.md`, import.meta.url), 'utf8');
    const configurations = [...skill.matchAll(/```json\r?\n([\s\S]*?)```/g)].map(([, json]) => JSON.parse(json));
    const stdio = configurations.find(config => config.mcpServers?.structmint.command === 'npx');
    const recovery = skill.split('## Retrieve an existing run\n')[1]?.split('\n## ')[0];

    const expectedArgs = slug === 'automation' ? ['-y', '--ignore-scripts', previewArchive] : ['-y', archive];
    assert.deepEqual(stdio?.mcpServers.structmint.args, expectedArgs, slug);
    if (slug === 'automation') {
      const preview = skill.split('## Preview Catalog matches locally\n')[1]?.split('\n## ')[0];
      assert.match(preview, /structmint_catalog_preview.*without an Apify account/);
      assert.match(preview, /deduplicate-ecommerce-product-catalog-csv-xlsx.*\$0\.01/);
    }
    assert.match(recovery, /Apify OAuth, call `get-actor-run` with `runId`/, slug);
    assert.match(recovery, /stdio CLI, call `structmint_read_run` with `actor`.*and `runId`/, slug);
    assert.match(recovery, /hosted StructMint gateway, open the receipt's `runUrl`/, slug);
  }
});
