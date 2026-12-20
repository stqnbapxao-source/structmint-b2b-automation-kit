import type {
	ApifyRunResult,
	FetchLike,
	PreparedActorCall,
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
		public readonly actorSlug: string,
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
		public readonly actorSlug: string,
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
	constructor(readonly status: number, message: string) {
		super(message);
	}
}

const REQUEST_TIMEOUT_MS = 10_000;
const STATUS_WAIT_SECONDS = 25;
const MAX_COMPACT_OUTPUT_CHARS = 24_000;
const ACTIVE_RUN_STATUSES = new Set(["READY", "RUNNING", "TIMING-OUT", "ABORTING"]);
const FAILED_RUN_STATUSES = new Set(["FAILED", "TIMED-OUT", "ABORTED"]);

/**
 * Stateless HTTP runner that launches once and reads results by run ID.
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
		this.baseUrl = (options.baseUrl ?? "https://api.apify.com").replace(/\/+$/, "");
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
	 * @returns The run ID, status, and any completed dataset items.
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
				`${actorPath}/runs?${query}`,
				token,
				REQUEST_TIMEOUT_MS,
				call.actorInput,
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
					`${runPath}?waitForFinish=${waitSeconds}`,
					token,
					(waitSeconds + 5) * 1000,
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
			outputSummaryUrl: `${this.baseUrl}${runPath}/key-value-store/records/OUTPUT`,
			status,
			outputState,
			...(readError ? { readError } : {}),
			maxTotalChargeUsd: call.maxTotalChargeUsd,
			itemCount: items.length,
			items,
		};
	}

	/**
	 * Reads status, compact `OUTPUT` summary, and Dataset preview for an existing run without launching anything.
	 * @param runId Existing Apify run ID.
	 * @param actorSlug Optional StructMint Actor slug for display metadata.
	 * @param limit Max Dataset items to return (1-100).
	 */
	public async readRun(runId: string, actorSlug = "unknown", limit = 25): Promise<ApifyRunResult> {
		const token = this.resolveToken();
		if (!token) {
			throw new MissingApifyTokenError("structmint_read_run", actorSlug, "https://apify.com/structmint", 0);
		}

		const encodedRunId = encodeURIComponent(runId);
		const runPath = `/v2/actor-runs/${encodedRunId}`;
		const datasetPath = `${runPath}/dataset/items`;
		let status: string;
		try {
			const receipt = await this.requestJson<{ data?: { id?: unknown; status?: unknown } }>(
				runPath,
				token,
				REQUEST_TIMEOUT_MS,
			);
			if (receipt?.data?.id !== runId || typeof receipt.data.status !== "string" || !receipt.data.status) {
				throw new Error("Apify did not return a valid run status.");
			}
			status = receipt.data.status;
		} catch (error) {
			const detail = this.redactToken(error instanceof Error ? error.message : String(error), token);
			throw new ApifyApiRequestError(
				actorSlug,
				error instanceof ApifyHttpError ? error.status : 0,
				`Could not read Apify run ${runId}. ${detail}`,
			);
		}

		let items: unknown[] = [];
		let output: unknown = null;
		let readError: string | undefined;
		if (status === "SUCCEEDED") {
			try {
				const [dataset, outputRecord] = await Promise.all([
					this.requestJson<unknown>(`${datasetPath}?limit=${limit}`, token, REQUEST_TIMEOUT_MS),
					this.readCompactOutputRecord(runPath, token),
				]);
				if (!Array.isArray(dataset)) {
					throw new Error("Apify did not return a dataset item array.");
				}
				items = dataset.slice(0, limit);
				output = outputRecord;
			} catch (error) {
				readError = this.redactToken(error instanceof Error ? error.message : String(error), token);
			}
		}

		let outputState: ApifyRunResult["outputState"] = "PENDING";
		if (status === "SUCCEEDED") outputState = readError ? "RESULT_UNAVAILABLE" : "COMPLETE";
		else if (FAILED_RUN_STATUSES.has(status)) outputState = "FAILED";

		return {
			actorSlug,
			runId,
			runUrl: `https://console.apify.com/view/runs/${encodedRunId}`,
			datasetItemsUrl: `${this.baseUrl}${datasetPath}`,
			outputSummaryUrl: `${this.baseUrl}${runPath}/key-value-store/records/OUTPUT`,
			status,
			outputState,
			...(readError ? { readError } : {}),
			itemCount: items.length,
			items,
			...(output !== null ? { output } : {}),
			...(items.length >= limit ? { itemsTruncated: true } : {}),
		};
	}

	private async readCompactOutputRecord(runPath: string, token: string): Promise<unknown> {
		try {
			const response = await this.fetchImpl(`${this.baseUrl}${runPath}/key-value-store/records/OUTPUT`, {
				method: "GET",
				headers: {
					Authorization: `Bearer ${token}`,
					Accept: "application/json",
					"User-Agent": `structmint-mcp-server/${this.serverVersion}`,
				},
				redirect: "manual",
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			});
			if (!response.ok) return null;
			const rawText = this.redactToken(await response.text(), token);
			if (!rawText) return null;
			if (rawText.length > MAX_COMPACT_OUTPUT_CHARS) {
				return { truncated: true, preview: rawText.slice(0, MAX_COMPACT_OUTPUT_CHARS) };
			}
			try {
				return JSON.parse(rawText) as unknown;
			} catch {
				return rawText;
			}
		} catch {
			return null;
		}
	}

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
			return (await response.json()) as T;
		} catch (error) {
			if (error instanceof ApifyHttpError) throw error;
			const detail = this.redactToken(error instanceof Error ? error.message : String(error), token);
			throw new Error(detail, { cause: error });
		}
	}

	private redactToken(text: string, token: string): string {
		if (!token || !text.includes(token)) {
			return text;
		}
		return text.split(token).join("[REDACTED_TOKEN]");
	}
}
