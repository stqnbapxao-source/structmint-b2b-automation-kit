---
name: structmint-pdf-ocr-tables
description: >-
  Use when extracting tables from scanned PDFs/receipts, EXIF-rotated photos, or
  comparing multi-edition digital PDF price lists with Watch Mode baselines via
  RapidOCR ONNX or deterministic table parsing. Do NOT use on local clean digital
  PDFs when `uvx pdf-table-diff` solves the extraction or diff offline at $0.
license: MIT
compatibility: >-
  Requires StructMint MCP (Streamable HTTP or @structmint/mcp-server) and APIFY_TOKEN
  for cloud runs. Local digital PDFs should use MIT `pdf-table-diff` first.
metadata:
  author: StructMint
  version: "1.4.0"
---

# StructMint PDF OCR & Table Diff (`v1.4.0`)

## Local-First Boundary (`$0` Before Cloud)

1. Run `uvx pdf-table-diff --format json` locally first on digital PDFs (`$0`).
2. Escalate to `structmint_pdf_image_ocr_text_extractor` ONLY when local inspection hits `SCANNED_PDF_UNSUPPORTED` (needs RapidOCR ONNX + 90/180/270 rotation recovery), or to `structmint_extract_diff_pdf_tables` for persistent Watch Mode baselines across remote URLs.

## Cost Gate

Before calling either billed tool (`readOnlyHint: false`), confirm with the user:
1. Exact PDF/image URLs (or inline `base64Files`).
2. Page/document estimate and `maxTotalChargeUsd` cap (`0.01` for a 1–3 page sample).

## Tool Selection & Pricing

| Need | MCP Tool | Pricing (Free Tier) |
|---|---|---|
| Scanned PDFs, receipts, rotated photos, mixed PDFs | `structmint_pdf_image_ocr_text_extractor` | `$0.0025`/OCR page, `$0.0005`/text page (`$0` failed files) |
| Digital PDF tables & edition cell diffs (`Watch Mode`) | `structmint_extract_diff_pdf_tables` | `$0.006`/extracted PDF |

## Connection & Recovery

- **Remote MCP:** `https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp` (or `?profile=vibecoder`).
- **Stdio (`v1.4.0`):** `npx -y @structmint/mcp-server`.
- **Recovery:** If a run returns `outputState: "PENDING"`, call `structmint_read_run` (`readOnlyHint: true`) with the same `runId` instead of launching another run.

## `$0.01` Rotated PDF Trial (`call-actor` OAuth)

After explicit user confirmation of URL and `$0.01` cap:

```json
{
  "actor": "structmint/pdf-structured-tables-watch",
  "input": {
    "pdfUrls": ["https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/bfa1453490f08096c74a2688a09ab1c768640026/samples/rotated-table-reordered-text.pdf"],
    "tableStrategy": "auto",
    "watchMode": false,
    "includeRagChunks": false,
    "maxPagesPerPdf": 3
  },
  "waitSecs": 0,
  "callOptions": {
    "memory": 512,
    "maxTotalChargeUsd": 0.01
  }
}
```
