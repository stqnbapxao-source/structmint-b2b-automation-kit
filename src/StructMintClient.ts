/**
 * StructMint Actor slugs accepted by the SDK.
 */
export type StructMintActorSlug =
	| "remote-jobs-watch-aggregator"
	| "lever-jobs-hiring-velocity-extractor"
	| "ashby-jobs-compensation-tiers-extractor"
	| "greenhouse-jobs-department-signals-api"
	| "shopify-app-store-delta-tracker"
	| "sec-edgar-corporate-form-d-extractor"
	| "corporate-entity-graph-lookup"
	| "b2b-email-dns-deliverability-verifier"
	| "dataset-lead-dedupe-normalizer"
	| "structured-document-invoice-extractor"
	| "phone-e164-region-validator"
	| "rss-podcast-appstore-feed-json"
	| "domain-rdap-dns-ssl-auditor"
	| "tech-stack-security-header-detector"
	| "url-redirect-broken-link-utm-auditor"
	| "jsonld-opengraph-seo-schema-auditor"
	| "iban-vat-bic-tax-id-validator"
	| "bulk-file-media-downloader"
	| "audio-podcast-transcriber"
	| "pdf-structured-tables-watch"
	| "pdf-image-ocr-text-extractor"
	| "google-sheets-dataset-sync"
	| "ai-image-upscaler-2x-4x-batch"
	| "pagespeed-lighthouse-cwv-auditor"
	| "sitemap-diff-crawl-security-audit"
	| "localized-font-fallback-map"
	| "apparel-size-chart-parity"
	| "contract-defined-terms-crossref-auditor"
	| "drawing-reference-closure"
	| "expo-floor-team-allocator";

/** Optional per-run execution & spend protection parameters. */
export interface StructMintRunOptions {
	/** Hard Apify platform cap (`?maxTotalChargeUsd=...`) guarding against unexpected spend. */
	maxTotalChargeUsd?: number;
	/** Seconds allowed for the first status check in runWithOutput (default 60, max 60). */
	waitForFinishSecs?: number;
	/** Optional container memory allocation in MB (e.g. `256` or `512`). */
	memoryMbytes?: number;
}

/** Receipt returned as soon as Apify accepts a launch. */
export interface StructMintRunReceipt {
	runId: string;
	status: string;
	runUrl: string;
}

/** Dataset rows and the optional OUTPUT record for a successful run. */
export interface StructMintRunResult<TItem, TOutput> {
	runId: string;
	status: string;
	items: TItem[];
	output: TOutput | null;
}

/** Counts from the original Dedupe run and its currently stored Dataset. */
export type StructMintDedupeDatasetReadiness = {
	runId: string;
	expectedRows: number;
	datasetRows: number;
} & (
	| { status: "READY"; sourceDatasetId: string }
	| { status: "INCOMPLETE" | "COUNT_MISMATCH" | "EMPTY"; sourceDatasetId: null }
);

/** Fields from Apify's status response that are needed for run recovery. */
interface ApifyRunMetadata {
	id: string;
	status: string;
	actId?: string;
	defaultDatasetId?: string;
}

/** An error after Apify returned a run ID, which can be used to recover the result. */
export class StructMintRunError extends Error {
	/**
	 * Creates an error for an existing run.
	 * @param message The recovery failure or run status.
	 * @param runId ID of the existing Apify run.
	 * @param status Last known Apify run status, if available.
	 * @param options Optional underlying cause.
	 */
	constructor(
		message: string,
		public readonly runId: string,
		public readonly status?: string,
		options?: ErrorOptions,
	) {
		super(message, options);
		this.name = "StructMintRunError";
	}
}

const ACTIVE_RUN_STATUSES = new Set(["READY", "RUNNING", "ABORTING", "TIMING-OUT"]);
const MAX_STATUS_CHECKS = 5;
const RUN_PREVIEW_LIMIT = 10;

/**
 * Validates a run identifier before inserting it into an API URL.
 * @param runId ID supplied by Apify or the caller.
 * @throws {TypeError} If the run ID is invalid.
 */
