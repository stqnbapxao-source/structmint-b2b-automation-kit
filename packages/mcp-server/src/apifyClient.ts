import type {
	ApifyRunResult,
	FetchLike,
	PreparedActorCall,
	StructMintMcpActorSlug,
} from "./types.js";
import { SERVER_VERSION } from "./version.js";

/**
 * Raised when neither `APIFY_TOKEN` nor `APIFY_API_TOKEN` is configured.
 */
export class MissingApifyTokenError extends Error {
	/**
	 * Constructs an actionable setup-guidance error without crashing the server.
	 * @param toolName Name of the MCP tool invoked.
	 * @param actorSlug StructMint Apify Actor slug.
	 * @param actorUrl Public Apify Store page URL.
	 * @param maxTotalChargeUsd Default or requested spend guard in USD.
	 */
	constructor(
		public readonly toolName: string,
		public readonly actorSlug: StructMintMcpActorSlug,
		public readonly actorUrl: string,
		public readonly maxTotalChargeUsd: number,
	) {
		super(
			[
				"Missing APIFY_TOKEN environment variable.",
				"",
				`To execute \`${toolName}\` (Apify Actor \`structmint/${actorSlug}\`), configure your Apify API token:`,
				"1. Get a free or paid token at https://console.apify.com/settings/integrations",
				'2. Add `"env": { "APIFY_TOKEN": "<your-apify-token>" }` to your Claude Desktop, Cursor, or VS Code MCP config (or pass `-e APIFY_TOKEN=...` to Docker).',
				`3. Spend protection: this tool applies \`?maxTotalChargeUsd=${maxTotalChargeUsd}\` by default unless overridden.`,
				"",
				`Actor docs & transparent pricing: ${actorUrl}`,
			].join("\n"),
		);
		this.name = "MissingApifyTokenError";
	}
}

/**
 * Raised when the Apify REST API returns a non-2xx status or network failure.
 */
export class ApifyApiRequestError extends Error {
	/**
	 * Constructs a sanitized Apify API request error.
	 * @param actorSlug Target Actor slug.
	 * @param status HTTP status code when available, or `0` for network/timeout failures.
	 * @param message Sanitized error details.
	 */
	constructor(
		public readonly actorSlug: StructMintMcpActorSlug,
		public readonly status: number,
		message: string,
	) {
		super(message);
		this.name = "ApifyApiRequestError";
	}
}

/**
 * Configuration options for `ApifyActorRunner`.
 */
export interface ApifyActorRunnerOptions {
	/** Override Apify REST API base URL (defaults to `https://api.apify.com`). */
	baseUrl?: string;
	/** Injectable fetch implementation (defaults to global `fetch`). */
	fetchImpl?: FetchLike;
	/** Injectable environment map (defaults to `process.env`). */
	env?: Record<string, string | undefined>;
	/** Server version string included in `User-Agent`. */
	serverVersion?: string;
}

/**
 * Stateless HTTP runner invoking StructMint Apify Actors via `/run-sync-get-dataset-items`.
 * Never throws during construction when `APIFY_TOKEN` is unset so MCP inspection always succeeds.
 */
export class ApifyActorRunner {
	private readonly baseUrl: string;
	private readonly fetchImpl: FetchLike;
	private readonly env: Record<string, string | undefined>;
	private readonly serverVersion: string;

	/**
	 * Constructs an `ApifyActorRunner` with injectable environment and HTTP client.
	 * @param options Optional base URL, custom fetch implementation, and env map.
	 */
	constructor(options: ApifyActorRunnerOptions = {}) {
		this.baseUrl = (options.baseUrl ?? "https://api.apify.com").replace(
			/\/+$/,
			"",
		);
		this.fetchImpl = options.fetchImpl ?? fetch;
		this.env = options.env ?? process.env;
		this.serverVersion = options.serverVersion ?? SERVER_VERSION;
	}

	/**
	 * Resolves the caller's Apify token from `APIFY_TOKEN` (or fallback `APIFY_API_TOKEN`).
	 * @returns Trimmed API token string, or `null` when unset.
	 */
	public resolveToken(): string | null {
		const raw = this.env.APIFY_TOKEN ?? this.env.APIFY_API_TOKEN ?? "";
		const trimmed = raw.trim();
		return trimmed.length > 0 ? trimmed : null;
	}

