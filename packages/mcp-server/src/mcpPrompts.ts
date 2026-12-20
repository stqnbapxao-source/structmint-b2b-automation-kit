/**
 * Guided MCP prompt definitions exposed via `prompts/list` and `prompts/get`.
 */

/** Single argument descriptor advertised in `prompts/list`. */
export interface McpPromptArgument {
	name: string;
	description: string;
	required?: boolean;
}

/** Prompt metadata descriptor returned by `prompts/list`. */
export interface McpPromptDescriptor {
	name: string;
	description: string;
	arguments: McpPromptArgument[];
}

interface InternalPromptSpec extends McpPromptDescriptor {
	render(args: Record<string, string>): string;
}

const PROMPTS: readonly InternalPromptSpec[] = [
	{
		name: "audit_multilingual_fonts_and_sitemap",
		description:
			"Audit deployed multilingual webfonts (Chromium CDP), XML sitemap diffs, TLS expiry, OWASP security headers, and Core Web Vitals with $0 demoMode and spend caps.",
		arguments: [
			{
				name: "targetUrl",
				description: "Deployed HTTPS URL or domain to audit (e.g. https://example.com).",
				required: true,
			},
			{
				name: "maxTotalChargeUsd",
				description: "Maximum spend cap in USD (e.g. 0.01 for sitemap/CWV smoke, 2.50 for live CDP font audit).",
				required: false,
			},
		],
		render(args) {
			const targetUrl = args.targetUrl.trim();
			const cap = args.maxTotalChargeUsd?.trim() || "0.01";
			return [
				`Audit deployed site "${targetUrl}" using StructMint MCP:`,
				"1. First run `structmint_localized_font_fallback_map` with `{ demoMode: true }` ($0.00) if validating the output contract, OR ask the user to confirm the target URLs and `maxTotalChargeUsd` before any paid live launch.",
				`2. Run \`structmint_sitemap_diff_security_audit\` on \`["${targetUrl}"]\` with \`mode: "full_audit"\`, \`maxUrlsToAudit: 10\`, and user-confirmed \`maxTotalChargeUsd: ${cap}\` to inspect HTTP status, TLS expiry, 6 OWASP headers, and JSON-LD/canonical SEO.`,
				`3. Optionally run \`structmint_pagespeed_lighthouse_cwv_auditor\` on \`${targetUrl}\` with \`strategy: "both"\` and explicit user-approved cap.`,
				"4. If any run finishes asynchronously (`outputState: \"PENDING\"`), call `structmint_read_run` with the returned `runId` instead of launching a duplicate run.",
			].join("\n");
		},
	},
	{
		name: "ocr_then_diff_pdfs",
		description:
			"Extract text from scanned PDFs/receipts with RapidOCR ONNX, or diff table cells across two digital PDF editions with Watch baselines.",
		arguments: [
			{
				name: "pdfUrls",
				description: "Comma-separated public HTTPS URLs of the PDFs to inspect.",
				required: true,
			},
			{
				name: "watchStateKey",
				description: "Optional Watch namespace for recurring edition diffs.",
				required: false,
			},
		],
		render(args) {
			const urls = args.pdfUrls
				.split(",")
				.map((s) => s.trim())
				.filter(Boolean);
			const watchKey = args.watchStateKey?.trim() || "pdf-edition-watch";
			return [
				`Inspect PDF URLs (${JSON.stringify(urls)}) with StructMint MCP:`,
				"1. Confirm the PDF URLs and explicit `maxTotalChargeUsd` cap (e.g. `0.01` for a 1-3 page sample) with the user first.",
				`2. For digital text-layer price lists or table diffs across revisions, call \`structmint_extract_diff_pdf_tables\` (\`pdfUrls\`, \`tableStrategy: "auto"\`, \`watchMode: true\`, \`watchStateKey: "${watchKey}"\`).`,
				"3. For scanned PDFs, image invoices, or rotated receipts, call `structmint_pdf_image_ocr_text_extractor` (`urls`, `ocrMode: \"auto\"`, `autoRotate: true`, `includeMarkdown: true`).",
				"4. Use `structmint_read_run` if the run returns `PENDING` to recover `OUTPUT` and dataset rows without relaunching.",
			].join("\n");
		},
	},
	{
		name: "podcast_rss_to_rag_pack",
		description:
			"Monitor a Podcast RSS feed incrementally (onlyNew) or transcribe long MP3/MP4 audio into SRT/VTT captions, Markdown, and RAG chunks.",
		arguments: [
			{
				name: "rssFeedUrl",
				description: "Public Podcast RSS/Atom feed URL or direct media audio URL.",
				required: true,
			},
			{
				name: "watchStateKey",
				description: "Stable Watch key for skipping already transcribed episodes.",
				required: false,
			},
		],
		render(args) {
			const feedUrl = args.rssFeedUrl.trim();
			const watchKey = args.watchStateKey?.trim() || "podcast-rag-watch";
			return [
				`Transcribe and chunk "${feedUrl}" into RAG-ready markdown & captions:`,
				"1. Confirm the feed/media URL, Whisper mode (`base` $0.0055/min vs BYOK $0.0025/min), and `maxTotalChargeUsd` cap (`0.01` for short test clips) with the user.",
				`2. Call \`structmint_transcribe_audio_podcast\` with \`rssFeedUrls: ["${feedUrl}"]\` (or \`mediaUrls\` for a direct MP3/MP4), \`maxEpisodesPerFeed: 1\`, \`includeSrt: true\`, \`includeRagChunks: true\`, \`watchMode: true\`, and \`extraInput: { onlyNew: true, watchStateKey: "${watchKey}" }\`.`,
				"3. Long audio runs return immediately after the initial wait window with `outputState: \"PENDING\"`; poll `structmint_read_run` using the returned `runId` until `SUCCEEDED`.",
			].join("\n");
		},
	},
	{
		name: "catalog_media_webp_r2_sync",
		description:
			"Preview CSV SKU keys locally at $0, deduplicate catalog rows into native Excel/CSV, optimize images to WebP, and sync ZIP or R2/S3.",
		arguments: [
			{
				name: "csvSample",
				description: "Optional inline CSV text (<= 20,000 chars) to preview matching keys locally at $0.",
				required: false,
			},
			{
				name: "datasetOrUrls",
				description: "Product image URLs or Apify Dataset ID to convert to WebP/ZIP or sync to R2/S3.",
				required: false,
			},
		],
		render(args) {
			const hasCsv = Boolean(args.csvSample?.trim());
			const target = args.datasetOrUrls?.trim() || "<YOUR_DATASET_ID_OR_URLS>";
			return [
				"Execute a safe catalog-to-media pipeline:",
				hasCsv
					? "1. Run `structmint_catalog_preview` FIRST on the inline CSV (`$0.00`, zero auth, zero outbound requests) to verify delimiters, leading-zero SKUs, and duplicate groups."
					: "1. If working from CSV data, run `structmint_catalog_preview` first (`$0.00`, zero auth) before launching any billed Actor.",
				"2. After explicit user confirmation of `maxTotalChargeUsd`, call `structmint_dedupe_merge_dataset` (`exportFormat: \"both\"`) to produce cleaned rows and native `.xlsx`.",
				`3. After explicit user confirmation of target bucket/ZIP and cap, pass \`${target}\` to \`structmint_bulk_media_download\` with \`optimizeImages: true\`, \`imageFormat: "webp"\`, \`createZipArchive: true\` (or \`uploadToS3: true\` for R2/S3/B2).`,
			].join("\n");
		},
	},
];

