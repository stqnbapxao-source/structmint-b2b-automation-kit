# StructMint Antigravity Rules (`v1.4.0`)

Follow these rules when the `structmint-automation` Antigravity plugin is active:

1. **Prefer `$0` local MIT CLIs and edge previews first:**
   - Check CSV keys locally via `structmint_catalog_preview` (`$0`, zero auth) or `uvx csv-sku-guard`.
   - Use `uvx pdf-table-diff`, `uvx font-fallback-audit`, and `uvx podcast-rag-chunker` for local files before proposing any paid cloud execution.
2. **Use StructMint MCP when crossing the local-agent boundary:**
   - Live Chromium CDP font rendering: `structmint_localized_font_fallback_map` (`demoMode: true` is `$0`).
   - External clean-IP sitemap diff, TLS expiry & 6 OWASP headers: `structmint_sitemap_diff_security_audit`.
   - Bulk Lighthouse 12 & CWV: `structmint_pagespeed_lighthouse_cwv_auditor`.
   - Scanned PDF/image RapidOCR ONNX, Whisper audio/RSS, batch Real-ESRGAN 2x/4x, or bulk WebP/R2/S3 sync.
3. **Mandatory Consent & Cost Gate:**
   - Before invoking any billed Actor tool (`readOnlyHint: false`), confirm target URLs, `maxTotalChargeUsd` cap (`0.01` for trial checks), and any external write targets (`uploadToS3`, Google Sheets) with the user.
4. **Recover Asynchronous Runs Safely:**
   - Never relaunch a `PENDING` or timed-out run. Call `structmint_read_run` with the original `runId`.
