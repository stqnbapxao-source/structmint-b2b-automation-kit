import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ApifyActorRunner } from "../src/apifyClient.js";
import {
	SERVER_NAME,
	StructMintMcpServer,
} from "../src/server.js";
import {
	StructMintToolRegistry,
	ToolInputValidationError,
} from "../src/tools.js";
import type { FetchLike } from "../src/types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_ENTRYPOINT = path.resolve(__dirname, "../../dist/index.js");
const EXPECTED_PACKAGE_VERSION = JSON.parse(
	readFileSync(path.resolve(__dirname, "../../package.json"), "utf8"),
).version;

const EXPECTED_TOOLS = [
	{ name: "structmint_bulk_media_download", slug: "bulk-file-media-downloader", cap: 0.25 },
	{ name: "structmint_dedupe_merge_dataset", slug: "dataset-lead-dedupe-normalizer", cap: 0.25 },
	{ name: "structmint_transcribe_audio_podcast", slug: "audio-podcast-transcriber", cap: 0.25 },
	{ name: "structmint_extract_diff_pdf_tables", slug: "pdf-structured-tables-watch", cap: 0.15 },
	{ name: "structmint_sync_google_sheets", slug: "google-sheets-dataset-sync", cap: 0.15 },
	{ name: "structmint_pdf_image_ocr_text_extractor", slug: "pdf-image-ocr-text-extractor", cap: 0.25 },
	{ name: "structmint_ai_image_upscaler_2x_4x", slug: "ai-image-upscaler-2x-4x-batch", cap: 0.25 },
	{ name: "structmint_pagespeed_lighthouse_cwv_auditor", slug: "pagespeed-lighthouse-cwv-auditor", cap: 0.25 },
] as const;

/**
 * Helper speaking newline-delimited JSON-RPC over stdio to a spawned MCP server subprocess.
 */
class StdioJsonRpcHarness {
	private buffer = "";
	private readonly pending = new Map<
		number,
		{ resolve: (msg: Record<string, unknown>) => void; reject: (err: Error) => void }
	>();
	private stderrOutput = "";

	constructor(private readonly child: ReturnType<typeof spawn>) {
		child.stdout?.setEncoding("utf8");
		child.stderr?.setEncoding("utf8");

		child.stdout?.on("data", (chunk: string) => {
			this.buffer += chunk;
			let newlineIdx = this.buffer.indexOf("\n");
			while (newlineIdx !== -1) {
				const line = this.buffer.slice(0, newlineIdx).trim();
				this.buffer = this.buffer.slice(newlineIdx + 1);
				if (line.length > 0) {
					const parsed = JSON.parse(line) as Record<string, unknown>;
					const id = parsed.id;
					if (typeof id === "number" && this.pending.has(id)) {
						const waiter = this.pending.get(id)!;
						this.pending.delete(id);
						waiter.resolve(parsed);
					}
				}
				newlineIdx = this.buffer.indexOf("\n");
			}
		});

		child.stderr?.on("data", (chunk: string) => {
			this.stderrOutput += chunk;
		});

		child.on("exit", (code) => {
			for (const waiter of this.pending.values()) {
				waiter.reject(
					new Error(`MCP server exited unexpectedly with code ${code}: ${this.stderrOutput}`),
				);
			}
			this.pending.clear();
		});
	}

	public sendRequest(
		id: number,
		method: string,
		params: Record<string, unknown> = {},
	): Promise<Record<string, unknown>> {
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pending.delete(id);
				reject(new Error(`Timed out waiting for JSON-RPC response id=${id} (${method})`));
			}, 8000);
			this.pending.set(id, {
				resolve: (msg) => {
					clearTimeout(timer);
					resolve(msg);
				},
				reject: (err) => {
					clearTimeout(timer);
					reject(err);
				},
			});
			const frame = JSON.stringify({ jsonrpc: "2.0", id, method, params });
			this.child.stdin?.write(`${frame}\n`);
		});
	}

	public sendNotification(
		method: string,
		params: Record<string, unknown> = {},
	): void {
		const frame = JSON.stringify({ jsonrpc: "2.0", method, params });
		this.child.stdin?.write(`${frame}\n`);
	}

	public getStderr(): string {
		return this.stderrOutput;
	}

	public async close(): Promise<void> {
		this.child.stdin?.end();
		await new Promise<void>((resolve) => {
			if (this.child.exitCode !== null) {
				resolve();
				return;
			}
			const killer = setTimeout(() => {
				this.child.kill("SIGTERM");
			}, 1500);
			this.child.once("exit", () => {
				clearTimeout(killer);
				resolve();
			});
		});
	}
}

