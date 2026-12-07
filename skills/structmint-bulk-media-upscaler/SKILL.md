---
name: structmint-bulk-media-upscaler
version: 1.0.0
description: Bulk download images and files from URLs/HTML/datasets into WebP/AVIF + SHA-256 deduped ZIP or Cloudflare R2/AWS S3/B2 buckets, plus batch 2x/4x Real-ESRGAN ONNX AI image upscaling preserving RGBA alpha ($0.0018/file download, $0.008/upscale, $5/mo free Apify credit).
metadata:
  openclaw:
    requires:
      env:
        - APIFY_TOKEN
    primaryEnv: APIFY_TOKEN
---

# StructMint Bulk Media Downloader & 2x/4x AI Image Upscaler Skill

Use this skill when automating high-volume media pipelines for e-commerce (including Google Merchant Center's `500x500 px` minimum image enforcement), digital asset backups, or dataset enrichment without timeout errors, SSRF risks, duplicate files, or lost PNG transparency.

## Mandatory Consent & Cost Gate

Each `tools/call` executes a Pay-Per-Event Apify Actor billed to your `APIFY_TOKEN` account (**`$5/mo` free starter credit** included on all Apify accounts — covers ~2,700 downloaded media files or ~625 AI-upscaled images). Before invoking a paid run:
1. Show the user the target tool, URL count, image format / scale settings, and whether files will be saved only to Apify Key-Value Store or synced externally (`uploadToS3: true` to Cloudflare R2 / AWS S3 / Backblaze B2).
2. Confirm the explicit `maxTotalChargeUsd` hard spend cap (default `$0.25` for tests).
3. Wait for explicit user confirmation before executing `tools/call` or passing S3/R2/B2 credentials.

## Available Tools & Transparent Pricing (Free Tier)

| Tool Name | Purpose | Pricing Breakdown |
|---|---|---|
| `structmint_bulk_media_download` | [`structmint/bulk-file-media-downloader`](https://apify.com/structmint/bulk-file-media-downloader) — Download public files/HTML media assets, convert/resize (`optimizeImages`, `webp`/`avif`), strip EXIF, SHA-256 deduplicate, bundle ZIP, or stream directly to R2/S3/B2 | `$0.0018` / file (`$0` failed/deduped), `+$0.0015` / image optimized, `+$0.0025` / 10 MiB KVS stored (`$0` if streaming straight to S3/R2), `+$0.005` / 10 MiB cloud upload, `$0.00005`/GB start |
| `structmint_ai_image_upscaler_2x_4x` | [`structmint/ai-image-upscaler-2x-4x-batch`](https://apify.com/structmint/ai-image-upscaler-2x-4x-batch) — Batch 2x/4x super-resolution with Real-ESRGAN ONNX (`preserveAlpha: true`, `autoOrient: true`, direct `outputUrl` + optional ZIP) | `$0.008` / image (`$0` failed images), `$0.00005`/GB start |

## MCP Connection (Remote HTTP or Pinned Stdio)

```json
{
  "mcpServers": {
    "structmint": {
      "type": "http",
      "url": "https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp",
      "headers": {
        "Authorization": "Bearer <APIFY_TOKEN>"
      }
    }
  }
}
```

Or pinned stdio CLI (`#mcp-v1.2.0` / commit `fee3f3bee25e9adcf8182fd23495ac1013904580`):

```json
{
  "mcpServers": {
    "structmint": {
      "command": "npx",
      "args": ["-y", "github:stqnbapxao-source/structmint-b2b-automation-kit#mcp-v1.2.0"],
      "env": {
        "APIFY_TOKEN": "<APIFY_TOKEN>"
      }
    }
  }
}
```

## Minimal Example Inputs

### 1. Bulk Convert Product Images to WebP + ZIP (`structmint_bulk_media_download`)

```json
{
  "urls": ["https://example.com/product-1.jpg", "https://example.com/product-2.png"],
  "optimizeImages": true,
  "imageFormat": "webp",
  "imageQuality": 85,
  "stripMetadata": true,
  "deduplicateByHash": true,
  "createZipArchive": true,
  "maxFiles": 25,
  "maxTotalChargeUsd": 0.20
}
```

### 2. Batch 2x/4x Product Thumbnail Upscale (`structmint_ai_image_upscaler_2x_4x`)

```json
{
  "urls": ["https://example.com/small-thumb-250x250.png"],
  "scale": 4,
  "preserveAlpha": true,
  "autoOrient": true,
  "outputFormat": "png",
  "createZipArchive": false,
  "maxImages": 25,
  "maxTotalChargeUsd": 0.25
}
```
