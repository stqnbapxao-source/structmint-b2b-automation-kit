---
name: structmint-automation
version: 1.2.7
description: "Automate document OCR, deterministic PDF table extraction and diffing, Whisper podcast/video transcription, bulk media WebP/R2/S3 downloads, AI image upscaling, CSV/Excel deduplication, Google Sheets upserts, and bulk PageSpeed Core Web Vitals audits via StructMint's zero-dependency MCP server or Remote Streamable HTTP gateway."
---

# StructMint Automation Skill (8 Pay-Per-Event Apify Tools via MCP)

Use this skill when a user needs deterministic, stateless document, media, audio, spreadsheet, or web-performance processing without installing Python OCR stacks, Ghostscript, Java, local Whisper weights, or headless Chrome pipelines.

## Mandatory Consent & Cost Gate (Required Before Any Paid Action)

Starting a Pay-Per-Event Actor bills the Apify account used for the connection (every Apify account includes **`$5/mo` free starter credit**). Before invoking any billed `tools/call` run, and before enabling external destination writes (`uploadToS3: true` to Cloudflare R2 / AWS S3 / Backblaze B2, or `writeMode` writes to Google Sheets), **MUST ask the user for explicit confirmation** covering:
1. Target tool name and input URLs/datasets/spreadsheets.
2. Estimated maximum billable cost and the `maxTotalChargeUsd` hard spend cap (default `$0.15`–`$0.25` for single tests).
3. Any external cloud bucket or spreadsheet write target.

Catalog checks and local tool listing are free. The hosted connection may require sign-in even for catalog checks.

## Preview Catalog matches locally

