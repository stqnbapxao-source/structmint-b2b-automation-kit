import type {
	JsonSchemaObject,
	PreparedActorCall,
	StructMintMcpActorSlug,
	StructMintToolAnnotations,
	StructMintToolSpec,
} from "./types.js";

/**
 * Raised when a caller supplies malformed or incomplete MCP tool arguments.
 */
export class ToolInputValidationError extends Error {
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
const READ_RUN_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const ACTOR_REF_PATTERN = /^structmint\/([a-z0-9-]+)$/;

/** Shared MCP `outputSchema` for Actor execution and `structmint_read_run`. */
export const ACTOR_RUN_OUTPUT_SCHEMA: JsonSchemaObject = {
	type: "object",
	properties: {
		runId: { type: "string" },
		status: { type: "string" },
		outputState: { type: "string" },
		runUrl: { type: "string" },
		itemCount: { type: "integer" },
		items: { type: "array" },
	},
	required: ["runId", "status", "outputState", "runUrl", "itemCount", "items"],
};

/** Read-only run inspection tool preventing duplicate billed launches. */
export const READ_RUN_TOOL = {
	name: "structmint_read_run",
	description:
		"Read status, compact OUTPUT summary, and Dataset items of an existing StructMint Apify run without launching a new run.",
	inputSchema: {
		type: "object" as const,
		additionalProperties: false,
		properties: {
			runId: {
				type: "string",
				pattern: "^[A-Za-z0-9_-]{1,64}$",
				description: "Existing Apify run ID from a previous receipt.",
			},
			actor: {
				type: "string",
				description: "Optional Actor slug (e.g. structmint/sitemap-diff-crawl-security-audit).",
			},
			limit: {
				type: "integer",
				minimum: 1,
				maximum: 100,
				default: 25,
				description: "Max Dataset items to return (1-100).",
			},
		},
		required: ["runId"],
	},
	outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
	annotations: {
		title: "Read an existing StructMint run",
		readOnlyHint: true,
		destructiveHint: false,
		idempotentHint: true,
		openWorldHint: true,
	},
};

/** Validates arguments for `structmint_read_run`. */
export function validateReadRunArgs(
	rawArgs: Record<string, unknown>,
	knownSlugs: ReadonlySet<string>,
): { runId: string; actorSlug: string; limit: number } {
	if (Object.keys(rawArgs).some((k) => !Object.hasOwn(READ_RUN_TOOL.inputSchema.properties, k))) {
		throw new ToolInputValidationError(
			READ_RUN_TOOL.name,
			"Use only runId, optional actor, and optional limit (1-100).",
		);
	}
	const { runId, actor, limit = 25 } = rawArgs;
	if (typeof runId !== "string" || !READ_RUN_ID_PATTERN.test(runId)) {
		throw new ToolInputValidationError(
			READ_RUN_TOOL.name,
			'Field "runId" must be 1-64 alphanumeric, dash, or underscore characters.',
		);
	}
	let actorSlug = "unknown";
	if (actor !== undefined) {
		const match = typeof actor === "string" ? ACTOR_REF_PATTERN.exec(actor) : null;
		if (!match || !knownSlugs.has(match[1])) {
			throw new ToolInputValidationError(
				READ_RUN_TOOL.name,
				`Unknown actor "${String(actor)}". Omit actor or pass a valid structmint/<slug>.`,
			);
		}
		actorSlug = match[1];
	}
	if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 100) {
		throw new ToolInputValidationError(
			READ_RUN_TOOL.name,
			'Field "limit" must be an integer between 1 and 100.',
		);
	}
	return { runId, actorSlug, limit };
}

/** Public Apify Store page URL for a StructMint Actor slug. */
export function getActorStoreUrl(slug: string): string {
	return `${APIFY_STORE_BASE}/${slug}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
	return typeof value === "string" && value.trim().length > 0;
}

function isNonEmptyArray(value: unknown): value is unknown[] {
	return Array.isArray(value) && value.length > 0;
}

function validateHttpUrlArray(toolName: string, fieldName: string, value: unknown): string[] {
	if (!Array.isArray(value)) {
		throw new ToolInputValidationError(toolName, `Field "${fieldName}" must be an array of HTTP(S) URLs.`);
	}
	const urls: string[] = [];
	for (const item of value) {
		if (!isNonEmptyString(item)) {
			throw new ToolInputValidationError(toolName, `Every entry in "${fieldName}" must be a non-empty URL string.`);
		}
		const trimmed = item.trim();
		let parsed: URL;
		try {
			parsed = new URL(trimmed);
		} catch {
			throw new ToolInputValidationError(toolName, `Invalid URL in "${fieldName}": "${trimmed}".`);
		}
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
			throw new ToolInputValidationError(toolName, `URL in "${fieldName}" must use http:// or https:// protocol: "${trimmed}".`);
		}
		urls.push(trimmed);
	}
	return urls;
}

function validateSingleHttpUrl(toolName: string, fieldName: string, value: unknown, requireHttps = false): string {
	if (!isNonEmptyString(value)) {
		throw new ToolInputValidationError(toolName, `Field "${fieldName}" must be a non-empty URL string.`);
	}
	const trimmed = value.trim();
	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		throw new ToolInputValidationError(toolName, `Invalid URL in "${fieldName}": "${trimmed}".`);
	}
	const validProtocol = requireHttps ? parsed.protocol === "https:" : parsed.protocol === "http:" || parsed.protocol === "https:";
	if (!validProtocol) {
		throw new ToolInputValidationError(
			toolName,
			`URL in "${fieldName}" must use ${requireHttps ? "https://" : "http:// or https://"} protocol: "${trimmed}".`,
		);
	}
	return trimmed;
}

function validateHttpUrlsText(toolName: string, fieldName: string, value: unknown): string[] {
	if (typeof value !== "string") {
		throw new ToolInputValidationError(toolName, `Field "${fieldName}" must be a newline-separated string of HTTP(S) URLs.`);
	}
	const lines = value
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line.length > 0 && !line.startsWith("#"));
	if (lines.length === 0) return [];
	return validateHttpUrlArray(toolName, fieldName, lines);
}

function validateBase64ObjectArray(toolName: string, fieldName: string, value: unknown): Array<Record<string, unknown>> {
	if (!Array.isArray(value)) {
		throw new ToolInputValidationError(toolName, `Field "${fieldName}" must be an array of { filename, base64 } objects.`);
	}
	const validated: Array<Record<string, unknown>> = [];
	for (let i = 0; i < value.length; i++) {
		const entry = value[i];
		if (!isPlainObject(entry) || !isNonEmptyString(entry.base64)) {
			throw new ToolInputValidationError(toolName, `Entry ${fieldName}[${i}] must be an object with a non-empty "base64" string.`);
		}
		validated.push(entry);
	}
	return validated;
}

function validateStringEnum<T extends string>(toolName: string, fieldName: string, value: unknown, allowed: readonly T[]): T {
	if (typeof value !== "string" || !allowed.includes(value as T)) {
		throw new ToolInputValidationError(toolName, `Field "${fieldName}" must be one of: ${allowed.join(", ")}.`);
	}
	return value as T;
}

