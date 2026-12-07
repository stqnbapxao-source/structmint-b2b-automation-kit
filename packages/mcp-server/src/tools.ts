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
 * Validates a single HTTP(S) URL string.
 * @param toolName MCP tool name for error context.
 * @param fieldName Argument field name being validated.
 * @param value Raw argument value.
 * @param requireHttps When true, rejects plain `http://` URLs.
 * @returns Trimmed URL string.
 */
function validateSingleHttpUrl(
	toolName: string,
	fieldName: string,
	value: unknown,
	requireHttps = false,
): string {
	if (!isNonEmptyString(value)) {
		throw new ToolInputValidationError(
			toolName,
			`Field "${fieldName}" must be a non-empty URL string.`,
		);
	}
	const trimmed = value.trim();
	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		throw new ToolInputValidationError(
			toolName,
			`Invalid URL in "${fieldName}": "${trimmed}".`,
		);
	}
	const validProtocol = requireHttps
		? parsed.protocol === "https:"
		: parsed.protocol === "http:" || parsed.protocol === "https:";
	if (!validProtocol) {
		throw new ToolInputValidationError(
			toolName,
			`URL in "${fieldName}" must use ${requireHttps ? "https://" : "http:// or https://"} protocol: "${trimmed}".`,
		);
	}
	return trimmed;
}

/**
 * Validates newline-separated HTTP(S) URLs (ignoring blank lines and `#` comments).
 * @param toolName MCP tool name for error context.
 * @param fieldName Argument field name being validated.
 * @param value Raw newline-separated URL string.
 * @returns Validated array of trimmed URL strings.
 */
function validateHttpUrlsText(
	toolName: string,
	fieldName: string,
	value: unknown,
): string[] {
	if (typeof value !== "string") {
		throw new ToolInputValidationError(
			toolName,
			`Field "${fieldName}" must be a newline-separated string of HTTP(S) URLs.`,
		);
	}
	const lines = value
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line.length > 0 && !line.startsWith("#"));
	if (lines.length === 0) {
		return [];
	}
	return validateHttpUrlArray(toolName, fieldName, lines);
}

/**
 * Validates an array of inline base64 file/image objects (`{ filename?, base64 }`).
 * @param toolName MCP tool name for error context.
 * @param fieldName Argument field name being validated.
 * @param value Raw array value.
 * @returns Validated array of plain objects with non-empty `base64`.
 */
function validateBase64ObjectArray(
	toolName: string,
	fieldName: string,
	value: unknown,
): Array<Record<string, unknown>> {
	if (!Array.isArray(value)) {
		throw new ToolInputValidationError(
			toolName,
			`Field "${fieldName}" must be an array of { filename, base64 } objects.`,
		);
	}
	const validated: Array<Record<string, unknown>> = [];
	for (let i = 0; i < value.length; i++) {
		const entry = value[i];
		if (!isPlainObject(entry) || !isNonEmptyString(entry.base64)) {
			throw new ToolInputValidationError(
				toolName,
				`Entry ${fieldName}[${i}] must be an object with a non-empty "base64" string.`,
			);
		}
		validated.push(entry);
	}
	return validated;
}

/**
 * Validates an optional string enum field against an allowed set.
 * @param toolName MCP tool name for error context.
 * @param fieldName Argument field name being validated.
 * @param value Raw value.
 * @param allowed Accepted enum strings.
 * @returns Validated enum value.
 */
function validateStringEnum<T extends string>(
	toolName: string,
	fieldName: string,
	value: unknown,
	allowed: readonly T[],
): T {
	if (typeof value !== "string" || !allowed.includes(value as T)) {
		throw new ToolInputValidationError(
			toolName,
			`Field "${fieldName}" must be one of: ${allowed.join(", ")}.`,
		);
	}
	return value as T;
}

/**
 * Validates a bounded numeric or integer field when provided.
 * @param toolName MCP tool name for error context.
 * @param fieldName Argument field name being validated.
 * @param value Raw numeric value.
 * @param min Minimum allowed inclusive value.
 * @param max Maximum allowed inclusive value.
 * @param integerOnly Whether to reject non-integers.
 * @returns Validated number.
 */
