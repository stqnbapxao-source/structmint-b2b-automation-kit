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
     * Executes a StructMint Actor tool synchronously via Apify REST API v2 with hard spend caps.
     * @param toolName Requested MCP tool name.
     * @param rawArgs Caller-supplied input arguments object.
     * @returns MCP `tools/call` payload (`isError` set on missing token or API errors).
     */
    executeToolCall(toolName: string, rawArgs: Record<string, unknown>): Promise<{
        isError?: boolean;
        content: Array<{
            type: "text";
            text: string;
        }>;
    }>;
    /** Starts listening for newline-delimited JSON-RPC 2.0 MCP requests on stdin. */
    startStdioServer(): void;
    /** Prints concise CLI usage instructions. */
    private printHelp;
    /** Prints all 8 StructMint Actors with transparent Store links and spend caps. */
    private printList;
    /** Prints copy-paste Claude Code, Cursor, and stdio JSON snippets. */
    private printMcpConfig;
}
export {};