function validateBoundedNumber(
	toolName: string,
	fieldName: string,
	value: unknown,
	min: number,
	max: number,
	integerOnly: boolean,
): number {
	if (typeof value !== "number" || !Number.isFinite(value) || (integerOnly && !Number.isInteger(value)) || value < min || value > max) {
		throw new ToolInputValidationError(
			toolName,
			`Field "${fieldName}" must be ${integerOnly ? "an integer" : "a number"} between ${min} and ${max}.`,
		);
	}
	return value;
}

function resolveSpendCapUsd(toolName: string, rawCap: unknown, extraCap: unknown, defaultUsd: number): number {
	const provided = [rawCap, extraCap].filter((cap) => cap !== undefined);
	if (provided.length === 0) return defaultUsd;
	for (const cap of provided) {
		if (typeof cap !== "number" || !Number.isFinite(cap) || cap <= 0 || cap > MAX_ALLOWED_CHARGE_CAP_USD) {
			throw new ToolInputValidationError(
				toolName,
				`Field "maxTotalChargeUsd" must be a finite number greater than 0 and at most ${MAX_ALLOWED_CHARGE_CAP_USD}.`,
			);
		}
	}
	const cap = Math.min(rawCap === undefined ? defaultUsd : MAX_ALLOWED_CHARGE_CAP_USD, ...(provided as number[]));
	return Number(cap.toFixed(6));
}

function buildActorPayload(rawArgs: Record<string, unknown>, excludedKeys: Set<string>): Record<string, unknown> {
	const extra = isPlainObject(rawArgs.extraInput) ? rawArgs.extraInput : {};
	const payload: Record<string, unknown> = { ...extra };
	for (const [key, value] of Object.entries(rawArgs)) {
		if (key === "extraInput" || excludedKeys.has(key) || value === undefined) continue;
		payload[key] = value;
	}
	return payload;
}

function actorAnnotations(title: string, destructive = false): StructMintToolAnnotations {
	return {
		title,
		readOnlyHint: false,
		destructiveHint: destructive,
		idempotentHint: false,
		openWorldHint: true,
	};
}

/**
 * Registry holding all 14 live StructMint Apify Actor tools with slim MCP schemas
 * (`<= 10` properties, `< 120`-char descriptions, `outputSchema`, `readOnlyHint: false`)
 * and strict input validation.
 */
export class StructMintToolRegistry {
	private readonly specs: readonly StructMintToolSpec[];
	private readonly byName: Map<string, StructMintToolSpec>;
	private readonly slugs: Set<string>;

	constructor() {
		this.specs = this.createSpecs();
		this.byName = new Map(this.specs.map((spec) => [spec.name, spec]));
		this.slugs = new Set(this.specs.map((spec) => spec.actorSlug));
	}

	/** Returns all Actor launch tools formatted for `tools/list`. */
	public listMcpTools(): Array<{
		name: string;
		description: string;
		inputSchema: JsonSchemaObject;
		outputSchema: JsonSchemaObject;
		annotations: StructMintToolAnnotations;
	}> {
		return this.specs.map((spec) => ({
			name: spec.name,
			description: spec.description,
			inputSchema: spec.inputSchema,
			outputSchema: spec.outputSchema,
			annotations: spec.annotations,
		}));
	}

	/** Finds a tool spec by exact MCP tool name. */
	public getTool(toolName: string): StructMintToolSpec | undefined {
		return this.byName.get(toolName);
	}

	/** Returns the set of valid live StructMint Actor slugs. */
	public getKnownSlugs(): ReadonlySet<string> {
		return this.slugs;
	}

	/** Validates caller arguments and transforms them into an Apify Actor call. */
	public validateAndPrepareCall(toolName: string, rawArgs: unknown): PreparedActorCall {
		const spec = this.byName.get(toolName);
		if (!spec) {
			throw new ToolInputValidationError(toolName, `Unknown StructMint MCP tool: "${toolName}".`);
		}
		if (!isPlainObject(rawArgs)) {
			throw new ToolInputValidationError(toolName, "Tool arguments must be a JSON object.");
		}
		return spec.prepareCall(rawArgs);
	}

