import { existsSync, readFileSync } from "node:fs";

/**
 * Reads the version of the package containing the compiled stdio server.
 * The two paths cover the distributed build and the compiled test layout.
 * @returns The installed package version.
 * @throws {Error} If the package manifest or its version is missing or invalid.
 */
function readPackageVersion(): string {
	for (const relativePath of ["../package.json", "../../package.json"]) {
		const manifest = new URL(relativePath, import.meta.url);
		if (!existsSync(manifest)) continue;
		try {
			const { name, version } = JSON.parse(readFileSync(manifest, "utf8")) as {
				name?: unknown;
				version?: unknown;
			};
			if (name === "@structmint/mcp-server" && typeof version === "string" && version) return version;
		} catch (cause) {
			throw new Error("Could not read the StructMint MCP package manifest.", { cause });
		}
	}
	throw new Error("The StructMint MCP package manifest must contain a version.");
}

/** Package version used in the MCP handshake and Apify User-Agent. */
export const SERVER_VERSION = readPackageVersion();
