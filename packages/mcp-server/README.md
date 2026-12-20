# `@structmint/mcp-server` (Stdio MCP Server for StructMint on Apify)

MIT open-source Model Context Protocol (`stdio`) server (`v1.4.0`) exposing **16 StructMint MCP tools** (14 live Apify Actors + `$0` offline `structmint_catalog_preview` + read-only `structmint_read_run`) and **4 guided workflows** (`prompts/list`) to **Claude Desktop**, **Claude Code**, **OpenAI Codex**, **Google Antigravity**, **Cursor**, **VS Code**, and the **Glama MCP Inspector** with built-in `maxTotalChargeUsd` spend protection.

## Exposed Tools (16 Tools · `v1.4.0`)

| MCP Tool | Apify Actor / Mode | Default Spend Guard |
|---|---|---|
| `structmint_catalog_preview` | Edge/local `$0` CSV key preview (`readOnlyHint: true`) | `$0.00` (no token) |
| `structmint_read_run` | Read-only Apify run & `OUTPUT` recovery (`readOnlyHint: true`) | `$0.00` |
| `structmint_localized_font_fallback_map` | [`structmint/localized-font-fallback-map`](https://apify.com/structmint/localized-font-fallback-map) | `$2.50` (`$0` `demoMode`) |
| `structmint_sitemap_diff_security_audit` | [`structmint/sitemap-diff-crawl-security-audit`](https://apify.com/structmint/sitemap-diff-crawl-security-audit) | `$0.15` |
| `structmint_pagespeed_lighthouse_cwv_auditor` | [`structmint/pagespeed-lighthouse-cwv-auditor`](https://apify.com/structmint/pagespeed-lighthouse-cwv-auditor) | `$0.25` |
| `structmint_pdf_image_ocr_text_extractor` | [`structmint/pdf-image-ocr-text-extractor`](https://apify.com/structmint/pdf-image-ocr-text-extractor) | `$0.25` |
| `structmint_extract_diff_pdf_tables` | [`structmint/pdf-structured-tables-watch`](https://apify.com/structmint/pdf-structured-tables-watch) | `$0.15` |
| `structmint_transcribe_audio_podcast` | [`structmint/audio-podcast-transcriber`](https://apify.com/structmint/audio-podcast-transcriber) | `$0.25` |
| `structmint_bulk_media_download` | [`structmint/bulk-file-media-downloader`](https://apify.com/structmint/bulk-file-media-downloader) | `$0.25` |
| `structmint_ai_image_upscaler_2x_4x` | [`structmint/ai-image-upscaler-2x-4x-batch`](https://apify.com/structmint/ai-image-upscaler-2x-4x-batch) | `$0.25` |
| `structmint_dedupe_merge_dataset` | [`structmint/dataset-lead-dedupe-normalizer`](https://apify.com/structmint/dataset-lead-dedupe-normalizer) | `$0.25` |
| `structmint_sync_google_sheets` | [`structmint/google-sheets-dataset-sync`](https://apify.com/structmint/google-sheets-dataset-sync) | `$0.15` |
| `structmint_apparel_size_chart_parity` | [`structmint/apparel-size-chart-parity`](https://apify.com/structmint/apparel-size-chart-parity) | `$1.50` (`$0` `demoMode`) |
| `structmint_contract_defined_terms_audit` | [`structmint/contract-defined-terms-crossref-auditor`](https://apify.com/structmint/contract-defined-terms-crossref-auditor) | `$21.00` (`$0` `demoMode`) |
| `structmint_drawing_reference_closure` | [`structmint/drawing-reference-closure`](https://apify.com/structmint/drawing-reference-closure) | `$26.00` (`$0` `demoMode`) |
| `structmint_expo_floor_team_allocator` | [`structmint/expo-floor-team-allocator`](https://apify.com/structmint/expo-floor-team-allocator) | `$26.00` (`$0` `demoMode`) |

## Local Build & Test

```bash
npm ci
npm run build
npm test
```

Running without `APIFY_TOKEN` cleanly serves `initialize`, `tools/list`, `prompts/list`, and `structmint_catalog_preview` with zero stderr output.

## Docker Usage

```bash
docker build -t structmint-mcp-server .
docker run -i --rm -e APIFY_TOKEN="your_apify_token" structmint-mcp-server
```

## License

MIT © [StructMint](https://apify.com/structmint)