test("stdio JSON-RPC: initialize, tools/list, and tools/call work cleanly WITHOUT APIFY_TOKEN", async () => {
	const cleanEnv: NodeJS.ProcessEnv = { ...process.env };
	delete cleanEnv.APIFY_TOKEN;
	delete cleanEnv.APIFY_API_TOKEN;

	const child = spawn(process.execPath, [DIST_ENTRYPOINT], {
		env: cleanEnv,
		stdio: ["pipe", "pipe", "pipe"],
	});
	const harness = new StdioJsonRpcHarness(child);

	try {
		const initResp = await harness.sendRequest(1, "initialize", {
			protocolVersion: "2024-11-05",
			capabilities: {},
			clientInfo: { name: "glama-inspector-sim", version: "1.0.0" },
		});
		assert.equal(initResp.error, undefined);
		const initResult = initResp.result as {
			serverInfo: { name: string; version: string };
			capabilities: { tools?: Record<string, unknown> };
		};
		assert.equal(initResult.serverInfo.name, SERVER_NAME);
		assert.equal(initResult.serverInfo.version, EXPECTED_PACKAGE_VERSION);
		assert.ok(initResult.capabilities.tools);

		harness.sendNotification("notifications/initialized");

		const listResp = await harness.sendRequest(2, "tools/list");
		assert.equal(listResp.error, undefined);
		const listResult = listResp.result as {
			tools: Array<{
				name: string;
				description: string;
				annotations: Record<string, boolean>;
				inputSchema: {
					type: string;
					properties: Record<string, Record<string, unknown>>;
				};
			}>;
		};
		assert.equal(listResult.tools.length, 8);
		assert.deepEqual(
			listResult.tools.map((t) => t.name),
			EXPECTED_TOOLS.map((t) => t.name),
		);

		for (const expected of EXPECTED_TOOLS) {
			const tool = listResult.tools.find((t) => t.name === expected.name);
			assert.ok(tool, `Missing tool ${expected.name}`);
			assert.equal(tool.inputSchema.type, "object");
			assert.equal(tool.annotations.readOnlyHint, false, expected.name);
			assert.equal(tool.annotations.idempotentHint, false, expected.name);
			assert.equal(
				tool.annotations.destructiveHint,
				expected.slug === "bulk-file-media-downloader" || expected.slug === "google-sheets-dataset-sync",
				expected.name,
			);
			assert.equal(tool.annotations.openWorldHint, true, expected.name);
			assert.equal(
				tool.inputSchema.properties.maxTotalChargeUsd?.default,
				expected.cap,
			);
			assert.match(tool.description, new RegExp(expected.slug));
		}

		// Calling a tool without APIFY_TOKEN must return clear actionable guidance and never crash.
		const callResp = await harness.sendRequest(3, "tools/call", {
			name: "structmint_extract_diff_pdf_tables",
			arguments: {
				pdfUrls: ["https://example.com/report.pdf"],
			},
		});
		assert.equal(callResp.error, undefined);
		const callResult = callResp.result as {
			isError?: boolean;
			content: Array<{ type: string; text: string }>;
		};
		assert.equal(callResult.isError, true);
		assert.match(callResult.content[0]?.text ?? "", /Missing APIFY_TOKEN/);
		assert.match(
			callResult.content[0]?.text ?? "",
			/console\.apify\.com\/settings\/integrations/,
		);
		assert.match(callResult.content[0]?.text ?? "", /maxTotalChargeUsd=0\.15/);

		// Prove the process remained healthy after the unauthenticated tool call with 0 stderr bytes.
		const followUpList = await harness.sendRequest(4, "tools/list");
		assert.equal(followUpList.error, undefined);
		assert.equal(Buffer.byteLength(harness.getStderr(), "utf8"), 0);
	} finally {
		await harness.close();
	}
});

