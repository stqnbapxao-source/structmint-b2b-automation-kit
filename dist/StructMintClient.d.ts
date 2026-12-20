/**
 * StructMint Actor slugs accepted by the SDK.
 */
export type StructMintActorSlug = "remote-jobs-watch-aggregator" | "lever-jobs-hiring-velocity-extractor" | "ashby-jobs-compensation-tiers-extractor" | "greenhouse-jobs-department-signals-api" | "shopify-app-store-delta-tracker" | "sec-edgar-corporate-form-d-extractor" | "corporate-entity-graph-lookup" | "b2b-email-dns-deliverability-verifier" | "dataset-lead-dedupe-normalizer" | "structured-document-invoice-extractor" | "phone-e164-region-validator" | "rss-podcast-appstore-feed-json" | "domain-rdap-dns-ssl-auditor" | "tech-stack-security-header-detector" | "url-redirect-broken-link-utm-auditor" | "jsonld-opengraph-seo-schema-auditor" | "iban-vat-bic-tax-id-validator" | "bulk-file-media-downloader" | "audio-podcast-transcriber" | "pdf-structured-tables-watch" | "pdf-image-ocr-text-extractor" | "google-sheets-dataset-sync" | "ai-image-upscaler-2x-4x-batch" | "pagespeed-lighthouse-cwv-auditor" | "sitemap-diff-crawl-security-audit" | "localized-font-fallback-map" | "apparel-size-chart-parity" | "contract-defined-terms-crossref-auditor" | "drawing-reference-closure" | "expo-floor-team-allocator";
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
} & ({
    status: "READY";
    sourceDatasetId: string;
} | {
    status: "INCOMPLETE" | "COUNT_MISMATCH" | "EMPTY";
    sourceDatasetId: null;
});
/** An error after Apify returned a run ID, which can be used to recover the result. */
export declare class StructMintRunError extends Error {
    readonly runId: string;
    readonly status?: string | undefined;
    /**
     * Creates an error for an existing run.
     * @param message The recovery failure or run status.
     * @param runId ID of the existing Apify run.
     * @param status Last known Apify run status, if available.
     * @param options Optional underlying cause.
     */
    constructor(message: string, runId: string, status?: string | undefined, options?: ErrorOptions);
}
/**
 * Zero-dependency typed client for StructMint Actors via Apify REST API v2.
 */
