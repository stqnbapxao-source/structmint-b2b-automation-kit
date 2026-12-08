# `@structmint/mcp-server` (Stdio MCP Server for StructMint on Apify)

MIT open-source Model Context Protocol (`stdio`) server exposing **all 8 flagship StructMint Apify Actors** to **Claude Desktop**, **Cursor**, **VS Code**, and the **Glama MCP Inspector** with built-in `?maxTotalChargeUsd` spend protection.

## Exposed Tools (8 Flagship StructMint Actors)

| MCP Tool | Apify Actor | Default Spend Guard |
|---|---|---|
| `structmint_bulk_media_download` | [`structmint/bulk-file-media-downloader`](https://apify.com/structmint/bulk-file-media-downloader) | `$0.25` |
| `structmint_dedupe_merge_dataset` | [`structmint/dataset-lead-dedupe-normalizer`](https://apify.com/structmint/dataset-lead-dedupe-normalizer) | `$0.25` |
| `structmint_transcribe_audio_podcast` | [`structmint/audio-podcast-transcriber`](https://apify.com/structmint/audio-podcast-transcriber) | `$0.25` |
| `structmint_extract_diff_pdf_tables` | [`structmint/pdf-structured-tables-watch`](https://apify.com/structmint/pdf-structured-tables-watch) | `$0.15` |
| `structmint_sync_google_sheets` | [`structmint/google-sheets-dataset-sync`](https://apify.com/structmint/google-sheets-dataset-sync) | `$0.15` |
| `structmint_pdf_image_ocr_text_extractor` | [`structmint/pdf-image-ocr-text-extractor`](https://apify.com/structmint/pdf-image-ocr-text-extractor) | `$0.25` |
| `structmint_ai_image_upscaler_2x_4x` | [`structmint/ai-image-upscaler-2x-4x-batch`](https://apify.com/structmint/ai-image-upscaler-2x-4x-batch) | `$0.25` |
| `structmint_pagespeed_lighthouse_cwv_auditor` | [`structmint/pagespeed-lighthouse-cwv-auditor`](https://apify.com/structmint/pagespeed-lighthouse-cwv-auditor) | `$0.25` |

## Local Build & Test

```bash
npm ci
npm run build
npm test
```

Running the server without `APIFY_TOKEN` cleanly serves `initialize` and `tools/list` with zero stderr output (for automated inspection such as Glama MCP Inspector) and returns actionable setup guidance on `tools/call`.

## Read the result of a longer run

Each tool call starts one Actor run and returns its `runId` and `runUrl`. When `outputState` is `COMPLETE`, read `items` in the response. When it is `PENDING`, open `runUrl` and wait for that run. For `STATUS_UNAVAILABLE` or `RESULT_UNAVAILABLE`, use the same link to check or download its output. If the launch response itself was lost, check the Actor’s recent runs before submitting another call. The request uses your `maxTotalChargeUsd` limit for that launch.

## Docker Usage

From the repository root:

```bash
docker build -t structmint-mcp-server .
docker run -i --rm -e APIFY_TOKEN="your_apify_token" structmint-mcp-server
```

## License

MIT © [StructMint](https://apify.com/structmint)
