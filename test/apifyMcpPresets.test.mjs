import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const sizes = {
  'cursor_mcp.json': 14,
  'cursor_mcp_b2b_core.json': 6,
  'mcp_media_audio_pdf_kit.json': 3,
};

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

test('catalog discovery links to the token-free preview, Glama backlink, and modular docs', () => {
  const guide = readFileSync(new URL('../docs/llms.txt', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  assert.ok(statSync(new URL('../README.md', import.meta.url)).size < 22_000, 'README.md must stay under 22 KB');
  assert.ok(statSync(new URL('../docs/llms.txt', import.meta.url)).size < 10_000, 'llms.txt must stay under 10 KB');
  assert.ok(statSync(new URL('../AGENTS.md', import.meta.url)).size < 3_500, 'AGENTS.md must stay under 3.5 KB');
  assert.match(guide, /structmint_catalog_preview/);
  assert.match(guide, /pdf-table-diff[\s\S]*csv-sku-guard[\s\S]*font-fallback-audit[\s\S]*podcast-rag-chunker/);
  assert.match(guide, /sitemap-diff-crawl-security-audit/);
  assert.match(guide, /## Try a capped Apify sample[\s\S]*\$0\.01[\s\S]*deduplicate-ecommerce-product-catalog-csv-xlsx/);
  assert.match(html, /"@type":\s*"FAQPage"/);
  assert.match(html, /https:\/\/glama\.ai\/mcp\/connectors\/io\.github\.stqnbapxao-source\/structmint-media-pdf-mcp/);
  assert.match(html.split('id="catalog-csv"')[1].split('<form')[0], /#preview-catalog-matches-in-local-mcp/);
  assert.match(html.split('id="apify-samples"')[1].split('<details')[0], /#preview-catalog-matches-in-local-mcp/);
});

test('Apify OAuth presets exclude frozen Group D Jobs/ATS slugs and contain no bearer fields', () => {
  for (const [file, size] of Object.entries(sizes)) {
    const config = loadServer(file);
    const endpoint = new URL(config.url);
    assert.equal(config.type, 'http');
    assert.deepEqual(Object.keys(config).sort(), ['type', 'url']);
    assert.equal(endpoint.origin, 'https://mcp.apify.com');
    assert.deepEqual([...endpoint.searchParams.keys()], ['tools']);
    const slugs = endpoint.searchParams.get('tools').split(',');
    assert.equal(new Set(slugs).size, size, file);
    assert.ok(slugs.every(slug => /^structmint\/[a-z0-9-]+$/.test(slug)));
    assert.ok(slugs.every(slug => !/(lever|ashby|greenhouse|sec-edgar|remote-jobs|b2b-email|phone-e164)/.test(slug)), file);
  }
});

test('Claude Desktop, Claude Code, Codex, and Antigravity configs expose clean v1.4.0 presets', () => {
  const desktop = loadServer('claude_desktop_config.json');
  assert.equal(desktop.command, 'npx');
  assert.deepEqual(desktop.args, ['-y', '@structmint/mcp-server']);
  assert.deepEqual(desktop.env, { APIFY_TOKEN: 'YOUR_APIFY_TOKEN' });

  const claudeCode = loadServer('claude_code_mcp.json');
  assert.equal(claudeCode.type, 'http');
  assert.equal(claudeCode.url, 'https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp?profile=vibecoder');

  const codexToml = readFileSync(new URL('../mcp/codex_config.toml', import.meta.url), 'utf8');
  assert.match(codexToml, /tool_timeout_sec = 180/);
  assert.match(codexToml, /bearer_token_env_var = "APIFY_TOKEN"/);
  assert.match(codexToml, /structmint_sitemap_diff_security_audit/);

  const rootMcp = JSON.parse(readFileSync(new URL('../.mcp.json', import.meta.url), 'utf8'));
  assert.equal(rootMcp.mcpServers.structmint.type, 'http');
  const agyMcp = JSON.parse(readFileSync(new URL('../mcp_config.json', import.meta.url), 'utf8'));
  assert.equal(agyMcp.mcpServers.mcp.url, 'https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp');
});

test('the capped OAuth preset uses the official run tool and documents a one-file budget', () => {
  const config = loadServer('apify_oauth_capped_runs.json');
  assert.deepEqual(config, {
    type: 'http',
    url: 'https://mcp.apify.com?tools=fetch-actor-details,call-actor',
  });

  const guide = readFileSync(new URL('../docs/mcp-setup.md', import.meta.url), 'utf8').split('### Apify OAuth with a run budget\n')[1];
  const example = JSON.parse(guide.match(/```json\r?\n([\s\S]*?)```/)[1]);
  assert.equal(example.actor, 'structmint/bulk-file-media-downloader');
  assert.deepEqual(example.callOptions, { memory: 1024, maxTotalChargeUsd: 0.01 });
  assert.equal(example.input.maxFiles, 1);
  assert.equal(example.input.createZipArchive, true);
  assert.equal(example.input.maxTotalChargeUsd, undefined);
});

test('all 7 Agent Skills pass v1.4.0 metadata, negative boundary, Cost Gate, and openai.yaml checks', () => {
  const skills = [
    'structmint-automation',
    'structmint-pdf-ocr-tables',
    'structmint-bulk-media-upscaler',
    'structmint-audio-whisper-rag',
    'structmint-font-fallback',
    'structmint-sitemap-security-audit',
    'structmint-cwv-lighthouse',
  ];
  for (const slug of skills) {
    const skill = readFileSync(new URL(`../skills/${slug}/SKILL.md`, import.meta.url), 'utf8');
    assert.match(skill, new RegExp(`^name: ${slug}$`, 'm'));
    assert.match(skill, /version: "1\.4\.0"/);
    assert.match(skill, /^compatibility:/m);
    assert.match(skill, /Use when/);
    assert.match(skill, /Do NOT use/);
    assert.match(skill, /Cost Gate/);
    const openaiYaml = readFileSync(new URL(`../skills/${slug}/agents/openai.yaml`, import.meta.url), 'utf8');
    assert.match(openaiYaml, /allow_implicit_invocation: true/);
    assert.match(openaiYaml, /type: "mcp"/);
  }
});
