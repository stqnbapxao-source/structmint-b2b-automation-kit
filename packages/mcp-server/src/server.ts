import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import {
	CallToolRequestSchema,
	ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import {
	ApifyActorRunner,
	ApifyApiRequestError,
	MissingApifyTokenError,
} from "./apifyClient.js";
import {
	StructMintToolRegistry,
	ToolInputValidationError,
	getActorStoreUrl,
} from "./tools.js";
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
 * Stdio-compatible MCP server exposing 8 StructMint Apify automation tools.
 * Starts cleanly and serves `initialize` + `tools/list` with zero credentials so
 * automated MCP inspectors (such as Glama) can inspect schemas without `APIFY_TOKEN`.
 */
export class StructMintMcpServer {
	private readonly server: Server;
	private readonly registry: StructMintToolRegistry;
	private readonly runner: ApifyActorRunner;

	/**
	 * Constructs and wires MCP request handlers for `tools/list` and `tools/call`.
	 * @param options Optional custom registry and Apify runner instances.
	 */
	constructor(options: StructMintMcpServerOptions = {}) {
		this.registry = options.registry ?? new StructMintToolRegistry();
		this.runner =
			options.runner ??
			new ApifyActorRunner({ serverVersion: SERVER_VERSION });

		this.server = new Server(
			{
				name: SERVER_NAME,
				version: SERVER_VERSION,
			},
			{
				capabilities: {
					tools: {},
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
	 * Exposed for direct unit testing alongside full stdio subprocess tests.
	 * @param toolName Requested MCP tool name.
	 * @param rawArgs Raw MCP tool argument map.
	 * @returns MCP `tools/call` response object (`isError` set on failures; never throws).
	 */
	public async handleToolCall(
		toolName: string,
		rawArgs: unknown,
	): Promise<{
		isError?: boolean;
		content: Array<{ type: "text"; text: string }>;
	}> {
		const spec = this.registry.getTool(toolName);
		if (!spec) {
			const available = this.registry
				.listMcpTools()
				.map((t) => t.name)
				.join(", ");
			return {
				isError: true,
				content: [
					{
						type: "text",
						text: `Unknown tool "${toolName}". Available StructMint tools: ${available}.`,
					},
				],
			};
		}

		// Return clear, actionable setup guidance when APIFY_TOKEN is unset without crashing.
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
			const result = await this.runner.runSync(prepared);
			const payloadText = this.formatSuccessPayload(
				spec.name,
				result.actorSlug,
				result.maxTotalChargeUsd,
				result.items,
			);
			return {
				content: [{ type: "text", text: payloadText }],
			};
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
				content: [
					{
						type: "text",
						text: `Unexpected error executing "${toolName}": ${message}`,
					},
				],
			};
		}
	}

	/**
	 * Registers `tools/list` and `tools/call` handlers on the MCP `Server`.
	 */
	private registerHandlers(): void {
		this.server.setRequestHandler(ListToolsRequestSchema, async () => {
			return {
				tools: this.registry.listMcpTools(),
			};
		});

		this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
			return this.handleToolCall(
				request.params.name,
				request.params.arguments,
			);
		});
	}

	/**
	 * Serializes Apify Actor output safely for MCP text responses with size bounding.
	 * @param toolName Executed MCP tool name.
	 * @param actorSlug Executed StructMint Actor slug.
	 * @param maxTotalChargeUsd Applied Apify spend cap in USD.
	 * @param items Dataset items returned by Apify.
	 * @returns Formatted JSON string.
	 */
	private formatSuccessPayload(
		toolName: string,
		actorSlug: string,
		maxTotalChargeUsd: number,
		items: unknown[],
	): string {
		const envelope = {
			tool: toolName,
			actor: `structmint/${actorSlug}`,
			maxTotalChargeUsd,
			itemCount: items.length,
			items,
		};
		const serialized = JSON.stringify(envelope, null, 2);
		if (serialized.length <= MAX_RESPONSE_CHARS) {
			return serialized;
		}
		return JSON.stringify(
			{
				tool: toolName,
				actor: `structmint/${actorSlug}`,
				maxTotalChargeUsd,
				itemCount: items.length,
				truncated: true,
				note: `Output exceeded ${MAX_RESPONSE_CHARS} characters; showing a safe prefix.`,
				preview: serialized.slice(0, MAX_RESPONSE_CHARS),
			},
			null,
			2,
		);
	}
}
