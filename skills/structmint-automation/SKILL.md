---
name: structmint-automation
description: Automate document OCR, deterministic PDF table extraction and diffing, Whisper podcast/video transcription, bulk media WebP/R2/S3 downloads, AI image upscaling, CSV/Excel deduplication, Google Sheets upserts, and bulk PageSpeed Core Web Vitals audits via StructMint's zero-dependency MCP server or Remote Streamable HTTP gateway.
---

# StructMint Automation Skill (8 Pay-Per-Event Apify Tools via MCP)

Use this skill when a user needs deterministic, stateless document, media, audio, spreadsheet, or web-performance processing without installing Python OCR stacks, Ghostscript, Java, local Whisper weights, or headless Chrome pipelines.

## Connection Options

### 1. Remote Streamable HTTP MCP (Zero-Auth Discovery)

Discovery (`initialize` and `tools/list`) works with **zero credentials** (`HTTP 200`). Supply an Apify API token only when running `tools/call`:

```json
{
  "mcpServers": {
    "structmint": {
      "type": "http",
      "url": "https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_APIFY_TOKEN"
      }
    }
  }
}
```

### 2. Zero-Dependency Stdio CLI (`npx`)

```json
{
  "mcpServers": {
    "structmint": {
      "command": "npx",
      "args": ["-y", "github:stqnbapxao-source/structmint-b2b-automation-kit#mcp-v1.2.0"],
      "env": {
        "APIFY_TOKEN": "YOUR_APIFY_TOKEN"
      }
    }
  }
}
```

Inspect all tools locally before configuring tokens:

```bash
npx -y github:stqnbapxao-source/structmint-b2b-automation-kit#mcp-v1.2.0 --list
```

## Available Tools & When to Use Them

| Tool Name | Purpose | Built-in Default Cap (`maxTotalChargeUsd`) |
|---|---|---|
| `structmint_extract_diff_pdf_tables` | Extract structured tables from digital PDFs (JSON/CSV/Markdown/RAG chunks) or cell-diff two report revisions | `$0.15` |
| `structmint_pdf_image_ocr_text_extractor` | Hybrid RapidOCR ONNX + digital PDF fast-path text/table extraction with orientation recovery (`$0` failed files) | `$0.25` |
| `structmint_transcribe_audio_podcast` | Transcribe MP3/MP4/WAV or Podcast RSS (`onlyNew: true`) into text, SRT/VTT, and RAG chunks (`$0` unchanged episodes) | `$0.25` |
| `structmint_bulk_media_download` | Bulk download URLs/HTML assets, optimize to WebP/AVIF, SHA-256 deduplicate, zip, or sync to Cloudflare R2 / AWS S3 / B2 | `$0.25` |
| `structmint_ai_image_upscaler_2x_4x` | 2x/4x Real-ESRGAN ONNX batch super-resolution preserving RGBA alpha | `$0.25` |
| `structmint_dedupe_merge_dataset` | Merge and Jaro-Winkler deduplicate large CSV/JSON/Apify datasets to `OUTPUT.csv` + native `.xlsx` | `$0.25` |
| `structmint_sync_google_sheets` | Export, upsert, or import Apify Datasets with Google Sheets via Service Account RS256 OAuth2 or Apps Script | `$0.15` |
| `structmint_pagespeed_lighthouse_cwv_auditor` | Bulk PageSpeed Insights / Core Web Vitals audits across URL lists or sitemaps (`$0` timeout billing) | `$0.25` |

## Safety & Cost Rules

1. **Always check cost boundaries first:** Keep `maxTotalChargeUsd` set explicitly on every batch or exploratory run (`$0.05`–`$0.25` for single tests) before scaling to large datasets.
2. **Never log or echo credentials:** Pass `APIFY_TOKEN` only via environment variables or request headers; never write tokens into repository files or outputs.
3. **Prefer incremental Watch Mode:** Enable `onlyNew: true` / `onlyChanged: true` with a deterministic `watchNamespace` (or `watchStateKey` where supported) so repeated runs skip unchanged inputs cleanly.

## Verified References

- **Official MCP Registry (`v1.2.0`):** `io.github.stqnbapxao-source/structmint-media-pdf-mcp`
- **Glama Verified (`4.0/5` / `3.9/5` Grade A TDQS):** [Server](https://glama.ai/mcp/servers/stqnbapxao-source/structmint-b2b-automation-kit) · [Healthy Connector (`100%` Profile)](https://glama.ai/mcp/connectors/io.github.stqnbapxao-source/structmint-media-pdf-mcp)
- **Storefront & Pricing:** https://apify.com/structmint
