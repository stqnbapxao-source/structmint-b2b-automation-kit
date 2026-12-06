import type {
	PreparedActorCall,
	StructMintMcpActorSlug,
	StructMintToolSpec,
} from "./types.js";

/**
 * Raised when a caller supplies malformed or incomplete MCP tool arguments.
 */
export class ToolInputValidationError extends Error {
	/**
	 * Constructs a tool input validation error.
	 * @param toolName Name of the invoked MCP tool.
	 * @param message Human-readable validation explanation.
	 */
	constructor(
		public readonly toolName: string,
		message: string,
	) {
		super(message);
		this.name = "ToolInputValidationError";
	}
}

const APIFY_STORE_BASE = "https://apify.com/structmint";
const MAX_ALLOWED_CHARGE_CAP_USD = 50;

/**
 * Checks whether a value is a non-null plain object record.
 * @param value Unknown input value.
 * @returns True when `value` is a non-array object.
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Checks whether a value is a non-empty string after trimming.
 * @param value Unknown input value.
 * @returns True when `value` is a non-empty string.
 */
function isNonEmptyString(value: unknown): value is string {
	return typeof value === "string" && value.trim().length > 0;
}

/**
 * Checks whether a value is an array with at least one element.
 * @param value Unknown input value.
 * @returns True when `value` is a non-empty array.
 */
function isNonEmptyArray(value: unknown): value is unknown[] {
	return Array.isArray(value) && value.length > 0;
}

/**
 * Validates that every entry in a URL list is an HTTP or HTTPS URL.
 * @param toolName MCP tool name for error context.
 * @param fieldName Argument field name being validated.
 * @param value Raw argument value.
 * @returns Validated array of trimmed URL strings.
 * @throws {ToolInputValidationError} when any item is not a valid http/https URL.
 */
function validateHttpUrlArray(
	toolName: string,
	fieldName: string,
	value: unknown,
): string[] {
	if (!Array.isArray(value)) {
		throw new ToolInputValidationError(
			toolName,
			`Field "${fieldName}" must be an array of HTTP(S) URLs.`,
		);
	}
	const urls: string[] = [];
	for (const item of value) {
		if (!isNonEmptyString(item)) {
			throw new ToolInputValidationError(
				toolName,
				`Every entry in "${fieldName}" must be a non-empty URL string.`,
			);
		}
		const trimmed = item.trim();
		let parsed: URL;
		try {
			parsed = new URL(trimmed);
		} catch {
			throw new ToolInputValidationError(
				toolName,
				`Invalid URL in "${fieldName}": "${trimmed}".`,
			);
		}
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
			throw new ToolInputValidationError(
				toolName,
				`URL in "${fieldName}" must use http:// or https:// protocol: "${trimmed}".`,
			);
		}
		urls.push(trimmed);
	}
	return urls;
}

/**
 * Resolves and validates the per-call `maxTotalChargeUsd` spend guard.
 * @param toolName MCP tool name for error context.
 * @param rawValue Optional caller-provided spend guard.
 * @param defaultUsd Default spend guard for this tool.
 * @returns Validated positive spend cap in USD.
 * @throws {ToolInputValidationError} when the provided cap is not a safe positive number.
 */
function resolveSpendCapUsd(
	toolName: string,
	rawValue: unknown,
	defaultUsd: number,
): number {
	if (rawValue === undefined || rawValue === null) {
		return defaultUsd;
	}
	if (
		typeof rawValue !== "number" ||
		!Number.isFinite(rawValue) ||
		rawValue <= 0 ||
		rawValue > MAX_ALLOWED_CHARGE_CAP_USD
	) {
		throw new ToolInputValidationError(
			toolName,
			`Field "maxTotalChargeUsd" must be a finite number greater than 0 and at most ${MAX_ALLOWED_CHARGE_CAP_USD}.`,
		);
	}
	return Number(rawValue.toFixed(6));
}

/**
 * Merges top-level typed fields and optional `extraInput` while omitting undefined values.
 * @param toolName MCP tool name for error context.
 * @param rawArgs Raw MCP arguments object.
 * @param excludedKeys Meta keys handled outside the Apify Actor input body.
 * @returns Clean Actor input payload.
 */
