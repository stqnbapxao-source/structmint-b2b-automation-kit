# StructMint Automation — Dify Plugin

Official MIT-licensed Dify tool plugin (`structmint/structmint_automation`, `v0.2.1`) connecting Dify Workflows, Chatflows, and Agents to **all 8 flagship StructMint** data, media, document, and web performance automation Actors on [Apify](https://apify.com/structmint) with built-in spend caps (`maxTotalChargeUsd`).

- **Source repository**: https://github.com/stqnbapxao-source/structmint-b2b-automation-kit
- **Issues & support**: https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/issues
- **Privacy policy**: [PRIVACY.md](./PRIVACY.md)
- **License**: MIT

## Included Tools (8 Flagship StructMint Actors)

| Tool Name | StructMint Apify Actor | What It Does |
| --- | --- | --- |
| `bulk_media_downloader` | `structmint~bulk-file-media-downloader` | Bulk download files and images from newline URLs or an Apify Dataset, optionally convert/resize images to WebP/AVIF/JPEG/PNG, pack a streaming `ARCHIVE.zip`, or upload directly to AWS S3 / Cloudflare R2 / Backblaze B2 with SHA-256 deduplication. |
| `dataset_dedupe_export` | `structmint~dataset-lead-dedupe-normalizer` | Merge and deduplicate inline JSON records, CSV text, public JSON/JSONL/CSV URLs, or multiple Apify Datasets into clean JSON output plus optional downloadable UTF-8 CSV and Excel (`.xlsx`) exports. |
| `transcribe_audio_podcast` | `structmint~audio-podcast-transcriber` | Transcribe public audio/video URLs, Podcast RSS 2.0/Atom feeds, or Apify Dataset media URLs into plain text, SRT/VTT captions, timestamped Markdown, and token-bounded RAG chunks using built-in local Whisper INT8 CPU or BYOK (Groq, OpenAI, Deepgram). |
| `extract_diff_pdf_tables` | `structmint~pdf-structured-tables-watch` | Extract structured tables (bordered, underlined, borderless, or rotated) from public text-based PDFs into JSON, Markdown tables, and page-cited RAG chunks, with optional Watch Mode edition-to-edition table diffing. |
| `google_sheets_sync` | `structmint~google-sheets-dataset-sync` | Import public or private Google Sheets into typed JSON records, or export Apify Datasets / inline JSON / CSV URLs to Google Sheets (`append`, `replace`, or `upsert` by primary key) via Service Account OAuth2 or 1-click Google Apps Script with nested JSON flattening and Watch Mode. |
| `pdf_image_ocr` | `structmint~pdf-image-ocr-text-extractor` | Extract accurate text, page-headed Markdown, optional bounding boxes, and RAG chunks from scanned PDFs, receipts, screenshots, and rotated images using pre-baked local RapidOCR (ONNX) with a fast hybrid text-layer path. |
| `ai_image_upscaler` | `structmint~ai-image-upscaler-2x-4x-batch` | Upscale product photos, logos, thumbnails, and illustrations 2x or 4x in bulk using pre-baked local Real-ESRGAN-General-x4v3 ONNX super-resolution (or `fast_sharpen`) with RGBA alpha preservation, WebP/PNG/JPEG output, and optional `ARCHIVE.zip`. |
| `pagespeed_cwv_auditor` | `structmint~pagespeed-lighthouse-cwv-auditor` | Bulk-audit URLs, XML sitemaps, or Apify Datasets with official Google Lighthouse & Core Web Vitals (`LCP`, `CLS`, `TBT`, `FCP`, `TTFB`, Performance, Accessibility, Best Practices, SEO) on Mobile & Desktop, optional Google PSI v5 CrUX real-user field data, regression Watch Mode diffing, and CSV export. |

## Required APIs and Credentials

1. Create a free [Apify account](https://apify.com/pricing) (includes **$5/month in free starter usage credits** on the Free plan).
2. Copy your personal API token from [Apify Console → Settings → Integrations](https://console.apify.com/settings/integrations).
3. No separate StructMint account or subscription key is required.

Optional per-tool credentials (only needed if you enable optional integrations):
- **S3 / Cloudflare R2 keys** in `bulk_media_downloader` when `upload_to_s3` is enabled.
- **Groq, OpenAI, or Deepgram API key** in `transcribe_audio_podcast` when `byok_provider` is set to `groq`, `openai`, or `deepgram`.
- **Google Service Account JSON** or **Apps Script Webhook Secret** in `google_sheets_sync` when syncing private Google Sheets or exporting via Apps Script.
- **Google PageSpeed Insights API Key** in `pagespeed_cwv_auditor` only if using `psi_api` or `hybrid` engines at higher CrUX rate limits (not needed for default `lighthouse_local`).

## Setup and Installation

1. Install [StructMint Automation 0.2.1 from the Dify Marketplace](https://marketplace.dify.ai/plugin/structmint/structmint_automation) or upload the [approved `.difypkg` package](https://raw.githubusercontent.com/langgenius/dify-plugins/91fb75031a6dfba6870c1e18197246f6bde5c353/structmint/structmint_automation/structmint_automation-0.2.1.difypkg) in your Dify workspace.
2. Open **Plugins → StructMint Automation → Authorize**.
3. Paste your **Apify API Token** into the `Apify API Token` field and save.
4. Dify validates your credentials automatically via a read-only `GET https://api.apify.com/v2/users/me` request (zero usage cost).

## Connection Requirements

- **Fixed outbound host**: `https://api.apify.com` (HTTPS port `443` only; declared in `manifest.yaml` under `network.domains`).
- The plugin does not allow arbitrary outbound host overrides and connects only to Apify's official API.
- Audio starts asynchronously and asks Apify to wait up to 60 seconds for the run status. The other tool calls use a 150-second synchronous read timeout.
- All user-provided HTTP/HTTPS URLs are pre-validated locally against private, loopback, link-local, and cloud metadata hosts before forwarding, and Apify's managed Actor runtimes enforce full DNS and redirect-hop SSRF filtering.

## Usage Instructions

Add any of the 8 tools as a node in a **Dify Workflow / Chatflow** or attach them to a **Dify Agent**:

### 1. Bulk Media Downloader (`bulk_media_downloader`)
- Provide public HTTP/HTTPS URLs (one per line) in `urls_text` and/or an Apify Dataset ID in `source_dataset_id`.
- Optionally enable `optimize_images` (`webp`, `avif`, `jpeg`, `png`), `create_zip_archive`, or `upload_to_s3`.
- **Outputs**: `items`, `item_count`, `actor_slug`, `max_spend_usd`, full JSON, and a text summary.

### 2. Dataset Merge, Dedupe & Export (`dataset_dedupe_export`)
- Provide one or more sources: `records_json`, `csv_text`, `source_urls`, or `source_dataset_ids`.
- Configure `dedupe_keys`, `mode` (`auto`, `generic`, `lead`), `survivorship`, and `export_format` (`dataset`, `csv`, `xlsx`, `both`).
- **Outputs**: `items`, `item_count`, `actor_slug`, `max_spend_usd`, full JSON, and a text summary.

### 3. Audio & Podcast Transcriber (`transcribe_audio_podcast`)
- Provide `media_urls`, `rss_feed_urls`, and/or `source_dataset_id`.
- Choose built-in local Whisper (`tiny`, `base`, `small`) or BYOK (`groq`, `openai`, `deepgram`).
- Save `run_id` and `run_url` from the first call. If `result_state` is `PENDING` or `RESULT_UNAVAILABLE`, clear the audio, RSS, and dataset fields and pass the saved ID in **Existing Apify Audio Run ID**. That call reads the same run. Use `items` and `transcript_markdown` when the result is `COMPLETE`. [Follow the Audio recovery guide](../../workflows/dify/recover-audio-transcript.md).
- For older runs without a recorded spend cap, the transcript is still available. The `max_spend_usd` variable is omitted and its JSON value is `null`.
- If the first call returns no ID, check the Actor's Apify run history before submitting the input again.
- **Outputs** include `items`, `item_count`, `transcript_markdown`, `actor_slug`, `max_spend_usd` when available, `run_id`, `run_url`, `run_status`, and `result_state`, as well as JSON and a text summary.

### 4. PDF Tables & Diff Watch (`extract_diff_pdf_tables`)
- Pass public text-based PDF URLs in `pdf_urls`, select `table_strategy`, and optionally enable `watch_mode`.
- **Outputs**: `items`, `item_count`, `document_markdown`, `actor_slug`, `max_spend_usd`, full JSON, and a text summary.

### 5. Google Sheets Sync (`google_sheets_sync`)
- Choose `operation_mode`: `import_public` (zero-auth), `import_service_account`, `export_service_account`, or `export_apps_script`.
- Supply `spreadsheet_url_or_id`, optional `sheet_name` / `gid`, and for exports provide `source_dataset_id`, `records_json`, or `source_url` along with `write_mode` (`append`, `replace`, `upsert` with `primary_key_column`).
- **Outputs**: `items`, `item_count`, `actor_slug`, `max_spend_usd`, full JSON, and a text summary.

### 6. PDF & Image OCR (`pdf_image_ocr`)
- Provide `urls_text` (scanned PDFs or images), `source_dataset_id`, or `base64_files_json`.
- Keep `ocr_mode` on `auto` to fast-path digital PDF text layers (`$0.0005/page`) and run local RapidOCR on scanned pages & images (`$0.0025/page`).
- **Outputs**: `items`, `item_count`, `extracted_markdown`, `actor_slug`, `max_spend_usd`, full JSON, and a text summary.

### 7. AI Image Upscaler 2x / 4x (`ai_image_upscaler`)
- Provide `urls_text`, `source_dataset_id`, or `base64_images_json`, select `scale` (`2` or `4`), `mode` (`ai_neural` or `fast_sharpen`), and `output_format` (`webp`, `png`, `jpeg`).
- **Outputs**: `items`, `item_count`, `output_urls`, `actor_slug`, `max_spend_usd`, full JSON, and a text summary.

### 8. PageSpeed & Lighthouse CWV Auditor (`pagespeed_cwv_auditor`)
- Provide `urls_text`, `sitemap_url`, or `source_dataset_id`, pick `strategy` (`mobile`, `desktop`, `both`) and `engine` (`lighthouse_local`, `psi_api`, `hybrid`), and optionally enable `watch_mode` regression tracking.
- **Outputs**: `items`, `item_count`, `audit_summary_markdown`, `actor_slug`, `max_spend_usd`, full JSON, and a text summary.

## Transparent Pay-Per-Event Pricing & Spend Guard

Before running a workflow, check **Pricing** on the Actor's Store page for your Apify plan and the events your input will generate. Dify passes `max_spend_usd` to Apify as `maxTotalChargeUsd` for each run. Use a cap that covers the planned events and meets the Actor's minimum. Actor starts count toward this cap, and your BYOK or cloud storage provider can bill you separately. When a run reaches its cap, check its output before retrying. [Apify Store billing](https://docs.apify.com/actors/store)

| Actor pricing on Apify | Events to budget for |
| --- | --- |
| [Bulk Media Downloader](https://apify.com/structmint/bulk-file-media-downloader/pricing) | Files downloaded, image conversion, storage and cloud upload. [Estimate your media batch](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#bulk-media-cost). |
| [Dataset Merge, Dedupe & Export](https://apify.com/structmint/dataset-lead-dedupe-normalizer/pricing) | Output rows. [Estimate your CSV batch](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#dedupe-cost). |
| [Audio & Podcast Transcriber](https://apify.com/structmint/audio-podcast-transcriber/pricing) | Audio minutes by model, plus optional RAG packs. [Estimate your audio batch](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#audio-cost). |
| [PDF Tables & Diff Watch](https://apify.com/structmint/pdf-structured-tables-watch/pricing) | PDF results emitted to the dataset. |
| [Google Sheets Sync](https://apify.com/structmint/google-sheets-dataset-sync/pricing) | Completed syncs and synced rows. |
| [PDF & Image OCR](https://apify.com/structmint/pdf-image-ocr-text-extractor/pricing) | OCR pages and digital text-layer pages. |
| [AI Image Upscaler](https://apify.com/structmint/ai-image-upscaler-2x-4x-batch/pricing) | Images successfully upscaled. |
| [PageSpeed & Lighthouse](https://apify.com/structmint/pagespeed-lighthouse-cwv-auditor/pricing) | URL and device-strategy audits. Selecting both devices can produce two audits per URL. |