function validateBoundedNumber(
	toolName: string,
	fieldName: string,
	value: unknown,
	min: number,
	max: number,
	integerOnly: boolean,
): number {
	if (
		typeof value !== "number" ||
		!Number.isFinite(value) ||
		(integerOnly && !Number.isInteger(value)) ||
		value < min ||
		value > max
	) {
		throw new ToolInputValidationError(
			toolName,
			`Field "${fieldName}" must be ${integerOnly ? "an integer" : "a number"} between ${min} and ${max}.`,
		);
	}
	return value;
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
 * Registry containing all 8 StructMint MCP tool definitions and input validators.
 */
export class StructMintToolRegistry {
	private readonly toolsByName: Map<string, StructMintToolSpec>;
	private readonly orderedTools: StructMintToolSpec[];

	/**
	 * Initializes the registry with the 8 canonical StructMint Apify tools.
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
	 * Returns serializable tool metadata including Actor slugs and default spend caps
	 * for the zero-dependency root `npx` CLI.
	 * @returns Array of tool catalog entries without imperative `prepareCall` hooks.
	 */
	public listToolCatalog(): Array<Omit<StructMintToolSpec, "prepareCall">> {
		return this.orderedTools.map(({ prepareCall: _prepareCall, ...meta }) => meta);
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
	 * Declares all 8 flagship StructMint Apify MCP tools.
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
					"Import public or private Google Sheets into typed Apify Datasets, or export Apify Datasets, inline JSON records, or public JSON/NDJSON/CSV URLs into Google Sheets (append, replace, or upsert by primaryKeyColumn) using Service Account RS256 OAuth2 or 1-click Apps Script with nested JSON flattening, Watch Mode, and automatic 429 backoff (Actor: structmint/google-sheets-dataset-sync). Transparent PPE pricing: $0.00005 start + $0.005/sync + $0.0001/row ($0 on failed, dryRun, or unchanged watch/upsert rows). Default spend guard: maxTotalChargeUsd=0.15.",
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
						operationMode: {
							type: "string",
							enum: [
								"import_public",
								"export_service_account",
								"import_service_account",
								"export_apps_script",
							],
							default: "import_public",
							description:
								"Select import_public (zero-auth public import), export_service_account or import_service_account (Google Service Account OAuth2), or export_apps_script (zero-GCP webhook export).",
						},
						spreadsheetUrlOrId: {
							type: "string",
							description:
								"Full Google Sheets URL (https://docs.google.com/spreadsheets/d/<ID>/edit) or raw Spreadsheet ID. Required for import_public, import_service_account, and export_service_account (unless dryRun=true). Optional for export_apps_script.",
						},
						sheetName: {
							type: "string",
							default: "",
							description:
								"Target worksheet tab name (auto-created on export if missing; empty uses first sheet or gid).",
						},
						gid: {
							type: "string",
							default: "",
							description:
								"Optional numeric tab GID (e.g. '0') used for import_public when sheetName is empty.",
						},
						writeMode: {
							type: "string",
							enum: ["append", "replace", "upsert"],
							default: "append",
							description:
								"Export write strategy: 'append', 'replace', or 'upsert' (updates matching primaryKeyColumn rows in-place + appends new).",
						},
						dryRun: {
							type: "boolean",
							default: false,
							description:
								"When true on export modes, validates sources, flattens JSON, and builds OUTPUT.csv without writing to Google Sheets ($0 sync/row charges).",
						},
						sourceDatasetId: {
							type: "string",
							description:
								"Apify Dataset ID to export into Google Sheets (READ-only under LIMITED_PERMISSIONS).",
						},
						records: {
							type: "array",
							items: { type: "object" },
							description:
								"Optional inline JSON array of objects to export directly into Google Sheets.",
						},
						sourceUrl: {
							type: "string",
							description:
								"Optional public HTTP(S) URL returning JSON, NDJSON, or CSV/TSV rows to export.",
						},
						maxRows: {
							type: "integer",
							minimum: 1,
							maximum: 250000,
							default: 50000,
							description:
								"Maximum number of rows to import or export in a single run (1 to 250,000).",
						},
						serviceAccountJson: {
							type: "string",
							description:
								"Google Cloud Service Account JSON key (required for import_service_account and export_service_account unless dryRun=true).",
						},
						appsScriptUrl: {
							type: "string",
							description:
								"Deployed HTTPS Google Apps Script Web App URL (https://script.google.com/macros/s/.../exec) for export_apps_script mode.",
						},
						webhookSecret: {
							type: "string",
							description:
								"Optional shared secret sent in the JSON body to your Apps Script Web App.",
						},
						primaryKeyColumn: {
							type: "string",
							default: "",
							description:
								"Column name used to match existing rows when writeMode is 'upsert' (e.g. 'id', 'sku', 'url').",
						},
						deduplicateByColumn: {
							type: "string",
							default: "",
							description:
								"Optional column name used to remove duplicate rows within this run before syncing.",
						},
						flattenNestedObjects: {
							type: "boolean",
							default: true,
							description:
								"Recursively flatten nested JSON objects into dot-notation columns (default: true).",
						},
						arrayJoinDelimiter: {
							type: "string",
							default: ", ",
							description:
								"Delimiter used when joining primitive arrays into a single cell (default: ', ').",
						},
						columns: {
							type: "array",
							items: { type: "string" },
							default: [],
							description:
								"Optional ordered list of column names to keep (empty keeps all discovered columns).",
						},
						excludeColumns: {
							type: "array",
							items: { type: "string" },
							default: [],
							description:
								"Optional list of column names to drop before syncing.",
						},
						valueInputOption: {
							type: "string",
							enum: ["USER_ENTERED", "RAW"],
							default: "USER_ENTERED",
							description:
								"Google Sheets cell parsing mode: USER_ENTERED (parse numbers/dates/formulas) or RAW (literal strings).",
						},
						inferTypes: {
							type: "boolean",
							default: true,
							description:
								"Automatically infer numeric and boolean types on public Google Sheet imports (default: true).",
						},
						chunkSize: {
							type: "integer",
							minimum: 50,
							maximum: 5000,
							default: 5000,
							description:
								"Rows written per Google Sheets API batch request (50 to 5,000; auto-capped at 1,000 for Apps Script).",
						},
						maxRetries: {
							type: "integer",
							minimum: 0,
							maximum: 8,
							default: 4,
							description:
								"Maximum exponential-backoff retry attempts on HTTP 429 or 5xx errors (0 to 8).",
						},
						watchMode: {
							type: "boolean",
							default: false,
							description:
								"Persist synced row fingerprints in Named Key-Value Store (structmint-gsheets-watch-v1).",
						},
						onlyNew: {
							type: "boolean",
							default: true,
							description:
								"Skip unchanged previously synced rows when watchMode is enabled ($0 row charge).",
						},
						watchStateKey: {
							type: "string",
							default: "default-gsheets-watch",
							description:
								"Namespace key separating watch checkpoints across spreadsheets or schedules.",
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
					const payload = buildActorPayload(toolName, rawArgs, new Set());
					const operationMode =
						payload.operationMode !== undefined
							? validateStringEnum(toolName, "operationMode", payload.operationMode, [
									"import_public",
									"export_service_account",
									"import_service_account",
									"export_apps_script",
								] as const)
							: "import_public";
					const writeMode =
						payload.writeMode !== undefined
							? validateStringEnum(toolName, "writeMode", payload.writeMode, [
									"append",
									"replace",
									"upsert",
								] as const)
							: "append";
					if (payload.valueInputOption !== undefined) {
						validateStringEnum(
							toolName,
							"valueInputOption",
							payload.valueInputOption,
							["USER_ENTERED", "RAW"] as const,
						);
					}
					const dryRun = payload.dryRun === true;
					if (
						isNonEmptyString(payload.spreadsheetUrlOrId) &&
						/^https?:\/\//i.test(payload.spreadsheetUrlOrId.trim())
					) {
						payload.spreadsheetUrlOrId = validateSingleHttpUrl(
							toolName,
							"spreadsheetUrlOrId",
							payload.spreadsheetUrlOrId,
						);
					}
					if (payload.sourceUrl !== undefined && isNonEmptyString(payload.sourceUrl)) {
						payload.sourceUrl = validateSingleHttpUrl(
							toolName,
							"sourceUrl",
							payload.sourceUrl,
						);
					}
					if (
						payload.appsScriptUrl !== undefined &&
						isNonEmptyString(payload.appsScriptUrl)
					) {
						payload.appsScriptUrl = validateSingleHttpUrl(
							toolName,
							"appsScriptUrl",
							payload.appsScriptUrl,
							true,
						);
					}
					if (payload.gid !== undefined && isNonEmptyString(payload.gid)) {
						if (!/^\d+$/.test(payload.gid.trim())) {
							throw new ToolInputValidationError(
								toolName,
								'Field "gid" must be a numeric worksheet ID (for example "0").',
							);
						}
					}
					if (payload.maxRows !== undefined) {
						validateBoundedNumber(toolName, "maxRows", payload.maxRows, 1, 250000, true);
					}
					if (payload.chunkSize !== undefined) {
						validateBoundedNumber(toolName, "chunkSize", payload.chunkSize, 50, 5000, true);
					}
					if (payload.maxRetries !== undefined) {
						validateBoundedNumber(toolName, "maxRetries", payload.maxRetries, 0, 8, true);
					}

					const isExportMode =
						operationMode === "export_service_account" ||
						operationMode === "export_apps_script";
					const isServiceAccountMode =
						operationMode === "export_service_account" ||
						operationMode === "import_service_account";
					const needsSpreadsheet =
						operationMode === "import_public" ||
						operationMode === "import_service_account" ||
						(operationMode === "export_service_account" && !dryRun);

					if (needsSpreadsheet && !isNonEmptyString(payload.spreadsheetUrlOrId)) {
						throw new ToolInputValidationError(
							toolName,
							`Field "spreadsheetUrlOrId" is required for operationMode "${operationMode}".`,
						);
					}
					if (isExportMode) {
						const hasWriteSource =
							isNonEmptyString(payload.sourceDatasetId) ||
							isNonEmptyArray(payload.records) ||
							isNonEmptyString(payload.sourceUrl) ||
							isPlainObject(rawArgs.extraInput);
						if (!hasWriteSource) {
							throw new ToolInputValidationError(
								toolName,
								`Operation mode "${operationMode}" requires "sourceDatasetId", non-empty "records", or "sourceUrl".`,
							);
						}
						if (writeMode === "upsert" && !isNonEmptyString(payload.primaryKeyColumn)) {
							throw new ToolInputValidationError(
								toolName,
								'Field "primaryKeyColumn" is required when writeMode is "upsert".',
							);
						}
					}
					if (
						isServiceAccountMode &&
						!(operationMode === "export_service_account" && dryRun) &&
						!isNonEmptyString(payload.serviceAccountJson)
					) {
						throw new ToolInputValidationError(
							toolName,
							`Field "serviceAccountJson" is required for operationMode "${operationMode}".`,
						);
					}
					if (
						operationMode === "export_apps_script" &&
						!dryRun &&
						!isNonEmptyString(payload.appsScriptUrl)
					) {
						throw new ToolInputValidationError(
							toolName,
							'Field "appsScriptUrl" is required for operationMode "export_apps_script".',
						);
					}

					payload.maxTotalChargeUsd = maxTotalChargeUsd;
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
			{
				name: "structmint_pdf_image_ocr_text_extractor",
				actorSlug: "pdf-image-ocr-text-extractor",
				defaultMaxTotalChargeUsd: 0.25,
				defaultTimeoutMs: 180_000,
				description:
					"Extract accurate text, page-headed Markdown, optional 4-point line bounding boxes, and token-bounded RAG chunks from scanned PDFs, receipts, invoices, screenshots, and rotated images using pre-baked local RapidOCR (ONNX) with a fast hybrid path for digital PDF text layers (Actor: structmint/pdf-image-ocr-text-extractor). Transparent PPE pricing: $0.00005 start + $0.0025/OCR page or $0.0005/text-layer page ($0 on failed files; OUTPUT.md, OUTPUT.txt, boxes & RAG chunks free). Default spend guard: maxTotalChargeUsd=0.25.",
				annotations: {
					title: "StructMint PDF & Image OCR Text Extractor (Local RapidOCR ONNX)",
					readOnlyHint: true,
					destructiveHint: false,
					idempotentHint: true,
					openWorldHint: true,
				},
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						urlsText: {
							type: "string",
							description:
								"Public HTTP(S) PDF or image URLs, one per line (.pdf, .png, .jpg, .jpeg, .webp, .bmp, .tiff, .gif). Blank lines and # comments are ignored.",
						},
						urls: {
							type: "array",
							items: { type: "string" },
							description:
								"Optional array of public HTTP(S) PDF or image URLs (combined and deduplicated with urlsText).",
						},
						sourceDatasetId: {
							type: "string",
							description:
								"Optional Apify Dataset ID to read PDF or image URLs from (READ-only LIMITED_PERMISSIONS).",
						},
						urlField: {
							type: "string",
							default: "",
							description:
								"Optional field name or dot/bracket path inside dataset items (e.g. 'pdfUrl', 'images[].url'). Blank enables auto-discovery.",
						},
						base64Files: {
							type: "array",
							items: {
								type: "object",
								properties: {
									filename: { type: "string" },
									base64: { type: "string" },
								},
								required: ["base64"],
							},
							default: [],
							description:
								"Optional inline base64 files ([{\"filename\": \"receipt.png\", \"base64\": \"...\"}]) for private documents without public hosting.",
						},
						ocrMode: {
							type: "string",
							enum: ["auto", "force_ocr", "text_only"],
							default: "auto",
							description:
								"OCR routing mode: 'auto' (hybrid fast text-layer + RapidOCR for scans), 'force_ocr' (rasterize every page), or 'text_only'.",
						},
						minTextCharsPerPage: {
							type: "integer",
							minimum: 0,
							maximum: 2000,
							default: 50,
							description:
								"In 'auto' mode, minimum embedded characters per PDF page to use the fast $0.0005 text-layer path (0 to 2000).",
						},
						dpi: {
							type: "integer",
							minimum: 120,
							maximum: 350,
							default: 220,
							description:
								"PDF rasterization DPI for RapidOCR (120 to 350, default: 220).",
						},
						autoRotate: {
							type: "boolean",
							default: true,
							description:
								"Apply EXIF orientation transposition and RapidOCR angle classification for rotated text (default: true).",
						},
						minConfidence: {
							type: "number",
							minimum: 0,
							maximum: 0.99,
							default: 0,
							description:
								"Optional minimum line confidence filter (0.0 to 0.99; default: 0 keeps all lines).",
						},
						includeMarkdown: {
							type: "boolean",
							default: true,
							description:
								"Include page-headed Markdown (## Page 1, ...) in each dataset item (default: true).",
						},
						includeBoundingBoxes: {
							type: "boolean",
							default: false,
							description:
								"Include per-line 4-point polygon bounding boxes, text, and confidence inside pages[] (default: false).",
						},
						includeRagChunks: {
							type: "boolean",
							default: false,
							description:
								"Include page-cited, token-bounded RAG chunks ready for LLM/vector indexing (default: false).",
						},
						ragMaxTokens: {
							type: "integer",
							minimum: 50,
							maximum: 2000,
							default: 400,
							description:
								"Soft estimated token ceiling per RAG chunk when includeRagChunks is enabled (50 to 2000, default: 400).",
						},
						saveFilesToKvs: {
							type: "boolean",
							default: true,
							description:
								"Save consolidated downloadable OUTPUT.md and OUTPUT.txt files to Key-Value Store free (default: true).",
						},
						maxFileSizeMb: {
							type: "integer",
							minimum: 1,
							maximum: 150,
							default: 50,
							description:
								"Maximum allowed file size per PDF or image in MB (1 to 150, default: 50).",
						},
						maxPagesPerPdf: {
							type: "integer",
							minimum: 1,
							maximum: 500,
							default: 50,
							description:
								"Maximum pages processed per PDF or multi-page TIFF (1 to 500, default: 50).",
						},
						maxFiles: {
							type: "integer",
							minimum: 1,
							maximum: 500,
							default: 100,
							description:
								"Maximum unique files processed per run (1 to 500, default: 100).",
						},
						requestTimeoutSecs: {
							type: "integer",
							minimum: 5,
							maximum: 180,
							default: 45,
							description:
								"Per-file HTTP download timeout in seconds (5 to 180, default: 45).",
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
								"Optional additional Actor input fields passed straight to structmint/pdf-image-ocr-text-extractor.",
						},
					},
				},
				prepareCall(rawArgs: Record<string, unknown>): PreparedActorCall {
					const toolName = "structmint_pdf_image_ocr_text_extractor";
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
					let urlsFromText: string[] = [];
					if (payload.urlsText !== undefined) {
						urlsFromText = validateHttpUrlsText(toolName, "urlsText", payload.urlsText);
						if (urlsFromText.length > 0) {
							payload.urlsText = urlsFromText.join("\n");
						}
					}
					if (payload.urls !== undefined) {
						payload.urls = validateHttpUrlArray(toolName, "urls", payload.urls);
					}
					if (payload.base64Files !== undefined) {
						payload.base64Files = validateBase64ObjectArray(
							toolName,
							"base64Files",
							payload.base64Files,
						);
					}
					if (payload.ocrMode !== undefined) {
						validateStringEnum(toolName, "ocrMode", payload.ocrMode, [
							"auto",
							"force_ocr",
							"text_only",
						] as const);
					}
					if (payload.minTextCharsPerPage !== undefined) {
						validateBoundedNumber(
							toolName,
							"minTextCharsPerPage",
							payload.minTextCharsPerPage,
							0,
							2000,
							true,
						);
					}
					if (payload.dpi !== undefined) {
						validateBoundedNumber(toolName, "dpi", payload.dpi, 120, 350, true);
					}
					if (payload.minConfidence !== undefined) {
						validateBoundedNumber(
							toolName,
							"minConfidence",
							payload.minConfidence,
							0,
							0.99,
							false,
						);
					}
					if (payload.ragMaxTokens !== undefined) {
						validateBoundedNumber(
							toolName,
							"ragMaxTokens",
							payload.ragMaxTokens,
							50,
							2000,
							true,
						);
					}
					if (payload.maxFileSizeMb !== undefined) {
						validateBoundedNumber(
							toolName,
							"maxFileSizeMb",
							payload.maxFileSizeMb,
							1,
							150,
							true,
						);
					}
					if (payload.maxPagesPerPdf !== undefined) {
						validateBoundedNumber(
							toolName,
							"maxPagesPerPdf",
							payload.maxPagesPerPdf,
							1,
							500,
							true,
						);
					}
					if (payload.maxFiles !== undefined) {
						validateBoundedNumber(toolName, "maxFiles", payload.maxFiles, 1, 500, true);
					}
					if (payload.requestTimeoutSecs !== undefined) {
						validateBoundedNumber(
							toolName,
							"requestTimeoutSecs",
							payload.requestTimeoutSecs,
							5,
							180,
							true,
						);
					}

					const hasSource =
						urlsFromText.length > 0 ||
						isNonEmptyArray(payload.urls) ||
						isNonEmptyString(payload.sourceDatasetId) ||
						isNonEmptyArray(payload.base64Files);
					if (!hasSource) {
						throw new ToolInputValidationError(
							toolName,
							'Provide at least one document source: non-empty "urlsText", "urls", "sourceDatasetId", or "base64Files".',
						);
					}
					return {
						toolName,
						actorSlug: "pdf-image-ocr-text-extractor",
						actorUrl: getActorStoreUrl("pdf-image-ocr-text-extractor"),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: 180_000,
					};
				},
			},
			{
				name: "structmint_ai_image_upscaler_2x_4x",
				actorSlug: "ai-image-upscaler-2x-4x-batch",
				defaultMaxTotalChargeUsd: 0.25,
				defaultTimeoutMs: 240_000,
				description:
					"Upscale product photos, logos, thumbnails, and illustrations 2x or 4x in bulk using pre-baked local Real-ESRGAN-General-x4v3 ONNX super-resolution (or fast_sharpen) with tiled zero-OOM processing, RGBA alpha preservation, WebP/PNG/JPEG encoding, and optional 1-click ARCHIVE.zip (Actor: structmint/ai-image-upscaler-2x-4x-batch). Transparent PPE pricing: $0.00005 start + $0.008/upscaled image ($0 on failed downloads; alpha preservation & ARCHIVE.zip free). Default spend guard: maxTotalChargeUsd=0.25.",
				annotations: {
					title: "StructMint AI Image Upscaler 2x / 4x Batch (Real-ESRGAN ONNX)",
					readOnlyHint: false,
					destructiveHint: false,
					idempotentHint: true,
					openWorldHint: true,
				},
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						urlsText: {
							type: "string",
							description:
								"Public HTTP(S) image URLs, one per line (.png, .jpg, .jpeg, .webp, .bmp, .tiff, .gif). Blank lines and # comments are ignored.",
						},
						urls: {
							type: "array",
							items: { type: "string" },
							description:
								"Optional array of public HTTP(S) image URLs (combined and deduplicated with urlsText).",
						},
						sourceDatasetId: {
							type: "string",
							description:
								"Optional Apify Dataset ID to read image URLs from (READ-only LIMITED_PERMISSIONS).",
						},
						imageUrlField: {
							type: "string",
							default: "",
							description:
								"Optional field name or dot/bracket path inside dataset items (e.g. 'imageUrl', 'images[].url'). Blank enables auto-discovery.",
						},
						base64Images: {
							type: "array",
							items: {
								type: "object",
								properties: {
									filename: { type: "string" },
									base64: { type: "string" },
								},
								required: ["base64"],
							},
							default: [],
							description:
								"Optional inline base64 images ([{\"filename\": \"logo.png\", \"base64\": \"...\"}]) for private assets without public hosting.",
						},
						scale: {
							type: "integer",
							enum: [2, 4],
							minimum: 2,
							maximum: 4,
							default: 2,
							description:
								"Target super-resolution multiplier: 2 (2x anti-aliased neural, fastest) or 4 (native 4x Real-ESRGAN).",
						},
						mode: {
							type: "string",
							enum: ["ai_neural", "fast_sharpen"],
							default: "ai_neural",
							description:
								"Upscaling engine: 'ai_neural' (local Real-ESRGAN-General-x4v3 ONNX) or 'fast_sharpen' (Lanczos3 + Unsharp Mask).",
						},
						preserveAlpha: {
							type: "boolean",
							default: true,
							description:
								"Preserve RGBA alpha transparency on PNG/WebP logos and cutouts (default: true).",
						},
						autoOrient: {
							type: "boolean",
							default: true,
							description:
								"Automatically apply EXIF orientation transposition for rotated photos (default: true).",
						},
						outputFormat: {
							type: "string",
							enum: ["webp", "png", "jpeg"],
							default: "webp",
							description:
								"Output encoding saved to Apify Key-Value Store: 'webp', 'png', or 'jpeg' (default: 'webp').",
						},
						quality: {
							type: "integer",
							minimum: 50,
							maximum: 100,
							default: 90,
							description:
								"Compression quality for WebP and JPEG output (50 to 100, default: 90).",
						},
						stripMetadata: {
							type: "boolean",
							default: true,
							description:
								"Strip camera EXIF, GPS, and ancillary metadata from outputs (default: true).",
						},
						createZipArchive: {
							type: "boolean",
							default: false,
							description:
								"Bundle all successfully upscaled images into a single downloadable ARCHIVE.zip free (default: false).",
						},
						maxInputDimension: {
							type: "integer",
							minimum: 256,
							maximum: 2048,
							default: 2048,
							description:
								"Maximum input width or height in pixels before tiling (256 to 2048, default: 2048).",
						},
						maxFileSizeMb: {
							type: "integer",
							minimum: 1,
							maximum: 100,
							default: 25,
							description:
								"Maximum allowed download or base64 size per image in MB (1 to 100, default: 25).",
						},
						maxImages: {
							type: "integer",
							minimum: 1,
							maximum: 500,
							default: 100,
							description:
								"Maximum unique images processed per run (1 to 500, default: 100).",
						},
						requestTimeoutSecs: {
							type: "integer",
							minimum: 5,
							maximum: 120,
							default: 45,
							description:
								"Per-image HTTP download timeout in seconds (5 to 120, default: 45).",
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
								"Optional additional Actor input fields passed straight to structmint/ai-image-upscaler-2x-4x-batch.",
						},
					},
				},
				prepareCall(rawArgs: Record<string, unknown>): PreparedActorCall {
					const toolName = "structmint_ai_image_upscaler_2x_4x";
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
					let urlsFromText: string[] = [];
					if (payload.urlsText !== undefined) {
						urlsFromText = validateHttpUrlsText(toolName, "urlsText", payload.urlsText);
						if (urlsFromText.length > 0) {
							payload.urlsText = urlsFromText.join("\n");
						}
					}
					if (payload.urls !== undefined) {
						payload.urls = validateHttpUrlArray(toolName, "urls", payload.urls);
					}
					if (payload.base64Images !== undefined) {
						payload.base64Images = validateBase64ObjectArray(
							toolName,
							"base64Images",
							payload.base64Images,
						);
					}
					if (payload.scale !== undefined) {
						if (payload.scale !== 2 && payload.scale !== 4) {
							throw new ToolInputValidationError(
								toolName,
								'Field "scale" must be integer 2 or 4.',
							);
						}
					}
					if (payload.mode !== undefined) {
						validateStringEnum(toolName, "mode", payload.mode, [
							"ai_neural",
							"fast_sharpen",
						] as const);
					}
					if (payload.outputFormat !== undefined) {
						validateStringEnum(toolName, "outputFormat", payload.outputFormat, [
							"webp",
							"png",
							"jpeg",
						] as const);
					}
					if (payload.quality !== undefined) {
						validateBoundedNumber(toolName, "quality", payload.quality, 50, 100, true);
					}
					if (payload.maxInputDimension !== undefined) {
						validateBoundedNumber(
							toolName,
							"maxInputDimension",
							payload.maxInputDimension,
							256,
							2048,
							true,
						);
					}
					if (payload.maxFileSizeMb !== undefined) {
						validateBoundedNumber(
							toolName,
							"maxFileSizeMb",
							payload.maxFileSizeMb,
							1,
							100,
							true,
						);
					}
					if (payload.maxImages !== undefined) {
						validateBoundedNumber(toolName, "maxImages", payload.maxImages, 1, 500, true);
					}
					if (payload.requestTimeoutSecs !== undefined) {
						validateBoundedNumber(
							toolName,
							"requestTimeoutSecs",
							payload.requestTimeoutSecs,
							5,
							120,
							true,
						);
					}

					const hasSource =
						urlsFromText.length > 0 ||
						isNonEmptyArray(payload.urls) ||
						isNonEmptyString(payload.sourceDatasetId) ||
						isNonEmptyArray(payload.base64Images);
					if (!hasSource) {
						throw new ToolInputValidationError(
							toolName,
							'Provide at least one image source: non-empty "urlsText", "urls", "sourceDatasetId", or "base64Images".',
						);
					}
					return {
						toolName,
						actorSlug: "ai-image-upscaler-2x-4x-batch",
						actorUrl: getActorStoreUrl("ai-image-upscaler-2x-4x-batch"),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: 240_000,
					};
				},
			},
			{
				name: "structmint_pagespeed_lighthouse_cwv_auditor",
				actorSlug: "pagespeed-lighthouse-cwv-auditor",
				defaultMaxTotalChargeUsd: 0.25,
				defaultTimeoutMs: 240_000,
				description:
					"Audit webpage URLs, XML sitemaps, or Apify Datasets in bulk with official Google Lighthouse & Core Web Vitals (LCP, CLS, TBT, FCP, TTFB, Performance, Accessibility, Best Practices, SEO) on Mobile and Desktop, optional Google PSI v5 28-day CrUX real-user field data, agency regression watch diffing, and CSV export (Actor: structmint/pagespeed-lighthouse-cwv-auditor). Transparent PPE pricing: $0.00005 start + $0.0035/URL strategy audit ($0 on bot-blocked, SSRF-rejected, or failed URLs; OUTPUT.csv free). Default spend guard: maxTotalChargeUsd=0.25.",
				annotations: {
					title: "StructMint PageSpeed & Lighthouse Core Web Vitals Auditor",
					readOnlyHint: true,
					destructiveHint: false,
					idempotentHint: true,
					openWorldHint: true,
				},
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						urlsText: {
							type: "string",
							description:
								"Public HTTP(S) webpage URLs (or root domains when discoverFromSitemap=true), one per line. Blank lines and # comments are ignored.",
						},
						urls: {
							type: "array",
							items: { type: "string" },
							description:
								"Optional array of public HTTP(S) webpage URLs (combined and deduplicated with urlsText, sourceDatasetId, and sitemapUrl).",
						},
						sourceDatasetId: {
							type: "string",
							description:
								"Optional upstream Apify Dataset ID to read webpage URLs from (READ-only LIMITED_PERMISSIONS).",
						},
						urlField: {
							type: "string",
							description:
								"Optional field name or dot path inside dataset items (e.g. 'page.url'). Blank enables auto-discovery.",
						},
						sitemapUrl: {
							type: "string",
							description:
								"Optional direct XML sitemap or sitemap index URL (.xml or .xml.gz) to auto-discover pages up to maxUrls.",
						},
						discoverFromSitemap: {
							type: "boolean",
							default: false,
							description:
								"Auto-inspect robots.txt and /sitemap.xml for pasted root domains or XML URLs up to maxUrls (default: false).",
						},
						maxUrls: {
							type: "integer",
							minimum: 1,
							maximum: 200,
							default: 25,
							description:
								"Maximum unique URLs audited in a single run (1 to 200, default: 25).",
						},
						strategy: {
							type: "string",
							enum: ["mobile", "desktop", "both"],
							default: "mobile",
							description:
								"Device emulation profile: 'mobile' (default), 'desktop', or 'both' (2 audits per URL).",
						},
						engine: {
							type: "string",
							enum: ["lighthouse_local", "psi_api", "hybrid"],
							default: "lighthouse_local",
							description:
								"Audit engine: 'lighthouse_local' (default, zero PSI API key/quota limits), 'psi_api' (PSI v5 + CrUX), or 'hybrid' (local lab + CrUX).",
						},
						psiApiKey: {
							type: "string",
							description:
								"Optional Google Cloud PSI v5 API key for higher rate limits in 'psi_api' or 'hybrid' engines.",
						},
						categories: {
							type: "array",
							items: {
								type: "string",
								enum: ["performance", "accessibility", "best-practices", "seo"],
							},
							default: ["performance", "accessibility", "best-practices", "seo"],
							description:
								"Lighthouse audit categories to evaluate (default: all four).",
						},
						locale: {
							type: "string",
							default: "en",
							description:
								"BCP-47 locale for Lighthouse audit titles and opportunity labels (default: 'en').",
						},
						timeoutSecs: {
							type: "integer",
							minimum: 15,
							maximum: 180,
							default: 60,
							description:
								"Per-audit timeout in seconds for a single URL strategy (15 to 180, default: 60).",
						},
						watchMode: {
							type: "boolean",
							default: false,
							description:
								"Persist per-URL Lighthouse baselines in Named KVS (structmint-cwv-watch-v1) and emit scoreDelta with regressionDetected (default: false).",
						},
						watchStateKey: {
							type: "string",
							default: "default-cwv-watch",
							description:
								"Logical namespace separating saved baselines across websites or recurring schedules.",
						},
						regressionThresholdPoints: {
							type: "integer",
							minimum: 1,
							maximum: 50,
							default: 5,
							description:
								"Minimum Performance score drop (1 to 50 points, default: 5) that sets scoreDelta.regressionDetected=true.",
						},
						exportCsv: {
							type: "boolean",
							default: true,
							description:
								"Write downloadable Excel/Sheets-ready OUTPUT.csv report into Key-Value Store free (default: true).",
						},
						includeRawOpportunities: {
							type: "boolean",
							default: true,
							description:
								"Include topOpportunities (savingsMs, savingsBytes) and compact failingAudits on each dataset item (default: true).",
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
								"Optional additional Actor input fields passed straight to structmint/pagespeed-lighthouse-cwv-auditor.",
						},
					},
				},
				prepareCall(rawArgs: Record<string, unknown>): PreparedActorCall {
					const toolName = "structmint_pagespeed_lighthouse_cwv_auditor";
					const maxTotalChargeUsd = resolveSpendCapUsd(
						toolName,
						rawArgs.maxTotalChargeUsd,
						0.25,
					);
					const payload = buildActorPayload(toolName, rawArgs, new Set());
					let urlsFromText: string[] = [];
					if (payload.urlsText !== undefined) {
						urlsFromText = validateHttpUrlsText(toolName, "urlsText", payload.urlsText);
						if (urlsFromText.length > 0) {
							payload.urlsText = urlsFromText.join("\n");
						}
					}
					if (payload.urls !== undefined) {
						payload.urls = validateHttpUrlArray(toolName, "urls", payload.urls);
					}
					if (payload.sitemapUrl !== undefined && isNonEmptyString(payload.sitemapUrl)) {
						payload.sitemapUrl = validateSingleHttpUrl(
							toolName,
							"sitemapUrl",
							payload.sitemapUrl,
						);
					}
					if (payload.strategy !== undefined) {
						validateStringEnum(toolName, "strategy", payload.strategy, [
							"mobile",
							"desktop",
							"both",
						] as const);
					}
					if (payload.engine !== undefined) {
						validateStringEnum(toolName, "engine", payload.engine, [
							"lighthouse_local",
							"psi_api",
							"hybrid",
						] as const);
					}
					if (payload.categories !== undefined) {
						if (!Array.isArray(payload.categories) || payload.categories.length === 0) {
							throw new ToolInputValidationError(
								toolName,
								'Field "categories" must be a non-empty array of Lighthouse categories.',
							);
						}
						for (const category of payload.categories) {
							validateStringEnum(toolName, "categories", category, [
								"performance",
								"accessibility",
								"best-practices",
								"seo",
							] as const);
						}
					}
					if (payload.maxUrls !== undefined) {
						validateBoundedNumber(toolName, "maxUrls", payload.maxUrls, 1, 200, true);
					}
					if (payload.timeoutSecs !== undefined) {
						validateBoundedNumber(
							toolName,
							"timeoutSecs",
							payload.timeoutSecs,
							15,
							180,
							true,
						);
					}
					if (payload.regressionThresholdPoints !== undefined) {
						validateBoundedNumber(
							toolName,
							"regressionThresholdPoints",
							payload.regressionThresholdPoints,
							1,
							50,
							true,
						);
					}

					const hasSource =
						urlsFromText.length > 0 ||
						isNonEmptyArray(payload.urls) ||
						isNonEmptyString(payload.sourceDatasetId) ||
						isNonEmptyString(payload.sitemapUrl);
					if (!hasSource) {
						throw new ToolInputValidationError(
							toolName,
							'Provide at least one target source: non-empty "urlsText", "urls", "sitemapUrl", or "sourceDatasetId".',
						);
					}
					payload.maxTotalChargeUsd = maxTotalChargeUsd;
					return {
						toolName,
						actorSlug: "pagespeed-lighthouse-cwv-auditor",
						actorUrl: getActorStoreUrl("pagespeed-lighthouse-cwv-auditor"),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: 240_000,
					};
				},
			},
		];
	}
}