function assertRunId(runId: unknown): asserts runId is string {
	if (typeof runId !== "string" || !/^[A-Za-z0-9_-]+$/.test(runId)) {
		throw new TypeError("A valid Apify run ID is required.");
	}
}

/**
 * Adds an explicitly supplied spending cap to an Apify launch request.
 * @param params Query parameters for the launch.
 * @param cap Maximum Actor charge in USD, or undefined to use Apify's defaults.
 * @throws {RangeError} If the caller supplied an invalid cap.
 */
function setChargeCap(params: URLSearchParams, cap: number | undefined): void {
	if (cap === undefined) return;
	if (!Number.isFinite(cap) || cap <= 0) {
		throw new RangeError("maxTotalChargeUsd must be a finite number greater than zero.");
	}
	params.set("maxTotalChargeUsd", String(cap));
}

/**
 * Zero-dependency typed client for StructMint Actors via Apify REST API v2.
 */
export class StructMintClient {
	private readonly apiToken: string;
	private readonly baseUrl: string;
	private readonly fetchImpl: typeof fetch;

	/**
	 * Constructs a StructMint API client.
	 * @param apiToken Apify personal/organization token.
	 * @param baseUrl Optional API base URL (defaults to `https://api.apify.com`).
	 * @param fetchImpl Optional custom HTTP transport.
	 * @throws {Error} If the API token is absent or too short.
	 */
	constructor(apiToken: string, baseUrl = "https://api.apify.com", fetchImpl: typeof fetch = fetch) {
		if (!apiToken || apiToken.trim().length < 6) {
			throw new Error("A valid Apify API token is required.");
		}
		this.apiToken = apiToken.trim();
		this.baseUrl = baseUrl.replace(/\/+$/, "");
		this.fetchImpl = fetchImpl;
	}

