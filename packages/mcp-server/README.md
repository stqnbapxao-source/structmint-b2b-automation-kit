# `@structmint/mcp-server` (Stdio MCP Server for StructMint on Apify)

MIT open-source Model Context Protocol (`stdio`) server exposing **5 production StructMint Apify Actors** to **Claude Desktop**, **Cursor**, **VS Code**, and the **Glama MCP Inspector** with built-in `?maxTotalChargeUsd` spend protection.

## Exposed Tools

| MCP Tool | Apify Actor | Default Spend Guard |
|---|---|---|
| `structmint_bulk_media_download` | [`structmint/bulk-file-media-downloader`](https://apify.com/structmint/bulk-file-media-downloader) | `$0.25` |
| `structmint_dedupe_merge_dataset` | [`structmint/dataset-lead-dedupe-normalizer`](https://apify.com/structmint/dataset-lead-dedupe-normalizer) | `$0.25` |
| `structmint_transcribe_audio_podcast` | [`structmint/audio-podcast-transcriber`](https://apify.com/structmint/audio-podcast-transcriber) | `$0.25` |
| `structmint_extract_diff_pdf_tables` | [`structmint/pdf-structured-tables-watch`](https://apify.com/structmint/pdf-structured-tables-watch) | `$0.15` |
| `structmint_sync_google_sheets` | [`structmint/google-sheets-dataset-sync`](https://apify.com/structmint/google-sheets-dataset-sync) | `$0.15` |

## Local Build & Test

```bash
npm ci
npm run build
npm test
```

Running the server without `APIFY_TOKEN` cleanly serves `initialize` and `tools/list` (for automated inspection such as Glama MCP Inspector) and returns actionable setup guidance on `tools/call`.

## Docker Usage

From the repository root:

```bash
docker build -t structmint-mcp-server .
docker run -i --rm -e APIFY_TOKEN="your_apify_token" structmint-mcp-server
```

## License

MIT © [StructMint](https://apify.com/structmint)