function buildActorPayload(
	toolName: string,
	rawArgs: Record<string, unknown>,
	excludedKeys: Set<string>,
): Record<string, unknown> {
	const payload: Record<string, unknown> = {};

	if (rawArgs.extraInput !== undefined) {
		if (!isPlainObject(rawArgs.extraInput)) {
			throw new ToolInputValidationError(
				toolName,
				'Field "extraInput" must be a JSON object when provided.',
			);
		}
		for (const [key, val] of Object.entries(rawArgs.extraInput)) {
			if (val !== undefined) {
				payload[key] = val;
			}
		}
	}

	for (const [key, val] of Object.entries(rawArgs)) {
		if (key === "extraInput" || excludedKeys.has(key) || val === undefined) {
			continue;
		}
		payload[key] = val;
	}

	return payload;
}

/**
 * Builds the canonical Apify Store URL for a StructMint Actor slug.
 * @param slug StructMint Apify Actor slug.
 * @returns Public Apify Store page URL.
 */
export function getActorStoreUrl(slug: StructMintMcpActorSlug): string {
	return `${APIFY_STORE_BASE}/${slug}`;
}

/**
 * Registry containing all 5 StructMint MCP tool definitions and input validators.
 */
export class StructMintToolRegistry {
	private readonly toolsByName: Map<string, StructMintToolSpec>;
	private readonly orderedTools: StructMintToolSpec[];

	/**
	 * Initializes the registry with the 5 canonical StructMint Apify tools.
	 */
	constructor() {
		this.orderedTools = this.createToolSpecs();
		this.toolsByName = new Map(
			this.orderedTools.map((tool) => [tool.name, tool]),
		);
	}

	/**
	 * Returns all registered tools formatted for the MCP `tools/list` response.
	 * @returns Array of MCP tool descriptors with JSON schemas and annotations.
	 */
	public listMcpTools(): Array<{
		name: string;
		description: string;
		inputSchema: StructMintToolSpec["inputSchema"];
		annotations: StructMintToolSpec["annotations"];
	}> {
		return this.orderedTools.map((spec) => ({
			name: spec.name,
			description: spec.description,
			inputSchema: spec.inputSchema,
			annotations: spec.annotations,
		}));
	}

	/**
	 * Looks up a tool specification by its exact MCP tool name.
	 * @param name MCP tool name.
	 * @returns Tool specification or `undefined` if unknown.
	 */
	public getTool(name: string): StructMintToolSpec | undefined {
		return this.toolsByName.get(name);
	}

	/**
	 * Validates caller arguments and returns a ready-to-run Apify Actor call.
	 * @param toolName Exact MCP tool name.
	 * @param rawArgs Raw argument value received in `tools/call`.
	 * @returns Validated Apify Actor invocation payload.
	 * @throws {ToolInputValidationError} when the tool is unknown or arguments are invalid.
	 */
	public validateAndPrepareCall(
		toolName: string,
		rawArgs: unknown,
	): PreparedActorCall {
		const spec = this.toolsByName.get(toolName);
		if (!spec) {
			throw new ToolInputValidationError(
				toolName,
				`Unknown tool "${toolName}". Available tools: ${this.orderedTools.map((t) => t.name).join(", ")}.`,
			);
		}
		if (rawArgs !== undefined && !isPlainObject(rawArgs)) {
			throw new ToolInputValidationError(
				toolName,
				"Tool arguments must be a JSON object.",
			);
		}
		return spec.prepareCall(rawArgs ?? {});
	}