	private createSpecs(): StructMintToolSpec[] {
		return [
			{
				name: "structmint_localized_font_fallback_map",
				actorSlug: "localized-font-fallback-map",
				defaultMaxTotalChargeUsd: 2.5,
				defaultTimeoutMs: 180_000,
				description:
					"Audit live webfont rendering & unicode-range fallback via Chromium CDP (CSS.getPlatformFontsForNode). $0 demoMode.",
				annotations: actorAnnotations("Audit live webfont fallback (Chromium CDP)"),
				outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						demoMode: { type: "boolean", default: true, description: "$0 offline demo fixture" },
						targets: { type: "array", maxItems: 20, items: { type: "string" }, description: "HTTPS URLs to audit" },
						verifyRepair: { type: "boolean", default: true, description: "Verify suggested @font-face fix in Chromium" },
						includeCleanSelectors: { type: "boolean", default: false, description: "Include passing selectors too" },
						maxPages: { type: "integer", default: 20, minimum: 1, maximum: 20, description: "Max page-locale checks (1-20)" },
						maxTotalChargeUsd: { type: "number", default: 2.5, minimum: 0.01, maximum: 50, description: "USD spend cap" },
						extraInput: { type: "object", description: "Optional Actor input overrides" },
					},
				},
				prepareCall(rawArgs) {
					const extraCap = isPlainObject(rawArgs.extraInput) ? rawArgs.extraInput.maxTotalChargeUsd : undefined;
					const maxTotalChargeUsd = resolveSpendCapUsd(this.name, rawArgs.maxTotalChargeUsd, extraCap, 2.5);
					const payload = buildActorPayload(rawArgs, new Set());
					if (payload.demoMode === undefined) payload.demoMode = true;
					if (payload.demoMode === false && !isNonEmptyArray(payload.targets)) {
						throw new ToolInputValidationError(this.name, 'Provide non-empty "targets" URLs or set demoMode=true.');
					}
					if (payload.targets !== undefined) {
						payload.targets = validateHttpUrlArray(this.name, "targets", payload.targets);
					}
					if (payload.maxPages !== undefined) {
						validateBoundedNumber(this.name, "maxPages", payload.maxPages, 1, 20, true);
					}
					payload.maxTotalChargeUsd = maxTotalChargeUsd;
					return {
						toolName: this.name,
						actorSlug: this.actorSlug,
						actorUrl: getActorStoreUrl(this.actorSlug),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: this.defaultTimeoutMs,
					};
				},
			},
			{
				name: "structmint_sitemap_diff_security_audit",
				actorSlug: "sitemap-diff-crawl-security-audit",
				defaultMaxTotalChargeUsd: 0.15,
				defaultTimeoutMs: 180_000,
				description:
					"Audit XML sitemaps, redirects, TLS expiry, 6 OWASP security headers & JSON-LD/canonical SEO ($0.0045/URL).",
				annotations: actorAnnotations("Audit sitemap diffs, TLS & OWASP headers"),
				outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
				inputSchema: {
					type: "object",
					additionalProperties: false,
					required: ["targets"],
					properties: {
						targets: { type: "array", minItems: 1, maxItems: 15, items: { type: "string" }, description: "Domains, URLs, or sitemap.xml URLs" },
						mode: { type: "string", enum: ["full_audit", "sitemap_only"], default: "full_audit", description: "full_audit or sitemap_only" },
						maxUrlsToAudit: { type: "integer", default: 10, minimum: 1, maximum: 500, description: "Max URLs audited (1-500)" },
						watchMode: { type: "boolean", default: false, description: "Detect added/removed/changed URLs" },
						onlyChanges: { type: "boolean", default: true, description: "Emit only changed URLs in watchMode" },
						checkTls: { type: "boolean", default: true, description: "Check TLS version & cert expiry" },
						extractSeo: { type: "boolean", default: true, description: "Extract canonical, robots & JSON-LD" },
						maxTotalChargeUsd: { type: "number", default: 0.15, minimum: 0.01, maximum: 50, description: "USD spend cap" },
						extraInput: { type: "object", description: "watchNamespace, concurrency, respectRobotsTxt" },
					},
				},
				prepareCall(rawArgs) {
					const extraCap = isPlainObject(rawArgs.extraInput) ? rawArgs.extraInput.maxTotalChargeUsd : undefined;
					const maxTotalChargeUsd = resolveSpendCapUsd(this.name, rawArgs.maxTotalChargeUsd, extraCap, 0.15);
					const payload = buildActorPayload(rawArgs, new Set());
					if (!Array.isArray(payload.targets) || payload.targets.length === 0) {
						throw new ToolInputValidationError(this.name, 'Field "targets" must be a non-empty array of domains or URLs.');
					}
					for (const t of payload.targets) {
						if (!isNonEmptyString(t)) {
							throw new ToolInputValidationError(this.name, 'Every entry in "targets" must be a non-empty string.');
						}
					}
					if (payload.mode !== undefined) {
						validateStringEnum(this.name, "mode", payload.mode, ["full_audit", "sitemap_only"] as const);
					}
					if (payload.maxUrlsToAudit !== undefined) {
						validateBoundedNumber(this.name, "maxUrlsToAudit", payload.maxUrlsToAudit, 1, 500, true);
					}
					payload.maxTotalChargeUsd = maxTotalChargeUsd;
					return {
						toolName: this.name,
						actorSlug: this.actorSlug,
						actorUrl: getActorStoreUrl(this.actorSlug),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: this.defaultTimeoutMs,
					};
				},
			},
			{
				name: "structmint_pagespeed_lighthouse_cwv_auditor",
				actorSlug: "pagespeed-lighthouse-cwv-auditor",
				defaultMaxTotalChargeUsd: 0.25,
				defaultTimeoutMs: 240_000,
				description:
					"Audit Core Web Vitals (LCP, CLS, TBT, INP) & Lighthouse 12 scores across URLs or sitemaps ($0.0035/audit).",
				annotations: actorAnnotations("Audit Core Web Vitals & Lighthouse 12"),
				outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						urlsText: { type: "string", description: "Newline HTTP(S) URLs to audit" },
						urls: { type: "array", items: { type: "string" }, description: "Array of HTTP(S) URLs to audit" },
						sitemapUrl: { type: "string", description: "XML sitemap URL to discover pages" },
						strategy: { type: "string", enum: ["mobile", "desktop", "both"], default: "mobile", description: "mobile, desktop, or both" },
						engine: { type: "string", enum: ["lighthouse_local", "psi_api", "hybrid"], default: "lighthouse_local", description: "lighthouse_local, psi_api, or hybrid" },
						maxUrls: { type: "integer", default: 25, minimum: 1, maximum: 500, description: "Max URLs audited per run" },
						watchMode: { type: "boolean", default: false, description: "Track score regressions vs prior runs" },
						exportCsv: { type: "boolean", default: true, description: "Save OUTPUT.csv to Key-Value Store" },
						maxTotalChargeUsd: { type: "number", default: 0.25, minimum: 0.01, maximum: 50, description: "USD spend cap" },
						extraInput: { type: "object", description: "sourceDatasetId, categories, psiApiKey, watchNamespace" },
					},
				},
				prepareCall(rawArgs) {
					const extraCap = isPlainObject(rawArgs.extraInput) ? rawArgs.extraInput.maxTotalChargeUsd : undefined;
					const maxTotalChargeUsd = resolveSpendCapUsd(this.name, rawArgs.maxTotalChargeUsd, extraCap, 0.25);
					const payload = buildActorPayload(rawArgs, new Set());
					let urlsFromText: string[] = [];
					if (payload.urlsText !== undefined) {
						urlsFromText = validateHttpUrlsText(this.name, "urlsText", payload.urlsText);
						if (urlsFromText.length > 0) payload.urlsText = urlsFromText.join("\n");
					}
					if (payload.urls !== undefined) payload.urls = validateHttpUrlArray(this.name, "urls", payload.urls);
					if (payload.sitemapUrl !== undefined && isNonEmptyString(payload.sitemapUrl)) {
						payload.sitemapUrl = validateSingleHttpUrl(this.name, "sitemapUrl", payload.sitemapUrl);
					}
					if (payload.strategy !== undefined) validateStringEnum(this.name, "strategy", payload.strategy, ["mobile", "desktop", "both"] as const);
					if (payload.engine !== undefined) validateStringEnum(this.name, "engine", payload.engine, ["lighthouse_local", "psi_api", "hybrid"] as const);
					if (payload.categories !== undefined) {
						if (!Array.isArray(payload.categories) || payload.categories.length === 0) {
							throw new ToolInputValidationError(this.name, 'Field "categories" must be a non-empty array.');
						}
						for (const c of payload.categories) validateStringEnum(this.name, "categories", c, ["performance", "accessibility", "best-practices", "seo"] as const);
					}
					if (payload.maxUrls !== undefined) validateBoundedNumber(this.name, "maxUrls", payload.maxUrls, 1, 500, true);
					if (payload.timeoutSecs !== undefined) validateBoundedNumber(this.name, "timeoutSecs", payload.timeoutSecs, 15, 180, true);
					if (payload.regressionThresholdPoints !== undefined) {
						validateBoundedNumber(this.name, "regressionThresholdPoints", payload.regressionThresholdPoints, 1, 50, true);
					}
					const hasSource =
						urlsFromText.length > 0 ||
						isNonEmptyArray(payload.urls) ||
						isNonEmptyString(payload.sourceDatasetId) ||
						isNonEmptyString(payload.sitemapUrl);
					if (!hasSource) {
						throw new ToolInputValidationError(this.name, 'Provide non-empty "urlsText", "urls", "sitemapUrl", or "sourceDatasetId".');
					}
					payload.maxTotalChargeUsd = maxTotalChargeUsd;
					return {
						toolName: this.name,
						actorSlug: this.actorSlug,
						actorUrl: getActorStoreUrl(this.actorSlug),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: this.defaultTimeoutMs,
					};
				},
			},
			{
				name: "structmint_pdf_image_ocr_text_extractor",
				actorSlug: "pdf-image-ocr-text-extractor",
				defaultMaxTotalChargeUsd: 0.25,
				defaultTimeoutMs: 180_000,
				description:
					"Extract text, Markdown & RAG chunks from scanned PDFs/images via RapidOCR ONNX + auto-rotate ($0.0025/OCR page).",
				annotations: actorAnnotations("Extract OCR text & Markdown from scanned PDFs"),
				outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						urlsText: { type: "string", description: "Newline PDF/PNG/JPG/WebP URLs" },
						urls: { type: "array", items: { type: "string" }, description: "Array of PDF/image URLs" },
						base64Files: { type: "array", items: { type: "object" }, description: "Base64 files [{filename, base64}]" },
						ocrMode: { type: "string", enum: ["auto", "force_ocr", "text_only"], default: "auto", description: "auto, force_ocr, or text_only" },
						dpi: { type: "integer", default: 220, minimum: 100, maximum: 300, description: "PDF rasterization DPI (100-300)" },
						autoRotate: { type: "boolean", default: true, description: "Fix EXIF & 90/180/270 scan rotation" },
						includeMarkdown: { type: "boolean", default: true, description: "Include page-headed Markdown" },
						maxTotalChargeUsd: { type: "number", default: 0.25, minimum: 0.01, maximum: 50, description: "USD spend cap" },
						extraInput: { type: "object", description: "sourceDatasetId, includeBoundingBoxes, includeRagChunks" },
					},
				},
				prepareCall(rawArgs) {
					const extraCap = isPlainObject(rawArgs.extraInput) ? rawArgs.extraInput.maxTotalChargeUsd : undefined;
					const maxTotalChargeUsd = resolveSpendCapUsd(this.name, rawArgs.maxTotalChargeUsd, extraCap, 0.25);
					const payload = buildActorPayload(rawArgs, new Set(["maxTotalChargeUsd"]));
					let urlsFromText: string[] = [];
					if (payload.urlsText !== undefined) {
						urlsFromText = validateHttpUrlsText(this.name, "urlsText", payload.urlsText);
						if (urlsFromText.length > 0) payload.urlsText = urlsFromText.join("\n");
					}
					if (payload.urls !== undefined) payload.urls = validateHttpUrlArray(this.name, "urls", payload.urls);
					if (payload.base64Files !== undefined) payload.base64Files = validateBase64ObjectArray(this.name, "base64Files", payload.base64Files);
					if (payload.ocrMode !== undefined) validateStringEnum(this.name, "ocrMode", payload.ocrMode, ["auto", "force_ocr", "text_only"] as const);
					if (payload.dpi !== undefined) validateBoundedNumber(this.name, "dpi", payload.dpi, 100, 300, true);
					if (payload.maxFileSizeMb !== undefined) validateBoundedNumber(this.name, "maxFileSizeMb", payload.maxFileSizeMb, 1, 200, true);
					if (payload.maxPagesPerPdf !== undefined) validateBoundedNumber(this.name, "maxPagesPerPdf", payload.maxPagesPerPdf, 1, 500, true);
					if (payload.maxFiles !== undefined) validateBoundedNumber(this.name, "maxFiles", payload.maxFiles, 1, 500, true);
					const hasSource =
						urlsFromText.length > 0 ||
						isNonEmptyArray(payload.urls) ||
						isNonEmptyString(payload.sourceDatasetId) ||
						isNonEmptyArray(payload.base64Files);
					if (!hasSource) {
						throw new ToolInputValidationError(this.name, 'Provide non-empty "urlsText", "urls", "sourceDatasetId", or "base64Files".');
					}
					return {
						toolName: this.name,
						actorSlug: this.actorSlug,
						actorUrl: getActorStoreUrl(this.actorSlug),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: this.defaultTimeoutMs,
					};
				},
			},
			{
				name: "structmint_extract_diff_pdf_tables",
				actorSlug: "pdf-structured-tables-watch",
				defaultMaxTotalChargeUsd: 0.15,
				defaultTimeoutMs: 120_000,
				description:
					"Extract deterministic PDF tables (JSON/CSV/MD) and diff cells across PDF editions ($0.006/PDF).",
				annotations: actorAnnotations("Extract & diff digital PDF tables"),
				outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
				inputSchema: {
					type: "object",
					additionalProperties: false,
					required: ["pdfUrls"],
					properties: {
						pdfUrls: { type: "array", minItems: 1, items: { type: "string" }, description: "HTTPS PDF URLs (chronological for diff)" },
						tableStrategy: { type: "string", enum: ["auto", "lines", "text"], default: "auto", description: "auto, lines, or text grid" },
						watchMode: { type: "boolean", default: false, description: "Diff tables vs watchStateKey baseline" },
						onlyChanged: { type: "boolean", default: true, description: "Skip output when tables are unchanged" },
						watchStateKey: { type: "string", description: "Watch namespace per PDF series" },
						rowKeyColumns: { type: "array", items: { type: "string" }, description: "Composite key columns for cell diffs" },
						includeRagChunks: { type: "boolean", default: false, description: "Emit table chunks for RAG" },
						maxTotalChargeUsd: { type: "number", default: 0.15, minimum: 0.01, maximum: 50, description: "USD spend cap" },
						extraInput: { type: "object", description: "matchBaselineByWatchKey, storeCellValuesForDiff" },
					},
				},
				prepareCall(rawArgs) {
					const extraCap = isPlainObject(rawArgs.extraInput) ? rawArgs.extraInput.maxTotalChargeUsd : undefined;
					const maxTotalChargeUsd = resolveSpendCapUsd(this.name, rawArgs.maxTotalChargeUsd, extraCap, 0.15);
					const payload = buildActorPayload(rawArgs, new Set());
					const pdfUrls = validateHttpUrlArray(this.name, "pdfUrls", payload.pdfUrls);
					if (pdfUrls.length === 0) {
						throw new ToolInputValidationError(this.name, 'Field "pdfUrls" must contain at least one HTTP(S) PDF URL.');
					}
					payload.pdfUrls = pdfUrls;
					if (payload.tableStrategy !== undefined) validateStringEnum(this.name, "tableStrategy", payload.tableStrategy, ["auto", "lines", "text"] as const);
					payload.maxTotalChargeUsd = maxTotalChargeUsd;
					return {
						toolName: this.name,
						actorSlug: this.actorSlug,
						actorUrl: getActorStoreUrl(this.actorSlug),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: this.defaultTimeoutMs,
					};
				},
			},
			{
				name: "structmint_transcribe_audio_podcast",
				actorSlug: "audio-podcast-transcriber",
				defaultMaxTotalChargeUsd: 0.25,
				defaultTimeoutMs: 240_000,
				description:
					"Transcribe MP3/MP4/WAV & Podcast RSS via Whisper INT8 or BYOK into SRT/VTT/MD/RAG chunks ($0.0055/min).",
				annotations: actorAnnotations("Transcribe audio & podcast RSS feeds"),
				outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						mediaUrls: { type: "array", items: { type: "string" }, description: "Direct MP3/MP4/WAV/M4A/OGG URLs" },
						rssFeedUrls: { type: "array", items: { type: "string" }, description: "Podcast RSS/Atom feed URLs" },
						maxEpisodesPerFeed: { type: "integer", default: 5, minimum: 1, maximum: 200, description: "Max episodes per RSS feed" },
						modelSize: { type: "string", enum: ["tiny", "base", "small"], default: "base", description: "Whisper INT8: tiny, base, or small" },
						byokProvider: { type: "string", enum: ["none", "groq", "openai", "deepgram"], default: "none", description: "Optional BYOK: groq, openai, deepgram" },
						includeSrt: { type: "boolean", default: true, description: "Generate SRT timestamped captions" },
						includeRagChunks: { type: "boolean", default: false, description: "Emit token-bounded RAG chunks" },
						watchMode: { type: "boolean", default: false, description: "Skip already transcribed RSS episodes" },
						maxTotalChargeUsd: { type: "number", default: 0.25, minimum: 0.01, maximum: 50, description: "USD spend cap" },
						extraInput: { type: "object", description: "sourceDatasetId, byokApiKey, language, onlyNew, watchStateKey" },
					},
				},
				prepareCall(rawArgs) {
					const extraCap = isPlainObject(rawArgs.extraInput) ? rawArgs.extraInput.maxTotalChargeUsd : undefined;
					const maxTotalChargeUsd = resolveSpendCapUsd(this.name, rawArgs.maxTotalChargeUsd, extraCap, 0.25);
					const payload = buildActorPayload(rawArgs, new Set());
					if (payload.mediaUrls !== undefined) payload.mediaUrls = validateHttpUrlArray(this.name, "mediaUrls", payload.mediaUrls);
					if (payload.rssFeedUrls !== undefined) payload.rssFeedUrls = validateHttpUrlArray(this.name, "rssFeedUrls", payload.rssFeedUrls);
					if (payload.modelSize !== undefined) validateStringEnum(this.name, "modelSize", payload.modelSize, ["tiny", "base", "small"] as const);
					if (payload.byokProvider !== undefined) validateStringEnum(this.name, "byokProvider", payload.byokProvider, ["none", "groq", "openai", "deepgram"] as const);
					const hasSource =
						isNonEmptyArray(payload.mediaUrls) ||
						isNonEmptyArray(payload.rssFeedUrls) ||
						isNonEmptyString(payload.sourceDatasetId);
					if (!hasSource) {
						throw new ToolInputValidationError(this.name, 'Provide non-empty "mediaUrls", "rssFeedUrls", or "sourceDatasetId".');
					}
					payload.maxTotalChargeUsd = maxTotalChargeUsd;
					return {
						toolName: this.name,
						actorSlug: this.actorSlug,
						actorUrl: getActorStoreUrl(this.actorSlug),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: this.defaultTimeoutMs,
					};
				},
			},
			{
				name: "structmint_bulk_media_download",
				actorSlug: "bulk-file-media-downloader",
				defaultMaxTotalChargeUsd: 0.25,
				defaultTimeoutMs: 180_000,
				description:
					"Bulk download media/HTML assets with WebP/AVIF conversion, SHA-256 dedupe, ZIP & R2/S3 sync ($0.0018/file).",
				annotations: actorAnnotations("Bulk download media, WebP ZIP & R2/S3 sync", true),
				outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						urls: { type: "array", items: { type: "string" }, description: "File or webpage URLs to download" },
						urlsText: { type: "string", description: "Newline HTTP(S) URLs" },
						sourceDatasetId: { type: "string", description: "Source Apify Dataset ID" },
						urlFieldPaths: { type: "array", items: { type: "string" }, description: "Dataset paths (e.g. images[].url or images[])" },
						optimizeImages: { type: "boolean", default: false, description: "Resize/convert images with Sharp" },
						imageFormat: { type: "string", enum: ["webp", "avif", "jpeg", "png", "original"], default: "webp", description: "Target format: webp, avif, jpeg, png" },
						createZipArchive: { type: "boolean", default: false, description: "Bundle files into ARCHIVE.zip" },
						uploadToS3: { type: "boolean", default: false, description: "Stream straight to R2, S3, or B2" },
						maxTotalChargeUsd: { type: "number", default: 0.25, minimum: 0.01, maximum: 50, description: "USD spend cap" },
						extraInput: { type: "object", description: "maxFiles, maxWidth, s3Endpoint, s3Bucket, accessKeyId" },
					},
				},
				prepareCall(rawArgs) {
					const extraCap = isPlainObject(rawArgs.extraInput) ? rawArgs.extraInput.maxTotalChargeUsd : undefined;
					const maxTotalChargeUsd = resolveSpendCapUsd(this.name, rawArgs.maxTotalChargeUsd, extraCap, 0.25);
					const payload = buildActorPayload(rawArgs, new Set());
					if (payload.urls !== undefined) {
						if (!Array.isArray(payload.urls)) {
							throw new ToolInputValidationError(this.name, 'Field "urls" must be an array of HTTP(S) URLs.');
						}
						const stringUrls: string[] = [];
						const objectUrls: Array<Record<string, unknown>> = [];
						for (const entry of payload.urls) {
							if (typeof entry === "string") {
								stringUrls.push(entry);
							} else if (isPlainObject(entry) && isNonEmptyString(entry.url)) {
								validateSingleHttpUrl(this.name, "urls[].url", entry.url);
								objectUrls.push(entry);
							} else {
								throw new ToolInputValidationError(this.name, 'Each entry in "urls" must be a URL string or { url } object.');
							}
						}
						const normalizedStrings = validateHttpUrlArray(this.name, "urls", stringUrls).map((url) => ({ url }));
						payload.urls = [...normalizedStrings, ...objectUrls];
					}
					if (payload.urlsText !== undefined) {
						const lines = validateHttpUrlsText(this.name, "urlsText", payload.urlsText);
						if (lines.length > 0) payload.urlsText = lines.join("\n");
					}
					if (payload.imageFormat !== undefined) {
						validateStringEnum(this.name, "imageFormat", payload.imageFormat, ["webp", "avif", "jpeg", "png", "original"] as const);
					}
					const hasSource =
						isNonEmptyArray(payload.urls) ||
						isNonEmptyString(payload.urlsText) ||
						isNonEmptyString(payload.sourceDatasetId) ||
						isNonEmptyString(payload.sourceDatasetUrl);
					if (!hasSource) {
						throw new ToolInputValidationError(this.name, 'Provide non-empty "urls", "urlsText", "sourceDatasetId", or "sourceDatasetUrl".');
					}
					payload.maxTotalChargeUsd = maxTotalChargeUsd;
					return {
						toolName: this.name,
						actorSlug: this.actorSlug,
						actorUrl: getActorStoreUrl(this.actorSlug),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: this.defaultTimeoutMs,
					};
				},
			},
			{
				name: "structmint_ai_image_upscaler_2x_4x",
				actorSlug: "ai-image-upscaler-2x-4x-batch",
				defaultMaxTotalChargeUsd: 0.25,
				defaultTimeoutMs: 240_000,
				description:
					"Upscale images 2x/4x in batch via Real-ESRGAN ONNX preserving RGBA alpha transparency ($0.008/image).",
				annotations: actorAnnotations("Batch 2x/4x AI image upscaler"),
				outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						urlsText: { type: "string", description: "Newline PNG/JPG/WebP/AVIF URLs" },
						urls: { type: "array", items: { type: "string" }, description: "Array of image URLs to upscale" },
						base64Images: { type: "array", items: { type: "object" }, description: "Base64 images [{filename, base64}]" },
						scale: { type: "integer", enum: [2, 4], default: 2, description: "Upscale factor: 2 or 4" },
						mode: { type: "string", enum: ["ai_neural", "fast_sharpen"], default: "ai_neural", description: "ai_neural (Real-ESRGAN) or fast_sharpen" },
						preserveAlpha: { type: "boolean", default: true, description: "Keep RGBA alpha transparency" },
						outputFormat: { type: "string", enum: ["webp", "png", "jpeg"], default: "webp", description: "Output format: webp, png, or jpeg" },
						maxTotalChargeUsd: { type: "number", default: 0.25, minimum: 0.01, maximum: 50, description: "USD spend cap" },
						extraInput: { type: "object", description: "sourceDatasetId, quality, autoOrient, createZipArchive" },
					},
				},
				prepareCall(rawArgs) {
					const extraCap = isPlainObject(rawArgs.extraInput) ? rawArgs.extraInput.maxTotalChargeUsd : undefined;
					const maxTotalChargeUsd = resolveSpendCapUsd(this.name, rawArgs.maxTotalChargeUsd, extraCap, 0.25);
					const payload = buildActorPayload(rawArgs, new Set(["maxTotalChargeUsd"]));
					let urlsFromText: string[] = [];
					if (payload.urlsText !== undefined) {
						urlsFromText = validateHttpUrlsText(this.name, "urlsText", payload.urlsText);
						if (urlsFromText.length > 0) payload.urlsText = urlsFromText.join("\n");
					}
					if (payload.urls !== undefined) payload.urls = validateHttpUrlArray(this.name, "urls", payload.urls);
					if (payload.base64Images !== undefined) payload.base64Images = validateBase64ObjectArray(this.name, "base64Images", payload.base64Images);
					if (payload.scale !== undefined && payload.scale !== 2 && payload.scale !== 4) {
						throw new ToolInputValidationError(this.name, 'Field "scale" must be integer 2 or 4.');
					}
					if (payload.mode !== undefined) validateStringEnum(this.name, "mode", payload.mode, ["ai_neural", "fast_sharpen"] as const);
					if (payload.outputFormat !== undefined) validateStringEnum(this.name, "outputFormat", payload.outputFormat, ["webp", "png", "jpeg"] as const);
					if (payload.quality !== undefined) validateBoundedNumber(this.name, "quality", payload.quality, 50, 100, true);
					if (payload.maxInputDimension !== undefined) validateBoundedNumber(this.name, "maxInputDimension", payload.maxInputDimension, 256, 2048, true);
					if (payload.maxFileSizeMb !== undefined) validateBoundedNumber(this.name, "maxFileSizeMb", payload.maxFileSizeMb, 1, 100, true);
					if (payload.maxImages !== undefined) validateBoundedNumber(this.name, "maxImages", payload.maxImages, 1, 500, true);
					const hasSource =
						urlsFromText.length > 0 ||
						isNonEmptyArray(payload.urls) ||
						isNonEmptyString(payload.sourceDatasetId) ||
						isNonEmptyArray(payload.base64Images);
					if (!hasSource) {
						throw new ToolInputValidationError(this.name, 'Provide non-empty "urlsText", "urls", "sourceDatasetId", or "base64Images".');
					}
					return {
						toolName: this.name,
						actorSlug: this.actorSlug,
						actorUrl: getActorStoreUrl(this.actorSlug),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: this.defaultTimeoutMs,
					};
				},
			},
			{
				name: "structmint_dedupe_merge_dataset",
				actorSlug: "dataset-lead-dedupe-normalizer",
				defaultMaxTotalChargeUsd: 0.25,
				defaultTimeoutMs: 180_000,
				description:
					"Merge & deduplicate CSV/JSON/Apify datasets keeping leading-zero SKUs as text; exports CSV + .xlsx ($0.30/1k rows).",
				annotations: actorAnnotations("Merge & dedupe CSV/JSON/Datasets to Excel"),
				outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						records: { type: "array", items: { type: "object" }, description: "Inline JSON rows to dedupe" },
						csvText: { type: "string", description: "Inline CSV text to dedupe/export" },
						sourceDatasetIds: { type: "array", items: { type: "string" }, description: "Apify Dataset IDs to merge" },
						dedupeKeys: { type: "array", items: { type: "string" }, description: 'Exact key columns (e.g. ["sku"])' },
						priorityField: { type: "string", description: "Field ranking preferred rows" },
						priorityOrder: { type: "array", items: { type: "string" }, description: "Preferred priorityField values first" },
						exportFormat: { type: "string", enum: ["csv", "xlsx", "both"], default: "both", description: "csv, xlsx, or both" },
						mode: { type: "string", enum: ["auto", "generic", "lead"], default: "auto", description: "auto, generic, or lead matching" },
						maxTotalChargeUsd: { type: "number", default: 0.25, minimum: 0.01, maximum: 50, description: "USD spend cap" },
						extraInput: { type: "object", description: "sourceUrls, jsonlText, caseSensitive, normalizeUrls" },
					},
				},
				prepareCall(rawArgs) {
					const extraCap = isPlainObject(rawArgs.extraInput) ? rawArgs.extraInput.maxTotalChargeUsd : undefined;
					const maxTotalChargeUsd = resolveSpendCapUsd(this.name, rawArgs.maxTotalChargeUsd, extraCap, 0.25);
					const payload = buildActorPayload(rawArgs, new Set());
					if (payload.exportFormat !== undefined) validateStringEnum(this.name, "exportFormat", payload.exportFormat, ["csv", "xlsx", "both"] as const);
					if (payload.mode !== undefined) validateStringEnum(this.name, "mode", payload.mode, ["auto", "generic", "lead"] as const);
					const hasSource =
						isNonEmptyArray(payload.records) ||
						isNonEmptyArray(payload.sourceDatasetIds) ||
						isNonEmptyArray(payload.sourceUrls) ||
						isNonEmptyString(payload.csvText) ||
						isNonEmptyString(payload.jsonlText);
					if (!hasSource) {
						throw new ToolInputValidationError(this.name, 'Provide "records", "csvText", "jsonlText", "sourceDatasetIds", or "sourceUrls".');
					}
					payload.maxTotalChargeUsd = maxTotalChargeUsd;
					return {
						toolName: this.name,
						actorSlug: this.actorSlug,
						actorUrl: getActorStoreUrl(this.actorSlug),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: this.defaultTimeoutMs,
					};
				},
			},
			{
				name: "structmint_sync_google_sheets",
				actorSlug: "google-sheets-dataset-sync",
				defaultMaxTotalChargeUsd: 0.15,
				defaultTimeoutMs: 120_000,
				description:
					"Import, append, replace, or upsert Apify Datasets & JSON with Google Sheets via Service Account or Apps Script.",
				annotations: actorAnnotations("Sync Datasets & JSON with Google Sheets", true),
				outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
				inputSchema: {
					type: "object",
					additionalProperties: false,
					required: ["operationMode"],
					properties: {
						operationMode: {
							type: "string",
							enum: ["export_service_account", "export_apps_script", "import_public", "import_service_account"],
							description: "Sync direction and auth mode",
						},
						spreadsheetUrlOrId: { type: "string", description: "Google Sheets URL or ID" },
						sheetName: { type: "string", description: "Target worksheet tab name" },
						writeMode: { type: "string", enum: ["append", "replace", "upsert"], default: "append", description: "append, replace, or upsert" },
						sourceDatasetId: { type: "string", description: "Source Apify Dataset ID" },
						records: { type: "array", items: { type: "object" }, description: "Inline JSON rows to export" },
						primaryKeyColumn: { type: "string", description: "Unique key column for upsert" },
						serviceAccountJson: { type: "string", description: "Google Service Account JSON" },
						maxTotalChargeUsd: { type: "number", default: 0.15, minimum: 0.01, maximum: 50, description: "USD spend cap" },
						extraInput: { type: "object", description: "appsScriptUrl, gid, dryRun, inferTypes, watchMode" },
					},
				},
				prepareCall(rawArgs) {
					const extraCap = isPlainObject(rawArgs.extraInput) ? rawArgs.extraInput.maxTotalChargeUsd : undefined;
					const maxTotalChargeUsd = resolveSpendCapUsd(this.name, rawArgs.maxTotalChargeUsd, extraCap, 0.15);
					const payload = buildActorPayload(rawArgs, new Set());
					const operationMode = validateStringEnum(this.name, "operationMode", payload.operationMode, [
						"export_service_account",
						"export_apps_script",
						"import_public",
						"import_service_account",
					] as const);
					if (payload.writeMode !== undefined) {
						validateStringEnum(this.name, "writeMode", payload.writeMode, ["append", "replace", "upsert"] as const);
					}
					if (operationMode === "import_public" || operationMode === "import_service_account" || operationMode === "export_service_account") {
						if (!isNonEmptyString(payload.spreadsheetUrlOrId)) {
							throw new ToolInputValidationError(this.name, `Field "spreadsheetUrlOrId" is required for operationMode="${operationMode}".`);
						}
					}
					if (operationMode === "import_service_account" || operationMode === "export_service_account") {
						if (!isNonEmptyString(payload.serviceAccountJson)) {
							throw new ToolInputValidationError(this.name, `Field "serviceAccountJson" is required for operationMode="${operationMode}".`);
						}
						let parsed: Record<string, unknown>;
						try {
							const raw = JSON.parse(payload.serviceAccountJson);
							if (!isPlainObject(raw)) throw new Error("not object");
							parsed = raw;
						} catch {
							throw new ToolInputValidationError(this.name, 'Field "serviceAccountJson" must be valid JSON.');
						}
						if (!isNonEmptyString(parsed.client_email) || !isNonEmptyString(parsed.private_key)) {
							throw new ToolInputValidationError(this.name, 'Field "serviceAccountJson" must contain "client_email" and "private_key".');
						}
					}
					if (operationMode === "export_apps_script") {
						if (!isNonEmptyString(payload.appsScriptUrl)) {
							throw new ToolInputValidationError(this.name, 'Field "appsScriptUrl" is required for operationMode="export_apps_script".');
						}
						payload.appsScriptUrl = validateSingleHttpUrl(this.name, "appsScriptUrl", payload.appsScriptUrl, true);
					}
					if (operationMode === "export_service_account" || operationMode === "export_apps_script") {
						const hasExportSource =
							isNonEmptyString(payload.sourceDatasetId) ||
							isNonEmptyArray(payload.records) ||
							isNonEmptyString(payload.sourceUrl);
						if (!hasExportSource) {
							throw new ToolInputValidationError(this.name, 'Provide "sourceDatasetId", "records", or "sourceUrl" for export.');
						}
						if (payload.writeMode === "upsert" && !isNonEmptyString(payload.primaryKeyColumn)) {
							throw new ToolInputValidationError(this.name, 'Field "primaryKeyColumn" is required when writeMode="upsert".');
						}
					}
					payload.maxTotalChargeUsd = maxTotalChargeUsd;
					return {
						toolName: this.name,
						actorSlug: this.actorSlug,
						actorUrl: getActorStoreUrl(this.actorSlug),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: this.defaultTimeoutMs,
					};
				},
			},
			{
				name: "structmint_apparel_size_chart_parity",
				actorSlug: "apparel-size-chart-parity",
				defaultMaxTotalChargeUsd: 1.5,
				defaultTimeoutMs: 180_000,
				description:
					"Audit localized apparel size charts (cm/in, US/EU/UK/JP parity) across storefront URLs before export. $0 demoMode.",
				annotations: actorAnnotations("Audit apparel size-chart localization parity"),
				outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						demoMode: { type: "boolean", default: true, description: "$0 offline demo fixture" },
						chartPairs: { type: "array", items: { type: "object" }, description: "Pairs [{sourceUrl, localizedUrl}]" },
						datasetId: { type: "string", description: "Dataset ID of chart pairs" },
						referenceMarket: { type: "string", default: "US", description: "Baseline market (US, EU, UK, JP)" },
						toleranceCm: { type: "number", default: 0.5, description: "Allowed cm tolerance" },
						maxPairs: { type: "integer", default: 50, description: "Max chart pairs per run" },
						maxTotalChargeUsd: { type: "number", default: 1.5, minimum: 0.01, maximum: 50, description: "USD spend cap" },
						extraInput: { type: "object", description: "demoScenario, includeCleanPairs, maxTotalDownloadMb" },
					},
				},
				prepareCall(rawArgs) {
					const extraCap = isPlainObject(rawArgs.extraInput) ? rawArgs.extraInput.maxTotalChargeUsd : undefined;
					const maxTotalChargeUsd = resolveSpendCapUsd(this.name, rawArgs.maxTotalChargeUsd, extraCap, 1.5);
					const payload = buildActorPayload(rawArgs, new Set());
					if (payload.demoMode === undefined) payload.demoMode = true;
					if (payload.demoMode === false && !isNonEmptyArray(payload.chartPairs) && !isNonEmptyString(payload.datasetId)) {
						throw new ToolInputValidationError(this.name, 'Provide "chartPairs" or "datasetId", or keep demoMode=true.');
					}
					payload.maxTotalChargeUsd = maxTotalChargeUsd;
					return {
						toolName: this.name,
						actorSlug: this.actorSlug,
						actorUrl: getActorStoreUrl(this.actorSlug),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: this.defaultTimeoutMs,
					};
				},
			},
			{
				name: "structmint_contract_defined_terms_audit",
				actorSlug: "contract-defined-terms-crossref-auditor",
				defaultMaxTotalChargeUsd: 21,
				defaultTimeoutMs: 180_000,
				description:
					"Cross-check defined terms, orphan clauses, and schedule references across PDF/DOCX contracts. $0 demoMode.",
				annotations: actorAnnotations("Audit contract defined terms & schedules"),
				outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						demoMode: { type: "boolean", default: true, description: "$0 offline demo fixture" },
						mainDocumentUrl: { type: "string", description: "HTTPS URL of PDF/DOCX contract" },
						schedules: { type: "array", items: { type: "object" }, description: "Schedules [{name, url}] to check" },
						includeOrphanDefinitions: { type: "boolean", default: true, description: "Report unused defined terms" },
						maxPdfPages: { type: "integer", default: 150, description: "Max PDF pages per document" },
						maxTotalChargeUsd: { type: "number", default: 21, minimum: 0.01, maximum: 50, description: "USD spend cap" },
						extraInput: { type: "object", description: "includeResolved" },
					},
				},
				prepareCall(rawArgs) {
					const extraCap = isPlainObject(rawArgs.extraInput) ? rawArgs.extraInput.maxTotalChargeUsd : undefined;
					const maxTotalChargeUsd = resolveSpendCapUsd(this.name, rawArgs.maxTotalChargeUsd, extraCap, 21);
					const payload = buildActorPayload(rawArgs, new Set());
					if (payload.demoMode === undefined) payload.demoMode = true;
					if (payload.mainDocumentUrl !== undefined) {
						payload.mainDocumentUrl = validateSingleHttpUrl(this.name, "mainDocumentUrl", payload.mainDocumentUrl);
					} else if (payload.demoMode === false) {
						throw new ToolInputValidationError(this.name, 'Provide "mainDocumentUrl" or keep demoMode=true.');
					}
					payload.maxTotalChargeUsd = maxTotalChargeUsd;
					return {
						toolName: this.name,
						actorSlug: this.actorSlug,
						actorUrl: getActorStoreUrl(this.actorSlug),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: this.defaultTimeoutMs,
					};
				},
			},
			{
				name: "structmint_drawing_reference_closure",
				actorSlug: "drawing-reference-closure",
				defaultMaxTotalChargeUsd: 26,
				defaultTimeoutMs: 180_000,
				description:
					"Verify sheet-reference closure and cover-index parity across architectural PDF drawings and addenda. $0 demoMode.",
				annotations: actorAnnotations("Audit architectural drawing reference closure"),
				outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						demoMode: { type: "boolean", default: true, description: "$0 offline demo fixture" },
						baseDrawingUrls: { type: "array", items: { type: "string" }, description: "HTTPS URLs of PDF drawing sets" },
						addenda: { type: "array", items: { type: "object" }, description: "Addenda [{name, url}] to cross-check" },
						checkCoverIndex: { type: "boolean", default: true, description: "Compare cover index vs sheet IDs" },
						maxPages: { type: "integer", default: 100, description: "Max PDF pages inspected" },
						maxTotalChargeUsd: { type: "number", default: 26, minimum: 0.01, maximum: 50, description: "USD spend cap" },
						extraInput: { type: "object", description: "includeResolved, includeOrphanDetails" },
					},
				},
				prepareCall(rawArgs) {
					const extraCap = isPlainObject(rawArgs.extraInput) ? rawArgs.extraInput.maxTotalChargeUsd : undefined;
					const maxTotalChargeUsd = resolveSpendCapUsd(this.name, rawArgs.maxTotalChargeUsd, extraCap, 26);
					const payload = buildActorPayload(rawArgs, new Set());
					if (payload.demoMode === undefined) payload.demoMode = true;
					if (payload.baseDrawingUrls !== undefined) {
						payload.baseDrawingUrls = validateHttpUrlArray(this.name, "baseDrawingUrls", payload.baseDrawingUrls);
					} else if (payload.demoMode === false) {
						throw new ToolInputValidationError(this.name, 'Provide "baseDrawingUrls" or keep demoMode=true.');
					}
					payload.maxTotalChargeUsd = maxTotalChargeUsd;
					return {
						toolName: this.name,
						actorSlug: this.actorSlug,
						actorUrl: getActorStoreUrl(this.actorSlug),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: this.defaultTimeoutMs,
					};
				},
			},
			{
				name: "structmint_expo_floor_team_allocator",
				actorSlug: "expo-floor-team-allocator",
				defaultMaxTotalChargeUsd: 26,
				defaultTimeoutMs: 180_000,
				description:
					"Cluster trade-show booths from ExpoFP/SVG/PDF floorplans into balanced rep territory walk routes. $0 demoMode.",
				annotations: actorAnnotations("Allocate trade-show booth walk routes"),
				outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
				inputSchema: {
					type: "object",
					additionalProperties: false,
					properties: {
						demoMode: { type: "boolean", default: true, description: "$0 offline demo fixture" },
						floorplanUrl: { type: "string", description: "HTTPS URL to ExpoFP/SVG/PDF floorplan" },
						sourceType: { type: "string", enum: ["auto", "expofp", "svg", "pdf"], default: "auto", description: "auto, expofp, svg, or pdf" },
						repCount: { type: "integer", default: 3, description: "Number of sales reps to balance" },
						maxBooths: { type: "integer", default: 500, description: "Max booths parsed" },
						targetDatasetId: { type: "string", description: "Dataset ID of target exhibitors" },
						maxTotalChargeUsd: { type: "number", default: 26, minimum: 0.01, maximum: 50, description: "USD spend cap" },
						extraInput: { type: "object", description: "metersPerUnit, inlineExhibitors, targetBoothIds" },
					},
				},
				prepareCall(rawArgs) {
					const extraCap = isPlainObject(rawArgs.extraInput) ? rawArgs.extraInput.maxTotalChargeUsd : undefined;
					const maxTotalChargeUsd = resolveSpendCapUsd(this.name, rawArgs.maxTotalChargeUsd, extraCap, 26);
					const payload = buildActorPayload(rawArgs, new Set());
					if (payload.demoMode === undefined) payload.demoMode = true;
					if (payload.floorplanUrl !== undefined) {
						payload.floorplanUrl = validateSingleHttpUrl(this.name, "floorplanUrl", payload.floorplanUrl);
					} else if (payload.demoMode === false) {
						throw new ToolInputValidationError(this.name, 'Provide "floorplanUrl" or keep demoMode=true.');
					}
					if (payload.sourceType !== undefined) validateStringEnum(this.name, "sourceType", payload.sourceType, ["auto", "expofp", "svg", "pdf"] as const);
					payload.maxTotalChargeUsd = maxTotalChargeUsd;
					return {
						toolName: this.name,
						actorSlug: this.actorSlug,
						actorUrl: getActorStoreUrl(this.actorSlug),
						actorInput: payload,
						maxTotalChargeUsd,
						timeoutMs: this.defaultTimeoutMs,
					};
				},
			},
		];
	}
}
