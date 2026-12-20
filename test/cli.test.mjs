import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { StructMintCli } from "../dist/cli.js";

const KIT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI_PATH = path.join(KIT_ROOT, "dist", "cli.js");

test("CLI --list renders all 14 StructMint Actors with Store URLs", () => {
	const out = [];
	const cli = new StructMintCli({ stdout: (chunk) => out.push(chunk) });
	const handled = cli.handleCliArgs(["--list"]);
	assert.equal(handled, true);
	const rendered = out.join("");
	assert.match(rendered, /14 launch tools/);
	assert.match(rendered, /https:\/\/apify\.com\/structmint\/pagespeed-lighthouse-cwv-auditor/);
	assert.match(rendered, /https:\/\/apify\.com\/structmint\/sitemap-diff-crawl-security-audit/);
	assert.match(rendered, /ai-image-upscaler-2x-4x-batch/);
	assert.match(rendered, /structmint_read_run.*read only/);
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
	assert.equal(initResp.result.serverInfo.version, "1.4.0");

	const listResp = await cli.handleRpcRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" });
	assert.equal(listResp.result.tools.length, 16);
	for (const tool of listResp.result.tools) {
		assert.equal(tool.outputSchema?.type, "object", `${tool.name} missing outputSchema`);
		if (tool.name !== "structmint_catalog_preview" && tool.name !== "structmint_read_run") {
			assert.equal(tool.annotations.readOnlyHint, false, `${tool.name} must have readOnlyHint: false`);
		}
	}
	const reader = listResp.result.tools.find(({ name }) => name === "structmint_read_run");
	assert.equal(reader.annotations.readOnlyHint, true);
	assert.deepEqual(reader.inputSchema.required, ["actor", "runId"]);
	assert.equal(reader.inputSchema.properties.actor.enum.length, 14);
});