test("StructMintToolRegistry validates inputs and rejects malformed payloads across all 8 tools", () => {
	const registry = new StructMintToolRegistry();

	assert.throws(
		() => registry.validateAndPrepareCall("structmint_bulk_media_download", {}),
		ToolInputValidationError,
	);
	assert.throws(
		() =>
			registry.validateAndPrepareCall("structmint_bulk_media_download", {
				urls: ["ftp://invalid.example.com/file.png"],
			}),
		ToolInputValidationError,
	);
	assert.throws(
		() => registry.validateAndPrepareCall("structmint_dedupe_merge_dataset", {}),
		ToolInputValidationError,
	);
	assert.throws(
		() => registry.validateAndPrepareCall("structmint_transcribe_audio_podcast", {}),
		ToolInputValidationError,
	);
	assert.throws(
		() =>
			registry.validateAndPrepareCall("structmint_extract_diff_pdf_tables", {
				pdfUrls: [],
			}),
		ToolInputValidationError,
	);
	assert.throws(
		() =>
			registry.validateAndPrepareCall("structmint_sync_google_sheets", {
				operationMode: "import_public",
			}),
		ToolInputValidationError,
	);
	assert.throws(
		() =>
			registry.validateAndPrepareCall("structmint_sync_google_sheets", {
				operationMode: "export_service_account",
				spreadsheetUrlOrId: "1abcDEF",
				writeMode: "upsert",
				records: [{ id: 1 }],
				serviceAccountJson: '{"client_email":"bot@example.iam.gserviceaccount.com"}',
			}),
		ToolInputValidationError,
	);
	assert.throws(
		() =>
			registry.validateAndPrepareCall("structmint_sync_google_sheets", {
				operationMode: "export_apps_script",
				records: [{ id: 1 }],
				appsScriptUrl: "http://script.google.com/macros/s/abc/exec",
			}),
		ToolInputValidationError,
	);
	assert.throws(
		() => registry.validateAndPrepareCall("structmint_pdf_image_ocr_text_extractor", {}),
		ToolInputValidationError,
	);
	assert.throws(
		() =>
			registry.validateAndPrepareCall("structmint_pdf_image_ocr_text_extractor", {
				urlsText: "https://example.com/scanned.pdf",
				dpi: 600,
			}),
		ToolInputValidationError,
	);
	assert.throws(
		() =>
			registry.validateAndPrepareCall("structmint_pdf_image_ocr_text_extractor", {
				base64Files: [{ filename: "receipt.png" }],
			}),
		ToolInputValidationError,
	);
	assert.throws(
		() => registry.validateAndPrepareCall("structmint_ai_image_upscaler_2x_4x", {}),
		ToolInputValidationError,
	);
	assert.throws(
		() =>
			registry.validateAndPrepareCall("structmint_ai_image_upscaler_2x_4x", {
				urls: ["https://example.com/logo.png"],
				scale: 3,
			}),
		ToolInputValidationError,
	);
	assert.throws(
		() =>
			registry.validateAndPrepareCall("structmint_ai_image_upscaler_2x_4x", {
				urls: ["https://example.com/logo.png"],
				quality: 10,
			}),
		ToolInputValidationError,
	);
	assert.throws(
		() => registry.validateAndPrepareCall("structmint_pagespeed_lighthouse_cwv_auditor", {}),
		ToolInputValidationError,
	);
	assert.throws(
		() =>
			registry.validateAndPrepareCall("structmint_pagespeed_lighthouse_cwv_auditor", {
				urlsText: "https://example.com/",
				categories: ["performance", "pwa"],
			}),
		ToolInputValidationError,
	);
	assert.throws(
		() =>
			registry.validateAndPrepareCall("structmint_pagespeed_lighthouse_cwv_auditor", {
				sitemapUrl: "ftp://example.com/sitemap.xml",
			}),
		ToolInputValidationError,
	);
	assert.throws(
		() =>
			registry.validateAndPrepareCall("structmint_extract_diff_pdf_tables", {
				pdfUrls: ["https://example.com/doc.pdf"],
				maxTotalChargeUsd: -0.5,
			}),
		ToolInputValidationError,
	);

	// Valid public Google Sheets import succeeds with zero credentials and canonical schema fields.
	const publicImport = registry.validateAndPrepareCall("structmint_sync_google_sheets", {
		operationMode: "import_public",
		spreadsheetUrlOrId: "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms",
		sheetName: "Class Data",
		inferTypes: true,
	});
	assert.equal(publicImport.actorSlug, "google-sheets-dataset-sync");
	assert.equal(publicImport.maxTotalChargeUsd, 0.15);
	assert.deepEqual(publicImport.actorInput, {
		operationMode: "import_public",
		spreadsheetUrlOrId: "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms",
		sheetName: "Class Data",
		inferTypes: true,
		maxTotalChargeUsd: 0.15,
	});

	// Valid OCR base64 input and AI Upscaler 4x input prepare cleanly without body maxTotalChargeUsd.
	const ocrCall = registry.validateAndPrepareCall("structmint_pdf_image_ocr_text_extractor", {
		base64Files: [{ filename: "receipt.png", base64: "iVBORw0KGgo=" }],
		ocrMode: "force_ocr",
		dpi: 250,
		includeRagChunks: true,
	});
	assert.equal(ocrCall.actorSlug, "pdf-image-ocr-text-extractor");
	assert.equal(ocrCall.maxTotalChargeUsd, 0.25);
	assert.equal(ocrCall.actorInput.maxTotalChargeUsd, undefined);

	const upscaleCall = registry.validateAndPrepareCall("structmint_ai_image_upscaler_2x_4x", {
		urlsText: "# comment\nhttps://example.com/logo.png",
		scale: 4,
		outputFormat: "png",
		preserveAlpha: true,
	});
	assert.equal(upscaleCall.actorSlug, "ai-image-upscaler-2x-4x-batch");
	assert.equal(upscaleCall.actorInput.urlsText, "https://example.com/logo.png");
	assert.equal(upscaleCall.actorInput.scale, 4);

	const cwvCall = registry.validateAndPrepareCall("structmint_pagespeed_lighthouse_cwv_auditor", {
		sitemapUrl: "https://example.com/sitemap.xml",
		strategy: "both",
		engine: "hybrid",
		watchMode: true,
		watchStateKey: "client-acme-weekly",
		regressionThresholdPoints: 5,
	});
	assert.equal(cwvCall.actorSlug, "pagespeed-lighthouse-cwv-auditor");
	assert.equal(cwvCall.actorInput.maxTotalChargeUsd, 0.25);
});

