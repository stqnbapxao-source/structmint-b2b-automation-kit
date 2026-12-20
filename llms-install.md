# StructMint Automation MCP (`v1.4.0`) — Installation Guide for AI Agents

Install and configure the **StructMint Automation MCP Server** (`io.github.stqnbapxao-source/structmint-media-pdf-mcp`), exposing **16 tools** (`14` live Pay-Per-Event Apify Actors + `$0` local/edge `structmint_catalog_preview` + read-only `structmint_read_run`) and **4 guided prompts** with `maxTotalChargeUsd` spend protection (Apify Free accounts include `$5/month` free credit at `https://console.apify.com/settings/integrations`).

## Option 1 — Hosted Streamable HTTP (Zero Install · Zero-Auth Discovery)

Use `?profile=vibecoder` (`~12.4 KB` / `8` core tools) to minimize context usage, or the default `/mcp` endpoint for all `16` tools.

- **Claude Code / Cursor / Cline (`.mcp.json`):**
```json
{
  "mcpServers": {
    "structmint": {
      "type": "http",
      "url": "https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp?profile=vibecoder",
      "headers": {
        "Authorization": "Bearer ${APIFY_TOKEN}"
      }
    }
  }
}
```

- **OpenAI Codex CLI (`~/.codex/config.toml`):**
```toml
[mcp_servers.structmint]
url = "https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp?profile=vibecoder"
bearer_token_env_var = "APIFY_TOKEN"
tool_timeout_sec = 180
```

- **Google Antigravity (`~/.gemini/config/mcp_config.json`):**
```json
{
  "mcpServers": {
    "mcp": {
      "url": "https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp?profile=vibecoder",
      "headers": {
        "Authorization": "Bearer YOUR_APIFY_TOKEN"
      }
    }
  }
}
```

## Option 2 — Docker (`ghcr.io/stqnbapxao-source/structmint-mcp-server:1.4.0`)

Multi-arch OCI image (`linux/amd64`, `linux/arm64`):

```json
{
  "mcpServers": {
    "structmint-media-pdf-mcp": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "-e", "APIFY_TOKEN", "ghcr.io/stqnbapxao-source/structmint-mcp-server:1.4.0"],
      "env": { "APIFY_TOKEN": "YOUR_APIFY_TOKEN" },
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

## Option 3 — Local Stdio via `@structmint/mcp-server` or Source Build

```json
{
  "mcpServers": {
    "structmint-media-pdf-mcp": {
      "command": "npx",
      "args": ["-y", "@structmint/mcp-server"],
      "env": { "APIFY_TOKEN": "YOUR_APIFY_TOKEN" }
    }
  }
}
```

Or build from source (`Node.js 20+`):

```bash
git clone https://github.com/stqnbapxao-source/structmint-b2b-automation-kit.git
cd structmint-b2b-automation-kit/packages/mcp-server
npm ci && npm run build
```

## Verify Discovery Without Credentials

1. `initialize`, `tools/list`, `prompts/list`, and `structmint_catalog_preview` work with zero `APIFY_TOKEN`.
2. `readOnlyHint: true` applies ONLY to `structmint_catalog_preview` and `structmint_read_run`.
3. Never relaunch a `PENDING` run—call `structmint_read_run` with the returned `runId`.

## All 16 Exposed Tools (`v1.4.0`)

1. `structmint_catalog_preview` — `$0` local/edge CSV delimiter & duplicate-key preview (zero auth).
2. `structmint_read_run` — Read-only Apify run status, compact `OUTPUT`, and Dataset preview.
3. `structmint_localized_font_fallback_map` — Chromium CDP (`CSS.getPlatformFontsForNode`) webfont fallback audit (`$0` `demoMode`).
4. `structmint_sitemap_diff_security_audit` — XML sitemap diffs, redirects, TLS expiry, 6 OWASP headers & SEO (`$0.0045/URL`).
5. `structmint_pagespeed_lighthouse_cwv_auditor` — Bulk Google Lighthouse 12 & CWV with CrUX and Watch regressions (`$0.0035/audit`).
6. `structmint_pdf_image_ocr_text_extractor` — Hybrid RapidOCR ONNX + digital PDF text-layer OCR (`$0.0025/OCR page`).
7. `structmint_extract_diff_pdf_tables` — Deterministic PDF tables (JSON/CSV/MD) & edition cell diffs (`$0.006/PDF`).
8. `structmint_transcribe_audio_podcast` — Local Whisper INT8 / BYOK audio & Podcast RSS Watch transcription (`$0.0055/min`).
9. `structmint_bulk_media_download` — Bulk WebP/AVIF conversion, SHA-256 ZIP & Cloudflare R2/AWS S3/B2 sync (`$0.0018/file`).
10. `structmint_ai_image_upscaler_2x_4x` — Real-ESRGAN ONNX 2x/4x upscaling preserving RGBA alpha (`$0.008/image`).
11. `structmint_dedupe_merge_dataset` — Deduplicate CSV/JSON/Datasets keeping leading-zero SKUs as text + `.xlsx` (`$0.30/1k rows`).
12. `structmint_sync_google_sheets` — Import/export/upsert Datasets with Google Sheets (`$0.005/sync`).
13. `structmint_apparel_size_chart_parity` — US/EU/UK/JP apparel size-chart parity (`$0` `demoMode`).
14. `structmint_contract_defined_terms_audit` — Contract defined-terms & schedule cross-reference audit (`$0` `demoMode`).
15. `structmint_drawing_reference_closure` — Architectural drawing sheet-reference closure (`$0` `demoMode`).
16. `structmint_expo_floor_team_allocator` — ExpoFP/SVG/PDF booth clustering & rep route balancing (`$0` `demoMode`).
