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

/** Upstream HTTP error with a sanitized response message. */
class ApifyHttpError extends Error {
	/**
	 * Creates an error for a failed Apify request.
	 * @param status Apify HTTP response code.
	 * @param message Sanitized response preview.
	 */
	constructor(readonly status: number, message: string) {
		super(message);
	}
}

const REQUEST_TIMEOUT_MS = 10_000;
const STATUS_WAIT_SECONDS = 25;
const ACTIVE_RUN_STATUSES = new Set(["READY", "RUNNING", "TIMING-OUT", "ABORTING"]);
const FAILED_RUN_STATUSES = new Set(["FAILED", "TIMED-OUT", "ABORTED"]);

/**
 * Stateless HTTP runner that launches once and reads the result by run ID.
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
	 * Launches one Actor run and reads its result without resubmitting the input.
	 * @param call Validated Actor input and spend cap.
	 * @returns The run ID, status and any completed dataset items.
	 * @throws {MissingApifyTokenError} If the caller supplied no token.
	 * @throws {ApifyApiRequestError} If Apify did not return a usable launch receipt.
	 */
	public async run(call: PreparedActorCall): Promise<ApifyRunResult> {
		const token = this.resolveToken();
		if (!token) {
			throw new MissingApifyTokenError(call.toolName, call.actorSlug, call.actorUrl, call.maxTotalChargeUsd);
		}

		const actorId = encodeURIComponent(`structmint~${call.actorSlug}`);
		const actorPath = `/v2/acts/${actorId}`;
		const query = new URLSearchParams({ maxTotalChargeUsd: String(call.maxTotalChargeUsd), waitForFinish: "0" });
		let runId: string;
		let status: string;
		try {
			const receipt = await this.requestJson<{ data?: { id?: unknown; status?: unknown } }>(
				`${actorPath}/runs?${query}`, token, REQUEST_TIMEOUT_MS, call.actorInput,
			);
			const { id, status: initialStatus } = receipt?.data ?? {};
			if (typeof id !== "string" || !/^[A-Za-z0-9]+$/.test(id) || typeof initialStatus !== "string" || !initialStatus) {
				throw new Error("Apify did not return a complete launch receipt.");
			}
			runId = id;
			status = initialStatus;
		} catch (error) {
			const detail = this.redactToken(error instanceof Error ? error.message : String(error), token);
			throw new ApifyApiRequestError(
				call.actorSlug,
				error instanceof ApifyHttpError ? error.status : 0,
				`Could not confirm the launch of structmint/${call.actorSlug}. ${detail} Check https://console.apify.com/actors/${actorId}/runs before retrying.`,
			);
		}

		const runPath = `/v2/actor-runs/${runId}`;
		const datasetPath = `${runPath}/dataset/items`;
		let items: unknown[] = [];
		let readError: string | undefined;
		try {
			if (ACTIVE_RUN_STATUSES.has(status)) {
				const waitSeconds = Math.min(STATUS_WAIT_SECONDS, Math.floor(call.timeoutMs / 1000));
				const latest = await this.requestJson<{ data?: { id?: unknown; status?: unknown } }>(
					`${runPath}?waitForFinish=${waitSeconds}`, token, (waitSeconds + 5) * 1000,
				);
				if (latest?.data?.id !== runId || typeof latest.data.status !== "string" || !latest.data.status) {
					throw new Error("Apify did not return the status of the existing run.");
				}
				status = latest.data.status;
			}
			if (status === "SUCCEEDED") {
				const dataset = await this.requestJson<unknown>(datasetPath, token, REQUEST_TIMEOUT_MS);
				if (!Array.isArray(dataset)) throw new Error("Apify did not return a dataset item array.");
				items = dataset;
			}
		} catch (error) {
			readError = this.redactToken(error instanceof Error ? error.message : String(error), token);
		}

		let outputState: ApifyRunResult["outputState"] = "STATUS_UNAVAILABLE";
		if (status === "SUCCEEDED") outputState = readError ? "RESULT_UNAVAILABLE" : "COMPLETE";
		else if (FAILED_RUN_STATUSES.has(status)) outputState = "FAILED";
		else if (ACTIVE_RUN_STATUSES.has(status) && !readError) outputState = "PENDING";

		return {
			actorSlug: call.actorSlug,
			runId,
			runUrl: `https://console.apify.com/view/runs/${runId}`,
			datasetItemsUrl: `${this.baseUrl}${datasetPath}`,
			status,
			outputState,
			...(readError ? { readError } : {}),
			maxTotalChargeUsd: call.maxTotalChargeUsd,
			itemCount: items.length,
			items,
		};
	}

	/**
	 * Sends one Apify REST request with a bounded time to receive its JSON body.
	 * @param path Relative path on the configured Apify API origin.
	 * @param token Caller token used only in the authorization header.
	 * @param timeoutMs Timeout in milliseconds.
	 * @param input Optional Actor input. Supplying it selects POST.
	 * @returns Apify's decoded response.
	 * @throws {ApifyHttpError} If Apify returns a non-2xx HTTP status.
	 * @throws {Error} If the request fails or its body is invalid JSON.
	 */
	private async requestJson<T>(path: string, token: string, timeoutMs: number, input?: Record<string, unknown>): Promise<T> {
		try {
			const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
				method: input === undefined ? "GET" : "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
					Accept: "application/json",
					"User-Agent": `structmint-mcp-server/${this.serverVersion}`,
				},
				body: input === undefined ? undefined : JSON.stringify(input),
				redirect: "manual",
				signal: AbortSignal.timeout(timeoutMs),
			});
			if (!response.ok) {
				const detail = this.redactToken(await response.text(), token).slice(0, 400).trim();
				throw new ApifyHttpError(response.status, `Apify API error (${response.status}): ${detail || response.statusText}`);
			}
			return await response.json() as T;
		} catch (error) {
			if (error instanceof ApifyHttpError) throw error;
			const detail = this.redactToken(error instanceof Error ? error.message : String(error), token);
			throw new Error(detail, { cause: error });
		}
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

}