/**
 * Returns public prompt descriptors advertised in `prompts/list`.
 */
export function listMcpPrompts(): McpPromptDescriptor[] {
	return PROMPTS.map(({ name, description, arguments: promptArgs }) => ({
		name,
		description,
		arguments: promptArgs,
	}));
}

/**
 * Resolves and renders a guided prompt by name and validates required arguments.
 * @param name Prompt identifier from `prompts/get`.
 * @param rawArgs Optional key/value map supplied by the MCP client.
 * @returns MCP `prompts/get` result payload.
 * @throws {RangeError} When the prompt name is unknown or a required argument is missing.
 */
export function getMcpPrompt(
	name: string,
	rawArgs: Record<string, unknown> = {},
): {
	description: string;
	messages: Array<{ role: "user"; content: { type: "text"; text: string } }>;
} {
	const spec = PROMPTS.find((p) => p.name === name);
	if (!spec) {
		throw new RangeError(`Unknown prompt "${name}".`);
	}
	const normalizedArgs: Record<string, string> = {};
	for (const arg of spec.arguments) {
		const rawVal = rawArgs[arg.name];
		if (typeof rawVal === "string" && rawVal.trim()) {
			normalizedArgs[arg.name] = rawVal.trim();
		} else if (arg.required) {
			throw new RangeError(`Missing required prompt argument "${arg.name}" for "${name}".`);
		}
	}
	return {
		description: spec.description,
		messages: [
			{
				role: "user",
				content: {
					type: "text",
					text: spec.render(normalizedArgs),
				},
			},
		],
	};
}
