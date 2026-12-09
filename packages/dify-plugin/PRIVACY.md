# Privacy Policy — StructMint Automation Dify Plugin

Last updated: 2026-12-08

This privacy policy describes how the **StructMint Automation** Dify plugin (`structmint/structmint_automation`) handles user data, credentials, and external service requests across all 8 tools.

## 1. Data Collected and Stored by StructMint

**StructMint does not collect, store, log, or retain any user data, API tokens, tool inputs, or tool outputs on StructMint-operated servers.**

- The plugin does not include analytics, tracking pixels, telemetry beacons, or background reporting.
- The plugin does not persist user inputs or credentials to local disk.
- StructMint does not operate an intermediary proxy server; the plugin communicates directly from your Dify runtime to Apify's official HTTPS API (`https://api.apify.com`).

## 2. Data Transmitted to Third Parties

When you configure and invoke this plugin in Dify, the following data is transmitted directly over HTTPS to **`https://api.apify.com`**:

1. **Credential validation (`GET /v2/users/me`)**: Your Apify API token is sent in the `Authorization: Bearer` request header to verify account access when saving plugin settings. No other user data is transmitted during validation.
2. **Tool execution (`POST /v2/acts/structmint~<actor-slug>/run-sync-get-dataset-items`)**: Your Apify API token (in the `Authorization: Bearer` header) and the tool parameters you provide—such as public file, image, PDF, audio, RSS, sitemap, or webpage URLs, Google Spreadsheet URLs/IDs, Apify Dataset IDs, inline JSON/CSV/base64 payloads, and configuration flags—are sent to Apify to execute the selected StructMint Actor under your own Apify account.
3. **Audio run and transcript recovery**: A new Audio run uses `POST /v2/actors/structmint~audio-podcast-transcriber/runs`. During status checks or recovery, the plugin sends the existing run ID with the authorization header to Apify and reads the run status and output. Recovery uses GET requests and returns the results directly to the Dify workflow.
4. **Optional user-configured integrations**:
   - In `bulk_media_downloader`, if you enable `upload_to_s3` and provide S3-compatible bucket keys (AWS S3, Cloudflare R2, Backblaze B2, or GCS S3-interop), those values are forwarded to your Apify Actor run input so the Actor can upload directly to your configured bucket.
   - In `transcribe_audio_podcast`, if you choose a Bring-Your-Own-Key (`byok_provider`) speech-to-text provider (`groq`, `openai`, or `deepgram`) and provide `byok_api_key`, that value is forwarded to your Apify Actor run input so the Actor can call that provider directly on your behalf.
   - In `google_sheets_sync`, if you supply a Google Service Account JSON key (`service_account_json`) or a Google Apps Script Web App URL with optional `webhook_secret`, those values are forwarded to your Apify Actor run input so the Actor can read or write your specified Google Sheet directly.
   - In `pagespeed_cwv_auditor`, if you choose `psi_api` or `hybrid` and optionally supply `psi_api_key`, that key is forwarded to your Apify Actor run input solely to query Google's PageSpeed Insights v5 API on your behalf. Default `lighthouse_local` runs entirely inside Apify's headless Chrome container with no external API key.

All Actor runs, temporary datasets, and optional Key-Value Store records execute inside **your own Apify account** and are governed by your Apify account retention settings and [Apify's Privacy Policy](https://apify.com/privacy-policy).

## 3. Logging and Credential Protection

- Credentials are accepted through Dify's `secret-input` fields and sent exclusively via HTTPS `Authorization: Bearer` headers (never in URL query strings).
- Error messages returned to Dify automatically redact bearer tokens, API key patterns, and optional tool-level secret inputs before surfacing failure details.
- For PDF report-change monitoring (`extract_diff_pdf_tables`), `store_cell_values_for_diff` defaults to `false` so only SHA-256 hashes are stored in your Apify Key-Value Store unless you explicitly opt in on public, non-personal reports.

## 4. Sensitive Personal Data

Do not submit protected health information, biometric identifiers, children's personal data, or regulated financial account credentials unless you have verified that your Apify account configuration and applicable data-processing agreements cover that workload.

## 5. Contact and Support

For privacy questions, security reports, or source code audits, open an issue in the public repository:

- Source & Issues: https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/issues
