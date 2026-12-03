# StructMint B2B Automation Kit (15 Apify Actors · Live Samples · `n8n` + MCP + SDK)

[![Storefront](https://img.shields.io/badge/Apify_Store-15_B2B_Extractors_%26_Utilities-10B981?style=flat-square)](https://apify.com/structmint)
[![Live Samples](https://img.shields.io/badge/Live_Samples-Zero--PII_R2_Explorer-0EA5E9?style=flat-square)](https://structmint-samples.denkiz-aurora-web.workers.dev)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](./LICENSE)
[![External API Cost](https://img.shields.io/badge/Start_Fee_on_B2B-%240.00-10B981?style=flat-square)](https://apify.com/structmint)

> **$0.00 Actor Start Fee on Top 5 B2B Extractors · $0.00 Charge on Empty/Blocked Runs · Zero Personal PII · Pay-Per-Event from `$0.50–$5.00 / 1k records`**

Ready-to-import **`n8n` automation workflows**, **live Zero-PII JSONL sample datasets**, **Claude Desktop & Cursor MCP configurations**, and a **TypeScript SDK** covering all **15 StructMint Actors** on [**apify.com/structmint**](https://apify.com/structmint).

Explore live weekly-refreshed sample datasets before running: [**StructMint Live Sample Explorer (`structmint-samples`)**](https://structmint-samples.denkiz-aurora-web.workers.dev)

---

## Flagship Top 5 High-Ticket B2B Extractors (`$0.00` Start Fee)

| # | Extractor | Best Used For | Transparent PPE Rate | Apify Store & Samples |
|---|---|---|---|---|
| 1 | **Lever Jobs & B2B Hiring Velocity API** | Public Lever boards, remote ratios & disclosed salary ranges | `$4.00 / 1k records` (`$0` start) | [Open Tool](https://apify.com/structmint/lever-jobs-hiring-velocity-extractor) · [Sample JSONL](./samples/lever-jobs-hiring-velocity-extractor.jsonl) |
| 2 | **Ashby Jobs & Compensation Tiers API** | Public Ashby boards, salary tiers & equity signals | `$4.00 / 1k records` (`$0` start) | [Open Tool](https://apify.com/structmint/ashby-jobs-compensation-tiers-extractor) · [Sample JSONL](./samples/ashby-jobs-compensation-tiers-extractor.jsonl) |
| 3 | **Greenhouse Jobs & Department Signals API** | Public Greenhouse boards, department & office tags | `$4.00 / 1k records` (`$0` start) | [Open Tool](https://apify.com/structmint/greenhouse-jobs-department-signals-api) · [Sample JSONL](./samples/greenhouse-jobs-department-signals-api.jsonl) |
| 4 | **Shopify App Store Delta & Developer Tracker** | App ratings, reviews, pricing tiers & Built-for-Shopify badge | `$5.00 / 1k records` (`$0` start) | [Open Tool](https://apify.com/structmint/shopify-app-store-delta-tracker) · [Sample JSONL](./samples/shopify-app-store-delta-tracker.jsonl) |
| 5 | **SEC EDGAR Corporate Filings & Form D Extractor** | Corporate Form D offerings, CIK/SIC/EIN & filing links | `$5.00 / 1k records` (`$0` start) | [Open Tool](https://apify.com/structmint/sec-edgar-corporate-form-d-extractor) · [Sample JSONL](./samples/sec-edgar-corporate-form-d-extractor.jsonl) |

## Complete 10-Tool B2B Data Hygiene Utilities (`$0.50–$0.80 / 1k`)

| # | Utility | Best Used For | Transparent PPE Rate | Apify Store Link |
|---|---|---|---|---|
| 6 | **B2B Email, MX, SPF & DMARC Verifier** | Bounce protection, alias dedup, role/disposable filtering | `$0.75 / 1k emails` | [Open Tool](https://apify.com/structmint/b2b-email-dns-deliverability-verifier) |
| 7 | **B2B Lead Dataset Deduplicator & Normalizer** | Merge messy CSV/CRM lists via Jaro-Winkler + canonical keys | `$0.60 / 1k records` | [Open Tool](https://apify.com/structmint/dataset-lead-dedupe-normalizer) |
| 8 | **Invoice XML, Table & PDF-Text Extractor** | UBL/Peppol e-invoices, Markdown tables & subtotal math checks | `$0.004 / document` | [Open Tool](https://apify.com/structmint/structured-document-invoice-extractor) |
| 9 | **E.164 Phone Formatter & Timezone Validator** | Offline ITU-T E.164 formatting, line types & dialing timezones | `$0.50 / 1k phones` | [Open Tool](https://apify.com/structmint/phone-e164-region-validator) |
| 10 | **RSS, Podcast & App Store Feed Normalizer** | RSS 2.0, Atom, JSON Feed, iTunes & Apple App Reviews to JSON | `$0.80 / 1k items` | [Open Tool](https://apify.com/structmint/rss-podcast-appstore-feed-json) |
| 11 | **Bulk Domain RDAP, DNS & SSL Expiry Auditor** | Domain age, registrar RDAP, TLS expiry alerts & IDN risk flags | `$0.80 / 1k domains` | [Open Tool](https://apify.com/structmint/domain-rdap-dns-ssl-auditor) |
| 12 | **Website Tech Stack & Security Header Grader** | Detect 20+ CMS/SaaS tools & grade OWASP security headers (`A+`–`F`) | `$0.001 / site` | [Open Tool](https://apify.com/structmint/tech-stack-security-header-detector) |
| 13 | **Bulk URL Redirect, 404 & UTM Hygiene Auditor** | Strip `utm_*`/`fbclid`/`gclid`, trace `301/302` chains & `404` links | `$0.50 / 1k URLs` | [Open Tool](https://apify.com/structmint/url-redirect-broken-link-utm-auditor) |
| 14 | **JSON-LD Schema, OpenGraph & AI SEO Auditor** | Validate Schema.org JSON-LD, OpenGraph, canonical & AEO score | `$0.001 / page` | [Open Tool](https://apify.com/structmint/jsonld-opengraph-seo-schema-auditor) |
| 15 | **Global IBAN, SWIFT/BIC, EU VAT & Tax Validator** | Offline ISO 13616 MOD-97 IBAN, BIC, US ABA Routing, EU VAT & LEI | `$0.50 / 1k checks` | [Open Tool](https://apify.com/structmint/iban-vat-bic-tax-id-validator) |

---

## Live Sample Datasets & Seed Board Tokens

- Manifest & SHA-256 checksums: [`samples/manifest.json`](./samples/manifest.json)
- Curated ATS/Shopify/SEC seed list: [`samples/ats-board-tokens-seed.json`](./samples/ats-board-tokens-seed.json)
- Interactive web preview & zero-egress R2 download: [structmint-samples.denkiz-aurora-web.workers.dev](https://structmint-samples.denkiz-aurora-web.workers.dev)

---

## Quickstart 1 — Claude Desktop & Cursor MCP (All 15 Tools)

Connect AI Agents directly to all **15 StructMint Actors** via [`mcp/claude_desktop_config.json`](./mcp/claude_desktop_config.json) or [`mcp/cursor_mcp.json`](./mcp/cursor_mcp.json) (`YOUR_APIFY_TOKEN` replaced with your token).

---

## Quickstart 2 — 6 Ready-to-Import `n8n` Workflows

Import any `.json` file inside [`workflows/n8n/`](./workflows/n8n/) directly into **n8n -> Import from File**:

1. [`01-b2b-lead-dedupe-email-phone-hygiene.json`](./workflows/n8n/01-b2b-lead-dedupe-email-phone-hygiene.json) — **Lead Dedupe -> Email DNS Verifier -> E.164 Phone Router**.
2. [`02-domain-rdap-ssl-and-tech-stack-enrichment.json`](./workflows/n8n/02-domain-rdap-ssl-and-tech-stack-enrichment.json) — **RDAP/SSL Expiry** & **CMS/Payment Tech Stack**.
3. [`03-invoice-extraction-and-iban-vat-reconciliation.json`](./workflows/n8n/03-invoice-extraction-and-iban-vat-reconciliation.json) — **UBL/Text Invoices** & **IBAN/EU VAT** verification.
4. [`04-url-redirect-404-and-jsonld-seo-audit.json`](./workflows/n8n/04-url-redirect-404-and-jsonld-seo-audit.json) — **404s/Redirect Chains** & **JSON-LD/AI SEO readiness**.
5. [`05-rss-podcast-and-appstore-review-monitor.json`](./workflows/n8n/05-rss-podcast-and-appstore-review-monitor.json) — **RSS/Podcast/App Store Reviews** feed alerts.
6. [`06-sec-form-d-to-ats-hiring-radar.json`](./workflows/n8n/06-sec-form-d-to-ats-hiring-radar.json) — **SEC Form D Offerings** -> **Ashby Salary Tiers** & **Greenhouse Department Hiring Signals**.

## License

MIT © [StructMint](https://apify.com/structmint)