test("Bulk Media maps the validated MCP URL list to the Actor's object array", () => {
	const url = "https://example.com/still.webp";
	const registry = new StructMintToolRegistry();
	const { actorInput, maxTotalChargeUsd } = registry.validateAndPrepareCall("structmint_bulk_media_download", {
		urls: [url],
		maxTotalChargeUsd: 0.01,
	});
	assert.deepEqual(actorInput.urls, [{ url }]);
	assert.equal(maxTotalChargeUsd, 0.01);
});

test("ApifyActorRunner starts each Actor once, preserves its cap, and reads the returned run", async () => {
	const recordedRequests: Array<{
		url: string;
		method: string;
		authHeader: string | null;
		body: Record<string, unknown>;
	}> = [];

	const mockFetch: FetchLike = async (input, init) => {
		const headers = new Headers(init?.headers);
		recordedRequests.push({
			url: String(input),
			method: init?.method ?? "GET",
			authHeader: headers.get("authorization"),
			body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
		});
		if (init?.method === "POST") {
			return Response.json({ data: { id: "FixtureRun", status: "READY" } }, { status: 201 });
		}
		if (new URL(String(input)).pathname.endsWith("/dataset/items")) return Response.json([{ ok: true, rows: 2 }]);
		return Response.json({ data: { id: "FixtureRun", status: "SUCCEEDED" } });
	};

	const dummyToken = ["apify", "test", "dummy", "token", "12345"].join("_");
	const runner = new ApifyActorRunner({
		env: { APIFY_TOKEN: dummyToken },
		fetchImpl: mockFetch,
	});
	const server = new StructMintMcpServer({ runner });

	const calls: Array<{ name: string; args: Record<string, unknown>; expectedUrl: string }> = [
		{
			name: "structmint_bulk_media_download",
			args: { urls: ["https://example.com/a.png"], imageFormat: "webp" },
			expectedUrl:
				"https://api.apify.com/v2/acts/structmint~bulk-file-media-downloader/runs?maxTotalChargeUsd=0.25&waitForFinish=0",
		},
		{
			name: "structmint_dedupe_merge_dataset",
			args: { records: [{ email: "ops@example.com" }], exportFormat: "both", maxTotalChargeUsd: 0.4 },
			expectedUrl:
				"https://api.apify.com/v2/acts/structmint~dataset-lead-dedupe-normalizer/runs?maxTotalChargeUsd=0.4&waitForFinish=0",
		},
		{
			name: "structmint_transcribe_audio_podcast",
			args: { mediaUrls: ["https://example.com/clip.mp3"], modelSize: "base" },
			expectedUrl:
				"https://api.apify.com/v2/acts/structmint~audio-podcast-transcriber/runs?maxTotalChargeUsd=0.25&waitForFinish=0",
		},
		{
			name: "structmint_extract_diff_pdf_tables",
			args: { pdfUrls: ["https://example.com/fees.pdf"], tableStrategy: "auto" },
			expectedUrl:
				"https://api.apify.com/v2/acts/structmint~pdf-structured-tables-watch/runs?maxTotalChargeUsd=0.15&waitForFinish=0",
		},
		{
			name: "structmint_sync_google_sheets",
			args: {
				operationMode: "export_service_account",
				spreadsheetUrlOrId: "1abc",
				sourceDatasetId: "ds123",
				writeMode: "upsert",
				primaryKeyColumn: "id",
				serviceAccountJson: '{"client_email":"bot@example.iam.gserviceaccount.com","private_key":"dummy"}',
			},
			expectedUrl:
				"https://api.apify.com/v2/acts/structmint~google-sheets-dataset-sync/runs?maxTotalChargeUsd=0.15&waitForFinish=0",
		},
		{
			name: "structmint_pdf_image_ocr_text_extractor",
			args: {
				urlsText: "https://example.com/scanned.pdf",
				ocrMode: "auto",
				dpi: 220,
				maxTotalChargeUsd: 0.3,
			},
			expectedUrl:
				"https://api.apify.com/v2/acts/structmint~pdf-image-ocr-text-extractor/runs?maxTotalChargeUsd=0.3&waitForFinish=0",
		},
		{
			name: "structmint_ai_image_upscaler_2x_4x",
			args: {
				urls: ["https://example.com/product.png"],
				scale: 2,
				mode: "ai_neural",
				outputFormat: "webp",
			},
			expectedUrl:
				"https://api.apify.com/v2/acts/structmint~ai-image-upscaler-2x-4x-batch/runs?maxTotalChargeUsd=0.25&waitForFinish=0",
		},
		{
			name: "structmint_pagespeed_lighthouse_cwv_auditor",
			args: {
				urlsText: "https://example.com/",
				strategy: "mobile",
				engine: "lighthouse_local",
				exportCsv: true,
			},
			expectedUrl:
				"https://api.apify.com/v2/acts/structmint~pagespeed-lighthouse-cwv-auditor/runs?maxTotalChargeUsd=0.25&waitForFinish=0",
		},
	];

	for (const entry of calls) {
		const response = await server.handleToolCall(entry.name, entry.args);
		assert.notEqual(response.isError, true);
		const parsed = JSON.parse(response.content[0].text) as {
			tool: string;
			itemCount: number;
			runId: string;
			outputState: string;
		};
		assert.equal(parsed.tool, entry.name);
		assert.equal(parsed.itemCount, 1);
		assert.equal(parsed.runId, "FixtureRun");
		assert.equal(parsed.outputState, "COMPLETE");
	}

	assert.deepEqual(recordedRequests.map(({ url, method }) => [method, url]), calls.flatMap(({ expectedUrl }) => [
		["POST", expectedUrl],
		["GET", "https://api.apify.com/v2/actor-runs/FixtureRun?waitForFinish=25"],
		["GET", "https://api.apify.com/v2/actor-runs/FixtureRun/dataset/items"],
	]));
	assert.ok(recordedRequests.every(request => request.authHeader === `Bearer ${dummyToken}`));
});

