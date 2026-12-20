---
name: structmint-cwv-lighthouse
description: >-
  Use when auditing bulk deployed URLs or XML sitemaps for Google Lighthouse 12 scores
  and Core Web Vitals (LCP, CLS, TBT, INP, Performance, Accessibility, Best Practices,
  SEO) across Mobile and Desktop with optional CrUX field data and regression Watch Mode.
  Do NOT use for local localhost single-page dev checks in Chrome DevTools.
license: MIT
compatibility: >-
  Requires StructMint MCP (Streamable HTTP https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp?profile=vibecoder
  or @structmint/mcp-server) and APIFY_TOKEN for cloud Lighthouse runs.
metadata:
  author: StructMint
  version: "1.4.0"
---

# StructMint Core Web Vitals & Lighthouse 12 Bulk Auditor (`v1.4.0`)

## Why Offload Bulk Lighthouse Audits

Running headless Lighthouse across 10–200 production URLs on both mobile and desktop saturates developer laptops and triggers PSI API rate limits. `structmint_pagespeed_lighthouse_cwv_auditor` runs local Lighthouse 12 in cloud containers (`$0.0035`/completed URL-strategy, `$0` failed/SSRF-blocked URLs) and outputs `OUTPUT.csv` plus optional regression deltas.

## Cost Gate (`readOnlyHint: false`)

Before calling `structmint_pagespeed_lighthouse_cwv_auditor`, confirm with the user:
1. Target `urlsText`, `urls`, or `sitemapUrl`, plus `strategy` (`mobile`, `desktop`, or `both`) and `maxUrls`.
2. Explicit `maxTotalChargeUsd` cap (`0.01` trial audits 2 URLs; `0.25` default).

## Example Call & Recovery

```json
{
  "urlsText": "https://example.com/",
  "strategy": "both",
  "engine": "lighthouse_local",
  "exportCsv": true,
  "maxTotalChargeUsd": 0.01
}
```

If `outputState` returns `PENDING`, call `structmint_read_run` (`readOnlyHint: true`) with the original `runId`.
