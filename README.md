# StructMint B2B Automation Kit (`n8n` Workflows + MCP + TypeScript SDK)

[![Storefront](https://img.shields.io/badge/Apify_Store-10_Live_Utilities-10B981?style=flat-square)](https://apify.com/structmint)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](./LICENSE)
[![External LLM Cost](https://img.shields.io/badge/Free_Tier_External_API-%240.00-10B981?style=flat-square)](https://apify.com/structmint)

> **Zero external LLM token burn · No brittle HTML CSS selectors · Pay-Per-Event pricing from `$0.50 / 1k records`**

Ready-to-import **`n8n` automation workflows**, **Claude Desktop & Cursor MCP configurations**, and a **zero-dependency TypeScript SDK** wiring all **10 stateless B2B utilities** published at [**apify.com/structmint**](https://apify.com/structmint).

---

## Complete 10-Tool StructMint Catalog

| # | Utility | Best Used For | Transparent PPE Rate | Apify Store Link |
|---|---|---|---|---|
| 1 | **B2B Email, MX, SPF & DMARC Verifier** | Bounce protection, alias dedup, role/disposable filtering | `$0.75 / 1k emails` | [Open Tool](https://apify.com/structmint/b2b-email-dns-deliverability-verifier) |
| 2 | **B2B Lead Dataset Deduplicator & Normalizer** | Merge messy CSV/CRM lists via Jaro-Winkler + canonical keys | `$0.60 / 1k records` | [Open Tool](https://apify.com/structmint/dataset-lead-dedupe-normalizer) |
| 3 | **Invoice XML, Table & PDF-Text Extractor** | UBL/Peppol e-invoices, Markdown tables & subtotal math checks | `$0.004 / document` | [Open Tool](https://apify.com/structmint/structured-document-invoice-extractor) |
| 4 | **E.164 Phone Formatter & Timezone Validator** | Offline ITU-T E.164 formatting, line types & dialing timezones | `$0.50 / 1k phones` | [Open Tool](https://apify.com/structmint/phone-e164-region-validator) |
| 5 | **RSS, Podcast & App Store Feed Normalizer** | RSS 2.0, Atom, JSON Feed, iTunes & Apple App Reviews to JSON | `$0.80 / 1k items` | [Open Tool](https://apify.com/structmint/rss-podcast-appstore-feed-json) |
| 6 | **Bulk Domain RDAP, DNS & SSL Expiry Auditor** | Domain age, registrar RDAP, TLS expiry alerts & IDN risk flags | `$0.80 / 1k domains` | [Open Tool](https://apify.com/structmint/domain-rdap-dns-ssl-auditor) |
| 7 | **Website Tech Stack & Security Header Grader** | Detect 20+ CMS/SaaS tools & grade OWASP security headers (`A+`–`F`) | `$0.001 / site` | [Open Tool](https://apify.com/structmint/tech-stack-security-header-detector) |
| 8 | **Bulk URL Redirect, 404 & UTM Hygiene Auditor** | Strip `utm_*`/`fbclid`/`gclid`, trace `301/302` chains & `404` links | `$0.50 / 1k URLs` | [Open Tool](https://apify.com/structmint/url-redirect-broken-link-utm-auditor) |
| 9 | **JSON-LD Schema, OpenGraph & AI SEO Auditor** | Validate Schema.org JSON-LD, OpenGraph, canonical & AEO score | `$0.001 / page` | [Open Tool](https://apify.com/structmint/jsonld-opengraph-seo-schema-auditor) |
| 10 | **Global IBAN, SWIFT/BIC, EU VAT & Tax Validator** | Offline ISO 13616 MOD-97 IBAN, BIC, US ABA Routing, EU VAT & LEI | `$0.50 / 1k checks` | [Open Tool](https://apify.com/structmint/iban-vat-bic-tax-id-validator) |

---

## Quickstart 1 — Claude Desktop & Cursor MCP (AI Agents)

Connect AI Agents directly to all 10 StructMint utilities using `mcp/claude_desktop_config.json` or `mcp/cursor_mcp.json` (replace `YOUR_APIFY_TOKEN` with your Apify token):

```json
{
  "mcpServers": {
    "structmint": {
      "url": "https://mcp.apify.com?actors=structmint/b2b-email-dns-deliverability-verifier,structmint/dataset-lead-dedupe-normalizer,structmint/structured-document-invoice-extractor,structmint/phone-e164-region-validator,structmint/rss-podcast-appstore-feed-json,structmint/domain-rdap-dns-ssl-auditor,structmint/tech-stack-security-header-detector,structmint/url-redirect-broken-link-utm-auditor,structmint/jsonld-opengraph-seo-schema-auditor,structmint/iban-vat-bic-tax-id-validator",
      "headers": {
        "Authorization": "Bearer YOUR_APIFY_TOKEN"
      }
    }
  }
}
```

---

## Quickstart 2 — 5 Ready-to-Import `n8n` Workflows

Import any `.json` file inside [`workflows/n8n/`](./workflows/n8n/) directly into **n8n -> Import from File**, then add your `APIFY_API_TOKEN` query/header credential:

1. [`01-b2b-lead-dedupe-email-phone-hygiene.json`](./workflows/n8n/01-b2b-lead-dedupe-email-phone-hygiene.json) — Chains **Lead Dedupe -> Email DNS Verifier -> E.164 Phone & Timezone Router**.
2. [`02-domain-rdap-ssl-and-tech-stack-enrichment.json`](./workflows/n8n/02-domain-rdap-ssl-and-tech-stack-enrichment.json) — Audits prospect domains for **RDAP/SSL Expiry** and **CMS/Payment Tech Stack**.
3. [`03-invoice-extraction-and-iban-vat-reconciliation.json`](./workflows/n8n/03-invoice-extraction-and-iban-vat-reconciliation.json) — Extracts **UBL/Text Invoices** with subtotal math checks and verifies **IBAN/EU VAT** offline.
4. [`04-url-redirect-404-and-jsonld-seo-audit.json`](./workflows/n8n/04-url-redirect-404-and-jsonld-seo-audit.json) — Strips UTM bloat, catches **404s/redirect loops**, and grades **JSON-LD/AI SEO readiness**.
5. [`05-rss-podcast-and-appstore-review-monitor.json`](./workflows/n8n/05-rss-podcast-and-appstore-review-monitor.json) — Polls **RSS/Podcast/App Store Customer Reviews** into deduplicated JSON alerts.

---

## Quickstart 3 — Zero-Dependency TypeScript SDK

```ts
import { StructMintClient } from "./src/StructMintClient.js";

const client = new StructMintClient(process.env.APIFY_API_TOKEN!);

const emailAudit = await client.verifyEmails({
  emails: ["cto@stripe.com", "temp@mailinator.com"],
  checkDns: true,
  deduplicateCanonical: true,
});

const ibanCheck = await client.validateFinancialIds({
  identifiers: [
    { value: "DE89 3704 0044 0532 0130 00", type: "IBAN" },
    { value: "021000021", type: "ABA_ROUTING" },
  ],
});

console.log({ emailAudit, ibanCheck });
```

## License

MIT © [StructMint](https://apify.com/structmint)
