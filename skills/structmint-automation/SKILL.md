---
name: structmint-automation
description: >-
  Use when a user asks to automate cloud OCR, PDF table diffs, Whisper transcription,
  bulk WebP/R2/S3 media downloads, 2x/4x AI image upscaling, CSV/Excel SKU dedupe,
  webfont fallback CDP checks, sitemap/TLS/OWASP security audits, or Lighthouse CWV.
  Do NOT use when local MIT CLIs (pdf-table-diff, csv-sku-guard, font-fallback-audit,
  podcast-rag-chunker) or structmint_catalog_preview can solve the task locally at $0.
license: MIT
compatibility: >-
  Requires StructMint MCP (Streamable HTTP https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp
  or stdio @structmint/mcp-server) and APIFY_TOKEN for paid runs; discovery and
  structmint_catalog_preview work with zero credentials.
metadata:
  author: StructMint
  version: "1.4.0"
---

# StructMint Automation Hub (`v1.4.0`, 16 MCP Tools)

## Local-First Boundary (`$0` Before Cloud)

1. Run local MIT CLIs first when files exist in the workspace: `uvx pdf-table-diff`, `uvx csv-sku-guard`, `uvx font-fallback-audit`, or `uvx podcast-rag-chunker`.
2. For pasted CSVs (`<= 20,000` chars), call `structmint_catalog_preview` (`$0.00`, `readOnlyHint: true`, zero auth) to inspect delimiters and leading-zero SKUs before launching any paid run.
3. Escalate to StructMint cloud Actors only when crossing local boundaries (headless Chromium CDP, clean external-IP crawls, RapidOCR/Real-ESRGAN/Whisper ONNX, or Watch baselines).

## Cost Gate (Mandatory Before Any Paid Run)

Every Apify account includes `$5/mo` free credit, and billed Actor tools declare `readOnlyHint: false`. Before invoking any billed `tools/call` (or enabling `uploadToS3` / Sheets writes), **ask the user to confirm**:
1. Exact target tool and public URLs / datasets / spreadsheets.
2. Explicit `maxTotalChargeUsd` hard cap (`0.01` for trials; `demoMode: true` for `$0` Blue Ocean previews).
3. Any external storage or spreadsheet write destination.

## Connection & Run Recovery

- **Remote Streamable HTTP (default / vibecoder):** `https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp` (or `?profile=vibecoder` for lean `~12 KB` context).
- **Stdio (`v1.4.0`):** `npx -y @structmint/mcp-server` (or Docker `ghcr.io/stqnbapxao-source/structmint-mcp-server:1.4.0`).
- **Apify OAuth:** `https://mcp.apify.com?tools=fetch-actor-details,call-actor` (see [docs/mcp-setup.md](../../docs/mcp-setup.md)).
- **Recovering pending runs:** Never relaunch a timed-out or `PENDING` run. Call `structmint_read_run` (`readOnlyHint: true`) with the original `runId` on either the hosted Worker or stdio CLI (or `get-actor-run` on Apify OAuth).

## Available Tools Summary

| Tool | Actor Slug | Default Cap |
|---|---|---|
| `structmint_catalog_preview` | Edge/local CSV preview (`$0`, no auth) | `$0.00` |
| `structmint_read_run` | Read-only run & `OUTPUT` recovery | `$0.00` |
| `structmint_localized_font_fallback_map` | `structmint/localized-font-fallback-map` | `$2.50` (`$0` demo) |
| `structmint_sitemap_diff_security_audit` | `structmint/sitemap-diff-crawl-security-audit` | `$0.15` |
| `structmint_pagespeed_lighthouse_cwv_auditor` | `structmint/pagespeed-lighthouse-cwv-auditor` | `$0.25` |
| `structmint_pdf_image_ocr_text_extractor` | `structmint/pdf-image-ocr-text-extractor` | `$0.25` |
| `structmint_extract_diff_pdf_tables` | `structmint/pdf-structured-tables-watch` | `$0.15` |
| `structmint_transcribe_audio_podcast` | `structmint/audio-podcast-transcriber` | `$0.25` |
| `structmint_bulk_media_download` | `structmint/bulk-file-media-downloader` | `$0.25` |
| `structmint_ai_image_upscaler_2x_4x` | `structmint/ai-image-upscaler-2x-4x-batch` | `$0.25` |
| `structmint_dedupe_merge_dataset` | `structmint/dataset-lead-dedupe-normalizer` | `$0.25` |
| `structmint_sync_google_sheets` | `structmint/google-sheets-dataset-sync` | `$0.15` |

## Capped `$0.01` Trial Example (`call-actor` OAuth)

After explicit user confirmation of the target URL and `$0.01` cap:

```json
{
  "actor": "structmint/bulk-file-media-downloader",
  "input": {
    "urlsText": "https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/assets/icons/pdf-structured-tables-watch.png",
    "extractFromWebpages": false,
    "optimizeImages": true,
    "imageFormat": "webp",
    "maxWidth": 480,
    "storeInKvs": true,
    "createZipArchive": true,
    "maxFiles": 1
  },
  "waitSecs": 0,
  "callOptions": {
    "memory": 1024,
    "maxTotalChargeUsd": 0.01
  }
}
```
