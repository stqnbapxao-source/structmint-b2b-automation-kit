import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import {
	CallToolRequestSchema,
	ErrorCode,
	GetPromptRequestSchema,
	ListPromptsRequestSchema,
	ListToolsRequestSchema,
	McpError,
} from "@modelcontextprotocol/sdk/types.js";
import {
	ApifyActorRunner,
	ApifyApiRequestError,
	MissingApifyTokenError,
} from "./apifyClient.js";
import { CSV_PREVIEW_TOOL, runCatalogPreviewTool } from "./catalogPreview.js";
import { getMcpPrompt, listMcpPrompts } from "./mcpPrompts.js";
import {
	READ_RUN_TOOL,
	StructMintToolRegistry,
	ToolInputValidationError,
	getActorStoreUrl,
	validateReadRunArgs,
} from "./tools.js";
import type { ApifyRunResult } from "./types.js";
import { SERVER_VERSION } from "./version.js";

/** Package name reported during MCP `initialize`. */
export const SERVER_NAME = "structmint-mcp-server";
/** Package version reported during MCP `initialize`. */
export { SERVER_VERSION };

const MAX_RESPONSE_CHARS = 400_000;

/**
 * Dependency options for `StructMintMcpServer`.
 */
export interface StructMintMcpServerOptions {
	registry?: StructMintToolRegistry;
	runner?: ApifyActorRunner;
}

/**
 * Stdio-compatible MCP server exposing 16 StructMint tools (14 Apify Actors +
 * local `$0` `structmint_catalog_preview` + read-only `structmint_read_run`) and 4 guided prompts.
 * Starts cleanly and serves `initialize`, `tools/list`, `prompts/list`, and `structmint_catalog_preview`
 * with zero credentials.
 */
export class StructMintMcpServer {
	private readonly server: Server;
	private readonly registry: StructMintToolRegistry;
	private readonly runner: ApifyActorRunner;

	/**
	 * Constructs and wires MCP request handlers for `tools/list`, `tools/call`, `prompts/list`, and `prompts/get`.
	 * @param options Optional custom registry and Apify runner instances.
	 */
	constructor(options: StructMintMcpServerOptions = {}) {
		this.registry = options.registry ?? new StructMintToolRegistry();
		this.runner = options.runner ?? new ApifyActorRunner({ serverVersion: SERVER_VERSION });

		this.server = new Server(
			{
				name: SERVER_NAME,
				version: SERVER_VERSION,
			},
			{
				capabilities: {
					tools: {},
					prompts: { listChanged: false },
				},
			},
		);

		this.registerHandlers();
	}

	/**
	 * Connects the MCP server to an MCP transport (e.g. `StdioServerTransport`).
	 * @param transport Active MCP transport.
	 */
	public async connect(transport: Transport): Promise<void> {
		await this.server.connect(transport);
	}

	/**
	 * Gracefully closes the underlying MCP server and transport.
	 */
	public async close(): Promise<void> {
		await this.server.close();
	}

