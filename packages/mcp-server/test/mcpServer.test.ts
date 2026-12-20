import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ApifyActorRunner } from "../src/apifyClient.js";
import { SERVER_NAME, StructMintMcpServer } from "../src/server.js";
import { StructMintToolRegistry, ToolInputValidationError } from "../src/tools.js";
import type { FetchLike } from "../src/types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_ENTRYPOINT = path.resolve(__dirname, "../../dist/index.js");
const EXPECTED_PACKAGE_VERSION = JSON.parse(
	readFileSync(path.resolve(__dirname, "../../package.json"), "utf8"),
).version;

const EXPECTED_ACTOR_TOOLS = [
	{ name: "structmint_localized_font_fallback_map", slug: "localized-font-fallback-map", cap: 2.5 },
	{ name: "structmint_sitemap_diff_security_audit", slug: "sitemap-diff-crawl-security-audit", cap: 0.15 },
	{ name: "structmint_pagespeed_lighthouse_cwv_auditor", slug: "pagespeed-lighthouse-cwv-auditor", cap: 0.25 },
	{ name: "structmint_pdf_image_ocr_text_extractor", slug: "pdf-image-ocr-text-extractor", cap: 0.25 },
	{ name: "structmint_extract_diff_pdf_tables", slug: "pdf-structured-tables-watch", cap: 0.15 },
	{ name: "structmint_transcribe_audio_podcast", slug: "audio-podcast-transcriber", cap: 0.25 },
	{ name: "structmint_bulk_media_download", slug: "bulk-file-media-downloader", cap: 0.25 },
	{ name: "structmint_ai_image_upscaler_2x_4x", slug: "ai-image-upscaler-2x-4x-batch", cap: 0.25 },
	{ name: "structmint_dedupe_merge_dataset", slug: "dataset-lead-dedupe-normalizer", cap: 0.25 },
	{ name: "structmint_sync_google_sheets", slug: "google-sheets-dataset-sync", cap: 0.15 },
	{ name: "structmint_apparel_size_chart_parity", slug: "apparel-size-chart-parity", cap: 1.5 },
	{ name: "structmint_contract_defined_terms_audit", slug: "contract-defined-terms-crossref-auditor", cap: 21 },
	{ name: "structmint_drawing_reference_closure", slug: "drawing-reference-closure", cap: 26 },
	{ name: "structmint_expo_floor_team_allocator", slug: "expo-floor-team-allocator", cap: 26 },
] as const;

