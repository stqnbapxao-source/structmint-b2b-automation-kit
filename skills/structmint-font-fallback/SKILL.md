---
name: structmint-font-fallback
description: >-
  Use when verifying live rendered webfont fallback, missing Vietnamese/Polish/CJK
  diacritics, or @font-face unicode-range splits across deployed URLs using headless
  Chromium CDP (`CSS.getPlatformFontsForNode`) and `fontTools`/`uharfbuzz`. Do NOT use
  for static local CSS/font file checks where `uvx font-fallback-audit` runs offline at $0.
license: MIT
compatibility: >-
  Requires StructMint MCP (Streamable HTTP https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp?profile=vibecoder
  or @structmint/mcp-server) and APIFY_TOKEN for live targets; demoMode=true runs at $0.
metadata:
  author: StructMint
  version: "1.4.0"
---

# StructMint Multilingual Webfont Fallback Audit (`v1.4.0`)

## Local-First Boundary (`$0` Before Cloud)

1. Run `uvx font-fallback-audit` locally first (`$0`) on CSS/HTML/`public/fonts/` files to catch static `unicode-range` and missing glyph coverage offline.
2. Escalate to `structmint_localized_font_fallback_map` when deployed pages load third-party CDN fonts, dynamic hydration routes, or CSS rules that only fail in live Chromium CDP (`CSS.getPlatformFontsForNode`).

## Cost Gate

- **Zero-cost preflight:** Set `demoMode: true` (`$0.00`) to inspect the full CDP fallback report and repair snippet schema first.
- **Live URLs (`$0.75`/page-locale, `readOnlyHint: false`):** Before launching with `demoMode: false`, confirm exact `targets`, `maxPages` (`1–20`), and `maxTotalChargeUsd` (`2.50` default) with the user.

## Suggested Workflow

```json
{
  "demoMode": false,
  "targets": ["https://example.com/vi", "https://example.com/pl"],
  "verifyRepair": true,
  "maxPages": 4,
  "maxTotalChargeUsd": 3.0
}
```

When `verifyRepair: true`, the Actor injects its generated `@font-face` CSS fix into Chromium to confirm fallback count drops to `0` before emitting `OUTPUT`. See [docs/font-fallback-guide.md](../../docs/font-fallback-guide.md).
