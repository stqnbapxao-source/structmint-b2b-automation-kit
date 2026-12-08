# StructMint Automation & Media MCP — Installation Guide for AI Agents (Cline / Claude / Cursor)

Use this guide to install and configure the **StructMint Automation & Media MCP Server** (`io.github.stqnbapxao-source/structmint-media-pdf-mcp`), exposing **8 pay-per-event automation tools** on Apify with built-in `maxTotalChargeUsd` spend protection (Apify Free accounts include `$5/month` free usage credit — create an API token at `https://console.apify.com/settings/integrations`).

Choose one configuration and add the server entry under `mcpServers`. In Cline, open **MCP Servers → Configure → Configure MCP Servers**. For a CLI install, use the Cline MCP settings file. Replace the token placeholder in your private client configuration. An empty `autoApprove` list keeps each tool call subject to your review. [Cline MCP configuration](https://github.com/cline/cline/blob/main/docs/mcp/mcp-overview.mdx)

## Option 1 — Docker

Use the published OCI image `ghcr.io/stqnbapxao-source/structmint-mcp-server:1.1.5`. Docker selects the Linux AMD64 or ARM64 image for your machine.

```json
{
  "mcpServers": {
    "structmint-media-pdf-mcp": {
      "command": "docker",
      "args": [
        "run",
        "-i",
        "--rm",
        "-e",
        "APIFY_TOKEN",
        "ghcr.io/stqnbapxao-source/structmint-mcp-server:1.1.5"
      ],
      "env": {
        "APIFY_TOKEN": "YOUR_APIFY_TOKEN"
      },
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

## Option 2 — Remote Streamable HTTP via Apify MCP

Connect to Apify using your own API token in the Authorization header. Cline requires `"type": "streamableHttp"` for this endpoint.

```json
{
  "mcpServers": {
    "structmint-media-pdf-mcp": {
      "type": "streamableHttp",
      "url": "https://mcp.apify.com/?tools=structmint/google-sheets-dataset-sync,structmint/pdf-image-ocr-text-extractor,structmint/ai-image-upscaler-2x-4x-batch,structmint/pagespeed-lighthouse-cwv-auditor,structmint/audio-podcast-transcriber,structmint/bulk-file-media-downloader,structmint/pdf-structured-tables-watch,structmint/dataset-lead-dedupe-normalizer",
      "headers": {
        "Authorization": "Bearer YOUR_APIFY_TOKEN"
      },
      "autoApprove": []
    }
  }
}
```

## Option 3 — Local Node.js 20+ source build

```bash
git clone https://github.com/stqnbapxao-source/structmint-b2b-automation-kit.git
cd structmint-b2b-automation-kit/packages/mcp-server
npm ci && npm run build
```

Set the absolute path to the built entry point in your client configuration.

```json
{
  "mcpServers": {
    "structmint-media-pdf-mcp": {
      "command": "node",
      "args": [
        "/ABSOLUTE/PATH/TO/structmint-b2b-automation-kit/packages/mcp-server/dist/index.js"
      ],
      "env": {
        "APIFY_TOKEN": "YOUR_APIFY_TOKEN"
      },
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

## Verify the connection

Check that the eight StructMint tools appear before running a sample. The Apify-hosted connection also lists tools to check or abort a run and read stored results. Docker and source builds allow discovery before you add an Apify token. A tool call can start a billable Actor run. Keep the run ID from the StructMint server and open the existing run if its output is still pending. [Try a sample input](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#apify-samples)

## Tools

1. `structmint_sync_google_sheets` — Import/export/upsert datasets and JSON with Google Sheets (RS256 Service Account or Apps Script, nested flattening, HTTP 429 retry).
2. `structmint_pdf_image_ocr_text_extractor` — Hybrid local RapidOCR (ONNX) + digital PDF text-layer OCR (`auto` mode skips OCR on digital pages, auto `90/180/270` deg orientation fix).
3. `structmint_ai_image_upscaler_2x_4x` — Real-ESRGAN ONNX 2x/4x batch upscaling with RGBA transparency preservation and WebP/PNG/JPEG/ZIP output.
4. `structmint_pagespeed_lighthouse_cwv_auditor` — Bulk Google Lighthouse & Core Web Vitals (Mobile/Desktop, XML sitemaps, CrUX field data, regression Watch Mode, `OUTPUT.csv`).
5. `structmint_transcribe_audio_podcast` — Local Whisper INT8 + Silero VAD or BYOK transcription for MP3/MP4/WAV and Podcast RSS Watch Mode (`onlyNew: true`).
6. `structmint_bulk_media_download` — Parallel bulk asset download from URLs, HTML pages, or Apify Datasets with sharp WebP/AVIF, SHA-256 skip, ZIP, and Cloudflare R2 / AWS S3 upload.
7. `structmint_extract_diff_pdf_tables` — Structured PDF tables (JSON/CSV/Markdown), RAG chunks, composite-key edition diffs, and rotated table recovery.
8. `structmint_dedupe_merge_dataset` — Deduplicate and merge datasets/CSV/JSON with fuzzy domain/entity matching and export `OUTPUT.csv` + native `.xlsx`.