const EXPECTED_ALL_TOOL_NAMES = [
	...EXPECTED_ACTOR_TOOLS.map((t) => t.name),
	"structmint_catalog_preview",
	"structmint_read_run",
];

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
				waiter.reject(new Error(`MCP server exited unexpectedly with code ${code}: ${this.stderrOutput}`));
			}
			this.pending.clear();
		});
	}

	public sendRequest(id: number, method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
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
			this.child.stdin?.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
		});
	}

	public sendNotification(method: string, params: Record<string, unknown> = {}): void {
		this.child.stdin?.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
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

test("stdio JSON-RPC: initialize, tools/list (16 tools + outputSchema), prompts, catalog_preview, and auth guidance work WITHOUT APIFY_TOKEN", async () => {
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
			capabilities: { tools?: Record<string, unknown>; prompts?: Record<string, unknown> };
		};
		assert.equal(initResult.serverInfo.name, SERVER_NAME);
		assert.equal(initResult.serverInfo.version, EXPECTED_PACKAGE_VERSION);
		assert.equal(EXPECTED_PACKAGE_VERSION, "1.4.0");
		assert.ok(initResult.capabilities.tools);
		assert.ok(initResult.capabilities.prompts);

		harness.sendNotification("notifications/initialized");

		const listResp = await harness.sendRequest(2, "tools/list");
		assert.equal(listResp.error, undefined);
		const listResult = listResp.result as {
			tools: Array<{
				name: string;
				description: string;
				annotations: Record<string, boolean>;
				outputSchema?: { type: string };
				inputSchema: {
					type: string;
					properties: Record<string, Record<string, unknown>>;
				};
			}>;
		};
		assert.equal(listResult.tools.length, 16);
		assert.deepEqual(
			listResult.tools.map((t) => t.name),
			EXPECTED_ALL_TOOL_NAMES,
		);

		for (const tool of listResult.tools) {
			assert.equal(tool.inputSchema.type, "object");
			assert.equal(tool.outputSchema?.type, "object", `${tool.name} missing outputSchema`);
			assert.ok(tool.description.length <= 120, `${tool.name} description > 120 chars`);
			assert.ok(Object.keys(tool.inputSchema.properties).length <= 10, `${tool.name} has > 10 properties`);
		}

		for (const expected of EXPECTED_ACTOR_TOOLS) {
			const tool = listResult.tools.find((t) => t.name === expected.name);
			assert.ok(tool, `Missing tool ${expected.name}`);
			assert.equal(tool.annotations.readOnlyHint, false, expected.name);
			assert.equal(tool.annotations.idempotentHint, false, expected.name);
			assert.equal(
				tool.annotations.destructiveHint,
				expected.slug === "bulk-file-media-downloader" || expected.slug === "google-sheets-dataset-sync",
				expected.name,
			);
			assert.equal(tool.annotations.openWorldHint, true, expected.name);
			assert.equal(tool.inputSchema.properties.maxTotalChargeUsd?.default, expected.cap, expected.name);
		}

		const previewTool = listResult.tools.find((t) => t.name === "structmint_catalog_preview")!;
		assert.equal(previewTool.annotations.readOnlyHint, true);
		assert.equal(previewTool.annotations.openWorldHint, false);

		const readRunTool = listResult.tools.find((t) => t.name === "structmint_read_run")!;
		assert.equal(readRunTool.annotations.readOnlyHint, true);
		assert.equal(readRunTool.annotations.openWorldHint, true);

		// Local $0 structmint_catalog_preview works with zero APIFY_TOKEN and returns structuredContent.
		const previewResp = await harness.sendRequest(3, "tools/call", {
			name: "structmint_catalog_preview",
			arguments: {
				csvText: "Supplier,sku\nNorth,00105\nNorth,00105",
				dedupeKeys: ["Supplier", "sku"],
			},
		});
		const previewRes = previewResp.result as { isError?: boolean; structuredContent?: { duplicateGroupCount: number } };
		assert.equal(previewRes.isError, undefined);
		assert.equal(previewRes.structuredContent?.duplicateGroupCount, 1);

		// Calling an Actor tool without APIFY_TOKEN returns actionable guidance without crashing.
		const callResp = await harness.sendRequest(4, "tools/call", {
			name: "structmint_extract_diff_pdf_tables",
			arguments: { pdfUrls: ["https://example.com/report.pdf"] },
		});
		const callResult = callResp.result as { isError?: boolean; content: Array<{ type: string; text: string }> };
		assert.equal(callResult.isError, true);
		assert.match(callResult.content[0]?.text ?? "", /Missing APIFY_TOKEN/);
		assert.match(callResult.content[0]?.text ?? "", /maxTotalChargeUsd=0\.15/);

		const promptsResp = await harness.sendRequest(5, "prompts/list");
		const promptsRes = promptsResp.result as { prompts: Array<{ name: string }> };
		assert.equal(promptsRes.prompts.length, 4);

		const promptGetResp = await harness.sendRequest(6, "prompts/get", {
			name: "audit_multilingual_fonts_and_sitemap",
			arguments: { targetUrl: "https://example.com" },
		});
		const promptGetRes = promptGetResp.result as { messages: Array<{ content: { text: string } }> };
		assert.match(promptGetRes.messages[0].content.text, /structmint_sitemap_diff_security_audit/);

		assert.equal(Buffer.byteLength(harness.getStderr(), "utf8"), 0);
	} finally {
		await harness.close();
	}
});

