#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
const MAX_RESPONSE_CHARS = 400_000;
const HARD_MAX_CHARGE_USD = 50;
const REMOTE_MCP_URL = "https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp";
const PACKAGE_URL = "https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/archive/refs/heads/main.tar.gz";
/**
 * Zero-dependency CLI & stdio MCP bridge for the StructMint Apify Automation Kit.
 * Supports `--list` / `--mcp-config` inspection and spec-compliant stdio JSON-RPC 2.0 MCP.
 */
export class StructMintCli {
    env;
    fetchImpl;
    baseUrl;
    catalog;
    byName;
    writeStdout;
    /**
     * Initializes the CLI with catalog definitions loaded from `dist/tools-catalog.json`.
     * @param options Optional environment, fetch, catalog path, and output overrides.
     */
    constructor(options = {}) {
        this.env = options.env ?? process.env;
        this.fetchImpl = options.fetchImpl ?? fetch;
        this.baseUrl = (options.baseUrl ?? "https://api.apify.com").replace(/\/+$/, "");
        this.writeStdout = options.stdout ?? ((chunk) => process.stdout.write(chunk));
        const currentDir = path.dirname(fileURLToPath(import.meta.url));
        const catalogFile = options.catalogPath ?? path.join(currentDir, "tools-catalog.json");
        const parsed = JSON.parse(fs.readFileSync(catalogFile, "utf-8"));
        this.catalog = Array.isArray(parsed) ? parsed : [];
        this.byName = new Map(this.catalog.map((item) => [item.name, item]));
    }
    /**
     * Executes one-shot CLI flags (`--list`, `--mcp-config`, `--help`) or returns false
     * when stdio MCP server mode should run.
     * @param argv CLI arguments excluding `node` and script path.
     * @returns True if a CLI flag command was handled and the process can exit.
     */
    handleCliArgs(argv) {
        if (argv.includes("--help") || argv.includes("-h")) {
            this.printHelp();
            return true;
        }
        if (argv.includes("--list") || argv.includes("-l")) {
            this.printList();
            return true;
        }
        if (argv.includes("--mcp-config") || argv.includes("--claude-code")) {
            this.printMcpConfig();
            return true;
        }
        return false;
    }
    /**
     * Processes a single parsed JSON-RPC 2.0 request and returns an optional response object.
     * Notifications without `id` return `null`.
     * @param req Parsed JSON-RPC request object.
     * @returns JSON-RPC response payload or `null` for notifications.
     */
    async handleRpcRequest(req) {
        const id = req.id;
        const method = String(req.method ?? "");
        if (id === undefined || id === null) {
            return null;
        }
        if (method === "initialize") {
            const clientVersion = typeof req.params?.protocolVersion === "string"
                ? req.params.protocolVersion
                : "2024-11-05";
            return {
                jsonrpc: "2.0",
                id,
                result: {
                    protocolVersion: clientVersion,
                    capabilities: { tools: {} },
                    serverInfo: { name: "structmint-mcp-server", version: "1.2.0" },
                },
            };
        }
        if (method === "ping") {
            return { jsonrpc: "2.0", id, result: {} };
        }
        if (method === "tools/list") {
            return {
                jsonrpc: "2.0",
                id,
                result: {
                    tools: this.catalog.map((t) => ({
                        name: t.name,
                        description: t.description,
                        inputSchema: t.inputSchema,
                        annotations: t.annotations,
                    })),
                },
            };
        }
        if (method === "tools/call") {
            const toolName = typeof req.params?.name === "string" ? req.params.name : "";
            const rawArgs = req.params?.arguments && typeof req.params.arguments === "object" && !Array.isArray(req.params.arguments)
                ? req.params.arguments
                : {};
            const result = await this.executeToolCall(toolName, rawArgs);
            return { jsonrpc: "2.0", id, result };
        }
        return {
            jsonrpc: "2.0",
            id,
            error: { code: -32601, message: `Method not found: ${method}` },
        };
    }
    /**
     * Executes a StructMint Actor tool synchronously via Apify REST API v2 with hard spend caps.
     * @param toolName Requested MCP tool name.
     * @param rawArgs Caller-supplied input arguments object.
     * @returns MCP `tools/call` payload (`isError` set on missing token or API errors).
     */
    async executeToolCall(toolName, rawArgs) {
        const spec = this.byName.get(toolName);
        if (!spec) {
            const available = this.catalog.map((t) => t.name).join(", ");
            return {
                isError: true,
                content: [{ type: "text", text: `Unknown tool "${toolName}". Available tools: ${available}.` }],
            };
        }
        const token = (this.env.APIFY_TOKEN ?? this.env.APIFY_API_TOKEN ?? "").trim();
        if (!token) {
            return {
                isError: true,
                content: [
                    {
                        type: "text",
                        text: [
                            "Missing APIFY_TOKEN environment variable.",
                            `Get a free or paid token at https://console.apify.com/settings/integrations and pass APIFY_TOKEN=<token> to execute structmint/${spec.actorSlug}.`,
                            `Default spend protection cap: ?maxTotalChargeUsd=${spec.defaultMaxTotalChargeUsd}`,
                            `Docs & pricing: https://apify.com/structmint/${spec.actorSlug}`,
                        ].join("\n"),
                    },
                ],
            };
        }
        const rawCap = rawArgs.maxTotalChargeUsd;
        let spendCap = spec.defaultMaxTotalChargeUsd;
        if (typeof rawCap === "number" && Number.isFinite(rawCap) && rawCap > 0) {
            spendCap = Math.min(HARD_MAX_CHARGE_USD, Number(rawCap.toFixed(6)));
        }
        const inputPayload = {};
        if (rawArgs.extraInput && typeof rawArgs.extraInput === "object" && !Array.isArray(rawArgs.extraInput)) {
            Object.assign(inputPayload, rawArgs.extraInput);
        }
        for (const [k, v] of Object.entries(rawArgs)) {
            if (k !== "extraInput" && v !== undefined) {
                inputPayload[k] = v;
            }
        }
        if (spec.actorSlug === "bulk-file-media-downloader" && Array.isArray(inputPayload.urls)) {
            inputPayload.urls = inputPayload.urls.map((entry) => typeof entry === "string" ? { url: entry } : entry);
        }
        inputPayload.maxTotalChargeUsd = spendCap;
        const actorRef = encodeURIComponent(`structmint~${spec.actorSlug}`);
        const url = `${this.baseUrl}/v2/acts/${actorRef}/run-sync-get-dataset-items?maxTotalChargeUsd=${encodeURIComponent(String(spendCap))}`;
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), spec.defaultTimeoutMs);
            let res;
            try {
                res = await this.fetchImpl(url, {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${token}`,
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify(inputPayload),
                    signal: controller.signal,
                });
            }
            finally {
                clearTimeout(timer);
            }
            if (!res.ok) {
                const errText = (await res.text()).replaceAll(token, "[REDACTED]").slice(0, 400);
                return {
                    isError: true,
                    content: [{ type: "text", text: `Apify API HTTP ${res.status} for structmint/${spec.actorSlug}: ${errText}` }],
                };
            }
            const items = (await res.json());
            const serialized = JSON.stringify({
                tool: spec.name,
                actor: `structmint/${spec.actorSlug}`,
                maxTotalChargeUsd: spendCap,
                itemCount: Array.isArray(items) ? items.length : 0,
                items,
            }, null, 2);
            const text = serialized.length <= MAX_RESPONSE_CHARS
                ? serialized
                : `${serialized.slice(0, MAX_RESPONSE_CHARS)}\n... [truncated]`;
            return { content: [{ type: "text", text }] };
        }
        catch (error) {
            const message = (error instanceof Error ? error.message : String(error)).replaceAll(token, "[REDACTED]");
            return {
                isError: true,
                content: [{ type: "text", text: `Failed executing structmint/${spec.actorSlug}: ${message}` }],
            };
        }
    }
    /** Starts listening for newline-delimited JSON-RPC 2.0 MCP requests on stdin. */
    startStdioServer() {
        const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
        rl.on("line", (line) => {
            const trimmed = line.trim();
            if (!trimmed)
                return;
            void (async () => {
                try {
                    const parsed = JSON.parse(trimmed);
                    const response = await this.handleRpcRequest(parsed);
                    if (response) {
                        this.writeStdout(`${JSON.stringify(response)}\n`);
                    }
                }
                catch (error) {
                    const msg = error instanceof Error ? error.message : String(error);
                    this.writeStdout(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: `Parse error: ${msg}` } })}\n`);
                }
            })();
        });
    }
    /** Prints concise CLI usage instructions. */
    printHelp() {
        this.writeStdout([
            "StructMint Automation MCP CLI (0 dependencies · Apify Pay-Per-Event)",
            "",
            "Usage:",
            `  npx -y ${PACKAGE_URL} --list         List all 8 tools & pricing`,
            `  npx -y ${PACKAGE_URL} --mcp-config   Print Claude Code / Cursor setup`,
            `  npx -y ${PACKAGE_URL}                Run stdio MCP server`,
            "",
            `Hosted Streamable HTTP MCP: ${REMOTE_MCP_URL}`,
            "Docs: https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/",
        ].join("\n") + "\n");
    }
    /** Prints all 8 StructMint Actors with transparent Store links and spend caps. */
    printList() {
        const lines = [
            `StructMint Live Automation Actors (${this.catalog.length} MCP tools):`,
            "",
        ];
        for (const item of this.catalog) {
            lines.push(`- ${item.name} -> https://apify.com/structmint/${item.actorSlug} (cap: $${item.defaultMaxTotalChargeUsd})`);
        }
        lines.push("", "Quick Claude Code install (replace YOUR_APIFY_TOKEN with your token):", `  claude mcp add --transport http structmint "${REMOTE_MCP_URL}" --header "Authorization: Bearer YOUR_APIFY_TOKEN"`);
        this.writeStdout(`${lines.join("\n")}\n`);
    }
    /** Prints copy-paste Claude Code, Cursor, and stdio JSON snippets. */
    printMcpConfig() {
        const config = {
            mcpServers: {
                "structmint-remote": {
                    type: "http",
                    url: REMOTE_MCP_URL,
                    headers: { Authorization: "Bearer YOUR_APIFY_TOKEN" },
                },
                "structmint-stdio": {
                    command: "npx",
                    args: ["-y", PACKAGE_URL],
                    env: { APIFY_TOKEN: "<your-apify-token>" },
                },
            },
        };
        this.writeStdout(`${JSON.stringify(config, null, 2)}\n`);
    }
}
const isEntrypoint = process.argv[1] &&
    path.resolve(fs.realpathSync(process.argv[1])) === path.resolve(fileURLToPath(import.meta.url));
if (isEntrypoint) {
    const cli = new StructMintCli();
    if (!cli.handleCliArgs(process.argv.slice(2))) {
        cli.startStdioServer();
    }
}
