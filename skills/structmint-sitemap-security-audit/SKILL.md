---
name: structmint-sitemap-security-audit
description: >-
  Use when auditing a deployed production domain or XML sitemap from an external clean IP
  for HTTP redirects, broken sitemap entries, TLS protocol/certificate expiry, 6 OWASP
  security headers, canonical/robots meta, and JSON-LD schema types. Do NOT use on
  localhost or pre-deploy source repos (use offline static linting first at $0).
license: MIT
compatibility: >-
  Requires StructMint MCP (Streamable HTTP https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp?profile=vibecoder
  or @structmint/mcp-server) and APIFY_TOKEN for cloud execution.
metadata:
  author: StructMint
  version: "1.4.0"
---

# StructMint Sitemap Diff, TLS & OWASP Security Audit (`v1.4.0`)

## Why Cloud Clean-IP Execution Matters

Local terminal `curl` runs from developer machines/VPNs and lacks persistent 90-day sitemap inventory diffing (`ADDED`, `REMOVED`, `LASTMOD_CHANGED`) across recurring deployments. `structmint_sitemap_diff_security_audit` (`structmint/sitemap-diff-crawl-security-audit`) inspects live public routes cleanly from Apify Cloud (`$0.0045`/URL).

## Cost Gate (`readOnlyHint: false`)

Before calling `structmint_sitemap_diff_security_audit`, confirm with the user:
1. Target public domains or `sitemap.xml` URLs (`targets`).
2. Audit `mode` (`full_audit` vs `sitemap_only`), `maxUrlsToAudit` (`10` default; `25` Free max), and `maxTotalChargeUsd` (`0.01` trial covers 2 URLs; `0.15` default covers ~30 URLs).

## Example Call & Recovery

```json
{
  "targets": ["https://example.com/sitemap.xml"],
  "mode": "full_audit",
  "maxUrlsToAudit": 10,
  "checkTls": true,
  "extractSeo": true,
  "maxTotalChargeUsd": 0.05
}
```

If `outputState` returns `PENDING`, call `structmint_read_run` with the original `runId` instead of relaunching.