test("StructMintToolRegistry validates inputs and rejects malformed payloads across tools", () => {
	const registry = new StructMintToolRegistry();

	assert.throws(() => registry.validateAndPrepareCall("structmint_bulk_media_download", {}), ToolInputValidationError);
	assert.throws(
		() => registry.validateAndPrepareCall("structmint_bulk_media_download", { urls: ["ftp://invalid.example.com/file.png"] }),
		ToolInputValidationError,
	);
	assert.throws(() => registry.validateAndPrepareCall("structmint_dedupe_merge_dataset", {}), ToolInputValidationError);
	assert.throws(() => registry.validateAndPrepareCall("structmint_transcribe_audio_podcast", {}), ToolInputValidationError);
	assert.throws(() => registry.validateAndPrepareCall("structmint_extract_diff_pdf_tables", { pdfUrls: [] }), ToolInputValidationError);
	assert.throws(() => registry.validateAndPrepareCall("structmint_sitemap_diff_security_audit", { targets: [] }), ToolInputValidationError);
	assert.throws(
		() => registry.validateAndPrepareCall("structmint_sync_google_sheets", { operationMode: "import_public" }),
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
				extraInput: { appsScriptUrl: "http://script.google.com/macros/s/abc/exec" },
			}),
		ToolInputValidationError,
	);
	assert.throws(() => registry.validateAndPrepareCall("structmint_pdf_image_ocr_text_extractor", {}), ToolInputValidationError);
	assert.throws(
		() => registry.validateAndPrepareCall("structmint_pdf_image_ocr_text_extractor", { urlsText: "https://example.com/scanned.pdf", dpi: 600 }),
		ToolInputValidationError,
	);
	assert.throws(
		() => registry.validateAndPrepareCall("structmint_pdf_image_ocr_text_extractor", { base64Files: [{ filename: "receipt.png" }] }),
		ToolInputValidationError,
	);
	assert.throws(() => registry.validateAndPrepareCall("structmint_ai_image_upscaler_2x_4x", {}), ToolInputValidationError);
	assert.throws(
		() => registry.validateAndPrepareCall("structmint_ai_image_upscaler_2x_4x", { urls: ["https://example.com/logo.png"], scale: 3 }),
		ToolInputValidationError,
	);
	assert.throws(
		() =>
			registry.validateAndPrepareCall("structmint_ai_image_upscaler_2x_4x", {
				urls: ["https://example.com/logo.png"],
				extraInput: { quality: 10 },
			}),
		ToolInputValidationError,
	);
	assert.throws(() => registry.validateAndPrepareCall("structmint_pagespeed_lighthouse_cwv_auditor", {}), ToolInputValidationError);
	assert.throws(
		() =>
			registry.validateAndPrepareCall("structmint_pagespeed_lighthouse_cwv_auditor", {
				urlsText: "https://example.com/",
				extraInput: { categories: ["performance", "pwa"] },
			}),
		ToolInputValidationError,
	);
	assert.throws(
		() => registry.validateAndPrepareCall("structmint_pagespeed_lighthouse_cwv_auditor", { sitemapUrl: "ftp://example.com/sitemap.xml" }),
		ToolInputValidationError,
	);
	assert.throws(
		() => registry.validateAndPrepareCall("structmint_extract_diff_pdf_tables", { pdfUrls: ["https://example.com/doc.pdf"], maxTotalChargeUsd: -0.5 }),
		ToolInputValidationError,
	);

	const publicImport = registry.validateAndPrepareCall("structmint_sync_google_sheets", {
		operationMode: "import_public",
		spreadsheetUrlOrId: "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms",
		sheetName: "Class Data",
	});
	assert.equal(publicImport.actorSlug, "google-sheets-dataset-sync");
	assert.equal(publicImport.maxTotalChargeUsd, 0.15);

	const sitemapCall = registry.validateAndPrepareCall("structmint_sitemap_diff_security_audit", {
		targets: ["https://example.com/sitemap.xml"],
		mode: "full_audit",
		maxUrlsToAudit: 10,
	});
	assert.equal(sitemapCall.actorSlug, "sitemap-diff-crawl-security-audit");
	assert.equal(sitemapCall.maxTotalChargeUsd, 0.15);

	const fontDemo = registry.validateAndPrepareCall("structmint_localized_font_fallback_map", { demoMode: true });
	assert.equal(fontDemo.actorSlug, "localized-font-fallback-map");
	assert.equal(fontDemo.actorInput.demoMode, true);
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

