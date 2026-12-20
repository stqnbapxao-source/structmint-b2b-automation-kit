# StructMint Automation Kit (`v1.4.0` · Remote & Stdio MCP · Agent Skills · MIT CLIs · Workflows)

[![Official MCP Registry](https://img.shields.io/badge/MCP_Registry-v1.4.0-0f766e)](https://registry.modelcontextprotocol.io/v0/servers?search=structmint)
[![Glama Connector](https://img.shields.io/badge/Glama_MCP-Grade_A_Connector-1d4ed8)](https://glama.ai/mcp/connectors/io.github.stqnbapxao-source/structmint-media-pdf-mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

**Zero-auth-discovery MCP gateway (`16` tools · `4` guided prompts), cross-platform Agent Skills (`Codex` · `Claude Code` · `Antigravity` · `Cursor`), `4` standalone `$0` local MIT CLIs, `n8n`/`Make`/`Dify` templates, and Pay-Per-Event Apify Actors with hard `maxTotalChargeUsd` spend guards.**

- **Live Streamable HTTP MCP:** `https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp` (`HTTP 200` on `initialize`, `tools/list`, `prompts/list`, SEP-1649 [`/.well-known/mcp/server-card.json`](https://structmint-mcp.denkiz-aurora-web.workers.dev/.well-known/mcp/server-card.json), and `$0` `structmint_catalog_preview`).
- **Slim Vibecoder Profile (`~12.4 KB` / `8` tools):** `https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp?profile=vibecoder`
- **Live Interactive Docs & Calculators:** [GitHub Pages Hub](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/) · [HF MCP Playground](https://huggingface.co/spaces/Structmint/b2b-automation-mcp-playground)

---

## 1. Local `$0` MIT CLIs First (`Gate 1` Boundary)

Run these zero-telemetry MIT tools locally at **`$0.00`** before escalating to cloud execution:

| Local MIT Repo | What It Solves Offline (`$0`) | Escalate to Cloud MCP Only When... |
|---|---|---|
| [`stqnbapxao-source/pdf-table-diff`](https://github.com/stqnbapxao-source/pdf-table-diff) | Deterministic digital PDF table extraction, RTL & cell diffs (`uvx pdf-table-diff`) | PDF is scanned (`SCANNED_PDF_UNSUPPORTED` -> `structmint_pdf_image_ocr_text_extractor`) or needs scheduled Watch |
| [`stqnbapxao-source/csv-sku-guard`](https://github.com/stqnbapxao-source/csv-sku-guard) | Leading-zero SKU checks, delimiter detection & formula sanitization (`uvx csv-sku-guard`) | Multi-Dataset Apify merges or native `.xlsx` (`numFmtId="49"`) export (`structmint_dedupe_merge_dataset`) |
| [`stqnbapxao-source/font-fallback-audit`](https://github.com/stqnbapxao-source/font-fallback-audit) | Offline CSS/font glyph & `unicode-range` coverage audit (`uvx font-fallback-audit`) | Deployed CDN/Next.js routes need live Chromium CDP `CSS.getPlatformFontsForNode` verification |
| [`stqnbapxao-source/podcast-rag-chunker`](https://github.com/stqnbapxao-source/podcast-rag-chunker) | Timestamp-preserving RAG chunking for `.srt`/`.vtt` transcripts (`uvx podcast-rag-chunker`) | Raw MP3/MP4/Podcast RSS lacks transcripts (`structmint_transcribe_audio_podcast`) |

---

## 2. One-Command Native Setup (Codex, Claude Code, Antigravity & Stdio)

### OpenAI Codex CLI (`~/.codex/config.toml` or `.codex-plugin`)
Copy [`mcp/codex_config.toml`](./mcp/codex_config.toml) (`tool_timeout_sec = 180` prevents 60s timeout aborts) or add the plugin marketplace (`.agents/plugins/marketplace.json`, `AGENTS.md`, `skills/*/agents/openai.yaml`):

```toml
[mcp_servers.structmint]
url = "https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp?profile=vibecoder"
bearer_token_env_var = "APIFY_TOKEN"
tool_timeout_sec = 180
```

### Anthropic Claude Code (`.mcp.json` & `.claude-plugin`)
```bash
claude mcp add --transport http structmint "https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp?profile=vibecoder" \
  --header "Authorization: Bearer ${APIFY_TOKEN}"
```
Or install via marketplace: `/plugin marketplace add stqnbapxao-source/structmint-b2b-automation-kit` (bundles `.claude-plugin/plugin.json`, `.mcp.json` with `"type": "http"`, and all 7 `skills/`).

### Google Antigravity (`agy` CLI / IDE / App)
Uses native `.antigravity-plugin/plugin.json`, `mcp_config.json` (Streamable HTTP `url`), `rules/AGENTS.md` (`< 2 KB`), and progressive `skills/*/SKILL.md`. See [docs/mcp-setup.md](./docs/mcp-setup.md) for all client snippets (Cursor, VS Code, Docker `1.4.0`, and Apify OAuth).

### Stdio (`@structmint/mcp-server` `v1.4.0`) & Docker
```json
{
  "mcpServers": {
    "structmint": {
      "command": "npx",
      "args": ["-y", "@structmint/mcp-server"],
      "env": { "APIFY_TOKEN": "YOUR_APIFY_TOKEN" }
    }
  }
}
```
Docker OCI multi-arch (`linux/amd64`, `linux/arm64`): `ghcr.io/stqnbapxao-source/structmint-mcp-server:1.4.0`.

---

## 3. All 16 Live MCP Tools (`v1.4.0` · `outputSchema` + `structuredContent`)

Only `structmint_catalog_preview` and `structmint_read_run` declare `readOnlyHint: true`. All 14 billed Apify Actor launch tools declare `readOnlyHint: false` and enforce `maxTotalChargeUsd` (Apify Free includes **`$5/mo` free credit**).

| MCP Tool | Actor / Mode | Typical Rate / Guard |
|---|---|---|
| `structmint_catalog_preview` | Local/edge CSV match-key preview (`$0`, no auth) | `$0.00` |
| `structmint_read_run` | Read-only Apify run status, `OUTPUT` & Dataset recovery | `$0.00` |
| `structmint_localized_font_fallback_map` | [`localized-font-fallback-map`](https://apify.com/structmint/localized-font-fallback-map) — Live Chromium CDP webfont audit | `$0.75/page-locale` (`$0` `demoMode`) |
| `structmint_sitemap_diff_security_audit` | [`sitemap-diff-crawl-security-audit`](https://apify.com/structmint/sitemap-diff-crawl-security-audit) — XML sitemaps, TLS, 6 OWASP headers & SEO | `$0.0045/URL` (`$0.15` cap) |
| `structmint_pagespeed_lighthouse_cwv_auditor` | [`pagespeed-lighthouse-cwv-auditor`](https://apify.com/structmint/pagespeed-lighthouse-cwv-auditor) — Lighthouse 12, CWV & CrUX | `$0.0035/audit` (`$0.25` cap) |
| `structmint_pdf_image_ocr_text_extractor` | [`pdf-image-ocr-text-extractor`](https://apify.com/structmint/pdf-image-ocr-text-extractor) — Hybrid RapidOCR ONNX + auto-rotate | `$0.0025/OCR page` (`$0.25` cap) |
| `structmint_extract_diff_pdf_tables` | [`pdf-structured-tables-watch`](https://apify.com/structmint/pdf-structured-tables-watch) — Deterministic PDF tables & cell diffs | `$0.006/PDF` (`$0.15` cap) |
| `structmint_transcribe_audio_podcast` | [`audio-podcast-transcriber`](https://apify.com/structmint/audio-podcast-transcriber) — Whisper INT8 / BYOK + RSS Watch | `$0.0055/min` (`$0.25` cap) |
| `structmint_bulk_media_download` | [`bulk-file-media-downloader`](https://apify.com/structmint/bulk-file-media-downloader) — WebP/AVIF, SHA-256 ZIP & R2/S3 | `$0.0018/file` (`$0.25` cap) |
| `structmint_ai_image_upscaler_2x_4x` | [`ai-image-upscaler-2x-4x-batch`](https://apify.com/structmint/ai-image-upscaler-2x-4x-batch) — Real-ESRGAN ONNX RGBA upscaling | `$0.008/image` (`$0.25` cap) |
| `structmint_dedupe_merge_dataset` | [`dataset-lead-dedupe-normalizer`](https://apify.com/structmint/dataset-lead-dedupe-normalizer) — Merge/dedupe to CSV + `.xlsx` | `$0.30/1k rows` (`$0.25` cap) |
| `structmint_sync_google_sheets` | [`google-sheets-dataset-sync`](https://apify.com/structmint/google-sheets-dataset-sync) — Service Account / Apps Script upsert | `$0.005/sync` (`$0.15` cap) |
| `structmint_apparel_size_chart_parity` | [`apparel-size-chart-parity`](https://apify.com/structmint/apparel-size-chart-parity) — US/EU/UK/JP sizing parity | `$0.30/pair` (`$0` `demoMode`) |
| `structmint_contract_defined_terms_audit` | [`contract-defined-terms-crossref-auditor`](https://apify.com/structmint/contract-defined-terms-crossref-auditor) — Legal defined-terms closure | `$20/audit` (`$0` `demoMode`) |
| `structmint_drawing_reference_closure` | [`drawing-reference-closure`](https://apify.com/structmint/drawing-reference-closure) — AEC drawing sheet closure | `$25/audit` (`$0` `demoMode`) |
| `structmint_expo_floor_team_allocator` | [`expo-floor-team-allocator`](https://apify.com/structmint/expo-floor-team-allocator) — Trade-show booth route clustering | `$25/plan` (`$0` `demoMode`) |

---

## 4. Modular Documentation & Reproducible Benchmarks

- **[MCP Setup, OAuth & Run Recovery](./docs/mcp-setup.md):** Codex TOML, Claude Code `.mcp.json`, Antigravity `mcp_config.json`, Docker `1.4.0`, `$0.01` OAuth trials, and `structmint_read_run`.
- **[Multilingual Webfont Audit Guide](./docs/font-fallback-guide.md):** Local `font-fallback-audit` -> live Chromium CDP `CSS.getPlatformFontsForNode` + verified `@font-face` repair.
- **[Verified Benchmarks & Gate 1 Matrix](./docs/benchmarks.md):** `15/16` PDF table fixtures (`214 ms / 1.44 MB`), `99.23%` OCR confidence, `59.1-min` LibriVox (`755 MB` RAM), `10k -> 7.2k` Excel dedupe, and `12-site` 2026 CWV benchmarks.
- **[n8n, Make, Dify, Shopify & SDK Playbooks](./docs/workflows-and-examples.md):** All 21 n8n workflows, Make blueprints, Dify plugin flows, Shopify CSV mapping, Google Sheets `stableUrlKey`, and TypeScript SDK (`@structmint/b2b-automation-kit`).
- **Agent Crawl Index:** [`docs/llms.txt`](./docs/llms.txt) · [`docs/llms-full.txt`](./docs/llms-full.txt) · [`llms-install.md`](./llms-install.md)

---

## 5. Development & License

```bash
npm ci && npm test
(cd packages/mcp-server && npm ci && npm test)
```

MIT © [StructMint](https://apify.com/structmint) · [Official MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=structmint) · [Glama Verified Connector](https://glama.ai/mcp/connectors/io.github.stqnbapxao-source/structmint-media-pdf-mcp)
