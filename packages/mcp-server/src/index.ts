#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StructMintMcpServer } from "./server.js";

/**
 * Launches the StructMint stdio MCP server and binds graceful shutdown signals.
 */
async function main(): Promise<void> {
	const mcpServer = new StructMintMcpServer();
	const transport = new StdioServerTransport();

	const shutdown = async (): Promise<void> => {
		try {
			await mcpServer.close();
		} catch {
			// Ignore close errors during shutdown.
		}
		process.exit(0);
	};

	process.once("SIGINT", () => {
		void shutdown();
	});
	process.once("SIGTERM", () => {
		void shutdown();
	});

	await mcpServer.connect(transport);
}

main().catch((error: unknown) => {
	const message = error instanceof Error ? error.stack ?? error.message : String(error);
	process.stderr.write(`[structmint-mcp-server] Fatal startup error: ${message}\n`);
	process.exit(1);
});