test("ApifyActorRunner executes tools, emits structuredContent, and supports read-only structmint_read_run", async () => {
	const recordedRequests: Array<{ url: string; method: string; authHeader: string | null }> = [];
	const mockFetch: FetchLike = async (input, init) => {
		const headers = new Headers(init?.headers);
		recordedRequests.push({
			url: String(input),
			method: init?.method ?? "GET",
			authHeader: headers.get("authorization"),
		});
		if (init?.method === "POST") {
			return Response.json({ data: { id: "FixtureRun", status: "READY" } }, { status: 201 });
		}
		if (new URL(String(input)).pathname.endsWith("/dataset/items")) return Response.json([{ ok: true, rows: 2 }]);
		if (new URL(String(input)).pathname.endsWith("/records/OUTPUT")) return Response.json({ summary: "ok" });
		return Response.json({ data: { id: "FixtureRun", status: "SUCCEEDED" } });
	};

	const dummyToken = ["apify", "test", "dummy", "token", "12345"].join("_");
	const runner = new ApifyActorRunner({ env: { APIFY_TOKEN: dummyToken }, fetchImpl: mockFetch });
	const server = new StructMintMcpServer({ runner });

	const calls = [
		{ name: "structmint_sitemap_diff_security_audit", args: { targets: ["https://example.com"] } },
		{ name: "structmint_localized_font_fallback_map", args: { demoMode: true } },
		{ name: "structmint_bulk_media_download", args: { urls: ["https://example.com/a.png"], imageFormat: "webp" } },
	];
	for (const entry of calls) {
		const response = await server.handleToolCall(entry.name, entry.args);
		assert.notEqual(response.isError, true);
		assert.equal(response.structuredContent?.tool, entry.name);
		assert.equal(response.structuredContent?.runId, "FixtureRun");
		assert.equal(response.structuredContent?.outputState, "COMPLETE");
	}

	const readResp = await server.handleToolCall("structmint_read_run", {
		runId: "FixtureRun",
		actor: "structmint/sitemap-diff-crawl-security-audit",
		limit: 10,
	});
	assert.notEqual(readResp.isError, true);
	assert.equal(readResp.structuredContent?.runId, "FixtureRun");
	assert.deepEqual(readResp.structuredContent?.output, { summary: "ok" });
	assert.ok(recordedRequests.every((r) => r.authHeader === `Bearer ${dummyToken}`));
});

test("ApifyActorRunner redacts tokens from upstream API errors and never crashes", async () => {
	const fakeSecret = ["apify", "super", "secret", "should", "not", "leak"].join("_");
	const runner = new ApifyActorRunner({
		env: { APIFY_TOKEN: fakeSecret },
		fetchImpl: async () => new Response(`Unauthorized token ${fakeSecret}`, { status: 401 }),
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
	const result = await server.handleToolCall("structmint_transcribe_audio_podcast", {
		mediaUrls: ["https://example.com/episode.mp3"],
	});
	assert.equal(result.isError, true);
	assert.match(result.content[0].text, /audio-podcast-transcriber\/runs before retrying/);
	assert.deepEqual(methods, ["POST"]);
});
