/**
 * Supported StructMint utility slugs published on Apify Store.
 */
export type StructMintActorSlug =
	| "b2b-email-dns-deliverability-verifier"
	| "dataset-lead-dedupe-normalizer"
	| "structured-document-invoice-extractor"
	| "phone-e164-region-validator"
	| "rss-podcast-appstore-feed-json"
	| "domain-rdap-dns-ssl-auditor"
	| "tech-stack-security-header-detector"
	| "url-redirect-broken-link-utm-auditor"
	| "jsonld-opengraph-seo-schema-auditor"
	| "iban-vat-bic-tax-id-validator";

/**
 * Zero-dependency typed client invoking StructMint Actors synchronously via Apify REST API v2.
 */
export class StructMintClient {
	private readonly apiToken: string;
	private readonly baseUrl: string;

	/**
	 * Constructs a StructMint API client.
	 * @param apiToken Apify personal/organization token.
	 * @param baseUrl Optional API base URL (defaults to `https://api.apify.com`).
	 */
	constructor(apiToken: string, baseUrl = "https://api.apify.com") {
		if (!apiToken || apiToken.trim().length < 6) {
			throw new Error("A valid Apify API token is required.");
		}
		this.apiToken = apiToken.trim();
		this.baseUrl = baseUrl.replace(/\/+$/, "");
	}

	/**
	 * Executes any StructMint Actor synchronously and returns its typed dataset items.
	 * @param slug Canonical StructMint Actor slug.
	 * @param input JSON input matching the Actor's schema.
	 */
	public async runSync<TOutput = Record<string, unknown>>(
		slug: StructMintActorSlug,
		input: Record<string, unknown>,
	): Promise<TOutput[]> {
		const url = `${this.baseUrl}/v2/acts/${encodeURIComponent(`structmint~${slug}`)}/run-sync-get-dataset-items`;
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
		return (await res.json()) as TOutput[];
	}

	/** Validates and grades B2B email lists + DNS MX/SPF/DMARC health. */
	public verifyEmails(input: { emails: string[]; checkDns?: boolean; deduplicateCanonical?: boolean }) {
		return this.runSync("b2b-email-dns-deliverability-verifier", input);
	}

	/** Deduplicates and normalizes B2B CRM datasets via Jaro-Winkler + canonical keys. */
	public dedupeLeads(input: {
		records: Array<Record<string, unknown>>;
		similarityThreshold?: number;
		survivorship?: "most-complete" | "first-seen" | "last-seen";
	}) {
		return this.runSync("dataset-lead-dedupe-normalizer", input);
	}

	/** Parses UBL/Peppol invoices, Markdown tables, and text invoices with subtotal reconciliation. */
	public extractInvoices(input: {
		documents: Array<{ documentId: string; format: "ubl-xml" | "invoice-text" | "markdown-table" | "csv"; content: string }>;
	}) {
		return this.runSync("structured-document-invoice-extractor", input);
	}

	/** Formats phone numbers into ITU-T E.164 / RFC3966 and attaches IANA timezones offline. */
	public validatePhones(input: {
		defaultCountry?: string;
		phones: Array<{ phone: string; defaultCountry?: string }>;
	}) {
		return this.runSync("phone-e164-region-validator", input);
	}

	/** Normalizes RSS 2.0, Atom, JSON Feed, Podcast iTunes tags & Apple App Store reviews. */
	public normalizeFeeds(input: {
		deduplicateById?: boolean;
		feeds: Array<{ url?: string; rawPayload?: string; maxItems?: number }>;
	}) {
		return this.runSync("rss-podcast-appstore-feed-json", input);
	}

	/** Audits domain RDAP expiry, SSL/TLS validity, DNS MX/SPF/DMARC & IDN homograph flags. */
	public auditDomains(input: { domains: string[]; checkLiveNetwork?: boolean }) {
		return this.runSync("domain-rdap-dns-ssl-auditor", input);
	}

	/** Fingerprints website tech stack & grades OWASP HTTP security headers (A+ to F). */
	public detectTechStack(input: {
		sites: Array<string | { url: string; headers?: Record<string, string>; html?: string }>;
	}) {
		return this.runSync("tech-stack-security-header-detector", input);
	}

	/** Strips tracking params (UTM/fbclid/gclid) and traces HTTP redirect chains for 404s/loops. */
	public auditUrls(input: { urls: string[]; traceRedirects?: boolean; maxHops?: number }) {
		return this.runSync("url-redirect-broken-link-utm-auditor", input);
	}

	/** Validates JSON-LD Schema.org blocks, OpenGraph, canonical tags & AEO citation score. */
	public auditSeoSchemas(input: { pages: Array<string | { url: string; html?: string }> }) {
		return this.runSync("jsonld-opengraph-seo-schema-auditor", input);
	}

	/** Verifies IBAN (MOD-97), SWIFT/BIC, US ABA Routing, EU VAT & LEI mathematically offline. */
	public validateFinancialIds(input: {
		identifiers: Array<string | { value: string; type?: "AUTO" | "IBAN" | "BIC" | "ABA_ROUTING" | "EU_VAT" | "LEI" }>;
	}) {
		return this.runSync("iban-vat-bic-tax-id-validator", input);
	}
}
