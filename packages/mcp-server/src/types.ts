/**
 * Canonical Apify Actor slugs exposed by the StructMint stdio MCP bridge.
 */
export type StructMintMcpActorSlug =
	| "bulk-file-media-downloader"
	| "dataset-lead-dedupe-normalizer"
	| "audio-podcast-transcriber"
	| "pdf-structured-tables-watch"
	| "google-sheets-dataset-sync"
	| "pdf-image-ocr-text-extractor"
	| "ai-image-upscaler-2x-4x-batch"
	| "pagespeed-lighthouse-cwv-auditor";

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
 * Full specification of a StructMint MCP tool.
 */
export interface StructMintToolSpec {
	name: string;
	actorSlug: StructMintMcpActorSlug;
	defaultMaxTotalChargeUsd: number;
	defaultTimeoutMs: number;
	description: string;
	annotations: StructMintToolAnnotations;
	inputSchema: JsonSchemaObject;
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
 * Structured output and receipt returned by the stdio Actor runner.
 */
export interface ApifyRunResult {
	actorSlug: StructMintMcpActorSlug;
	runId: string;
	runUrl: string;
	datasetItemsUrl: string;
	status: string;
	outputState: "PENDING" | "COMPLETE" | "FAILED" | "STATUS_UNAVAILABLE" | "RESULT_UNAVAILABLE";
	readError?: string;
	maxTotalChargeUsd: number;
	itemCount: number;
	items: unknown[];
}
