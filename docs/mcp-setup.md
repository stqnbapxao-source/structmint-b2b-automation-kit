# StructMint MCP Setup Guide (`v1.4.0` · Codex, Claude Code, Antigravity, Cursor & OAuth)

Connect any MCP client to StructMint's **16 tools** (14 live Apify Actors + `$0` local/edge `structmint_catalog_preview` + read-only `structmint_read_run`) and **4 guided prompts** (`prompts/list`).

- **Zero-auth discovery:** `initialize`, `tools/list`, `prompts/list`, and `structmint_catalog_preview` return `HTTP 200` with zero credentials and incur `$0.00`.
- **Lean vibecoder profile:** Append `?profile=vibecoder` (`https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp?profile=vibecoder`) to load the **8 core vibecoder/pipeline tools** (`~12.4 KB` JSON / `~3.1K` tokens).
- **Spend protection:** Every billed Actor launch declares `readOnlyHint: false` and enforces `maxTotalChargeUsd` (`0.01` trial recommended; every Apify account includes `$5/mo` free credit).

---

## 1. OpenAI Codex CLI (`~/.codex/config.toml` & Plugin)

Install via marketplace or drop [`mcp/codex_config.toml`](../mcp/codex_config.toml) into `~/.codex/config.toml` (notice `tool_timeout_sec = 180` prevents Codex's 60s default from aborting cloud runs):

```toml
[mcp_servers.structmint]
url = "https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp?profile=vibecoder"
bearer_token_env_var = "APIFY_TOKEN"
tool_timeout_sec = 180
enabled_tools = [
  "structmint_catalog_preview",
  "structmint_read_run",
  "structmint_localized_font_fallback_map",
  "structmint_sitemap_diff_security_audit",
  "structmint_pagespeed_lighthouse_cwv_auditor",
  "structmint_pdf_image_ocr_text_extractor",
  "structmint_transcribe_audio_podcast",
  "structmint_bulk_media_download"
]
```

## 2. Anthropic Claude Code (`.mcp.json` & Plugin)

Add via CLI (`"type": "http"` is required by Claude Code):

```bash
claude mcp add --transport http structmint "https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp?profile=vibecoder" \
  --header "Authorization: Bearer ${APIFY_TOKEN}"
```

Or copy [`mcp/claude_code_mcp.json`](../mcp/claude_code_mcp.json) to `.mcp.json`, or install the full plugin marketplace bundle (`.claude-plugin/marketplace.json` + `.claude-plugin/plugin.json` + `.mcp.json`).

## 3. Google Antigravity (`agy` CLI / IDE / App)

Configure globally in `~/.gemini/config/mcp_config.json` (Streamable HTTP `url` — legacy SSE is not used):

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

Or load the native Antigravity plugin (`.antigravity-plugin/plugin.json`, `mcp_config.json`, `rules/AGENTS.md`, `skills/*/SKILL.md`).

## 4. Stdio (`npx` / Node.js) & Docker (`v1.4.0`)

```json
{
  "mcpServers": {
    "structmint": {
      "command": "npx",
      "args": ["-y", "@structmint/mcp-server"],
      "env": {
        "APIFY_TOKEN": "YOUR_APIFY_TOKEN"
      }
    }
  }
}
```

Docker multi-arch (`linux/amd64`, `linux/arm64`):

```bash
docker pull ghcr.io/stqnbapxao-source/structmint-mcp-server:1.4.0
```

```json
{
  "mcpServers": {
    "structmint": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "-e", "APIFY_TOKEN", "ghcr.io/stqnbapxao-source/structmint-mcp-server:1.4.0"],
      "env": {
        "APIFY_TOKEN": "YOUR_APIFY_TOKEN"
      }
    }
  }
}
```

### Preview Catalog matches in local MCP

Test `structmint_catalog_preview` with zero Apify token and zero outbound requests:

```json
{
  "csvText": "Supplier,sku,Title\nNorth,00105,Cotton Tee\nNorth,00105,Blue Tee\nSouth,00105,Tee",
  "dedupeKeys": ["Supplier", "sku"]
}
```

It returns `inputRows: 3`, `outputRows: 2`, and repeated group `["North", "00105"]` while preserving leading zeros as strings. For a full Excel `.xlsx` export, use `structmint_dedupe_merge_dataset` with `caseSensitive: true` and `maxTotalChargeUsd: 0.01`.

---

## 5. Apify OAuth & Run Recovery

### Apify OAuth sign-in

Add `https://mcp.apify.com?tools=fetch-actor-details,call-actor` (see [`mcp/apify_oauth_capped_runs.json`](../mcp/apify_oauth_capped_runs.json)) as a remote HTTP MCP connection and sign in via Apify OAuth. Also see split presets in [`mcp/cursor_mcp.json`](../mcp/cursor_mcp.json) and [`mcp/cursor_mcp_b2b_core.json`](../mcp/cursor_mcp_b2b_core.json).

- [Compare two PDF editions](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#pdf-edition-compare) (512 MB, **$0.02** cap).
- [Transcribe a 12-second clip](../skills/structmint-audio-whisper-rag/SKILL.md#001-12-second-clip-trial-call-actor-oauth) (2 GB, **$0.01** cap).
- [Try OCR on a hybrid scanned PDF](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#ocr-hybrid-sample) (2 GB, **$0.01** cap).

### Apify OAuth with a run budget

Use `fetch-actor-details` to inspect pricing and set `callOptions.maxTotalChargeUsd` on `call-actor`. Example `$0.01` WebP trial ([recorded ZIP](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/sample-outputs/one-webp-mcp-sample.zip)):

```json
{
  "actor": "structmint/bulk-file-media-downloader",
  "input": {
    "urlsText": "https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/assets/icons/pdf-structured-tables-watch.png",
    "extractFromWebpages": false,
    "optimizeImages": true,
    "imageFormat": "webp",
    "maxWidth": 480,
    "createZipArchive": true,
    "storeInKvs": true,
    "maxFiles": 1
  },
  "waitSecs": 0,
  "callOptions": {
    "memory": 1024,
    "maxTotalChargeUsd": 0.01
  }
}
```

Save the returned run ID and check it with `get-actor-run`. When `SUCCEEDED`, take `storages.keyValueStores.default.id` and call `get-key-value-store-record` with `{"keyValueStoreId":"YOUR_STORE_ID","recordKey":"OUTPUT"}` to open `zipArchiveUrl` from the [same Apify run](https://console.apify.com/actors/runs).

### Recover an Excel workbook or captions with Apify MCP

On StructMint's Cloudflare Worker or stdio CLI, call `structmint_read_run` (`readOnlyHint: true`) with `runId` (and optional `actor` / `limit`). On Apify OAuth (`get-actor-run`), read `storages.datasets.default.id` (`get-dataset-items`) and `storages.keyValueStores.default.id` (`get-key-value-store-record`):

- **Catalog workbook:** Check `totalItemCount` (`get-dataset-items` `limit: 1`) against `value.data.uniqueCount` in `OUTPUT`. The published catalog benchmark has **7,200 workbook rows** and **1,166 Dataset rows**; if `OUTPUT.xlsx` returns only file size, download it directly from **Storage → Key-value store** or via `curl`:

```bash
# Set RUN_ID to your completed Catalog run and export APIFY_TOKEN locally.
curl --fail --silent --show-error \
  --header "Authorization: Bearer ${APIFY_TOKEN}" \
  "https://api.apify.com/v2/actor-runs/${RUN_ID}/key-value-store/records/OUTPUT.xlsx" \
  --output OUTPUT.xlsx
```

- **Audio captions:** Read `get-dataset-items` (`fields: "srt,vtt,markdown,kvsArtifacts"`) and fetch `kvsArtifacts.srtKey`, `vttKey`, or `markdownKey` from the run's Key-Value Store.

### Use a prepaid Apify token

With an Apify AGI prepaid token (`https://mcp.apify.com?tools=fetch-actor-details,call-actor`, `Authorization: Bearer <token>`), Bulk Media, Dataset Merger, and Audio Transcriber run under `LIMITED_PERMISSIONS` (`$1` minimum prepaid balance, 14-day lifetime per [Apify prepaid token docs](https://docs.apify.com/agents/payments)). Download artifacts directly before expiration:

```bash
# Set RUN_ID to your completed Bulk Media run and export APIFY_PREPAID_TOKEN locally.
curl --fail --silent --show-error \
  --header "Authorization: Bearer ${APIFY_PREPAID_TOKEN}" \
  "https://api.apify.com/v2/actor-runs/${RUN_ID}/key-value-store/records/ARCHIVE.zip" \
  --output ARCHIVE.zip
```