	/**
	 * Executes a single tool invocation and converts results or errors into an MCP response.
	 * @param toolName Requested MCP tool name.
	 * @param rawArgs Raw MCP tool argument map.
	 * @returns MCP `tools/call` response object with `content` and matching `structuredContent`.
	 */
	public async handleToolCall(
		toolName: string,
		rawArgs: unknown,
	): Promise<{
		isError?: boolean;
		content: Array<{ type: "text"; text: string }>;
		structuredContent?: Record<string, unknown>;
	}> {
		const argsObject =
			rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
				? (rawArgs as Record<string, unknown>)
				: {};

		if (toolName === CSV_PREVIEW_TOOL.name) {
			const preview = runCatalogPreviewTool(argsObject);
			return {
				...(preview.isError ? { isError: true } : {}),
				content: preview.content,
				...(preview.structuredContent ? { structuredContent: { ...preview.structuredContent } } : {}),
			};
		}

		if (toolName === READ_RUN_TOOL.name) {
			try {
				const { runId, actorSlug, limit } = validateReadRunArgs(argsObject, this.registry.getKnownSlugs());
				if (!this.runner.resolveToken()) {
					const missingErr = new MissingApifyTokenError(
						READ_RUN_TOOL.name,
						actorSlug,
						"https://apify.com/structmint",
						0,
					);
					return { isError: true, content: [{ type: "text", text: missingErr.message }] };
				}
				const result = await this.runner.readRun(runId, actorSlug, limit);
				return this.buildRunResponse(READ_RUN_TOOL.name, result);
			} catch (error) {
				if (
					error instanceof ToolInputValidationError ||
					error instanceof MissingApifyTokenError ||
					error instanceof ApifyApiRequestError
				) {
					return { isError: true, content: [{ type: "text", text: error.message }] };
				}
				const message = error instanceof Error ? error.message : String(error);
				return { isError: true, content: [{ type: "text", text: `Unexpected error executing "${toolName}": ${message}` }] };
			}
		}

		const spec = this.registry.getTool(toolName);
		if (!spec) {
			const available = [
				...this.registry.listMcpTools().map((t) => t.name),
				CSV_PREVIEW_TOOL.name,
				READ_RUN_TOOL.name,
			].join(", ");
			return {
				isError: true,
				content: [{ type: "text", text: `Unknown tool "${toolName}". Available StructMint tools: ${available}.` }],
			};
		}

		if (!this.runner.resolveToken()) {
			const missingErr = new MissingApifyTokenError(
				spec.name,
				spec.actorSlug,
				getActorStoreUrl(spec.actorSlug),
				spec.defaultMaxTotalChargeUsd,
			);
			return {
				isError: true,
				content: [{ type: "text", text: missingErr.message }],
			};
		}

		try {
			const prepared = this.registry.validateAndPrepareCall(toolName, rawArgs);
			const result = await this.runner.run(prepared);
			return this.buildRunResponse(spec.name, result);
		} catch (error) {
			if (
				error instanceof ToolInputValidationError ||
				error instanceof MissingApifyTokenError ||
				error instanceof ApifyApiRequestError
			) {
				return {
					isError: true,
					content: [{ type: "text", text: error.message }],
				};
			}
			const message = error instanceof Error ? error.message : String(error);
			return {
				isError: true,
				content: [{ type: "text", text: `Unexpected error executing "${toolName}": ${message}` }],
			};
		}
	}

	private registerHandlers(): void {
		this.server.setRequestHandler(ListToolsRequestSchema, async () => {
			return {
				tools: [...this.registry.listMcpTools(), CSV_PREVIEW_TOOL, READ_RUN_TOOL],
			};
		});

		this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
			return this.handleToolCall(request.params.name, request.params.arguments);
		});

		this.server.setRequestHandler(ListPromptsRequestSchema, async () => {
			return {
				prompts: listMcpPrompts(),
			};
		});

		this.server.setRequestHandler(GetPromptRequestSchema, async (request) => {
			try {
				return getMcpPrompt(request.params.name, request.params.arguments ?? {});
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				throw new McpError(ErrorCode.InvalidParams, message);
			}
		});
	}

	private buildRunResponse(
		toolName: string,
		result: ApifyRunResult,
	): {
		isError?: boolean;
		content: Array<{ type: "text"; text: string }>;
		structuredContent: Record<string, unknown>;
	} {
		const { actorSlug, items, ...receipt } = result;
		const metadata: Record<string, unknown> = {
			tool: toolName,
			actor: `structmint/${actorSlug}`,
			...receipt,
			...(result.outputState !== "COMPLETE" && !result.nextAction
				? { nextAction: "Call structmint_read_run with the same runId or open this run in Apify Console to check its status and output before starting another." }
				: {}),
		};
		const fullPayload = { ...metadata, items };
		const serialized = JSON.stringify(fullPayload, null, 2);
		if (serialized.length <= MAX_RESPONSE_CHARS) {
			return {
				...(result.outputState === "FAILED" ? { isError: true } : {}),
				content: [{ type: "text", text: serialized }],
				structuredContent: fullPayload,
			};
		}
		const truncatedPayload = {
			...metadata,
			items: [],
			truncated: true,
			note: `Output exceeded ${MAX_RESPONSE_CHARS} characters; showing a safe summary.`,
			nextAction: "Download the full dataset from the existing run.",
			preview: serialized.slice(0, MAX_RESPONSE_CHARS),
		};
		return {
			...(result.outputState === "FAILED" ? { isError: true } : {}),
			content: [{ type: "text", text: JSON.stringify(truncatedPayload, null, 2) }],
			structuredContent: truncatedPayload,
		};
	}
}
