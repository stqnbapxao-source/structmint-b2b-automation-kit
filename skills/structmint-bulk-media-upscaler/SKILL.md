---
name: structmint-bulk-media-upscaler
description: >-
  Use when bulk downloading product media from URLs/HTML/Datasets into WebP/AVIF,
  SHA-256 deduplicated ZIP archives, or Cloudflare R2/AWS S3/B2 buckets, or batch
  upscaling 2x/4x PNG/JPG assets preserving RGBA alpha via Real-ESRGAN ONNX.
  Do NOT use for fetching a single local file with curl or resizing 1-2 local images.
license: MIT
compatibility: >-
  Requires StructMint MCP (Streamable HTTP or @structmint/mcp-server) and APIFY_TOKEN.
  S3/R2/B2 writes require explicit user-provided bucket credentials.
metadata:
  author: StructMint
  version: "1.4.0"
---

# StructMint Bulk Media & 2x/4x AI Upscaler (`v1.4.0`)

## Local-First Boundary

- Use `structmint_catalog_preview` (`$0`, zero auth) or `uvx csv-sku-guard` first when preparing SKU-keyed supplier CSVs.
- Use `structmint_bulk_media_download` (`destructiveHint: true` when `uploadToS3: true`) or `structmint_ai_image_upscaler_2x_4x` when batching tens/thousands of remote URLs, needing Sharp WebP/AVIF conversion, SHA-256 Watch Mode deduplication, or pre-baked Real-ESRGAN ONNX super-resolution.

## Cost Gate

Before invoking either billed tool (`readOnlyHint: false`), confirm with the user:
1. Target tool, URL/Dataset source, format/scale options, and storage target (Apify KVS ZIP vs `uploadToS3: true` R2/S3/B2).
2. Explicit `maxTotalChargeUsd` cap (`0.01` for a 1–2 image WebP trial).

## Pricing & Minimal Arguments

- `structmint_bulk_media_download`: `$0.0018`/file (`$0` failed/deduped), `+$0.0015`/optimized image, `+$0.0025`/10 MiB KVS, `+$0.005`/10 MiB S3/R2 upload. Note: dataset bracket paths use `images[].url` / `images[]`.
- `structmint_ai_image_upscaler_2x_4x`: `$0.008`/image (`$0` failed images), preserves RGBA alpha (`preserveAlpha: true`).

```json
{
  "urls": ["https://example.com/small-thumb-250x250.png"],
  "scale": 4,
  "preserveAlpha": true,
  "outputFormat": "png",
  "maxTotalChargeUsd": 0.05
}
```

## Recovery

If a batch returns `outputState: "PENDING"`, call `structmint_read_run` (`readOnlyHint: true`) with the original `runId` instead of relaunching.