test("stdio MCP previews compound catalog keys locally with no Apify requests", async () => {
	const input = {
		csvText: "Supplier;sku;Title\nNorth;00105;Cotton Tee\nNorth;00105;Blue Tee\nSouth;00105;Tee",
		dedupeKeys: ["Supplier", "sku"],
	};
	let networkCalls = 0;
	const cli = new StructMintCli({
		env: {},
		/** @returns {Promise<Response>} Reject unexpected network activity. */
		fetchImpl: async () => {
			networkCalls++;
			throw new Error("Preview must be offline");
		},
	});
	const preview = await cli.handleRpcRequest({
		jsonrpc: "2.0", id: 7, method: "tools/call",
		params: { name: "structmint_catalog_preview", arguments: input },
	});
	assert.equal(preview.result.isError, undefined);
	assert.deepEqual(JSON.parse(preview.result.content[0].text), {
		inputRows: 3,
		outputRows: 2,
		partialKeyRows: 0,
		blankKeyRows: 0,
		scientificKeyRows: 0,
		duplicateGroupCount: 1,
		duplicateGroups: [{ values: ["North", "00105"], rowCount: 2 }],
	});
	for (const invalid of [
		{ ...input, csvText: input.csvText + "\nNorth;00106;Tee;extra" },
		{ ...input, csvText: "x".repeat(20001) },
		{ ...input, dedupeKeys: ["unknown"] },
		{ ...input, dedupeKeys: ["sku", "sku"] },
		{ ...input, sourceUrls: ["https://example.test/catalog.csv"] },
	]) {
		const response = await cli.executeToolCall("structmint_catalog_preview", invalid);
		assert.equal(response.isError, true);
	}
	assert.equal(networkCalls, 0);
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

test("stdio Catalog launch blocks distinct keys that the Actor would merge without a request", async () => {
	let requests = 0;
	const cli = new StructMintCli({
		env: { APIFY_TOKEN: "local-fixture" },
		/** @returns {Promise<Response>} Record any accidental Actor request. */
		fetchImpl: async () => {
			requests++;
			return new Response(null, { status: 400 });
		},
	});
	for (const input of [
		{ csvText: "sku,title\r\n,Unkeyed\r\n\r\n__UNKEYED_0__,Keyed", dedupeKeys: [" sku "] },
		{ extraInput: {
			csvText: "sku,variant,title\nA\u001fB,C,First\nA,B\u001fC,Second",
			dedupeKeys: ["sku", "variant"], mode: "generic", normalizeUrls: false,
		} },
	]) {
		const response = await cli.handleRpcRequest({
			jsonrpc: "2.0", id: 16, method: "tools/call",
			params: { name: "structmint_dedupe_merge_dataset", arguments: { ...input, maxTotalChargeUsd: 0.01 } },
		});
		assert.equal(response.result.isError, true);
		assert.match(response.result.content[0].text, /Catalog data rows 1 and 2 would merge.*No Apify run was started/);
	}
	assert.equal(requests, 0);
});

test("stdio Catalog preserves case, row limits, and the existing launch contract", async () => {
	const launches = [];
	const cli = new StructMintCli({
		env: { APIFY_TOKEN: "local-fixture" },
		/** Capture the one request before stopping at the mock API. */
		fetchImpl: async (url, init) => {
			assert.equal(init.method, "POST");
			assert.equal(new URL(url).searchParams.get("maxTotalChargeUsd"), "0.01");
			launches.push(JSON.parse(init.body));
			return new Response(null, { status: 400 });
		},
	});
	const csvText = 'sku,title\n,"Blank\nSKU"\n__UNKEYED_0__,Keyed\n00105,First\n00105,Duplicate';
	const base = { csvText, dedupeKeys: ["sku"], maxTotalChargeUsd: 0.01 };
	const supported = [
		{ ...base, csvText: "supplier,sku,title\nNorth,00105,First\nNorth,00105,Second\nSouth,00105,Third", dedupeKeys: ["supplier", "sku"] },
		{ ...base, caseSensitive: true },
		{ ...base, maxInputRows: 1 },
		{ ...base, mode: "lead" },
		{ ...base, sourceDatasetIds: ["sourceData"] },
	];
	for (const input of supported) await cli.executeToolCall("structmint_dedupe_merge_dataset", input);
	assert.deepEqual(launches, supported);
	await cli.executeToolCall("structmint_dedupe_merge_dataset", {
		...base, caseSensitive: true, extraInput: { ...base, caseSensitive: false },
	});
	assert.deepEqual(launches.at(-1), { ...base, caseSensitive: true });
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

test("stdio recovery verifies the Actor and reads a bounded preview of the same run", async () => {
	const requests = [];
	const cli = new StructMintCli({
		env: { APIFY_TOKEN: "local-fixture" },
		/** Serve Actor, run, preview and summary responses without any POST. */
		fetchImpl: async (url, init) => {
			assert.equal(init.method ?? "GET", "GET");
			assert.equal(init.redirect, "manual");
			const route = new URL(url);
			requests.push(route.pathname + route.search);
			if (route.pathname.startsWith("/v2/acts/")) return Response.json({ data: { id: "BulkActorId" } });
			if (route.pathname.endsWith("/dataset/items")) return Response.json([{ zipEntryPath: "image.webp" }]);
			if (route.pathname.endsWith("/OUTPUT")) return Response.json({ zipArchiveKey: "ARCHIVE.zip" });
			return Response.json({ data: { id: "ExistingRun", actId: "BulkActorId", status: "SUCCEEDED" } });
		},
	});
	const reply = await cli.handleRpcRequest({ jsonrpc: "2.0", id: 9, method: "tools/call",
		params: { name: "structmint_read_run", arguments: { actor: "structmint/bulk-file-media-downloader", runId: "ExistingRun" } } });
	const body = JSON.parse(reply.result.content[0].text);
	assert.equal(body.runId, "ExistingRun");
	assert.equal(body.outputState, "COMPLETE");
	assert.equal(body.itemLimit, 10);
	assert.equal(body.output.zipArchiveKey, "ARCHIVE.zip");
	assert.deepEqual(body.items, [{ zipEntryPath: "image.webp" }]);
	assert.match(body.datasetItemsUrl, /\/ExistingRun\/dataset\/items$/);
	assert.deepEqual(requests, [
		"/v2/acts/structmint~bulk-file-media-downloader",
		"/v2/actor-runs/ExistingRun?waitForFinish=0",
		"/v2/actor-runs/ExistingRun/dataset/items?limit=10",
		"/v2/actor-runs/ExistingRun/key-value-store/records/OUTPUT",
	]);
});

test("stdio recovery leaves other Actors and unfinished storage unread", async () => {
	for (const [actId, status, expected, isError] of [
		["OtherActor", "SUCCEEDED", "STATUS_UNAVAILABLE", true],
		["AudioActor", "RUNNING", "PENDING", undefined],
		["AudioActor", "FAILED", "FAILED", true],
	]) {
		const requests = [];
		const cli = new StructMintCli({
			env: { APIFY_TOKEN: "local-fixture" },
			/** Serve metadata only and record any attempt to read storage. */
			fetchImpl: async (url, init) => {
				assert.equal(init.method ?? "GET", "GET");
				const { pathname } = new URL(url);
				requests.push(pathname);
				return Response.json({ data: pathname.startsWith("/v2/acts/")
					? { id: "AudioActor" }
					: { id: "ExistingRun", actId, status } });
			},
		});
		const args = { actor: "structmint/audio-podcast-transcriber", runId: "ExistingRun" };
		for (const invalid of [{ ...args, runId: "../ExistingRun" }, { ...args, actor: "someone/private-actor" }]) {
			assert.equal((await cli.executeToolCall("structmint_read_run", invalid)).isError, true);
		}
		assert.deepEqual(requests, []);
		const result = await cli.executeToolCall("structmint_read_run", args);
		const body = JSON.parse(result.content[0].text);
		assert.equal(result.isError, isError);
		assert.equal(body.outputState, expected);
		assert.equal(body.runId, "ExistingRun");
		assert.equal(body.items, undefined);
		assert.equal(body.datasetItemsUrl, undefined);
		assert.deepEqual(requests, ["/v2/acts/structmint~audio-podcast-transcriber", "/v2/actor-runs/ExistingRun"]);
	}
});

test("stdio Audio preview keeps caption keys without requesting large transcript fields", async () => {
	const cli = new StructMintCli({
		env: { APIFY_TOKEN: "local-fixture" },
		/** Serve a completed Audio run and assert its Dataset projection. */
		fetchImpl: async (url, init) => {
			assert.equal(init.method ?? "GET", "GET");
			const { pathname, searchParams } = new URL(url);
			if (pathname.startsWith("/v2/acts/")) return Response.json({ data: { id: "AudioActor" } });
			if (pathname.endsWith("/OUTPUT")) return Response.json({ itemsTranscribed: 1 });
			if (pathname.endsWith("/dataset/items")) {
				const previewFields = searchParams.get("fields").split(",");
				assert.ok(previewFields.includes("kvsArtifacts"));
				for (const large of ["text", "segments", "srt", "vtt", "markdown", "ragChunks"]) {
					assert.equal(previewFields.includes(large), false);
				}
				assert.equal(searchParams.get("limit"), "10");
				return Response.json([{ kvsArtifacts: { srtKey: "episode.srt", vttKey: "episode.vtt" } }]);
			}
			return Response.json({ data: { id: "ExistingRun", actId: "AudioActor", status: "SUCCEEDED" } });
		},
	});
	const result = await cli.executeToolCall("structmint_read_run",
		{ actor: "structmint/audio-podcast-transcriber", runId: "ExistingRun" });
	const body = JSON.parse(result.content[0].text);
	assert.equal(body.outputState, "COMPLETE");
	assert.equal(body.items[0].kvsArtifacts.vttKey, "episode.vtt");
	assert.equal(body.output.itemsTranscribed, 1);
});