	/**
	 * Builds the synchronous Apify REST API v2 execution URL with `?maxTotalChargeUsd=...`.
	 * @param actorSlug StructMint Actor slug (without `structmint~` prefix).
	 * @param maxTotalChargeUsd Positive USD spend cap enforced by Apify.
	 * @returns Fully qualified Apify REST API URL.
	 */
	public buildRunSyncUrl(
		actorSlug: StructMintMcpActorSlug,
		maxTotalChargeUsd: number,
	): string {
		const actorId = encodeURIComponent(`structmint~${actorSlug}`);
		const params = new URLSearchParams({
			maxTotalChargeUsd: String(maxTotalChargeUsd),
		});
		return `${this.baseUrl}/v2/acts/${actorId}/run-sync-get-dataset-items?${params.toString()}`;
	}

	/**
	 * Executes a validated StructMint Actor call synchronously and returns its dataset items.
	 * @param call Validated Actor invocation payload produced by `StructMintToolRegistry`.
	 * @returns Structured dataset items and run metadata.
	 * @throws {MissingApifyTokenError} when `APIFY_TOKEN` is not configured.
	 * @throws {ApifyApiRequestError} on HTTP errors, invalid JSON, or network timeouts.
	 */
	public async runSync(call: PreparedActorCall): Promise<ApifyRunResult> {
		const token = this.resolveToken();
		if (!token) {
			throw new MissingApifyTokenError(
				call.toolName,
				call.actorSlug,
				call.actorUrl,
				call.maxTotalChargeUsd,
			);
		}

		const requestUrl = this.buildRunSyncUrl(
			call.actorSlug,
			call.maxTotalChargeUsd,
		);

		let response: Response;
		try {
			response = await this.fetchImpl(requestUrl, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
					Accept: "application/json",
					"User-Agent": `structmint-mcp-server/${this.serverVersion}`,
				},
				body: JSON.stringify(call.actorInput),
				signal: AbortSignal.timeout(call.timeoutMs),
			});
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			throw new ApifyApiRequestError(
				call.actorSlug,
				0,
				`Network or timeout error calling structmint/${call.actorSlug} (cap $${call.maxTotalChargeUsd}): ${this.redactToken(reason, token)}`,
			);
		}

		const rawText = await response.text();
		if (!response.ok) {
			const snippet = this.redactToken(rawText.slice(0, 400).trim(), token);
			const hint = this.buildStatusHint(response.status, call);
			throw new ApifyApiRequestError(
				call.actorSlug,
				response.status,
				`Apify API error (${response.status}) for structmint/${call.actorSlug}: ${snippet || response.statusText}.${hint ? ` ${hint}` : ""}`,
			);
		}

		let parsed: unknown;
		try {
			parsed = rawText.trim().length > 0 ? JSON.parse(rawText) : [];
		} catch {
			throw new ApifyApiRequestError(
				call.actorSlug,
				response.status,
				`Apify returned non-JSON response for structmint/${call.actorSlug}.`,
			);
		}

		const items = Array.isArray(parsed) ? parsed : [parsed];
		return {
			actorSlug: call.actorSlug,
			requestUrl,
			maxTotalChargeUsd: call.maxTotalChargeUsd,
			itemCount: items.length,
			items,
		};
	}

	/**
	 * Strips any accidental occurrence of the bearer token from error output.
	 * @param text Raw message text.
	 * @param token Active bearer token.
	 * @returns Redacted message text.
	 */
	private redactToken(text: string, token: string): string {
		if (!token || !text.includes(token)) {
			return text;
		}
		return text.split(token).join("[REDACTED_TOKEN]");
	}

	/**
	 * Produces concise troubleshooting guidance for common HTTP status codes.
	 * @param status HTTP status code returned by Apify.
	 * @param call Active Actor call context.
	 * @returns Guidance string or empty string.
	 */
	private buildStatusHint(status: number, call: PreparedActorCall): string {
		if (status === 401 || status === 403) {
			return "Verify that APIFY_TOKEN is valid and active at https://console.apify.com/settings/integrations.";
		}
		if (status === 402) {
			return `Your Apify account usage limit or maxTotalChargeUsd=${call.maxTotalChargeUsd} cap was reached.`;
		}
		if (status === 404) {
			return `Actor structmint/${call.actorSlug} was not found or is not yet publicly available (${call.actorUrl}).`;
		}
		if (status === 408 || status === 504) {
			return "The synchronous run timed out; try reducing batch size (e.g. maxFiles/maxPagesPerPdf/maxEpisodesPerFeed/maxImages/maxUrls).";
		}
		return "";
	}
}