	/**
	 * Executes a StructMint Actor synchronously and returns its dataset items directly.
	 * @param slug Canonical StructMint Actor slug.
	 * @param input JSON input matching the Actor's schema.
	 * @param options Optional spend guard (`maxTotalChargeUsd`) and container memory override.
	 * @returns Array of structured JSON dataset items.
	 * @throws {Error} on HTTP errors or invalid options.
	 */
	public async runSync<TOutput = Record<string, unknown>>(
		slug: StructMintActorSlug,
		input: Record<string, unknown>,
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd" | "memoryMbytes">,
	): Promise<TOutput[]> {
		const params = new URLSearchParams();
		setChargeCap(params, options?.maxTotalChargeUsd);
		if (options?.memoryMbytes !== undefined && Number.isInteger(options.memoryMbytes) && options.memoryMbytes >= 128) {
			params.set("memory", String(options.memoryMbytes));
		}
		const qs = params.toString();
		const url = `${this.baseUrl}/v2/acts/${encodeURIComponent(`structmint~${slug}`)}/run-sync-get-dataset-items${qs ? `?${qs}` : ""}`;
		const res = await this.fetchImpl(url, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${this.apiToken}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify(input),
		});
		if (!res.ok) {
			const msg = await res.text();
			throw new Error(`StructMint [${slug}] failed (${res.status}): ${msg.slice(0, 240)}`);
		}
		return (await res.json()) as TOutput[];
	}

	/**
	 * Starts one Actor run and returns its ID before waiting for processing.
	 * @param slug Canonical StructMint Actor slug.
	 * @param input JSON input matching the Actor's schema.
	 * @param options Optional spending cap and memory override.
	 * @returns The run ID, current status, and Apify Console link.
	 * @throws {Error} If Apify does not confirm a run ID.
	 */
	public async startRun(
		slug: StructMintActorSlug,
		input: Record<string, unknown>,
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd" | "memoryMbytes">,
	): Promise<StructMintRunReceipt> {
		const params = new URLSearchParams({ waitForFinish: "0" });
		setChargeCap(params, options?.maxTotalChargeUsd);
		if (options?.memoryMbytes !== undefined && Number.isInteger(options.memoryMbytes) && options.memoryMbytes >= 128) {
			params.set("memory", String(options.memoryMbytes));
		}

		const actorId = encodeURIComponent(`structmint~${slug}`);
		const body = JSON.stringify(input);
		try {
			const response = await this.fetchImpl(`${this.baseUrl}/v2/actors/${actorId}/runs?${params}`, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${this.apiToken}`,
					"Content-Type": "application/json",
				},
				body,
			});
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const { data } = (await response.json()) as { data?: { id?: string; status?: string } };
			const runId = data?.id;
			assertRunId(runId);
			return {
				runId,
				status: typeof data?.status === "string" && data.status ? data.status : "UNKNOWN",
				runUrl: `https://console.apify.com/view/runs/${runId}`,
			};
		} catch (cause) {
			throw new Error(`StructMint [${slug}] could not confirm the launch. Check Apify run history before starting another run.`, { cause });
		}
	}

	/**
	 * Starts an Actor, waits for the same run and returns its data.
	 * @param slug Canonical StructMint Actor slug.
	 * @param input JSON input matching the Actor's schema.
	 * @param options Optional spending cap, first status check timeout and memory override.
	 * @returns Dataset rows and the available OUTPUT record.
	 * @throws {StructMintRunError} If a confirmed run is pending, failed, or its results cannot be read.
	 * @throws {Error} If Apify does not confirm the launch.
	 */
	public async runWithOutput<TItem = Record<string, unknown>, TOutput = Record<string, unknown>>(
		slug: StructMintActorSlug,
		input: Record<string, unknown>,
		options?: StructMintRunOptions,
	): Promise<StructMintRunResult<TItem, TOutput>> {
		const requestedWait = options?.waitForFinishSecs ?? 60;
		if (!Number.isFinite(requestedWait)) throw new RangeError("waitForFinishSecs must be finite.");
		const firstWait = Math.min(60, Math.max(1, Math.round(requestedWait)));
		const { runId, status: initialStatus } = await this.startRun(slug, input, options);
		let status = initialStatus;
		for (let attempts = 0; attempts < MAX_STATUS_CHECKS && (ACTIVE_RUN_STATUSES.has(status) || status === "UNKNOWN"); attempts++) {
			status = (await this.readRunMetadata(runId, attempts === 0 ? firstWait : 60, status)).status;
		}
		return this.readRunResult<TItem, TOutput>(runId, status);
	}

	/**
	 * Reads results for an existing run with an optional bounded wait.
	 * @param runId ID returned by startRun, a previous error, or Apify Console.
	 * @param waitForFinishSecs Maximum seconds for one status request, from 0 to 60.
	 * @returns Dataset rows and the available OUTPUT record if the run succeeded.
	 * @throws {TypeError} If the run ID is invalid.
	 * @throws {RangeError} If the wait is outside the supported range.
	 * @throws {StructMintRunError} If the run is pending, failed, or its results cannot be read.
	 */
	public async getRunResult<TItem = Record<string, unknown>, TOutput = Record<string, unknown>>(
		runId: string,
		waitForFinishSecs = 0,
	): Promise<StructMintRunResult<TItem, TOutput>> {
		assertRunId(runId);
		if (!Number.isInteger(waitForFinishSecs) || waitForFinishSecs < 0 || waitForFinishSecs > 60) {
			throw new RangeError("waitForFinishSecs must be a whole number between 0 and 60.");
		}
		const { status } = await this.readRunMetadata(runId, waitForFinishSecs);
		return this.readRunResult<TItem, TOutput>(runId, status);
	}

	/**
	 * Reads a small preview only after confirming that the existing run belongs to the expected Actor.
	 * @param slug Expected StructMint Actor slug.
	 * @param runId ID returned by the original run.
	 * @returns The run status, up to ten Dataset rows, and its optional OUTPUT record.
	 * @throws {TypeError} If the Actor slug or run ID is invalid.
	 * @throws {StructMintRunError} If the Actor cannot be verified or the result is unavailable.
	 */
	public async getActorRunPreview(slug: StructMintActorSlug, runId: string): Promise<
		StructMintRunResult<Record<string, unknown>, Record<string, unknown>> & { itemLimit: number }
	> {
		assertRunId(runId);
		if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new TypeError("A valid StructMint Actor slug is required.");

		const actorPath = `/v2/acts/${encodeURIComponent(`structmint~${slug}`)}`;
		let actorId: string;
		try {
			const response = await this.fetchImpl(`${this.baseUrl}${actorPath}`, {
				headers: { Authorization: `Bearer ${this.apiToken}` },
			});
			if (!response.ok) throw new Error(`Actor HTTP ${response.status}`);
			const { data } = (await response.json()) as { data?: { id?: string } };
			if (typeof data?.id !== "string" || !data.id) throw new Error("Apify did not return the Actor ID.");
			actorId = data.id;
		} catch (cause) {
			throw new StructMintRunError("Could not verify the expected StructMint Actor.", runId, undefined, { cause });
		}

		const { actId, status } = await this.readRunMetadata(runId, 0);
		if (actId !== actorId) {
			throw new StructMintRunError("This run does not belong to the selected StructMint Actor.", runId);
		}
		const query = new URLSearchParams({ limit: String(RUN_PREVIEW_LIMIT) });
		if (slug === "audio-podcast-transcriber") {
			query.set("fields", "status,sourceUrl,title,durationSec,billedMinutes,detectedLanguage,wordCount,segmentCount,kvsArtifacts,errorCode");
		}
		const result = await this.readRunResult<Record<string, unknown>, Record<string, unknown>>(runId, status, query);
		return { ...result, itemLimit: RUN_PREVIEW_LIMIT };
	}

	/**
	 * Checks an existing Dataset Merger run before passing its Dataset to another Actor.
	 * @param runId ID of an existing StructMint Dataset Merger run.
	 * @returns Final counts and a Dataset ID only when its nonempty row count matches OUTPUT.
	 * @throws {TypeError} If the run ID is invalid.
	 * @throws {StructMintRunError} If the run, summary, or Dataset cannot be verified.
	 */
	public async getDedupeDatasetReadiness(runId: string): Promise<StructMintDedupeDatasetReadiness> {
		assertRunId(runId);
		const { actId, status, defaultDatasetId } = await this.readRunMetadata(runId, 0);
		if (actId !== "iWnUQnzjymvDBjVAV" || status !== "SUCCEEDED" ||
			typeof defaultDatasetId !== "string" || !/^[A-Za-z0-9_-]+$/.test(defaultDatasetId)) {
			throw new StructMintRunError(`Use a successful StructMint Dataset Merger run with a Dataset: ${runId}.`, runId, status);
		}

		try {
			const datasetUrl = `${this.baseUrl}/v2/datasets/${encodeURIComponent(defaultDatasetId)}`;
			const [summaryResponse, datasetResponse] = await Promise.all([
				this.getRunFile(runId, "OUTPUT"),
				this.fetchImpl(datasetUrl, { headers: { Authorization: `Bearer ${this.apiToken}` } }),
			]);
			if (!datasetResponse.ok) throw new Error(`Dataset metadata HTTP ${datasetResponse.status}`);
			const summary = (await summaryResponse.json()) as { actorSlug?: string; status?: string; data?: { uniqueCount?: number } } | null;
			const metadata = (await datasetResponse.json()) as { data?: { id?: string; itemCount?: number } } | null;
			const expectedRows = summary?.data?.uniqueCount;
			const datasetRows = metadata?.data?.itemCount;
			if (summary?.actorSlug !== "dataset-lead-dedupe-normalizer" || summary.status !== "SUCCEEDED" ||
				metadata?.data?.id !== defaultDatasetId || typeof expectedRows !== "number" || typeof datasetRows !== "number" ||
				!Number.isSafeInteger(expectedRows) || expectedRows < 0 || !Number.isSafeInteger(datasetRows) || datasetRows < 0) {
				throw new Error("Apify did not return the confirmed Dataset identity and row counts.");
			}
			const counts = { runId, expectedRows, datasetRows };
			if (expectedRows > 0 && datasetRows === expectedRows) {
				return { ...counts, status: "READY", sourceDatasetId: defaultDatasetId };
			}
			const result = datasetRows < expectedRows ? "INCOMPLETE" : datasetRows > expectedRows ? "COUNT_MISMATCH" : "EMPTY";
			return { ...counts, status: result, sourceDatasetId: null };
		} catch (cause) {
			throw new StructMintRunError(`Could not verify Dataset coverage for Dedupe run ${runId}. Inspect the same run before forwarding its data.`, runId, status, { cause });
		}
	}

	/**
	 * Reads one status response for a known run ID.
	 * @param runId ID of the existing Apify run.
	 * @param waitSecs Maximum seconds to wait for terminal status.
	 * @param previousStatus Last status seen, if any.
	 * @returns The confirmed run metadata reported by Apify.
	 * @throws {StructMintRunError} If the response cannot confirm the requested run.
	 */
	private async readRunMetadata(runId: string, waitSecs: number, previousStatus?: string): Promise<ApifyRunMetadata> {
		try {
			const response = await this.fetchImpl(`${this.baseUrl}/v2/actor-runs/${runId}?waitForFinish=${waitSecs}`, {
				headers: { Authorization: `Bearer ${this.apiToken}` },
			});
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const { data } = (await response.json()) as { data?: ApifyRunMetadata };
			if (data?.id !== runId || typeof data.status !== "string" || !data.status) {
				throw new Error("Unexpected Apify run response.");
			}
			return data;
		} catch (cause) {
			throw new StructMintRunError(`StructMint could not read the status of run ${runId}. Check that run before starting another.`, runId, previousStatus, { cause });
		}
	}

	/**
	 * Reads the storages of a successful run.
	 * @param runId ID of the existing Apify run.
	 * @param status Latest status reported by Apify.
	 * @param preview Optional Dataset preview parameters.
	 * @returns Dataset rows and OUTPUT, with a null OUTPUT when no record was written.
	 * @throws {StructMintRunError} If the run is unsuccessful or a storage read fails.
	 */
	private async readRunResult<TItem, TOutput>(
		runId: string,
		status: string,
		preview?: URLSearchParams,
	): Promise<StructMintRunResult<TItem, TOutput>> {
		if (ACTIVE_RUN_STATUSES.has(status)) {
			throw new StructMintRunError(`StructMint run ${runId} is still ${status}. Check the same run before starting another.`, runId, status);
		}
		if (status !== "SUCCEEDED") {
			throw new StructMintRunError(`StructMint run ${runId} finished with status ${status}.`, runId, status);
		}

		const runPath = `${this.baseUrl}/v2/actor-runs/${runId}`;
		const headers = { Authorization: `Bearer ${this.apiToken}` };
		const datasetUrl = `${runPath}/dataset/items${preview ? `?${preview}` : ""}`;
		try {
			const [itemsResponse, outputResponse] = await Promise.all([
				this.fetchImpl(datasetUrl, { headers }),
				this.fetchImpl(`${runPath}/key-value-store/records/OUTPUT`, { headers }),
			]);
			if (!itemsResponse.ok) throw new Error(`Dataset HTTP ${itemsResponse.status}`);
			if (!outputResponse.ok && outputResponse.status !== 404) throw new Error(`OUTPUT HTTP ${outputResponse.status}`);
			const items: unknown = await itemsResponse.json();
			if (!Array.isArray(items)) throw new Error("Unexpected Apify dataset response.");
			const output = outputResponse.ok ? (await outputResponse.json()) as TOutput : null;
			return { runId, status, items: items as TItem[], output };
		} catch (cause) {
			throw new StructMintRunError(`StructMint could not read results for run ${runId}. Retry the read for this run.`, runId, status, { cause });
		}
	}

	/**
	 * Reads a file such as OUTPUT.xlsx or ARCHIVE.zip from an existing Actor run.
	 * @param runId ID of the existing Apify run.
	 * @param recordKey Exact key in that run's default key-value store.
	 * @returns A response whose body can be streamed or read as an ArrayBuffer.
	 * @throws {TypeError} If the run ID or record key is invalid.
	 * @throws {Error} If Apify cannot return the file.
	 */
	public async getRunFile(runId: string, recordKey: string): Promise<Response> {
		assertRunId(runId);
		if (!recordKey.trim() || /^\.{1,2}$/.test(recordKey)) {
			throw new TypeError("A valid record key is required.");
		}
		const path = `/v2/actor-runs/${encodeURIComponent(runId)}/key-value-store/records/${encodeURIComponent(recordKey)}`;
		try {
			const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
				headers: { Authorization: `Bearer ${this.apiToken}` },
			});
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			return response;
		} catch (cause) {
			const detail = cause instanceof Error ? cause.message : "request failed";
			throw new Error(`Could not download ${recordKey} from Apify run ${runId}: ${detail}.`, { cause });
		}
	}

	/**
	 * Aggregates live remote jobs from Jobicy, Remote OK & We Work Remotely with USD salary bounds,
	 * geo eligibility buckets, and optional server-side `onlyNew` Watch Mode (`$0.00005` start + `$0.90–$1.20 / 1k`).
	 */
	public watchRemoteJobs(
		input: {
			sources?: Array<"jobicy" | "remoteok" | "weworkremotely">;
			keywords?: string[];
			remoteEligibility?: Array<"worldwide" | "eu-remote" | "us-remote" | "americas-remote" | "apac-remote" | "uk-remote" | "region-restricted" | "unknown">;
			wwrCategories?: Array<"programming" | "back-end" | "front-end" | "full-stack" | "devops-sysadmin" | "product" | "design" | "customer-support" | "sales-marketing">;
			onlyNew?: boolean;
			watchStateKey?: string;
			maxJobs?: number;
			maxPagesPerSource?: number;
		} = {},
		options?: StructMintRunOptions,
	) {
		return this.runWithOutput("remote-jobs-watch-aggregator", input, {
			memoryMbytes: 512,
			...options,
		});
	}

	/** Extracts public Lever ATS job postings, remote velocity, and engineering share ($0 start). */
	public extractLeverJobs(
		input: { companySlugs: string[]; region?: "global" | "eu"; maxJobsPerCompany?: number },
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">,
	) {
		return this.runSync("lever-jobs-hiring-velocity-extractor", input, options);
	}

	/** Extracts public Ashby ATS roles with disclosed compensation tiers and equity notes ($0 start). */
	public extractAshbyJobs(
		input: { boardSlugs: string[]; includeCompensation?: boolean; maxJobsPerBoard?: number },
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">,
	) {
		return this.runSync("ashby-jobs-compensation-tiers-extractor", input, options);
	}

	/** Extracts public Greenhouse ATS roles, department taxonomy, and location signals ($0 start). */
	public extractGreenhouseJobs(
		input: { boardTokens: string[]; includeContent?: boolean; maxJobsPerBoard?: number },
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">,
	) {
		return this.runSync("greenhouse-jobs-department-signals-api", input, options);
	}

	/** Tracks Shopify App Store ratings, review momentum, pricing tiers, and Built-for-Shopify status ($0 start). */
	public trackShopifyApps(
		input: { appSlugs?: string[]; useSitemap?: boolean; maxApps?: number },
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">,
	) {
		return this.runSync("shopify-app-store-delta-tracker", input, options);
	}

	/** Searches official SEC EDGAR Form D & corporate filing metadata without insider forms 3/4/5 ($0 start). */
	public extractSecEdgarFilings(
		input: {
			mode?: "efts-search" | "cik-submissions" | "both";
			query?: string;
			forms?: string[];
			ciks?: string[];
			maxResults?: number;
		},
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">,
	) {
		return this.runSync("sec-edgar-corporate-form-d-extractor", input, options);
	}

	/**
	 * Queries sampled historical EU TED procurement awards, verified GLEIF LEIs, SEC filings,
	 * and B2B hiring/domain posture records ($0 start; returns dataset + OUTPUT `data.nextCursor`).
	 */
	public lookupCorporateEntityGraph(
		input: {
			queryTerms?: string[];
			recordTypes?: string[];
			buyerCountry?: string[];
			winnerCountry?: string[];
			countryCode?: string[];
			cpvCodes?: string[];
			onlyKnownWinners?: boolean;
			onlyVerifiedLei?: boolean;
			crossBorderOnly?: boolean;
			minTenderValueEur?: number;
			dateFrom?: string;
			dateTo?: string;
			cursor?: string;
			maxResults?: number;
		},
		options?: StructMintRunOptions,
	) {
		return this.runWithOutput("corporate-entity-graph-lookup", input, {
			memoryMbytes: 256,
			...options,
		});
	}

	/** Validates and grades B2B email lists + DNS MX/SPF/DMARC health. */
	public verifyEmails(
		input: { emails: string[]; checkDns?: boolean; deduplicateCanonical?: boolean },
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">,
	) {
		return this.runSync("b2b-email-dns-deliverability-verifier", input, options);
	}

	/** Deduplicates and normalizes B2B CRM datasets via Jaro-Winkler + canonical keys. */
	public dedupeLeads(
		input: {
			records: Array<Record<string, unknown>>;
			similarityThreshold?: number;
			survivorship?: "most-complete" | "first-seen" | "last-seen";
		},
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">,
	) {
		return this.runSync("dataset-lead-dedupe-normalizer", input, options);
	}

	/** Parses UBL/Peppol invoices, Markdown tables, and text invoices with subtotal reconciliation. */
	public extractInvoices(
		input: {
			documents: Array<{ documentId: string; format: "ubl-xml" | "invoice-text" | "markdown-table" | "csv"; content: string }>;
		},
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">,
	) {
		return this.runSync("structured-document-invoice-extractor", input, options);
	}

	/** Formats phone numbers into ITU-T E.164 / RFC3966 and attaches IANA timezones offline. */
	public validatePhones(
		input: {
			defaultCountry?: string;
			phones: Array<{ phone: string; defaultCountry?: string }>;
		},
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">,
	) {
		return this.runSync("phone-e164-region-validator", input, options);
	}

	/** Normalizes RSS 2.0, Atom, JSON Feed, Podcast iTunes tags & Apple App Store reviews. */
	public normalizeFeeds(
		input: {
			deduplicateById?: boolean;
			feeds: Array<{ url?: string; rawPayload?: string; maxItems?: number }>;
		},
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">,
	) {
		return this.runSync("rss-podcast-appstore-feed-json", input, options);
	}

	/** Audits domain RDAP expiry, SSL/TLS validity, DNS MX/SPF/DMARC & IDN homograph flags. */
	public auditDomains(
		input: { domains: string[]; checkLiveNetwork?: boolean },
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">,
	) {
		return this.runSync("domain-rdap-dns-ssl-auditor", input, options);
	}

	/** Fingerprints website tech stack & grades OWASP HTTP security headers (A+ to F). */
	public detectTechStack(
		input: {
			sites: Array<string | { url: string; headers?: Record<string, string>; html?: string }>;
		},
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">,
	) {
		return this.runSync("tech-stack-security-header-detector", input, options);
	}

	/** Strips tracking params (UTM/fbclid/gclid) and traces HTTP redirect chains for 404s/loops. */
	public auditUrls(
		input: { urls: string[]; traceRedirects?: boolean; maxHops?: number },
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">,
	) {
		return this.runSync("url-redirect-broken-link-utm-auditor", input, options);
	}

	/** Validates JSON-LD Schema.org blocks, OpenGraph, canonical tags & AEO citation score. */
	public auditSeoSchemas(
		input: { pages: Array<string | { url: string; html?: string }> },
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">,
	) {
		return this.runSync("jsonld-opengraph-seo-schema-auditor", input, options);
	}

	/** Verifies IBAN (MOD-97), SWIFT/BIC, US ABA Routing, EU VAT & LEI mathematically offline. */
	public validateFinancialIds(
		input: {
			identifiers: Array<string | { value: string; type?: "AUTO" | "IBAN" | "BIC" | "ABA_ROUTING" | "EU_VAT" | "LEI" }>;
		},
		options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">,
	) {
		return this.runSync("iban-vat-bic-tax-id-validator", input, options);
	}
}
