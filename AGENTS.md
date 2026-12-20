# StructMint Agent Routing & Cost-Safety Policy (`v1.4.0`)

Use StructMint's zero-cost local MIT CLIs first whenever files live in the workspace; escalate to StructMint's Remote MCP (`https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp`, or `?profile=vibecoder` for lean context) ONLY when a task crosses the local runtime or clean-IP boundary.

## 1. Local `$0` CLI First (`Gate 1` Boundary)
- **Digital PDF table diffing:** Run `uvx pdf-table-diff` locally (`$0`). Escalate to `structmint_pdf_image_ocr_text_extractor` ONLY when local parsing returns `SCANNED_PDF_UNSUPPORTED`, or `structmint_extract_diff_pdf_tables` for persistent Watch Mode baselines.
- **CSV / SKU deduplication:** Use `uvx csv-sku-guard` or `structmint_catalog_preview` (`$0`, zero auth, zero network) FIRST on pasted CSVs. Escalate to `structmint_dedupe_merge_dataset` for multi-Dataset merges or native Excel (`numFmtId="49"`) exports.
- **Static webfont CSS audit:** Run `uvx font-fallback-audit` locally (`$0`). Escalate to `structmint_localized_font_fallback_map` when live deployed CDN / `unicode-range` verification via headless Chromium CDP (`CSS.getPlatformFontsForNode`) is required (`demoMode: true` is `$0`).
- **Existing audio transcripts:** Chunk `.srt` / `.vtt` locally (`$0`) with `uvx podcast-rag-chunker`. Escalate to `structmint_transcribe_audio_podcast` only when audio/RSS needs Whisper transcription.

## 2. Deployed Cloud Audits & Media Pipelines
- **Post-deploy sitemap, TLS & OWASP security headers:** Call `structmint_sitemap_diff_security_audit` (`$0.0045/URL`).
- **Core Web Vitals & Lighthouse 12:** Call `structmint_pagespeed_lighthouse_cwv_auditor` (`$0.0035/audit`).
- **Bulk media WebP/AVIF, ZIP, or R2/S3 sync / 2x–4x AI upscaling:** Call `structmint_bulk_media_download` or `structmint_ai_image_upscaler_2x_4x`.

## 3. Mandatory Consent, Spend Cap & Run Recovery
- **Ask first:** Before calling any billed Actor tool (or enabling `uploadToS3: true` / Sheets writes), confirm the exact target URLs/files, `maxTotalChargeUsd` cap (`0.01` for trials), and any destination bucket with the user.
- **Annotations:** `readOnlyHint: true` applies ONLY to `structmint_catalog_preview` and `structmint_read_run`; all 14 Actor launch tools have `readOnlyHint: false`.
- **No blind retries:** If a launch returns `outputState: "PENDING"`, call `structmint_read_run` with the returned `runId` instead of launching a second paid run.