	/**
	 * Declares the 5 production StructMint Apify MCP tools.
	 * @returns Ordered list of StructMint tool specifications.
	 */
	private createToolSpecs(): StructMintToolSpec[] {
		return [
			{
				name: "structmint_bulk_media_download",
				actorSlug: "bulk-file-media-downloader",
				defaultMaxTotalChargeUsd: 0.25,
				defaultTimeoutMs: 180_000,
				description:
					"Bulk download images, PDFs, and media files from URLs or an Apify Dataset with optional sharp WebP/AVIF optimization, SHA-256 deduplication/Watch Mode, streaming ARCHIVE.zip creation, and direct AWS S3 or Cloudflare R2 upload (Actor: structmint/bulk-file-media-downloader). Transparent PPE pricing: $0.00005 start + $0.0014-$0.0018/file + $0.0012-$0.0015/WebP + $0.004-$0.005/10 MiB S3/R2 (~$0.33 / 100 WebP images; $0 on failed or SHA-256 unchanged files). Default spend guard: maxTotalChargeUsd=0.25.",
				annotations: {
					title: "StructMint Bulk Media Downloader (WebP/AVIF, ZIP, S3/R2)",
					readOnlyHint: false,
					destructiveHint: false,
					idempotentHint: true,
					openWorldHint: true,
				},
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						urls: {
							type: "array",
							items: { type: "string" },
							description:
								"Direct HTTP(S) image, PDF, or media file URLs to download.",
						},
						sourceDatasetId: {
							type: "string",
							description:
								"Optional Apify Dataset ID to read media URLs from.",
						},
						sourceDatasetUrl: {
							type: "string",
							description:
								"Optional public JSON dataset URL containing media URLs.",
						},
						urlFieldPaths: {
							type: "array",
							items: { type: "string" },
							description:
								"Dot-paths inside dataset items that contain file URLs (e.g. ['imageUrl', 'images.0']).",
						},
						maxFiles: {
							type: "integer",
							minimum: 1,
							description: "Maximum number of files to process in this run.",
						},
						concurrency: {
							type: "integer",
							minimum: 1,
							maximum: 20,
							description: "Parallel download workers (default: 6).",
						},
						optimizeImages: {
							type: "boolean",
							description:
								"Convert/resize raster images using sharp (default: true).",
						},
						imageFormat: {
							type: "string",
							enum: ["webp", "avif", "jpeg", "png", "original"],
							description: "Target image format when optimizeImages is enabled.",
						},
						imageQuality: {
							type: "integer",
							minimum: 1,
							maximum: 100,
							description: "Output image quality (1-100, e.g. 82).",
						},
						maxWidth: {
							type: "integer",
							minimum: 1,
							description: "Optional maximum image width in pixels.",
						},
						maxHeight: {
							type: "integer",
							minimum: 1,
							description: "Optional maximum image height in pixels.",
						},
						stripMetadata: {
							type: "boolean",
							description: "Strip EXIF/camera metadata from optimized images.",
						},
						storeInKvs: {
							type: "boolean",
							description: "Save individual downloaded files to Apify Key-Value Store.",
						},
						createZipArchive: {
							type: "boolean",
							description: "Bundle downloaded assets into a streaming ARCHIVE.zip.",
						},
						uploadToS3: {
							type: "boolean",
							description: "Upload files directly to an S3-compatible bucket (AWS S3, Cloudflare R2, B2).",
						},
						s3Endpoint: {
							type: "string",
							description: "Custom S3-compatible endpoint URL (e.g. Cloudflare R2 endpoint).",
						},
						s3Region: {
							type: "string",
							description: "Target bucket region (e.g. 'auto' for R2 or 'us-east-1').",
						},
						s3Bucket: {
							type: "string",
							description: "Target S3/R2 bucket name.",
						},
						s3Prefix: {
							type: "string",
							description: "Optional object key prefix/folder inside the bucket.",
						},
						accessKeyId: {
							type: "string",
							description: "Optional S3/R2 access key ID when uploadToS3 is true.",
						},
						secretAccessKey: {
							type: "string",
							description: "Optional S3/R2 secret access key when uploadToS3 is true.",
						},
						deduplicateByHash: {
							type: "boolean",
							description: "Deduplicate identical files by SHA-256 content hash.",
						},
						watchMode: {
							type: "boolean",
							description: "Enable incremental Watch Mode across scheduled runs.",
						},
						onlyNew: {
							type: "boolean",
							description: "Skip files already seen in Watch Mode ($0 charge on skipped files).",
						},
						watchStateKey: {
							type: "string",
							description: "Named Watch Mode state namespace key.",
						},
						maxTotalChargeUsd: {
							type: "number",
							minimum: 0.01,
							maximum: MAX_ALLOWED_CHARGE_CAP_USD,
							default: 0.25,
							description:
								"Hard Apify spend guard passed as ?maxTotalChargeUsd=... (default: 0.25 USD).",
						},
						extraInput: {
							type: "object",
							description:
								"Optional additional Actor input fields passed straight to structmint/bulk-file-media-downloader.",
						},
					},
				},
				prepareCall(rawArgs: Record<string, unknown>): PreparedActorCall {
					const toolName = "structmint_bulk_media_download";
					const maxTotalChargeUsd = resolveSpendCapUsd(
						toolName,
						rawArgs.maxTotalChargeUsd,
						0.25,
					);
					const payload = buildActorPayload(toolName, rawArgs, new Set());
					if (payload.urls !== undefined) {
						payload.urls = validateHttpUrlArray(toolName, "urls", payload.urls);
					}
					if (
						payload.sourceDatasetUrl !== undefined &&
						isNonEmptyString(payload.sourceDatasetUrl)
					) {
						payload.sourceDatasetUrl = validateHttpUrlArray(
							toolName,
							"sourceDatasetUrl",
							[payload.sourceDatasetUrl],
						)[0];
					}
					const hasSource =
						isNonEmptyArray(payload.urls) ||
						isNonEmptyString(payload.sourceDatasetId) ||
						isNonEmptyString(payload.sourceDatasetUrl);
					if (!hasSource) {
						throw new ToolInputValidationError(
							toolName,
							'Provide at least one media source: non-empty "urls", "sourceDatasetId", or "sourceDatasetUrl".',
						);
					}
					payload.maxTotalChargeUsd = maxTotalChargeUsd;
					return {
						toolName,
						actorSlug: "bulk-file-media-downloader",
						actorUrl: getActorStoreUrl("bulk-file-media-downloader"),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: 180_000,
					};
				},
			},
			{
				name: "structmint_dedupe_merge_dataset",
				actorSlug: "dataset-lead-dedupe-normalizer",
				defaultMaxTotalChargeUsd: 0.25,
				defaultTimeoutMs: 180_000,
				description:
					"Merge, normalize, and deduplicate Apify Datasets, inline JSON records, CSV, or JSONL via exact canonical keys or Jaro-Winkler fuzzy lead matching, and export clean OUTPUT.csv + native Excel OUTPUT.xlsx (Actor: structmint/dataset-lead-dedupe-normalizer). Transparent PPE pricing: $0.00005 start + $0.30 / 1,000 clean rows ($1.80 / 6,000 rows). Default spend guard: maxTotalChargeUsd=0.25.",
				annotations: {
					title: "StructMint Dataset Merger, Deduplicator & CSV/XLSX Exporter",
					readOnlyHint: false,
					destructiveHint: false,
					idempotentHint: true,
					openWorldHint: true,
				},
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						records: {
							type: "array",
							items: { type: "object" },
							description: "Inline JSON record objects to deduplicate and normalize.",
						},
						sourceDatasetIds: {
							type: "array",
							items: { type: "string" },
							description: "One or more Apify Dataset IDs to merge and deduplicate.",
						},
						sourceUrls: {
							type: "array",
							items: { type: "string" },
							description: "Public HTTP(S) URLs pointing to JSON, JSONL, or CSV files.",
						},
						csvText: {
							type: "string",
							description: "Inline CSV text to parse, deduplicate, and export.",
						},
						jsonlText: {
							type: "string",
							description: "Inline JSON or JSONL text to parse and deduplicate.",
						},
						mode: {
							type: "string",
							enum: ["auto", "generic", "lead"],
							description: "Deduplication engine mode ('auto', 'generic', or fuzzy 'lead').",
						},
						dedupeKeys: {
							type: "array",
							items: { type: "string" },
							description: "Field names used as composite deduplication keys in generic mode.",
						},
						survivorship: {
							type: "string",
							enum: ["most-complete", "first-seen", "last-seen"],
							description: "Rule for choosing or merging fields across duplicate records.",
						},
						exportFormat: {
							type: "string",
							enum: ["dataset", "csv", "xlsx", "both"],
							description: "Output export format (dataset items plus optional OUTPUT.csv / OUTPUT.xlsx).",
						},
						flattenNested: {
							type: "boolean",
							description: "Flatten nested JSON objects into dot-notation columns.",
						},
						includeFields: {
							type: "array",
							items: { type: "string" },
							description: "Optional allowlist of fields to keep in output rows.",
						},
						excludeFields: {
							type: "array",
							items: { type: "string" },
							description: "Optional denylist of fields to drop from output rows.",
						},
						removeEmptyFields: {
							type: "boolean",
							description: "Remove null or empty-string fields from normalized output.",
						},
						normalizeUrls: {
							type: "boolean",
							description: "Canonicalize URLs (case, trailing slash, tracking params) during deduplication.",
						},
						caseSensitive: {
							type: "boolean",
							description: "Enable case-sensitive deduplication key matching.",
						},
						sortBy: {
							type: "string",
							description: "Optional field name used to sort deduplicated output.",
						},
						sortDirection: {
							type: "string",
							enum: ["asc", "desc"],
							description: "Sort direction when sortBy is specified.",
						},
						similarityThreshold: {
							type: "number",
							minimum: 0.5,
							maximum: 1,
							description: "Jaro-Winkler similarity threshold (0.5-1.0, e.g. 0.88) in lead mode.",
						},
						sheetName: {
							type: "string",
							description: "Worksheet name inside generated OUTPUT.xlsx.",
						},
						maxInputRows: {
							type: "integer",
							minimum: 1,
							description: "Safety cap on maximum input rows ingested.",
						},
						maxTotalChargeUsd: {
							type: "number",
							minimum: 0.01,
							maximum: MAX_ALLOWED_CHARGE_CAP_USD,
							default: 0.25,
							description:
								"Hard Apify spend guard passed as ?maxTotalChargeUsd=... (default: 0.25 USD).",
						},
						extraInput: {
							type: "object",
							description:
								"Optional additional Actor input fields passed straight to structmint/dataset-lead-dedupe-normalizer.",
						},
					},
				},
				prepareCall(rawArgs: Record<string, unknown>): PreparedActorCall {
					const toolName = "structmint_dedupe_merge_dataset";
					const maxTotalChargeUsd = resolveSpendCapUsd(
						toolName,
						rawArgs.maxTotalChargeUsd,
						0.25,
					);
					const payload = buildActorPayload(
						toolName,
						rawArgs,
						new Set(["maxTotalChargeUsd"]),
					);
					if (payload.sourceUrls !== undefined) {
						payload.sourceUrls = validateHttpUrlArray(
							toolName,
							"sourceUrls",
							payload.sourceUrls,
						);
					}
					const hasSource =
						isNonEmptyArray(payload.records) ||
						isNonEmptyArray(payload.sourceDatasetIds) ||
						isNonEmptyArray(payload.sourceUrls) ||
						isNonEmptyString(payload.csvText) ||
						isNonEmptyString(payload.jsonlText);
					if (!hasSource) {
						throw new ToolInputValidationError(
							toolName,
							'Provide at least one dataset source: non-empty "records", "sourceDatasetIds", "sourceUrls", "csvText", or "jsonlText".',
						);
					}
					return {
						toolName,
						actorSlug: "dataset-lead-dedupe-normalizer",
						actorUrl: getActorStoreUrl("dataset-lead-dedupe-normalizer"),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: 180_000,
					};
				},
			},
			{
				name: "structmint_transcribe_audio_podcast",
				actorSlug: "audio-podcast-transcriber",
				defaultMaxTotalChargeUsd: 0.25,
				defaultTimeoutMs: 240_000,
				description:
					"Transcribe MP3/MP4/WAV/OGG audio/video URLs, Podcast RSS feeds (with onlyNew Watch Mode), or Apify Datasets into structured text, SRT/VTT captions, timestamped Markdown, and token-bounded RAG chunks using pre-baked local Whisper INT8 + Silero VAD or BYOK Groq/OpenAI/Deepgram (Actor: structmint/audio-podcast-transcriber). Transparent PPE pricing: $0.00005 start + $0.45/60 min local Whisper or $0.15/60 min BYOK ($0 on failed/silent/unchanged). Default spend guard: maxTotalChargeUsd=0.25.",
				annotations: {
					title: "StructMint Audio & Podcast Whisper Transcriber (Text, SRT/VTT, RAG)",
					readOnlyHint: false,
					destructiveHint: false,
					idempotentHint: true,
					openWorldHint: true,
				},
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						mediaUrls: {
							type: "array",
							items: { type: "string" },
							description: "Direct public HTTP(S) audio or video URLs (MP3, MP4, WAV, OGG, M4A).",
						},
						rssFeedUrls: {
							type: "array",
							items: { type: "string" },
							description: "Podcast RSS or Atom feed URLs to discover and transcribe episodes from.",
						},
						maxEpisodesPerFeed: {
							type: "integer",
							minimum: 1,
							description: "Maximum recent episodes to process per RSS feed (default: 3).",
						},
						sourceDatasetId: {
							type: "string",
							description: "Optional Apify Dataset ID containing audio/media URLs.",
						},
						audioUrlField: {
							type: "string",
							description: "Optional dataset item field name holding the audio URL.",
						},
						modelSize: {
							type: "string",
							enum: ["tiny", "base", "small"],
							description: "Local CPU Whisper INT8 model size (default: 'base').",
						},
						byokProvider: {
							type: "string",
							enum: ["none", "groq", "openai", "deepgram"],
							description: "Optional BYOK cloud transcription provider for ultra-low rate.",
						},
						byokApiKey: {
							type: "string",
							description: "Optional API key for the chosen BYOK provider.",
						},
						byokModel: {
							type: "string",
							description: "Optional BYOK model override.",
						},
						language: {
							type: "string",
							description: "Optional ISO-639-1 spoken language hint (e.g. 'en', 'de', 'vi').",
						},
						initialPrompt: {
							type: "string",
							description: "Optional vocabulary or domain glossary prompt to improve accuracy.",
						},
						includeSrt: {
							type: "boolean",
							description: "Generate SRT subtitle captions.",
						},
						includeVtt: {
							type: "boolean",
							description: "Generate WebVTT subtitle captions.",
						},
						includeMarkdown: {
							type: "boolean",
							description: "Generate timestamped Markdown transcript.",
						},
						includeRagChunks: {
							type: "boolean",
							description: "Generate token-bounded RAG chunks with timestamps.",
						},
						ragMaxTokens: {
							type: "integer",
							minimum: 50,
							description: "Target max tokens per RAG chunk (e.g. 300).",
						},
						saveFilesToKvs: {
							type: "boolean",
							description: "Save .srt, .vtt, and .md files into Apify Key-Value Store.",
						},
						watchMode: {
							type: "boolean",
							description: "Enable Watch Mode to avoid re-transcribing seen episodes.",
						},
						onlyNew: {
							type: "boolean",
							description: "Skip already-transcribed items in Watch Mode ($0 charge on skipped).",
						},
						watchStateKey: {
							type: "string",
							description: "Watch Mode state namespace key.",
						},
						vadFilter: {
							type: "boolean",
							description: "Enable Silero VAD silence filtering (default: true).",
						},
						maxTotalChargeUsd: {
							type: "number",
							minimum: 0.01,
							maximum: MAX_ALLOWED_CHARGE_CAP_USD,
							default: 0.25,
							description:
								"Hard Apify spend guard passed as ?maxTotalChargeUsd=... (default: 0.25 USD).",
						},
						extraInput: {
							type: "object",
							description:
								"Optional additional Actor input fields passed straight to structmint/audio-podcast-transcriber.",
						},
					},
				},
				prepareCall(rawArgs: Record<string, unknown>): PreparedActorCall {
					const toolName = "structmint_transcribe_audio_podcast";
					const maxTotalChargeUsd = resolveSpendCapUsd(
						toolName,
						rawArgs.maxTotalChargeUsd,
						0.25,
					);
					const payload = buildActorPayload(
						toolName,
						rawArgs,
						new Set(["maxTotalChargeUsd"]),
					);
					if (payload.mediaUrls !== undefined) {
						payload.mediaUrls = validateHttpUrlArray(
							toolName,
							"mediaUrls",
							payload.mediaUrls,
						);
					}
					if (payload.rssFeedUrls !== undefined) {
						payload.rssFeedUrls = validateHttpUrlArray(
							toolName,
							"rssFeedUrls",
							payload.rssFeedUrls,
						);
					}
					const hasSource =
						isNonEmptyArray(payload.mediaUrls) ||
						isNonEmptyArray(payload.rssFeedUrls) ||
						isNonEmptyString(payload.sourceDatasetId);
					if (!hasSource) {
						throw new ToolInputValidationError(
							toolName,
							'Provide at least one audio source: non-empty "mediaUrls", "rssFeedUrls", or "sourceDatasetId".',
						);
					}
					return {
						toolName,
						actorSlug: "audio-podcast-transcriber",
						actorUrl: getActorStoreUrl("audio-podcast-transcriber"),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: 240_000,
					};
				},
			},
			{
				name: "structmint_extract_diff_pdf_tables",
				actorSlug: "pdf-structured-tables-watch",
				defaultMaxTotalChargeUsd: 0.15,
				defaultTimeoutMs: 120_000,
				description:
					"Extract structured JSON/CSV tables (including rotated Form XObjects, RTL scripts, and merged banners), page-cited RAG chunks, and cell-level report-change diffs from public PDFs (Actor: structmint/pdf-structured-tables-watch). Transparent PPE pricing: $0.00005 start + $0.004-$0.006/PDF ($0.01 min cap; $0 item fee when unchanged in Watch Mode). Default spend guard: maxTotalChargeUsd=0.15.",
				annotations: {
					title: "StructMint PDF Structured Tables & Report-Change Diff",
					readOnlyHint: true,
					destructiveHint: false,
					idempotentHint: true,
					openWorldHint: true,
				},
				inputSchema: {
					type: "object",
					additionalProperties: false,
					required: ["pdfUrls"],
					properties: {
						pdfUrls: {
							type: "array",
							items: { type: "string" },
							minItems: 1,
							description: "Required array of public HTTP(S) PDF URLs to extract and optionally diff.",
						},
						watchMode: {
							type: "boolean",
							description: "Enable Report-Change Watch Mode to compare against previous snapshots.",
						},
						onlyChanged: {
							type: "boolean",
							description: "Emit items only when PDF tables or content changed ($0 item fee if unchanged).",
						},
						watchStateKey: {
							type: "string",
							description: "Watch Mode baseline state key (e.g. 'cloud-fee-schedule').",
						},
						matchBaselineByWatchKey: {
							type: "boolean",
							description: "Match baseline across versioned URLs (Series Mode) using watchStateKey.",
						},
						storeCellValuesForDiff: {
							type: "boolean",
							description: "Store normalized cell values in Watch state for exact cell-level diffs.",
						},
						rowKeyColumns: {
							type: "array",
							items: { type: "string" },
							description: "Optional composite row key columns for stable row matching during diffs.",
						},
						tableStrategy: {
							type: "string",
							enum: ["auto", "lines", "text"],
							description: "Table boundary detection strategy (default: 'auto').",
						},
						includeMarkdown: {
							type: "boolean",
							description: "Include full document Markdown alongside extracted tables.",
						},
						includeRagChunks: {
							type: "boolean",
							description: "Include page-cited RAG text chunks.",
						},
						ragChunkMaxChars: {
							type: "integer",
							minimum: 200,
							description: "Target character length per RAG chunk.",
						},
						maxPagesPerPdf: {
							type: "integer",
							minimum: 1,
							description: "Maximum pages to parse per PDF.",
						},
						maxFileSizeMb: {
							type: "integer",
							minimum: 1,
							description: "Maximum allowed PDF size in MB.",
						},
						maxTotalChargeUsd: {
							type: "number",
							minimum: 0.01,
							maximum: MAX_ALLOWED_CHARGE_CAP_USD,
							default: 0.15,
							description:
								"Hard Apify spend guard passed as ?maxTotalChargeUsd=... (default: 0.15 USD).",
						},
						extraInput: {
							type: "object",
							description:
								"Optional additional Actor input fields passed straight to structmint/pdf-structured-tables-watch.",
						},
					},
				},
				prepareCall(rawArgs: Record<string, unknown>): PreparedActorCall {
					const toolName = "structmint_extract_diff_pdf_tables";
					const maxTotalChargeUsd = resolveSpendCapUsd(
						toolName,
						rawArgs.maxTotalChargeUsd,
						0.15,
					);
					const payload = buildActorPayload(
						toolName,
						rawArgs,
						new Set(["maxTotalChargeUsd"]),
					);
					if (!isNonEmptyArray(payload.pdfUrls)) {
						throw new ToolInputValidationError(
							toolName,
							'Field "pdfUrls" is required and must be a non-empty array of HTTP(S) PDF URLs.',
						);
					}
					payload.pdfUrls = validateHttpUrlArray(
						toolName,
						"pdfUrls",
						payload.pdfUrls,
					);
					return {
						toolName,
						actorSlug: "pdf-structured-tables-watch",
						actorUrl: getActorStoreUrl("pdf-structured-tables-watch"),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: 120_000,
					};
				},
			},
			{
				name: "structmint_sync_google_sheets",
				actorSlug: "google-sheets-dataset-sync",
				defaultMaxTotalChargeUsd: 0.15,
				defaultTimeoutMs: 120_000,
				description:
					"Sync, import, append, replace, or upsert Apify Datasets or inline JSON rows with Google Sheets with key-based deduplication and nested object flattening (Actor: structmint/google-sheets-dataset-sync). Transparent PPE pricing with zero wasted charges on unchanged rows. Default spend guard: maxTotalChargeUsd=0.15.",
				annotations: {
					title: "StructMint Google Sheets & Apify Dataset Sync",
					readOnlyHint: false,
					destructiveHint: false,
					idempotentHint: true,
					openWorldHint: true,
				},
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						spreadsheetId: {
							type: "string",
							description: "Target Google Spreadsheet ID.",
						},
						spreadsheetUrl: {
							type: "string",
							description: "Full Google Sheets URL (alternative to spreadsheetId).",
						},
						sheetName: {
							type: "string",
							description: "Worksheet tab name (e.g. 'Sheet1' or 'Leads').",
						},
						mode: {
							type: "string",
							enum: ["append", "upsert", "replace", "read"],
							description: "Sync direction/mode: 'upsert' (default), 'append', 'replace', or 'read'.",
						},
						sourceDatasetId: {
							type: "string",
							description: "Apify Dataset ID whose items should be synced into Google Sheets.",
						},
						records: {
							type: "array",
							items: { type: "object" },
							description: "Inline JSON row objects to append or upsert into the sheet.",
						},
						dedupeKey: {
							type: "string",
							description: "Single unique column header used for upsert matching.",
						},
						dedupeKeys: {
							type: "array",
							items: { type: "string" },
							description: "Composite column headers used for upsert matching.",
						},
						serviceAccountJson: {
							type: "string",
							description: "Optional Google service account credentials JSON string for private sheets.",
						},
						googleAccessToken: {
							type: "string",
							description: "Optional Google OAuth2 bearer access token.",
						},
						flattenNested: {
							type: "boolean",
							description: "Flatten nested JSON properties into spreadsheet columns (default: true).",
						},
						maxRows: {
							type: "integer",
							minimum: 1,
							description: "Maximum rows to read or write during this sync.",
						},
						maxTotalChargeUsd: {
							type: "number",
							minimum: 0.01,
							maximum: MAX_ALLOWED_CHARGE_CAP_USD,
							default: 0.15,
							description:
								"Hard Apify spend guard passed as ?maxTotalChargeUsd=... (default: 0.15 USD).",
						},
						extraInput: {
							type: "object",
							description:
								"Optional additional Actor input fields passed straight to structmint/google-sheets-dataset-sync.",
						},
					},
				},
				prepareCall(rawArgs: Record<string, unknown>): PreparedActorCall {
					const toolName = "structmint_sync_google_sheets";
					const maxTotalChargeUsd = resolveSpendCapUsd(
						toolName,
						rawArgs.maxTotalChargeUsd,
						0.15,
					);
					const payload = buildActorPayload(
						toolName,
						rawArgs,
						new Set(["maxTotalChargeUsd"]),
					);
					if (
						payload.spreadsheetUrl !== undefined &&
						isNonEmptyString(payload.spreadsheetUrl)
					) {
						payload.spreadsheetUrl = validateHttpUrlArray(
							toolName,
							"spreadsheetUrl",
							[payload.spreadsheetUrl],
						)[0];
					}
					const hasSpreadsheet =
						isNonEmptyString(payload.spreadsheetId) ||
						isNonEmptyString(payload.spreadsheetUrl);
					if (!hasSpreadsheet) {
						throw new ToolInputValidationError(
							toolName,
							'Provide either "spreadsheetId" or "spreadsheetUrl" identifying the target Google Sheet.',
						);
					}
					const mode = isNonEmptyString(payload.mode) ? payload.mode : "upsert";
					if (mode !== "read") {
						const hasWriteSource =
							isNonEmptyString(payload.sourceDatasetId) ||
							isNonEmptyArray(payload.records) ||
							isPlainObject(rawArgs.extraInput);
						if (!hasWriteSource) {
							throw new ToolInputValidationError(
								toolName,
								`Mode "${mode}" requires "sourceDatasetId" or non-empty "records" (or set mode="read").`,
							);
						}
					}
					return {
						toolName,
						actorSlug: "google-sheets-dataset-sync",
						actorUrl: getActorStoreUrl("google-sheets-dataset-sync"),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: 120_000,
					};
				},
			},
		];
	}
}