Use the pinned stdio setup below without the `env` section to call `structmint_catalog_preview` without an Apify account. The [three-row example](https://github.com/stqnbapxao-source/structmint-b2b-automation-kit#preview-catalog-matches-in-local-mcp) checks supplier and SKU together, reports two groups, and preserves `00105` as text. The preview runs locally and sends no CSV data to Apify. When you need an Excel file, you can [open the two-row Apify sample](https://apify.com/structmint/dataset-lead-dedupe-normalizer/examples/deduplicate-ecommerce-product-catalog-csv-xlsx) after confirming its **$0.01** Actor event cap.

For a standalone comma-separated catalog with explicit `dedupeKeys` in generic or auto mode, the pinned stdio launcher checks text keys and URL keys with `normalizeUrls: false`. If it returns row numbers for distinct keys that would merge, correct the source or choose different keys before starting a run. Set `caseSensitive: true` to preserve the case-sensitive grouping from the local preview.

## Connection Options

### Apify OAuth

Add the following remote HTTP MCP URL to a client that supports OAuth and sign in to Apify when prompted.

```text
https://mcp.apify.com?tools=fetch-actor-details,call-actor
```

Choose a StructMint Actor from the table below. [Start with the Apify samples](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#apify-samples) to check inputs, outputs, and pricing.

Use `fetch-actor-details` to inspect pricing and input fields. For a run, use `call-actor` with the selected Actor ID in `actor`, the Actor fields in `input`, and the confirmed USD limit in `callOptions.maxTotalChargeUsd`. Keep the same run ID for status and output retrieval. [Apify MCP connection and tool reference](https://docs.apify.com/mcp).

#### Try one image and retrieve the ZIP

You can [preview the WebP sample](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#bulk-webp-mcp-sample) before signing in. After the user approves the sample URL and the **$0.01 Actor charge cap**, submit these arguments once to `call-actor`.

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

Save the returned run ID. Use `get-actor-run` with that ID in `runId`. When the run is `SUCCEEDED`, copy `storages.keyValueStores.default.id` from the run response. Use that ID to call `get-key-value-store-record` with `{"keyValueStoreId":"YOUR_STORE_ID","recordKey":"OUTPUT"}` and open `zipArchiveUrl` from the returned JSON. You can also download `ARCHIVE.zip` from **Storage → Key-value store** in the [same Apify run](https://console.apify.com/actors/runs). Keep signed download URLs private. If the launch response times out before returning an ID, check the Actor's recent runs by time and input before submitting the same request.

#### Compare two editions of a public PDF

Use the [PDF edition form](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#pdf-edition-compare) to prepare the earlier and later URLs. Select the row key columns if codes repeat across sections. Enable literal cell values only for public, non-sensitive reports.

After the user confirms both URLs and the **$0.02 cap**, use **Copy MCP arguments** to send the prepared comparison once with `call-actor`. It uses 512 MB and a fresh Watch namespace. Save the run ID and check that run with `get-actor-run`. After success, pass its default Dataset ID as `datasetId` to `get-dataset-items` with `limit: 2` and `fields: "sourceUrl,reportDiff"`. Check the later edition for `hasPreviousBaseline: true` and `diffGated: false`. Review any note that says the comparison was skipped. Use the [CSV tool](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#pdf-cell-export) for a full Dataset JSON export.

### StructMint gateway or pinned stdio

The StructMint tools below use their own input fields and take `maxTotalChargeUsd` at the top level of the tool arguments. Use the gateway or pinned stdio with an Apify token when you need the existing StructMint tool names.


Discovery (`initialize` and `tools/list`) works with **zero credentials** (`HTTP 200`). Supply `APIFY_TOKEN` via Bearer header only when running `tools/call`:

```json
{
  "mcpServers": {
    "structmint": {
      "type": "http",
      "url": "https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp",
      "headers": {
        "Authorization": "Bearer <APIFY_TOKEN>"
      }
    }
  }
}
```

#### Pinned stdio CLI (`npx`)

Use this pinned GitHub archive to install the local stdio CLI with Catalog preview and run recovery. Configure `APIFY_TOKEN` for paid launches and reading your existing runs.

```json
{
  "mcpServers": {
    "structmint": {
      "command": "npx",
      "args": ["-y", "--ignore-scripts", "https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/archive/0bbf65b243ddea103d3db839006d92127f0c0235.tar.gz"],
      "env": {
        "APIFY_TOKEN": "<APIFY_TOKEN>"
      }
    }
  }
}
```

Inspect all tools locally before configuring tokens:

```bash
npx -y --ignore-scripts https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/archive/0bbf65b243ddea103d3db839006d92127f0c0235.tar.gz --list
```

## Retrieve an existing run

Use the receipt's original run ID to retrieve its result. With Apify OAuth, call `get-actor-run` with `runId` and read its storage with the Apify MCP tools. With the pinned stdio CLI, call `structmint_read_run` with `actor` (the exact Store slug) and `runId`. It reads the existing run, including storage links and up to 10 dataset rows after success. With the hosted StructMint gateway, open the receipt's `runUrl` in Apify Console. If the launch response omitted the run ID, check the Actor's recent runs before launching again.

## Available Tools & When to Use Them

| Apify Actor | StructMint tool | Purpose | StructMint default cap |
|---|---|---|---|
| `structmint/pdf-structured-tables-watch` | `structmint_extract_diff_pdf_tables` | Extract structured tables from digital PDFs (JSON/CSV/Markdown/RAG chunks) or cell-diff two report revisions | `$0.15` |
| `structmint/pdf-image-ocr-text-extractor` | `structmint_pdf_image_ocr_text_extractor` | Hybrid RapidOCR ONNX + digital PDF fast-path text/table extraction with orientation recovery (`$0` failed files) | `$0.25` |
| `structmint/audio-podcast-transcriber` | `structmint_transcribe_audio_podcast` | Transcribe MP3/MP4/WAV or Podcast RSS (`onlyNew: true`) into text, SRT/VTT, and RAG chunks (`$0` unchanged episodes) | `$0.25` |
| `structmint/bulk-file-media-downloader` | `structmint_bulk_media_download` | Bulk download URLs/HTML assets, optimize to WebP/AVIF, SHA-256 deduplicate, zip, or sync to Cloudflare R2 / AWS S3 / B2 | `$0.25` |
| `structmint/ai-image-upscaler-2x-4x-batch` | `structmint_ai_image_upscaler_2x_4x` | 2x/4x Real-ESRGAN ONNX batch super-resolution preserving RGBA alpha | `$0.25` |
| `structmint/dataset-lead-dedupe-normalizer` | `structmint_dedupe_merge_dataset` | Merge and Jaro-Winkler deduplicate large CSV/JSON/Apify datasets to `OUTPUT.csv` + native `.xlsx` | `$0.25` |
| `structmint/google-sheets-dataset-sync` | `structmint_sync_google_sheets` | Export, upsert, or import Apify Datasets with Google Sheets via Service Account RS256 OAuth2 or Apps Script | `$0.15` |
| `structmint/pagespeed-lighthouse-cwv-auditor` | `structmint_pagespeed_lighthouse_cwv_auditor` | Bulk PageSpeed Insights / Core Web Vitals audits across URL lists or sitemaps. Check the same run for start and completed audit events after a timeout | `$0.25` |

## Safety & Cost Rules

1. **Always check cost boundaries first:** Set `maxTotalChargeUsd` in the run options for your connection on every batch or exploratory run (`$0.05`–`$0.25` for single tests) before scaling to large datasets.
2. **Never log or echo credentials:** Pass `APIFY_TOKEN` only via environment variables or request headers; never write tokens into repository files or outputs.
3. **Prefer incremental Watch Mode:** Enable `onlyNew: true` / `onlyChanged: true` with a deterministic `watchNamespace` (or `watchStateKey` where supported) so repeated runs skip unchanged inputs cleanly.

## Verified References

- **Official MCP Registry (`v1.2.0`):** `io.github.stqnbapxao-source/structmint-media-pdf-mcp`
- **Glama Verified (`4.0/5` / `3.9/5` Grade A TDQS):** [Server](https://glama.ai/mcp/servers/stqnbapxao-source/structmint-b2b-automation-kit) · [Healthy Connector (`100%` Profile)](https://glama.ai/mcp/connectors/io.github.stqnbapxao-source/structmint-media-pdf-mcp)
- **Storefront & Pricing:** https://apify.com/structmint
