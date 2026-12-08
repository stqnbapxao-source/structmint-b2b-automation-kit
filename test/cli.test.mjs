import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { StructMintCli } from "../dist/cli.js";

const KIT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI_PATH = path.join(KIT_ROOT, "dist", "cli.js");

test("CLI --list renders all 8 StructMint Actors with Store URLs", () => {
	const out = [];
	const cli = new StructMintCli({ stdout: (chunk) => out.push(chunk) });
	const handled = cli.handleCliArgs(["--list"]);
	assert.equal(handled, true);
	const rendered = out.join("");
	assert.match(rendered, /8 MCP tools/);
	assert.match(rendered, /https:\/\/apify\.com\/structmint\/pagespeed-lighthouse-cwv-auditor/);
	assert.match(rendered, /ai-image-upscaler-2x-4x-batch/);
	assert.match(rendered, /https:\/\/structmint-mcp\.denkiz-aurora-web\.workers\.dev\/mcp/);
	assert.match(rendered, /--header "Authorization: Bearer YOUR_APIFY_TOKEN"/);
});

test("Stdio JSON-RPC initialize and tools/list succeed without APIFY_TOKEN", async () => {
	const cli = new StructMintCli({ env: {} });
	const initResp = await cli.handleRpcRequest({
		jsonrpc: "2.0",
		id: 1,
		method: "initialize",
		params: { protocolVersion: "2025-03-26" },
	});
	assert.equal(initResp.id, 1);
	assert.equal(initResp.result.protocolVersion, "2025-03-26");

	const listResp = await cli.handleRpcRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" });
	assert.equal(listResp.result.tools.length, 8);
});

test("tools/call guides missing APIFY_TOKEN cleanly and redacts tokens on HTTP error", async () => {
	const unauthCli = new StructMintCli({ env: {} });
	const missingResp = await unauthCli.executeToolCall("structmint_pagespeed_lighthouse_cwv_auditor", {
		urlsText: "https://example.com",
	});
	assert.equal(missingResp.isError, true);
	assert.match(missingResp.content[0].text, /Missing APIFY_TOKEN/);

	const secret = ["apify", "api", "fixture", "value", "123"].join("_");
	const errCli = new StructMintCli({
		env: { APIFY_TOKEN: secret },
		fetchImpl: async () => new Response(`bad token ${secret}`, { status: 401 }),
	});
	const errResp = await errCli.executeToolCall("structmint_pagespeed_lighthouse_cwv_auditor", {
		urlsText: "https://example.com",
	});
	assert.equal(errResp.isError, true);
	assert.equal(errResp.content[0].text.includes(secret), false);
	assert.match(errResp.content[0].text, /\[REDACTED\]/);
});

test("Compiled binary runs --mcp-config cleanly via child process", () => {
	const res = spawnSync("node", [CLI_PATH, "--mcp-config"], { encoding: "utf-8" });
	assert.equal(res.status, 0);
	const parsed = JSON.parse(res.stdout);
	assert.deepEqual(parsed.mcpServers["structmint-remote"], {
		type: "http",
		url: "https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp",
		headers: { Authorization: "Bearer YOUR_APIFY_TOKEN" },
	});
	assert.deepEqual(parsed.mcpServers["structmint-stdio"].args, [
		"-y",
		"https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/archive/refs/heads/main.tar.gz",
	]);
});

test("CLI sends structured Bulk Media Actor URLs while keeping the caller's existing list format", async () => {
	const payloads = [];
	const cli = new StructMintCli({
		env: { APIFY_TOKEN: "local-fixture" },
		fetchImpl: async (_url, init) => {
			payloads.push(JSON.parse(init.body));
			return Response.json([]);
		},
	});
	const url = "https://example.com/still.webp";
	const result = await cli.executeToolCall("structmint_bulk_media_download", { urls: [url], maxTotalChargeUsd: 0.01 });
	assert.equal(result.isError, undefined);
	assert.deepEqual(payloads, [{ urls: [{ url }], maxTotalChargeUsd: 0.01 }]);
});
