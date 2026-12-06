# StructMint Automation — Dify Plugin

Official MIT-licensed Dify tool plugin (`structmint/structmint_automation`) connecting Dify Workflows, Chatflows, and Agents to four production **StructMint** data automation Actors on [Apify](https://apify.com/structmint) with built-in spend caps (`maxTotalChargeUsd`).

- **Source repository**: https://github.com/stqnbapxao-source/structmint-b2b-automation-kit
- **Issues & support**: https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/issues
- **Privacy policy**: [PRIVACY.md](./PRIVACY.md)
- **License**: MIT

## Included Tools

| Tool Name | StructMint Apify Actor | What It Does |
| --- | --- | --- |
| `bulk_media_downloader` | `structmint~bulk-file-media-downloader` | Bulk download files and images from newline URLs or an Apify Dataset, optionally convert/resize images to WebP/AVIF/JPEG/PNG, pack a streaming `ARCHIVE.zip`, or upload directly to AWS S3 / Cloudflare R2 / Backblaze B2 with SHA-256 deduplication. |
| `dataset_dedupe_export` | `structmint~dataset-lead-dedupe-normalizer` | Merge and deduplicate inline JSON records, CSV text, public JSON/JSONL/CSV URLs, or multiple Apify Datasets into clean JSON output plus optional downloadable UTF-8 CSV and Excel (`.xlsx`) exports. |
| `transcribe_audio_podcast` | `structmint~audio-podcast-transcriber` | Transcribe public audio/video URLs, Podcast RSS 2.0/Atom feeds, or Apify Dataset media URLs into plain text, SRT/VTT captions, timestamped Markdown, and token-bounded RAG chunks using built-in local Whisper INT8 CPU or BYOK (Groq, OpenAI, Deepgram). |
| `extract_diff_pdf_tables` | `structmint~pdf-structured-tables-watch` | Extract structured tables (bordered, underlined, borderless, or rotated) from public text-based PDFs into JSON, Markdown tables, and page-cited RAG chunks, with optional Watch Mode edition-to-edition table diffing. |

## Required APIs and Credentials

1. Create a free [Apify account](https://apify.com/pricing) (includes **$5/month in free starter usage credits** on the Free plan).
2. Copy your personal API token from [Apify Console → Settings → Integrations](https://console.apify.com/settings/integrations).
3. No separate StructMint account or subscription key is required.

Optional per-tool credentials (only needed if you enable optional integrations):
- **S3 / Cloudflare R2 keys** in `bulk_media_downloader` when `upload_to_s3` is enabled.
- **Groq, OpenAI, or Deepgram API key** in `transcribe_audio_podcast` when `byok_provider` is set to `groq`, `openai`, or `deepgram`.

## Setup and Installation

1. Install **StructMint Automation** from the Dify Marketplace (or upload the `.difypkg` package in your Dify workspace).
2. Open **Plugins → StructMint Automation → Authorize**.
3. Paste your **Apify API Token** into the `Apify API Token` field and save.
4. Dify validates your credentials automatically via a read-only `GET https://api.apify.com/v2/users/me` request (zero usage cost).

## Connection Requirements

- **Fixed outbound host**: `https://api.apify.com` (HTTPS port `443` only; declared in `manifest.yaml` under `network.domains`).
- The plugin does not allow arbitrary outbound host overrides and connects only to Apify's official API.
- Explicit HTTP timeouts are enforced on every request (15 seconds for credential validation, 150 seconds for synchronous Actor runs; plugin max request timeout 180 seconds).
- Any URLs you pass as tool inputs (PDFs, audio files, media files, RSS feeds, or dataset file URLs) are fetched by Apify's managed Actor runtime with SSRF filtering against private, loopback, and metadata IP addresses.

## Usage Instructions

Add any of the four tools as a node in a **Dify Workflow / Chatflow** or attach them to a **Dify Agent**:

### 1. Bulk Media Downloader (`bulk_media_downloader`)
- Provide public HTTP/HTTPS URLs (one per line) in `urls_text` and/or an Apify Dataset ID in `source_dataset_id`.
- Optionally enable `optimize_images` (`webp`, `avif`, `jpeg`, `png`), `create_zip_archive`, or `upload_to_s3`.
- Set `max_spend_usd` (default `0.25`) to enforce an upper spend ceiling via Apify's `maxTotalChargeUsd`.
- **Outputs**: `items` (array of file manifests with KVS/cloud URLs and byte savings), `item_count`, `actor_slug`, `max_spend_usd`, full JSON, and a text summary.

### 2. Dataset Merge, Dedupe & Export (`dataset_dedupe_export`)
- Provide one or more sources: `records_json` (JSON array of objects), `csv_text`, `source_urls` (newline URLs), or `source_dataset_ids` (comma/newline dataset IDs).
- Optionally pass comma-separated `dedupe_keys` (for example `url` or `email,company`), choose `mode` (`auto`, `generic`, `lead`), `survivorship` (`most-complete`, `first-seen`, `last-seen`), and `export_format` (`dataset`, `csv`, `xlsx`, `both`).
- **Outputs**: `items` (deduplicated records), `item_count`, `actor_slug`, `max_spend_usd`, full JSON, and a text summary.

### 3. Audio & Podcast Transcriber (`transcribe_audio_podcast`)
- Provide one or more sources: `media_urls` (newline audio/video URLs), `rss_feed_urls` (newline Podcast RSS/Atom feeds), or `source_dataset_id`.
- Choose built-in local Whisper (`model_size`: `tiny`, `base`, or `small`) or switch `byok_provider` to `groq`, `openai`, or `deepgram` with `byok_api_key`.
- Enable `include_srt`, `include_vtt`, `include_markdown`, and `include_rag_chunks` as needed.
- **Outputs**: `items`, `item_count`, `transcript_markdown` (ready for downstream LLM/RAG nodes), `actor_slug`, `max_spend_usd`, full JSON, and a text summary.

### 4. PDF Tables & Diff Watch (`extract_diff_pdf_tables`)
- Pass one or more public text-based PDF URLs (one per line) in `pdf_urls`.
- Select `table_strategy` (`auto`, `lines`, or `text`). Enable `watch_mode` and `watch_state_key` (plus `match_baseline_by_watch_key` for versioned report series) to compute edition-to-edition table diffs.
- **Outputs**: `items` (extracted tables, cells, metadata, RAG chunks, and diffs), `item_count`, `document_markdown` (rendered Markdown tables ready for downstream LLM nodes), `actor_slug`, `max_spend_usd`, full JSON, and a text summary.

## Transparent Pay-Per-Event Pricing & Spend Guard

All four StructMint Actors use Apify Pay-Per-Event pricing with zero monthly subscription fees. Every tool call passes your `max_spend_usd` value directly to Apify's `maxTotalChargeUsd` query parameter so runs stop safely at your budget ceiling:

| Actor | Starter Rate (Apify Free / Bronze Tier) | Notes |
| --- | --- | --- |
| `bulk-file-media-downloader` | `$1.80` per 1,000 files (`$0.00005` run start) | Failed, blocked, oversized, and duplicate URLs cost `$0.00`. |
| `dataset-lead-dedupe-normalizer` | `$0.30` per 1,000 rows (`$0.00005` run start) | CSV and Excel (`.xlsx`) exports included at `$0.00` extra fee. |
| `audio-podcast-transcriber` | `$0.0075/min` local Whisper (`tiny`/`base`), `$0.0025/min` BYOK, `$0.020/min` local `small` + optional `$0.01/file` RAG/KVS pack | Already-transcribed watch-mode episodes are skipped at `$0.00`. |
| `pdf-structured-tables-watch` | `$0.0060` per emitted PDF (`$0.00005` run start) | Unchanged watch-mode PDFs emit 0 items (`$0.00` item cost). |

Volume discounts apply automatically on higher Apify tiers. Full pricing schedules are published on each Actor's page at https://apify.com/structmint.
