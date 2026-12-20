/**
 * Canonical live Apify Actor slugs exposed by the StructMint stdio MCP server.
 */
export type StructMintMcpActorSlug =
	| "localized-font-fallback-map"
	| "sitemap-diff-crawl-security-audit"
	| "pagespeed-lighthouse-cwv-auditor"
	| "pdf-image-ocr-text-extractor"
	| "pdf-structured-tables-watch"
	| "audio-podcast-transcriber"
	| "bulk-file-media-downloader"
	| "ai-image-upscaler-2x-4x-batch"
	| "dataset-lead-dedupe-normalizer"
	| "google-sheets-dataset-sync"
	| "apparel-size-chart-parity"
	| "contract-defined-terms-crossref-auditor"
	| "drawing-reference-closure"
	| "expo-floor-team-allocator";

/**
 * JSON Schema object compatible with MCP `tools/list` definitions.
 */
export interface JsonSchemaObject {
	type: "object";
	properties: Record<string, Record<string, unknown>>;
	required?: string[];
	additionalProperties?: boolean;
}

/**
 * Behavioral hints surfaced to MCP clients and inspectors (including Glama).
 */
export interface StructMintToolAnnotations {
	title: string;
	readOnlyHint: boolean;
	destructiveHint: boolean;
	idempotentHint: boolean;
	openWorldHint: boolean;
}

/**
 * Validated request ready to be dispatched to the Apify REST API v2.
 */
export interface PreparedActorCall {
	toolName: string;
	actorSlug: StructMintMcpActorSlug;
	actorUrl: string;
	actorInput: Record<string, unknown>;
	maxTotalChargeUsd: number;
	timeoutMs: number;
}

/**
 * Full specification of a StructMint MCP Actor launch tool.
 */
export interface StructMintToolSpec {
	name: string;
	actorSlug: StructMintMcpActorSlug;
	defaultMaxTotalChargeUsd: number;
	defaultTimeoutMs: number;
	description: string;
	annotations: StructMintToolAnnotations;
	inputSchema: JsonSchemaObject;
	outputSchema: JsonSchemaObject;
	/**
	 * Validates caller arguments and transforms them into an Apify Actor input payload.
	 * @param rawArgs Raw MCP `tools/call` arguments object.
	 * @returns Validated Apify Actor invocation payload.
	 */
	prepareCall(rawArgs: Record<string, unknown>): PreparedActorCall;
}

/**
 * Minimal fetch signature allowing dependency injection in unit tests.
 */
export type FetchLike = (
	input: string | URL,
	init?: RequestInit,
) => Promise<Response>;

/**
 * Structured output and receipt returned by the stdio Actor runner and `structmint_read_run`.
 */
export interface ApifyRunResult {
	actorSlug: string;
	runId: string;
	runUrl: string;
	datasetItemsUrl: string;
	outputSummaryUrl?: string;
	status: string;
	outputState: "PENDING" | "COMPLETE" | "FAILED" | "STATUS_UNAVAILABLE" | "RESULT_UNAVAILABLE";
	readError?: string;
	maxTotalChargeUsd?: number;
	itemCount: number;
	items: unknown[];
	output?: unknown;
	itemsTruncated?: boolean;
	nextAction?: string;
}
