import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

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

test('the main StructMint skill launches the same capped sample and keeps its run ID', () => {
  const skill = readFileSync(new URL('../skills/structmint-automation/SKILL.md', import.meta.url), 'utf8');
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const sample = skill.split('#### Try one image and retrieve the ZIP\n')[1];
  const skillExample = JSON.parse(sample.match(/```json\r?\n([\s\S]*?)```/)[1]);
  const guide = readme.split('#### Apify OAuth with a run budget\n')[1];
  const guideExample = JSON.parse(guide.match(/```json\r?\n([\s\S]*?)```/)[1]);
  const { waitSecs, ...launch } = skillExample;

  assert.equal(waitSecs, 0);
  assert.deepEqual(launch, guideExample);
  assert.match(sample, /get-actor-run/);
  assert.match(sample, /output\.archive/);
});

test('the Audio skill caps its built-in clip and explains how to retrieve captions', () => {
  const skill = readFileSync(new URL('../skills/structmint-audio-whisper-rag/SKILL.md', import.meta.url), 'utf8');
  const sample = skill.split('## Try the 12-second clip and retrieve the captions\n')[1];
  const example = JSON.parse(sample.match(/```json\r?\n([\s\S]*?)```/)[1]);

  assert.equal(example.actor, 'structmint/audio-podcast-transcriber');
  assert.equal(example.waitSecs, 0);
  assert.deepEqual(example.callOptions, { memory: 1024, maxTotalChargeUsd: 0.05 });
  assert.deepEqual(example.input, {
    useSampleClip: true,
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