test("ApifyActorRunner redacts tokens from upstream API errors and never crashes", async () => {
	const fakeSecret = ["apify", "super", "secret", "should", "not", "leak"].join("_");
	const mockFetch: FetchLike = async () =>
		new Response(`Unauthorized token ${fakeSecret}`, { status: 401 });

	const runner = new ApifyActorRunner({
		env: { APIFY_TOKEN: fakeSecret },
		fetchImpl: mockFetch,
	});
	const server = new StructMintMcpServer({ runner });

	const response = await server.handleToolCall("structmint_extract_diff_pdf_tables", {
		pdfUrls: ["https://example.com/a.pdf"],
	});

	assert.equal(response.isError, true);
	const text = response.content[0]?.text ?? "";
	assert.match(text, /Apify API error \(401\)/);
	assert.doesNotMatch(text, new RegExp(fakeSecret));
	assert.match(text, /\[REDACTED_TOKEN\]/);
});

test("long or unreadable MCP audio runs retain the same receipt with a single launch", async () => {
	const scenarios = [
		{ status: "RUNNING", expected: "PENDING", methods: ["POST", "GET"] },
		{ status: "SUCCEEDED", expected: "RESULT_UNAVAILABLE", methods: ["POST", "GET", "GET"] },
		{ status: "WRONG_RUN", expected: "STATUS_UNAVAILABLE", methods: ["POST", "GET"] },
		{ status: "TIMED-OUT", expected: "FAILED", methods: ["POST", "GET"] },
	];
	for (const scenario of scenarios) {
		const methods: string[] = [];
		const runner = new ApifyActorRunner({
			env: { APIFY_TOKEN: "local-mock-value" },
			fetchImpl: async (input, init) => {
				methods.push(init?.method ?? "GET");
				if (init?.method === "POST") return Response.json({ data: { id: "LongAudio", status: "RUNNING" } });
				if (String(input).endsWith("/dataset/items")) return new Response("Bad response local-mock-value", { status: 503 });
				return Response.json({ data: { id: scenario.status === "WRONG_RUN" ? "AnotherRun" : "LongAudio", status: scenario.status } });
			},
		});
		const server = new StructMintMcpServer({ runner });
		const result = await server.handleToolCall("structmint_transcribe_audio_podcast", { mediaUrls: ["https://example.com/episode.mp3"] });
		assert.equal(result.isError === true, scenario.expected === "FAILED");
		const payload = JSON.parse(result.content[0].text);
		assert.equal(payload.runId, "LongAudio");
		assert.equal(payload.runUrl, "https://console.apify.com/view/runs/LongAudio");
		assert.equal(payload.outputState, scenario.expected);
		assert.match(payload.nextAction, /this run in Apify Console/);
		assert.doesNotMatch(result.content[0].text, /local-mock-value/);
		assert.deepEqual(methods, scenario.methods);
	}
});

test("a lost launch receipt points to run history without resubmitting", async () => {
	const methods: string[] = [];
	const runner = new ApifyActorRunner({
		env: { APIFY_TOKEN: "local-mock-value" },
		fetchImpl: async (_input, init) => {
			methods.push(init?.method ?? "GET");
			throw new Error("Connection closed after POST");
		},
	});
	const server = new StructMintMcpServer({ runner });
	const result = await server.handleToolCall("structmint_transcribe_audio_podcast", { mediaUrls: ["https://example.com/episode.mp3"] });
	assert.equal(result.isError, true);
	assert.match(result.content[0].text, /audio-podcast-transcriber\/runs before retrying/);
	assert.deepEqual(methods, ["POST"]);
});
