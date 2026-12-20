#!/usr/bin/env node
/** Tool catalog metadata entry serialized in `dist/tools-catalog.json`. */
export interface ToolCatalogEntry {
    name: string;
    actorSlug: string;
    defaultMaxTotalChargeUsd: number;
    defaultTimeoutMs: number;
    description: string;
    inputSchema: Record<string, unknown>;
    annotations: Record<string, unknown>;
}
/** Response envelope for a local MCP tool call. */
interface ToolResponse {
    isError?: boolean;
    content: Array<{
        type: "text";
        text: string;
    }>;
    structuredContent?: Record<string, unknown>;
}
/** Minimal JSON-RPC 2.0 request envelope over stdio. */
interface JsonRpcRequest {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: Record<string, unknown>;
}
/** Injectable dependencies for testing `StructMintCli` cleanly. */
export interface StructMintCliOptions {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
    baseUrl?: string;
    catalogPath?: string;
    stdout?: (chunk: string) => void;
}
/**
 * Zero-dependency CLI & stdio MCP bridge for the StructMint Apify Automation Kit.
 * Supports `--list` / `--mcp-config` inspection and spec-compliant stdio JSON-RPC 2.0 MCP.
 */
export declare class StructMintCli {
    private readonly env;
    private readonly fetchImpl;
    private readonly baseUrl;
    private readonly catalog;
    private readonly byName;
    private readonly writeStdout;
    /**
     * Initializes the CLI with catalog definitions loaded from `dist/tools-catalog.json`.
     * @param options Optional environment, fetch, catalog path, and output overrides.
     */
    constructor(options?: StructMintCliOptions);
    /**
     * Executes one-shot CLI flags (`--list`, `--mcp-config`, `--help`) or returns false
     * when stdio MCP server mode should run.
     * @param argv CLI arguments excluding `node` and script path.
     * @returns True if a CLI flag command was handled and the process can exit.
     */
    handleCliArgs(argv: string[]): boolean;
    /**
     * Processes a single parsed JSON-RPC 2.0 request and returns an optional response object.
     * Notifications without `id` return `null`.
     * @param req Parsed JSON-RPC request object.
     * @returns JSON-RPC response payload or `null` for notifications.
     */
    handleRpcRequest(req: JsonRpcRequest): Promise<Record<string, unknown> | null>;
    /**
     * Executes the local CSV preview or an authenticated Actor launch or read.
     * @param toolName Requested MCP tool name.
     * @param rawArgs Caller-supplied input arguments object.
     * @returns MCP `tools/call` payload (`isError` set on missing token or API errors).
     */
    executeToolCall(toolName: string, rawArgs: Record<string, unknown>): Promise<ToolResponse>;
    /**
     * Reads the original run without issuing a launch request.
     * @param args Actor name and ID copied from the previous tool response.
     * @param token Token used to access the original run.
     * @returns Run status, result preview, or an error for an unverified run.
     */
    private readExistingRun;
    /**
     * Compare matching keys using only the supplied CSV and the shared local preview.
     * @param rawArgs Inline CSV, matching columns, and optional separator.
     * @returns Local counts and grouped keys, or an input error. Makes no network requests.
     */
    private previewCatalog;
    /**
     * Creates an Apify client with the CLI's bounded transport.
     * @param token Token used by the caller.
     * @param waitSeconds Upper bound for the status wait on a launch.
     * @returns A client for this tool call.
     */
    private createClient;
    /** Starts listening for newline-delimited JSON-RPC 2.0 MCP requests on stdin. */
    startStdioServer(): void;
    /** Prints concise CLI usage instructions. */
    private printHelp;
    /** Prints Actor links, spend caps, and read-only tools. */
    private printList;
    /** Prints copy-paste Claude Code, Cursor, and stdio JSON snippets. */
    private printMcpConfig;
}
export {};
