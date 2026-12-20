#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { assertDistinctActorKeys, inspectCatalogCsv, previewCatalogMatches } from "../docs/catalog-csv-input.mjs";
import { StructMintClient, StructMintRunError } from "./StructMintClient.js";
const MAX_RESPONSE_CHARS = 400_000;
const MIN_CHARGE_USD = 0.01;
const HARD_MAX_CHARGE_USD = 50;
const LAUNCH_TIMEOUT_MS = 10_000;
const STATUS_WAIT_SECONDS = 25;
const ACTIVE_RUN_STATUSES = new Set(["READY", "RUNNING", "TIMING-OUT", "ABORTING"]);
const FAILED_RUN_STATUSES = new Set(["FAILED", "TIMED-OUT", "ABORTED"]);
const READ_RUN_TOOL = "structmint_read_run";
const PREVIEW_CSV_LIMIT = 20_000;
const PREVIEW_KEY_LIMIT = 20;
const PREVIEW_DELIMITERS = ["auto", ",", ";", "\t"];
const ACTOR_RUN_OUTPUT_SCHEMA = {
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
const CSV_PREVIEW_TOOL = {
    name: "structmint_catalog_preview",
    description: "Preview exact matching keys in a pasted CSV. Returns expected rows and repeated groups locally without an Apify token or Actor run.",
    inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
            csvText: { type: "string", minLength: 1, maxLength: PREVIEW_CSV_LIMIT },
            dedupeKeys: {
                type: "array", minItems: 1, maxItems: PREVIEW_KEY_LIMIT, uniqueItems: true, items: { type: "string", minLength: 1 },
            },
            delimiter: { type: "string", enum: PREVIEW_DELIMITERS, default: "auto" },
        },
        required: ["csvText", "dedupeKeys"],
    },
    outputSchema: {
        type: "object",
        properties: {
            inputRows: { type: "integer" },
            outputRows: { type: "integer" },
            partialKeyRows: { type: "integer" },
            blankKeyRows: { type: "integer" },
            scientificKeyRows: { type: "integer" },
            duplicateGroupCount: { type: "integer" },
            duplicateGroups: { type: "array" },
        },
        required: ["inputRows", "outputRows", "partialKeyRows", "blankKeyRows", "scientificKeyRows", "duplicateGroupCount", "duplicateGroups"],
    },
    annotations: { title: "Preview catalog CSV keys locally", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};
const REMOTE_MCP_URL = "https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp";
const PACKAGE_URL = "https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/archive/refs/heads/main.tar.gz";
/**
 * Resolve the charge limit without exceeding either of the caller's valid limits.
 * @param requestedCap Top-level tool cap or undefined when omitted.
 * @param extraCap Actor input cap supplied inside extraInput, if present.
 * @param defaultCap The tool's published default when no top-level cap is supplied.
 * @returns The effective Apify launch cap in USD.
 * @throws {RangeError} If either supplied cap is outside the catalog's numeric range.
 */
function resolveCliSpendCap(requestedCap, extraCap, defaultCap) {
    const provided = [requestedCap, extraCap].filter((cap) => cap !== undefined);
    if (!provided.every((cap) => typeof cap === "number" && Number.isFinite(cap) &&
        cap >= MIN_CHARGE_USD && cap <= HARD_MAX_CHARGE_USD)) {
        throw new RangeError(`maxTotalChargeUsd must be a JSON number from ${MIN_CHARGE_USD} to ${HARD_MAX_CHARGE_USD} USD.`);
    }
    return Math.min(requestedCap === undefined ? defaultCap : HARD_MAX_CHARGE_USD, ...provided);
}
/**
 * Check the serving Catalog Actor's key encoding on standalone inline CSV inputs.
 * @param input Final launch body after applying the MCP argument overrides.
 * @returns Nothing when the check passes or the input requires different Actor parsing.
 * @throws {Error} If distinct supplier rows would merge in the serving build.
 */
