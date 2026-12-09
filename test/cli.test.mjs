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
		fetchImpl: async () => {
			throw new Error(`transport rejected ${secret}`);
		},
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

test("CLI starts one capped Bulk Media run and returns its receipt with the result", async () => {
	const calls = [];
	const cli = new StructMintCli({
		env: { APIFY_TOKEN: "local-fixture" },
		fetchImpl: async (url, init) => {
			const { pathname, searchParams } = new URL(url);
			calls.push({ pathname, method: init?.method ?? "GET" });
			if (init?.method === "POST") {
				assert.match(pathname, /\/actors\/structmint~bulk-file-media-downloader\/runs$/);
				assert.equal(searchParams.get("maxTotalChargeUsd"), "0.01");
				assert.equal(searchParams.get("waitForFinish"), "0");
				assert.deepEqual(JSON.parse(init.body), { urls: [{ url: "https://example.com/still.webp" }], maxTotalChargeUsd: 0.01 });
				return Response.json({ data: { id: "bulkRun", status: "READY" } });
			}
			if (pathname.endsWith("/dataset/items")) return Response.json([{ status: "downloaded" }]);
			if (pathname.endsWith("/OUTPUT")) return Response.json({ zipArchiveKey: "ARCHIVE.zip" });
			assert.equal(searchParams.get("waitForFinish"), "25");
			return Response.json({ data: { id: "bulkRun", status: "SUCCEEDED" } });
		},
	});
	const url = "https://example.com/still.webp";
	const result = await cli.executeToolCall("structmint_bulk_media_download", { urls: [url], maxTotalChargeUsd: 0.01 });
	assert.equal(result.isError, undefined);
	const resultBody = JSON.parse(result.content[0].text);
	assert.equal(resultBody.runId, "bulkRun");
	assert.equal(resultBody.outputState, "COMPLETE");
	assert.equal(resultBody.itemCount, 1);
	assert.equal(resultBody.output.zipArchiveKey, "ARCHIVE.zip");
	assert.deepEqual(calls.map(({ method }) => method), ["POST", "GET", "GET", "GET"]);
});

test("CLI rejects explicit invalid caps without making any requests", async () => {
	let requests = 0;
	const cli = new StructMintCli({
		env: { APIFY_TOKEN: "local-fixture" },
		/** Record any unexpected Apify request. @returns {Promise<Response>} Dummy response. */
		fetchImpl: async () => {
			requests++;
			return new Response(null, { status: 400 });
		},
	});
	for (const cap of ["0.01", null, true, 0, -1, 0.005, Infinity, NaN, 51]) {
		const invalid = await cli.executeToolCall("structmint_dedupe_merge_dataset", { maxTotalChargeUsd: cap });
		assert.equal(invalid.isError, true);
		assert.match(invalid.content[0].text, /JSON number from 0\.01 to 50 USD.*No Apify run was started/);
	}
	const nested = await cli.executeToolCall("structmint_dedupe_merge_dataset", {
		maxTotalChargeUsd: 0.25, extraInput: { maxTotalChargeUsd: "0.01" },
	});
	assert.equal(nested.isError, true);
	assert.equal(requests, 0);
});

test("CLI keeps a lower explicit or nested cap in both the request and the Actor input", async () => {
	const caps = [];
	const cli = new StructMintCli({
		env: { APIFY_TOKEN: "local-fixture" },
		/** Capture the launch before returning a rejection from the fixture. */
		fetchImpl: async (url, init) => {
			assert.equal(init.method, "POST");
			const cap = new URL(url).searchParams.get("maxTotalChargeUsd");
			assert.equal(JSON.parse(init.body).maxTotalChargeUsd, Number(cap));
			caps.push(Number(cap));
			return new Response(null, { status: 400 });
		},
	});
	for (const capsSent of [
		{},
		{ extraInput: { maxTotalChargeUsd: 0.01 } },
		{ maxTotalChargeUsd: 0.08, extraInput: { maxTotalChargeUsd: 0.02 } },
		{ maxTotalChargeUsd: 0.0147008, extraInput: { maxTotalChargeUsd: 0.02 } },
		{ extraInput: { maxTotalChargeUsd: 0.50 } },
	]) {
		await cli.executeToolCall("structmint_dedupe_merge_dataset", { records: [{ sku: "00105" }], ...capsSent });
	}
	assert.deepEqual(caps, [0.25, 0.01, 0.02, 0.0147008, 0.25]);
});

test("CLI keeps the Audio run ID on pending, failed, and unavailable result paths", async () => {
	for (const [status, expected] of [
		["RUNNING", "PENDING"],
		["FAILED", "FAILED"],
		["SUCCEEDED", "RESULT_UNAVAILABLE"],
		["offline", "STATUS_UNAVAILABLE"],
	]) {
		const methods = [];
		const cli = new StructMintCli({
			env: { APIFY_TOKEN: "local-fixture" },
			fetchImpl: async (url, init) => {
				const { pathname } = new URL(url);
				methods.push(init?.method ?? "GET");
				if (init?.method === "POST") return Response.json({ data: { id: "audioRun", status: "READY" } });
				if (status === "offline") throw new Error("status request expired");
				if (pathname.endsWith("/dataset/items")) return new Response(null, { status: 429 });
				if (pathname.endsWith("/OUTPUT")) return new Response(null, { status: 404 });
				return Response.json({ data: { id: "audioRun", status } });
			},
		});
		const result = await cli.executeToolCall("structmint_transcribe_audio_podcast", {});
		const body = JSON.parse(result.content[0].text);
		assert.equal(body.runUrl, "https://console.apify.com/view/runs/audioRun");
		assert.equal(body.outputState, expected);
		assert.equal(result.isError, status === "FAILED" ? true : undefined);
		assert.deepEqual(methods, status === "SUCCEEDED" ? ["POST", "GET", "GET", "GET"] : ["POST", "GET"]);
	}
});

test("CLI preserves valid JSON and links for a transcript exceeding the display budget", async () => {
	const cli = new StructMintCli({
		env: { APIFY_TOKEN: "local-fixture" },
		fetchImpl: async (url) => {
			const { pathname } = new URL(url);
			if (pathname.endsWith("/dataset/items")) return Response.json([{ text: "x".repeat(450_000) }]);
			if (pathname.endsWith("/OUTPUT")) return new Response(null, { status: 404 });
			return Response.json({ data: { id: "longAudioRun", status: "SUCCEEDED" } });
		},
	});
	const body = JSON.parse((await cli.executeToolCall("structmint_transcribe_audio_podcast", {})).content[0].text);
	assert.equal(body.truncated, true);
	assert.equal(body.itemCount, 1);
	assert.equal(body.runId, "longAudioRun");
	assert.match(body.datasetItemsUrl, /\/longAudioRun\/dataset\/items$/);
});

test("CLI gives the run history after an unknown launch and sends one request", async () => {
	let calls = 0;
	const cli = new StructMintCli({
		env: { APIFY_TOKEN: "local-fixture" },
		fetchImpl: async () => {
			calls++;
			return new Response(null, { status: 408 });
		},
	});
	const result = await cli.executeToolCall("structmint_transcribe_audio_podcast", {});
	assert.equal(result.isError, true);
	assert.match(result.content[0].text, /HTTP 408/);
	assert.match(result.content[0].text, /console\.apify\.com\/actors\/runs/);
	assert.equal(calls, 1);
});