export declare class StructMintClient {
    private readonly apiToken;
    private readonly baseUrl;
    private readonly fetchImpl;
    /**
     * Constructs a StructMint API client.
     * @param apiToken Apify personal/organization token.
     * @param baseUrl Optional API base URL (defaults to `https://api.apify.com`).
     * @param fetchImpl Optional custom HTTP transport.
     * @throws {Error} If the API token is absent or too short.
     */
    constructor(apiToken: string, baseUrl?: string, fetchImpl?: typeof fetch);
    /**
     * Executes a StructMint Actor synchronously and returns its dataset items directly.
     * @param slug Canonical StructMint Actor slug.
     * @param input JSON input matching the Actor's schema.
     * @param options Optional spend guard (`maxTotalChargeUsd`) and container memory override.
     * @returns Array of structured JSON dataset items.
     * @throws {Error} on HTTP errors or invalid options.
     */
    runSync<TOutput = Record<string, unknown>>(slug: StructMintActorSlug, input: Record<string, unknown>, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd" | "memoryMbytes">): Promise<TOutput[]>;
    /**
     * Starts one Actor run and returns its ID before waiting for processing.
     * @param slug Canonical StructMint Actor slug.
     * @param input JSON input matching the Actor's schema.
     * @param options Optional spending cap and memory override.
     * @returns The run ID, current status, and Apify Console link.
     * @throws {Error} If Apify does not confirm a run ID.
     */
    startRun(slug: StructMintActorSlug, input: Record<string, unknown>, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd" | "memoryMbytes">): Promise<StructMintRunReceipt>;
    /**
     * Starts an Actor, waits for the same run and returns its data.
     * @param slug Canonical StructMint Actor slug.
     * @param input JSON input matching the Actor's schema.
     * @param options Optional spending cap, first status check timeout and memory override.
     * @returns Dataset rows and the available OUTPUT record.
     * @throws {StructMintRunError} If a confirmed run is pending, failed, or its results cannot be read.
     * @throws {Error} If Apify does not confirm the launch.
     */
    runWithOutput<TItem = Record<string, unknown>, TOutput = Record<string, unknown>>(slug: StructMintActorSlug, input: Record<string, unknown>, options?: StructMintRunOptions): Promise<StructMintRunResult<TItem, TOutput>>;
    /**
     * Reads results for an existing run with an optional bounded wait.
     * @param runId ID returned by startRun, a previous error, or Apify Console.
     * @param waitForFinishSecs Maximum seconds for one status request, from 0 to 60.
     * @returns Dataset rows and the available OUTPUT record if the run succeeded.
     * @throws {TypeError} If the run ID is invalid.
     * @throws {RangeError} If the wait is outside the supported range.
     * @throws {StructMintRunError} If the run is pending, failed, or its results cannot be read.
     */
    getRunResult<TItem = Record<string, unknown>, TOutput = Record<string, unknown>>(runId: string, waitForFinishSecs?: number): Promise<StructMintRunResult<TItem, TOutput>>;
    /**
     * Reads a small preview only after confirming that the existing run belongs to the expected Actor.
     * @param slug Expected StructMint Actor slug.
     * @param runId ID returned by the original run.
     * @returns The run status, up to ten Dataset rows, and its optional OUTPUT record.
     * @throws {TypeError} If the Actor slug or run ID is invalid.
     * @throws {StructMintRunError} If the Actor cannot be verified or the result is unavailable.
     */
    getActorRunPreview(slug: StructMintActorSlug, runId: string): Promise<StructMintRunResult<Record<string, unknown>, Record<string, unknown>> & {
        itemLimit: number;
    }>;
    /**
     * Checks an existing Dataset Merger run before passing its Dataset to another Actor.
     * @param runId ID of an existing StructMint Dataset Merger run.
     * @returns Final counts and a Dataset ID only when its nonempty row count matches OUTPUT.
     * @throws {TypeError} If the run ID is invalid.
     * @throws {StructMintRunError} If the run, summary, or Dataset cannot be verified.
     */
    getDedupeDatasetReadiness(runId: string): Promise<StructMintDedupeDatasetReadiness>;
    /**
     * Reads one status response for a known run ID.
     * @param runId ID of the existing Apify run.
     * @param waitSecs Maximum seconds to wait for terminal status.
     * @param previousStatus Last status seen, if any.
     * @returns The confirmed run metadata reported by Apify.
     * @throws {StructMintRunError} If the response cannot confirm the requested run.
     */
    private readRunMetadata;
    /**
     * Reads the storages of a successful run.
     * @param runId ID of the existing Apify run.
     * @param status Latest status reported by Apify.
     * @param preview Optional Dataset preview parameters.
     * @returns Dataset rows and OUTPUT, with a null OUTPUT when no record was written.
     * @throws {StructMintRunError} If the run is unsuccessful or a storage read fails.
     */
    private readRunResult;
    /**
     * Reads a file such as OUTPUT.xlsx or ARCHIVE.zip from an existing Actor run.
     * @param runId ID of the existing Apify run.
     * @param recordKey Exact key in that run's default key-value store.
     * @returns A response whose body can be streamed or read as an ArrayBuffer.
     * @throws {TypeError} If the run ID or record key is invalid.
     * @throws {Error} If Apify cannot return the file.
     */
    getRunFile(runId: string, recordKey: string): Promise<Response>;
    /**
     * Aggregates live remote jobs from Jobicy, Remote OK & We Work Remotely with USD salary bounds,
     * geo eligibility buckets, and optional server-side `onlyNew` Watch Mode (`$0.00005` start + `$0.90–$1.20 / 1k`).
     */
    watchRemoteJobs(input?: {
        sources?: Array<"jobicy" | "remoteok" | "weworkremotely">;
        keywords?: string[];
        remoteEligibility?: Array<"worldwide" | "eu-remote" | "us-remote" | "americas-remote" | "apac-remote" | "uk-remote" | "region-restricted" | "unknown">;
        wwrCategories?: Array<"programming" | "back-end" | "front-end" | "full-stack" | "devops-sysadmin" | "product" | "design" | "customer-support" | "sales-marketing">;
        onlyNew?: boolean;
        watchStateKey?: string;
        maxJobs?: number;
        maxPagesPerSource?: number;
    }, options?: StructMintRunOptions): Promise<StructMintRunResult<Record<string, unknown>, Record<string, unknown>>>;
    /** Extracts public Lever ATS job postings, remote velocity, and engineering share ($0 start). */
    extractLeverJobs(input: {
        companySlugs: string[];
        region?: "global" | "eu";
        maxJobsPerCompany?: number;
    }, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">): Promise<Record<string, unknown>[]>;
    /** Extracts public Ashby ATS roles with disclosed compensation tiers and equity notes ($0 start). */
    extractAshbyJobs(input: {
        boardSlugs: string[];
        includeCompensation?: boolean;
        maxJobsPerBoard?: number;
    }, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">): Promise<Record<string, unknown>[]>;
    /** Extracts public Greenhouse ATS roles, department taxonomy, and location signals ($0 start). */
    extractGreenhouseJobs(input: {
        boardTokens: string[];
        includeContent?: boolean;
        maxJobsPerBoard?: number;
    }, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">): Promise<Record<string, unknown>[]>;
    /** Tracks Shopify App Store ratings, review momentum, pricing tiers, and Built-for-Shopify status ($0 start). */
    trackShopifyApps(input: {
        appSlugs?: string[];
        useSitemap?: boolean;
        maxApps?: number;
    }, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">): Promise<Record<string, unknown>[]>;
    /** Searches official SEC EDGAR Form D & corporate filing metadata without insider forms 3/4/5 ($0 start). */
    extractSecEdgarFilings(input: {
        mode?: "efts-search" | "cik-submissions" | "both";
        query?: string;
        forms?: string[];
        ciks?: string[];
        maxResults?: number;
    }, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">): Promise<Record<string, unknown>[]>;
    /**
     * Queries sampled historical EU TED procurement awards, verified GLEIF LEIs, SEC filings,
     * and B2B hiring/domain posture records ($0 start; returns dataset + OUTPUT `data.nextCursor`).
     */
    lookupCorporateEntityGraph(input: {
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
    }, options?: StructMintRunOptions): Promise<StructMintRunResult<Record<string, unknown>, Record<string, unknown>>>;
    /** Validates and grades B2B email lists + DNS MX/SPF/DMARC health. */
    verifyEmails(input: {
        emails: string[];
        checkDns?: boolean;
        deduplicateCanonical?: boolean;
    }, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">): Promise<Record<string, unknown>[]>;
    /** Deduplicates and normalizes B2B CRM datasets via Jaro-Winkler + canonical keys. */
    dedupeLeads(input: {
        records: Array<Record<string, unknown>>;
        similarityThreshold?: number;
        survivorship?: "most-complete" | "first-seen" | "last-seen";
    }, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">): Promise<Record<string, unknown>[]>;
    /** Parses UBL/Peppol invoices, Markdown tables, and text invoices with subtotal reconciliation. */
    extractInvoices(input: {
        documents: Array<{
            documentId: string;
            format: "ubl-xml" | "invoice-text" | "markdown-table" | "csv";
            content: string;
        }>;
    }, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">): Promise<Record<string, unknown>[]>;
    /** Formats phone numbers into ITU-T E.164 / RFC3966 and attaches IANA timezones offline. */
    validatePhones(input: {
        defaultCountry?: string;
        phones: Array<{
            phone: string;
            defaultCountry?: string;
        }>;
    }, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">): Promise<Record<string, unknown>[]>;
    /** Normalizes RSS 2.0, Atom, JSON Feed, Podcast iTunes tags & Apple App Store reviews. */
    normalizeFeeds(input: {
        deduplicateById?: boolean;
        feeds: Array<{
            url?: string;
            rawPayload?: string;
            maxItems?: number;
        }>;
    }, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">): Promise<Record<string, unknown>[]>;
    /** Audits domain RDAP expiry, SSL/TLS validity, DNS MX/SPF/DMARC & IDN homograph flags. */
    auditDomains(input: {
        domains: string[];
        checkLiveNetwork?: boolean;
    }, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">): Promise<Record<string, unknown>[]>;
    /** Fingerprints website tech stack & grades OWASP HTTP security headers (A+ to F). */
    detectTechStack(input: {
        sites: Array<string | {
            url: string;
            headers?: Record<string, string>;
            html?: string;
        }>;
    }, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">): Promise<Record<string, unknown>[]>;
    /** Strips tracking params (UTM/fbclid/gclid) and traces HTTP redirect chains for 404s/loops. */
    auditUrls(input: {
        urls: string[];
        traceRedirects?: boolean;
        maxHops?: number;
    }, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">): Promise<Record<string, unknown>[]>;
    /** Validates JSON-LD Schema.org blocks, OpenGraph, canonical tags & AEO citation score. */
    auditSeoSchemas(input: {
        pages: Array<string | {
            url: string;
            html?: string;
        }>;
    }, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">): Promise<Record<string, unknown>[]>;
    /** Verifies IBAN (MOD-97), SWIFT/BIC, US ABA Routing, EU VAT & LEI mathematically offline. */
    validateFinancialIds(input: {
        identifiers: Array<string | {
            value: string;
            type?: "AUTO" | "IBAN" | "BIC" | "ABA_ROUTING" | "EU_VAT" | "LEI";
        }>;
    }, options?: Pick<StructMintRunOptions, "maxTotalChargeUsd">): Promise<Record<string, unknown>[]>;
}