function checkCatalogLaunchKeys(input) {
    const { csvText, dedupeKeys, mode, caseSensitive, normalizeUrls, maxInputRows } = input;
    if (typeof csvText !== "string" || !csvText.trim() || (mode != null && mode !== "auto" && mode !== "generic"))
        return;
    if ([input.records, input.sourceDatasetIds, input.sourceUrls].some((source) => source != null && (!Array.isArray(source) || source.length > 0)))
        return;
    if (input.jsonlText != null && (typeof input.jsonlText !== "string" || input.jsonlText.trim()))
        return;
    if (!Array.isArray(dedupeKeys) || !dedupeKeys.every((key) => typeof key === "string"))
        return;
    const keys = dedupeKeys.map((key) => key.trim()).filter(Boolean);
    if (!keys.length || dedupeKeys.length > PREVIEW_KEY_LIMIT)
        return;
    const csv = csvText.trim();
    if (/^sep=[,;\t](?:\r\n|\n|\r)/i.test(csv))
        return;
    let catalog;
    try {
        catalog = inspectCatalogCsv(csv);
    }
    catch {
        // The Actor accepts some inputs outside the local spreadsheet reader's format.
        return;
    }
    const indexes = keys.map((key) => catalog.columns.indexOf(key));
    if (indexes.includes(-1))
        return;
    const rows = typeof maxInputRows === "number" && Number.isInteger(maxInputRows) && maxInputRows > 0
        ? catalog.rows.slice(0, maxInputRows) : catalog.rows;
    if (normalizeUrls !== false && rows.some((row) => indexes.some((index) => /^https?:\/\//i.test(row[index]?.trim() ?? ""))))
        return;
    assertDistinctActorKeys(rows, indexes, caseSensitive === true);
}
/**
 * Keeps a result legible when the Dataset or summary is too large for one MCP response.
 * @param details Run metadata and its authenticated Dataset link.
 * @param items Dataset rows read by this call.
 * @param output Optional OUTPUT record.
 * @returns An MCP response carrying the rows or the result links.
 */
function renderRunResult(details, items, output) {
    const fullPayload = { ...details, items, output };
    const text = JSON.stringify(fullPayload, null, 2);
    if (text.length <= MAX_RESPONSE_CHARS) {
        return { content: [{ type: "text", text }], structuredContent: fullPayload };
    }
    const compact = {
        ...details,
        items: [],
        truncated: true,
        nextAction: "Read the complete result from this run using its Console link or authenticated Dataset URL.",
    };
    return {
        content: [{ type: "text", text: JSON.stringify(compact, null, 2) }],
        structuredContent: compact,
    };
}
/**
 * Formats an Apify failure without exposing the authenticated account's token.
 * @param error An error from the client or transport.
 * @param token The token used for this request.
 * @returns A bounded error message.
 */
function sanitizeRunError(error, token) {
    const detail = error instanceof Error ? error.message : String(error);
    const cause = error instanceof Error && error.cause instanceof Error ? ` ${error.cause.message}` : "";
    return `${detail}${cause}`.replaceAll(token, "[REDACTED]").slice(0, 600);
}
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
                    serverInfo: { name: "structmint-mcp-server", version: "1.4.0" },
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
                    tools: [
                        ...this.catalog.map(({ name, description, inputSchema, annotations }) => ({
                            name,
                            description,
                            inputSchema,
                            outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
                            annotations,
                        })),
                        CSV_PREVIEW_TOOL,
                        {
                            name: READ_RUN_TOOL,
                            description: "Check an existing StructMint Actor run. Read up to ten Dataset rows and its OUTPUT record after it succeeds.",
                            inputSchema: {
                                type: "object",
                                additionalProperties: false,
                                properties: {
                                    actor: { type: "string", enum: this.catalog.map(({ actorSlug }) => `structmint/${actorSlug}`) },
                                    runId: { type: "string", pattern: "^[A-Za-z0-9_-]{1,64}$" },
                                },
                                required: ["actor", "runId"],
                            },
                            outputSchema: ACTOR_RUN_OUTPUT_SCHEMA,
                            annotations: { title: "Read an existing StructMint run", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
                        },
                    ],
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
     * Executes the local CSV preview or an authenticated Actor launch or read.
     * @param toolName Requested MCP tool name.
     * @param rawArgs Caller-supplied input arguments object.
     * @returns MCP `tools/call` payload (`isError` set on missing token or API errors).
     */
    async executeToolCall(toolName, rawArgs) {
        if (toolName === CSV_PREVIEW_TOOL.name)
            return this.previewCatalog(rawArgs);
        const token = (this.env.APIFY_TOKEN ?? this.env.APIFY_API_TOKEN ?? "").trim();
        if (toolName === READ_RUN_TOOL)
            return this.readExistingRun(rawArgs, token);
        const spec = this.byName.get(toolName);
        if (!spec) {
            const available = [...this.catalog.map((t) => t.name), READ_RUN_TOOL, CSV_PREVIEW_TOOL.name].join(", ");
            return {
                isError: true,
                content: [{ type: "text", text: `Unknown tool "${toolName}". Available tools: ${available}.` }],
            };
        }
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
        const extraInput = rawArgs.extraInput && typeof rawArgs.extraInput === "object" && !Array.isArray(rawArgs.extraInput)
            ? rawArgs.extraInput
            : undefined;
        let spendCap;
        try {
            spendCap = resolveCliSpendCap(rawArgs.maxTotalChargeUsd, extraInput?.maxTotalChargeUsd, spec.defaultMaxTotalChargeUsd);
        }
        catch (error) {
            const message = error instanceof RangeError ? error.message : "Could not validate the Actor charge cap.";
            return {
                isError: true,
                content: [{ type: "text", text: `${message} No Apify run was started.` }],
            };
        }
        const inputPayload = { ...extraInput };
        for (const [k, v] of Object.entries(rawArgs)) {
            if (k !== "extraInput" && v !== undefined) {
                inputPayload[k] = v;
            }
        }
        if (spec.actorSlug === "bulk-file-media-downloader" && Array.isArray(inputPayload.urls)) {
            inputPayload.urls = inputPayload.urls.map((entry) => typeof entry === "string" ? { url: entry } : entry);
        }
        inputPayload.maxTotalChargeUsd = spendCap;
        if (spec.actorSlug === "dataset-lead-dedupe-normalizer") {
            try {
                checkCatalogLaunchKeys(inputPayload);
            }
            catch (error) {
                const message = error instanceof Error ? error.message : "Could not check Catalog matching columns.";
                return { isError: true, content: [{ type: "text", text: `${message} No Apify run was started.` }] };
            }
        }
        const actor = `structmint/${spec.actorSlug}`;
        const waitSeconds = Math.min(STATUS_WAIT_SECONDS, Math.floor(spec.defaultTimeoutMs / 1000));
        let receipt;
        try {
            const client = this.createClient(token, waitSeconds);
            receipt = await client.startRun(spec.actorSlug, inputPayload, { maxTotalChargeUsd: spendCap });
            const { runId, runUrl } = receipt;
            const { status, items, output } = await client.getRunResult(runId, waitSeconds);
            const details = {
                tool: spec.name,
                actor,
                runId,
                runUrl,
                datasetItemsUrl: `${this.baseUrl}/v2/actor-runs/${runId}/dataset/items`,
                status,
                outputState: "COMPLETE",
                maxTotalChargeUsd: spendCap,
                itemCount: items.length,
            };
            return renderRunResult(details, items, output);
        }
        catch (error) {
            const message = sanitizeRunError(error, token);
            if (!receipt) {
                return {
                    isError: true,
                    content: [{ type: "text", text: `${message} Filter by Actor and start time at https://console.apify.com/actors/runs.` }],
                };
            }
            const lastStatus = error instanceof StructMintRunError ? error.status : undefined;
            const status = lastStatus ?? receipt.status;
            const failed = FAILED_RUN_STATUSES.has(status);
            let outputState = "STATUS_UNAVAILABLE";
            if (failed)
                outputState = "FAILED";
            else if (lastStatus === "SUCCEEDED")
                outputState = "RESULT_UNAVAILABLE";
            else if (lastStatus && ACTIVE_RUN_STATUSES.has(lastStatus))
                outputState = "PENDING";
            return {
                ...(failed ? { isError: true } : {}),
                content: [{ type: "text", text: JSON.stringify({
                            tool: spec.name,
                            actor,
                            runId: receipt.runId,
                            runUrl: receipt.runUrl,
                            datasetItemsUrl: `${this.baseUrl}/v2/actor-runs/${receipt.runId}/dataset/items`,
                            status,
                            outputState,
                            maxTotalChargeUsd: spendCap,
                            itemCount: 0,
                            items: [],
                            message,
                            nextAction: "Call structmint_read_run with the same actor and runId, or open runUrl in Apify Console.",
                        }, null, 2) }],
            };
        }
    }
    /**
     * Reads the original run without issuing a launch request.
     * @param args Actor name and ID copied from the previous tool response.
     * @param token Token used to access the original run.
     * @returns Run status, result preview, or an error for an unverified run.
     */
    async readExistingRun(args, token) {
        const { actor, runId } = args;
        const actorSpec = this.catalog.find(({ actorSlug }) => `structmint/${actorSlug}` === actor);
        if (!actorSpec || typeof runId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(runId)) {
            return { isError: true, content: [{ type: "text", text: "Use the actor and runId from the original StructMint receipt." }] };
        }
        if (!token) {
            return { isError: true, content: [{ type: "text", text: "Missing APIFY_TOKEN. Use the Apify account that owns or can read this run." }] };
        }
        const details = {
            tool: READ_RUN_TOOL,
            actor,
            runId,
            runUrl: `https://console.apify.com/view/runs/${runId}`,
        };
        try {
            const result = await this.createClient(token, STATUS_WAIT_SECONDS)
                .getActorRunPreview(actorSpec.actorSlug, runId);
            return renderRunResult({
                ...details,
                status: result.status,
                outputState: "COMPLETE",
                itemCount: result.items.length,
                itemLimit: result.itemLimit,
                datasetItemsUrl: `${this.baseUrl}/v2/actor-runs/${runId}/dataset/items`,
            }, result.items, result.output);
        }
        catch (error) {
            const status = error instanceof StructMintRunError ? error.status : undefined;
            const failed = status !== undefined && FAILED_RUN_STATUSES.has(status);
            const pending = status !== undefined && ACTIVE_RUN_STATUSES.has(status);
            let outputState = "STATUS_UNAVAILABLE";
            if (failed)
                outputState = "FAILED";
            else if (pending)
                outputState = "PENDING";
            else if (status === "SUCCEEDED")
                outputState = "RESULT_UNAVAILABLE";
            return {
                ...(!pending ? { isError: true } : {}),
                content: [{ type: "text", text: JSON.stringify({
                            ...details,
                            status: status ?? "UNKNOWN",
                            outputState,
                            message: sanitizeRunError(error, token),
                        }, null, 2) }],
            };
        }
    }
    /**
     * Compare matching keys using only the supplied CSV and the shared local preview.
     * @param rawArgs Inline CSV, matching columns, and optional separator.
     * @returns Local counts and grouped keys, or an input error. Makes no network requests.
     */
    previewCatalog(rawArgs) {
        const { csvText, dedupeKeys, delimiter = "auto" } = rawArgs;
        try {
            if (Object.keys(rawArgs).some((key) => !Object.hasOwn(CSV_PREVIEW_TOOL.inputSchema.properties, key))) {
                throw new Error("Use only csvText, dedupeKeys, and the optional delimiter.");
            }
            if (typeof csvText !== "string" || !csvText.trim() || csvText.length > PREVIEW_CSV_LIMIT) {
                throw new Error(`Paste nonempty CSV text up to ${PREVIEW_CSV_LIMIT.toLocaleString("en-US")} characters.`);
            }
            if (!Array.isArray(dedupeKeys) || !dedupeKeys.length || dedupeKeys.length > PREVIEW_KEY_LIMIT ||
                dedupeKeys.some((key) => typeof key !== "string" || !key.trim()) || new Set(dedupeKeys).size !== dedupeKeys.length) {
                throw new Error(`Choose one to ${PREVIEW_KEY_LIMIT} distinct matching column names from the CSV.`);
            }
            if (typeof delimiter !== "string" || !PREVIEW_DELIMITERS.includes(delimiter)) {
                throw new Error("Choose auto, comma, semicolon, or a tab character as the delimiter.");
            }
            const catalog = inspectCatalogCsv(csvText, delimiter);
            const result = { inputRows: catalog.rowCount, ...previewCatalogMatches(catalog, dedupeKeys, true, true) };
            return {
                content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
                structuredContent: result,
            };
        }
        catch (error) {
            const message = error instanceof Error ? error.message : "Could not preview this CSV.";
            return { isError: true, content: [{ type: "text", text: message }] };
        }
    }
    /**
     * Creates an Apify client with the CLI's bounded transport.
     * @param token Token used by the caller.
     * @param waitSeconds Upper bound for the status wait on a launch.
     * @returns A client for this tool call.
     */
    createClient(token, waitSeconds) {
        return new StructMintClient(token, this.baseUrl, (url, init) => this.fetchImpl(url, {
            ...init,
            redirect: "manual",
            signal: AbortSignal.timeout(init?.method === "POST" ? LAUNCH_TIMEOUT_MS : (waitSeconds + 5) * 1000),
        }));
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
            `  npx -y ${PACKAGE_URL} --list         List Actor tools, prices and local CSV preview`,
            `  npx -y ${PACKAGE_URL} --mcp-config   Print Claude Code / Cursor setup`,
            `  npx -y ${PACKAGE_URL}                Run stdio MCP server`,
            "",
            `Hosted Streamable HTTP MCP: ${REMOTE_MCP_URL}`,
            "Docs: https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/",
        ].join("\n") + "\n");
    }
    /** Prints Actor links, spend caps, and read-only tools. */
    printList() {
        const lines = [
            `StructMint Live Automation Actors (${this.catalog.length} launch tools):`,
            "",
        ];
        for (const item of this.catalog) {
            lines.push(`- ${item.name} -> https://apify.com/structmint/${item.actorSlug} (cap: $${item.defaultMaxTotalChargeUsd})`);
        }
        lines.push(`- ${READ_RUN_TOOL} -> Read an existing run (read only)`, `- ${CSV_PREVIEW_TOOL.name} -> Preview catalog matches locally without Apify`, "", "Quick Claude Code install (replace YOUR_APIFY_TOKEN with your token):", `  claude mcp add --transport http structmint "${REMOTE_MCP_URL}" --header "Authorization: Bearer YOUR_APIFY_TOKEN"`);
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
