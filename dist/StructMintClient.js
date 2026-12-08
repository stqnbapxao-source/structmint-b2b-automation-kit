const ACTIVE_RUN_STATUSES = new Set(["READY", "RUNNING", "ABORTING", "TIMING-OUT"]);
/**
 * Adds an explicitly supplied spending cap to an Apify launch request.
 * @param params Query parameters for the launch.
 * @param cap Maximum Actor charge in USD, or undefined to use Apify's defaults.
 * @throws {RangeError} If the caller supplied an invalid cap.
 */
function setChargeCap(params, cap) {
    if (cap === undefined)
        return;
    if (!Number.isFinite(cap) || cap <= 0) {
        throw new RangeError("maxTotalChargeUsd must be a finite number greater than zero.");
    }
    params.set("maxTotalChargeUsd", String(cap));
}
/**
 * Zero-dependency typed client invoking all 17 StructMint Actors via Apify REST API v2.
 */
export class StructMintClient {
    apiToken;
    baseUrl;
    /**
     * Constructs a StructMint API client.
     * @param apiToken Apify personal/organization token.
     * @param baseUrl Optional API base URL (defaults to `https://api.apify.com`).
     */
    constructor(apiToken, baseUrl = "https://api.apify.com") {
        if (!apiToken || apiToken.trim().length < 6) {
            throw new Error("A valid Apify API token is required.");
        }
        this.apiToken = apiToken.trim();
        this.baseUrl = baseUrl.replace(/\/+$/, "");
    }
    /**
     * Executes a StructMint Actor synchronously and returns its dataset items directly.
     * @param slug Canonical StructMint Actor slug.
     * @param input JSON input matching the Actor's schema.
     * @param options Optional spend guard (`maxTotalChargeUsd`) and container memory override.
     * @returns Array of structured JSON dataset items.
     * @throws {Error} on HTTP errors or invalid options.
     */
    async runSync(slug, input, options) {
        const params = new URLSearchParams();
        setChargeCap(params, options?.maxTotalChargeUsd);
        if (options?.memoryMbytes !== undefined && Number.isInteger(options.memoryMbytes) && options.memoryMbytes >= 128) {
            params.set("memory", String(options.memoryMbytes));
        }
        const qs = params.toString();
        const url = `${this.baseUrl}/v2/acts/${encodeURIComponent(`structmint~${slug}`)}/run-sync-get-dataset-items${qs ? `?${qs}` : ""}`;
        const res = await fetch(url, {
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
        return (await res.json());
    }
    /**
     * Launches a StructMint Actor run via `/runs?waitForFinish=60` so callers receive BOTH
     * dataset items and the `OUTPUT` key-value record (required for cursor pagination such as
     * `output?.data?.nextCursor` on `corporate-entity-graph-lookup`).
     * @param slug Canonical StructMint Actor slug.
     * @param input JSON input matching the Actor's schema.
     * @param options Optional spend guard, wait timeout (1..60s), and memory override.
     * @returns Run ID, final status, dataset items, and parsed `OUTPUT` key-value JSON when available.
     * @throws {Error} when the launch or status check fails, or when the run has not succeeded within the wait window.
     */
    async runWithOutput(slug, input, options) {
        const waitSecs = Math.min(60, Math.max(1, Math.round(options?.waitForFinishSecs ?? 60)));
        const params = new URLSearchParams({ waitForFinish: String(waitSecs) });
        setChargeCap(params, options?.maxTotalChargeUsd);
        if (options?.memoryMbytes !== undefined && Number.isInteger(options.memoryMbytes) && options.memoryMbytes >= 128) {
            params.set("memory", String(options.memoryMbytes));
        }
        const startRes = await fetch(`${this.baseUrl}/v2/acts/${encodeURIComponent(`structmint~${slug}`)}/runs?${params.toString()}`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${this.apiToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify(input),
        });
        if (!startRes.ok) {
            const msg = await startRes.text();
            throw new Error(`StructMint [${slug}] launch failed (${startRes.status}): ${msg.slice(0, 240)}`);
        }
        const startJson = (await startRes.json());
        let run = startJson.data;
        if (!run?.id) {
            throw new Error(`StructMint [${slug}] returned no run ID.`);
        }
        const runId = run.id;
        let polls = 0;
        while (ACTIVE_RUN_STATUSES.has(run.status ?? "") && polls < 4) {
            polls++;
            try {
                const pollRes = await fetch(`${this.baseUrl}/v2/actor-runs/${encodeURIComponent(runId)}?waitForFinish=60`, { headers: { Authorization: `Bearer ${this.apiToken}` } });
                if (!pollRes.ok)
                    throw new Error(`HTTP ${pollRes.status}`);
                const pollJson = (await pollRes.json());
                if (pollJson.data)
                    run = pollJson.data;
            }
            catch (cause) {
                throw new Error(`StructMint [${slug}] could not read the status of run ${runId}. Check that run in Apify Console before starting another.`, { cause });
            }
        }
        if (ACTIVE_RUN_STATUSES.has(run.status ?? "")) {
            throw new Error(`StructMint [${slug}] run ${runId} is still ${run.status}. Check that run in Apify Console before starting another.`);
        }
        if (run.status !== "SUCCEEDED") {
            throw new Error(`StructMint [${slug}] run ${runId} finished with status ${run.status ?? "UNKNOWN"}.`);
        }
        const itemsPath = run.defaultDatasetId
            ? `/v2/datasets/${encodeURIComponent(run.defaultDatasetId)}/items`
            : `/v2/actor-runs/${encodeURIComponent(runId)}/dataset/items`;
        const itemsRes = await fetch(`${this.baseUrl}${itemsPath}`, {
            headers: { Authorization: `Bearer ${this.apiToken}` },
        });
        const items = itemsRes.ok ? (await itemsRes.json()) : [];
        let output = null;
        if (run.defaultKeyValueStoreId) {
            const outRes = await fetch(`${this.baseUrl}/v2/key-value-stores/${encodeURIComponent(run.defaultKeyValueStoreId)}/records/OUTPUT`, { headers: { Authorization: `Bearer ${this.apiToken}` } });
            if (outRes.ok) {
                output = (await outRes.json());
            }
        }
        return { runId, status: run.status, items, output };
    }
    /**
     * Reads a file such as OUTPUT.xlsx or ARCHIVE.zip from an existing Actor run.
     * @param runId ID of the existing Apify run.
     * @param recordKey Exact key in that run's default key-value store.
     * @returns A response whose body can be streamed or read as an ArrayBuffer.
     * @throws {TypeError} If the run ID or record key is invalid.
     * @throws {Error} If Apify cannot return the file.
     */
    async getRunFile(runId, recordKey) {
        if (!/^[A-Za-z0-9_-]+$/.test(runId) || !recordKey.trim() || /^\.{1,2}$/.test(recordKey)) {
            throw new TypeError("An Apify run ID and a valid record key are required.");
        }
        const path = `/v2/actor-runs/${encodeURIComponent(runId)}/key-value-store/records/${encodeURIComponent(recordKey)}`;
        try {
            const response = await fetch(`${this.baseUrl}${path}`, {
                headers: { Authorization: `Bearer ${this.apiToken}` },
            });
            if (!response.ok)
                throw new Error(`HTTP ${response.status}`);
            return response;
        }
        catch (cause) {
            const detail = cause instanceof Error ? cause.message : "request failed";
            throw new Error(`Could not download ${recordKey} from Apify run ${runId}: ${detail}.`, { cause });
        }
    }
    /**
     * Aggregates live remote jobs from Jobicy, Remote OK & We Work Remotely with USD salary bounds,
     * geo eligibility buckets, and optional server-side `onlyNew` Watch Mode (`$0.00005` start + `$0.90–$1.20 / 1k`).
     */
    watchRemoteJobs(input = {}, options) {
        return this.runWithOutput("remote-jobs-watch-aggregator", input, {
            memoryMbytes: 512,
            ...options,
        });
    }
    /** Extracts public Lever ATS job postings, remote velocity, and engineering share ($0 start). */
    extractLeverJobs(input, options) {
        return this.runSync("lever-jobs-hiring-velocity-extractor", input, options);
    }
    /** Extracts public Ashby ATS roles with disclosed compensation tiers and equity notes ($0 start). */
    extractAshbyJobs(input, options) {
        return this.runSync("ashby-jobs-compensation-tiers-extractor", input, options);
    }
    /** Extracts public Greenhouse ATS roles, department taxonomy, and location signals ($0 start). */
    extractGreenhouseJobs(input, options) {
        return this.runSync("greenhouse-jobs-department-signals-api", input, options);
    }
    /** Tracks Shopify App Store ratings, review momentum, pricing tiers, and Built-for-Shopify status ($0 start). */
    trackShopifyApps(input, options) {
        return this.runSync("shopify-app-store-delta-tracker", input, options);
    }
    /** Searches official SEC EDGAR Form D & corporate filing metadata without insider forms 3/4/5 ($0 start). */
    extractSecEdgarFilings(input, options) {
        return this.runSync("sec-edgar-corporate-form-d-extractor", input, options);
    }
    /**
     * Queries sampled historical EU TED procurement awards, verified GLEIF LEIs, SEC filings,
     * and B2B hiring/domain posture records ($0 start; returns dataset + OUTPUT `data.nextCursor`).
     */
    lookupCorporateEntityGraph(input, options) {
        return this.runWithOutput("corporate-entity-graph-lookup", input, {
            memoryMbytes: 256,
            ...options,
        });
    }
    /** Validates and grades B2B email lists + DNS MX/SPF/DMARC health. */
    verifyEmails(input, options) {
        return this.runSync("b2b-email-dns-deliverability-verifier", input, options);
    }
    /** Deduplicates and normalizes B2B CRM datasets via Jaro-Winkler + canonical keys. */
    dedupeLeads(input, options) {
        return this.runSync("dataset-lead-dedupe-normalizer", input, options);
    }
    /** Parses UBL/Peppol invoices, Markdown tables, and text invoices with subtotal reconciliation. */
    extractInvoices(input, options) {
        return this.runSync("structured-document-invoice-extractor", input, options);
    }
    /** Formats phone numbers into ITU-T E.164 / RFC3966 and attaches IANA timezones offline. */
    validatePhones(input, options) {
        return this.runSync("phone-e164-region-validator", input, options);
    }
    /** Normalizes RSS 2.0, Atom, JSON Feed, Podcast iTunes tags & Apple App Store reviews. */
    normalizeFeeds(input, options) {
        return this.runSync("rss-podcast-appstore-feed-json", input, options);
    }
    /** Audits domain RDAP expiry, SSL/TLS validity, DNS MX/SPF/DMARC & IDN homograph flags. */
    auditDomains(input, options) {
        return this.runSync("domain-rdap-dns-ssl-auditor", input, options);
    }
    /** Fingerprints website tech stack & grades OWASP HTTP security headers (A+ to F). */
    detectTechStack(input, options) {
        return this.runSync("tech-stack-security-header-detector", input, options);
    }
    /** Strips tracking params (UTM/fbclid/gclid) and traces HTTP redirect chains for 404s/loops. */
    auditUrls(input, options) {
        return this.runSync("url-redirect-broken-link-utm-auditor", input, options);
    }
    /** Validates JSON-LD Schema.org blocks, OpenGraph, canonical tags & AEO citation score. */
    auditSeoSchemas(input, options) {
        return this.runSync("jsonld-opengraph-seo-schema-auditor", input, options);
    }
    /** Verifies IBAN (MOD-97), SWIFT/BIC, US ABA Routing, EU VAT & LEI mathematically offline. */
    validateFinancialIds(input, options) {
        return this.runSync("iban-vat-bic-tax-id-validator", input, options);
    }
}
