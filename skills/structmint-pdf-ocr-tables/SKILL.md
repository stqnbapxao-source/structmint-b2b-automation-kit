---
name: structmint-pdf-ocr-tables
version: 1.0.0
description: Extract clean Markdown, line-item JSON tables, bounding boxes, and edition-to-edition price diffs from scanned invoices, receipts, EXIF-rotated photos, and multi-page digital PDFs via RapidOCR ONNX + deterministic PDF table parsing on Apify ($5/mo free credit, $0 failed files).
metadata:
  openclaw:
    requires:
      env:
        - APIFY_TOKEN
    primaryEnv: APIFY_TOKEN
---

# StructMint PDF OCR & Structured Table Diff Skill

Use this skill when an agent needs to turn **scanned PDFs, supplier invoices, thermal receipts, rotated phone photos, or multi-page digital PDF catalogs** into reliable structured JSON/CSV tables, Markdown, or RAG chunks without installing PaddleOCR, Tesseract, Ghostscript, or Java locally.

## Mandatory Consent & Cost Gate

Each `tools/call` executes a Pay-Per-Event Apify Actor billed to your `APIFY_TOKEN` account (**`$5/mo` free starter credit** included on all Apify accounts — covers ~2,000 scanned OCR pages or ~800 PDF table-diff runs). Before invoking a paid run:
1. Show the user the selected tool, input PDF/image URLs, and estimated page/document count.
2. Confirm the explicit `maxTotalChargeUsd` hard spend cap (recommended `$0.10`–`$0.25` for initial tests).
3. Wait for explicit user confirmation before executing `tools/call`.

## Which Tool to Choose

| Need | MCP Tool Name | Apify Actor & Pricing (Free Tier) |
|---|---|---|
| **Scanned PDFs, receipts, rotated photos, mixed digital+scanned docs** | `structmint_pdf_image_ocr_text_extractor` | [`structmint/pdf-image-ocr-text-extractor`](https://apify.com/structmint/pdf-image-ocr-text-extractor) — `$0.0025` / OCR page, `$0.0005` / digital text-layer page, `$0.00005`/GB start (**`$0` failed/SSRF-blocked files**) |
| **Digital supplier price lists / multi-page tables & edition cell diffs** | `structmint_extract_diff_pdf_tables` | [`structmint/pdf-structured-tables-watch`](https://apify.com/structmint/pdf-structured-tables-watch) — `$0.006` / extracted PDF doc, `$0.00005`/GB start |

## Verified Capabilities & Edge-Case Handling

- **Hybrid Fast-Path OCR:** Automatically detects digital text pages (`minTextCharsPerPage`) vs scanned pages and routes only image/scanned pages to PaddleOCR v4 ONNX (`ocrMode: "auto"`).
- **Orientation & Minus-Sign Accuracy:** Supports `autoRotate: true` for upside-down/EXIF-rotated scans and preserves negative financial values (e.g., `-1,250.50`) reliably across standard business fonts.
- **Edition-to-Edition Supplier Price Diffs:** With `watchMode: true`, `onlyChanged: true`, `storeCellValuesForDiff: true`, and `rowKeyColumns`, detects exact changed SKU/unit-price rows across updated supplier PDFs and skips unchanged editions cleanly.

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

Or local pinned stdio (`#mcp-v1.2.0` / commit `fee3f3bee25e9adcf8182fd23495ac1013904580`):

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

### 1. Scanned Supplier Invoice / Receipt OCR (`structmint_pdf_image_ocr_text_extractor`)

```json
{
  "urls": ["https://example.com/supplier-invoice-scan.pdf"],
  "ocrMode": "auto",
  "autoRotate": true,
  "includeMarkdown": true,
  "includeRagChunks": false,
  "maxPagesPerPdf": 20,
  "maxTotalChargeUsd": 0.15
}
```

### 2. Supplier Price-List Table Diff (`structmint_extract_diff_pdf_tables`)

```json
{
  "pdfUrls": ["https://example.com/2026-wholesale-price-list.pdf"],
  "watchMode": true,
  "onlyChanged": true,
  "watchStateKey": "supplier-acme-pricelist",
  "storeCellValuesForDiff": true,
  "rowKeyColumns": ["SKU", "ItemCode"],
  "maxPagesPerPdf": 50,
  "maxTotalChargeUsd": 0.15
}
```
