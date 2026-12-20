# StructMint Verified Benchmarks & Local-vs-Cloud Routing (`v1.4.0`)

Every benchmark metric below is backed by reproducible public fixtures on GitHub, Hugging Face, or Kaggle.

## Verified Engineering Benchmarks

| Tool / Actor | Measured Benchmark Result | Reproducible Public Evidence |
|---|---|---|
| **PDF Structured Tables & Watch (`v1.1`)** | **15/16 PASS** on `pdf-slice` fixtures (Persian RTL `0 -> 100%`, `120p` in `214 ms / 1.44 MB` heap, scanned diff-gating) + **2/2 exact cell diffs** on swapped `(section, local_code)` PDFs (`~$0.00013` compute) | [Issue #1](https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/issues/1) · [Local OSS `pdf-table-diff`](https://github.com/stqnbapxao-source/pdf-table-diff) |
| **PDF & Image OCR Extractor (`v1.0.3`)** | **99.23% mean confidence** on 3p `scanned.pdf` (`$0.00760` Free @ 2 GB); **92.40% mean token recall** across 5 skewed/hybrid/EXIF/`180°` fixtures (`100%` on `180°` scans) | [Hugging Face Dataset](https://huggingface.co/datasets/Structmint/scanned-pdf-and-receipt-ocr-benchmark) · [Kaggle Dataset](https://www.kaggle.com/datasets/structmint/scanned-pdf-and-receipt-ocr-benchmark-zero-pii) · [Kaggle EDA](https://www.kaggle.com/code/structmint/scanned-pdf-receipt-ocr-benchmark-eda-zero-pii) |
| **Audio & Podcast Transcriber (`v1.0.5`)** | **59.1-min LibriVox stress test:** `8,678` words, `691` segments, `46` RAG chunks, `755 MB` peak RAM via 5-min WAV chunking (`$0.159` compute) | [Issue #3](https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/issues/3) · [HF Eval Samples](https://huggingface.co/datasets/Structmint/pdf-tables-and-podcast-rag-eval-samples) |
| **Bulk File & Media Downloader** | `2.80s` @ `1024 MB` (`$0.000206` compute), PNG -> WebP `-96.1%`, streaming `ARCHIVE.zip`, `2/2` SHA-256 Watch skip | [Issue #2](https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/issues/2) · [Sample ZIP](./sample-outputs/one-webp-mcp-sample.zip) |
| **Dataset Deduplicator & Normalizer** | **10,000 input rows -> 7,200 rows** in both `OUTPUT.csv` and native `OUTPUT.xlsx` preserving leading-zero SKUs (`00105`) as text | [HF Workbook](https://huggingface.co/datasets/Structmint/pdf-tables-and-podcast-rag-eval-samples/resolve/9311f079428c1f668acbc61792ccd1f115bf5f7b/scale-proof-2026-12-08/dedupe-10k-output.xlsx) · [Issue #4](https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/issues/4) |
| **PageSpeed & Lighthouse CWV Auditor** | **12 AI & DevTools homepages** (`apify.com`, `dify.ai`, `n8n.io`, `huggingface.co`, `cloudflare.com`, `stripe.com`, `linear.app`, `posthog.com`, `glama.ai`, etc.) across mobile & desktop | [Hugging Face Dataset](https://huggingface.co/datasets/Structmint/ai-devtools-core-web-vitals-2026) · [Kaggle Dataset](https://www.kaggle.com/datasets/structmint/ai-and-devtools-core-web-vitals-benchmark-2026) · [Kaggle EDA](https://www.kaggle.com/code/structmint/2026-ai-devtools-core-web-vitals-benchmark-eda) |

### Estimate the December 8 scale examples

These estimates apply the listed Apify Pay-Per-Event prices to the verified benchmark workloads ([Apify event pricing](https://docs.apify.com/actors/monetize/pay-per-event)):

| Verified workload | Free | Bronze |
|---|---:|---:|
| [50 images to WebP ZIP](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#bulk-media-cost) at 2 GB with one 10 MiB storage block | `$0.16760` | `$0.16250` |
| [7,200-row Excel and CSV](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#dedupe-cost) at 1 GB, with 1,166 Dataset items published under the run's `$0.35` cap | `$0.34985` | `$0.34985` |
| [59-minute LibriVox audio](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#sample-outputs) at 4 GB, 60 billed minutes, and one RAG pack | `$0.34020` | `$0.33920` |

Publishing all 7,200 rows to the Dataset at 1 GB costs an estimated **`$2.16005`** on Free or Bronze (set cap `>= $2.17`).

## Local-vs-Cloud Decision Matrix (`Gate 1`)

| Task | Run Locally First (`$0.00` MIT OSS) | Escalate to StructMint Cloud MCP Only When... |
|---|---|---|
| PDF tables | [`pdf-table-diff`](https://github.com/stqnbapxao-source/pdf-table-diff) | Local text layer fails (`SCANNED_PDF_UNSUPPORTED` -> `structmint_pdf_image_ocr_text_extractor`) or recurring Watch diffs are needed |
| CSV / SKU dedupe | [`csv-sku-guard`](https://github.com/stqnbapxao-source/csv-sku-guard) or `structmint_catalog_preview` | Merging multiple Apify Datasets or exporting large native `.xlsx` (`numFmtId="49"`) |
| Webfont audit | [`font-fallback-audit`](https://github.com/stqnbapxao-source/font-fallback-audit) | Verifying live deployed CDN fonts via Chromium CDP (`CSS.getPlatformFontsForNode`) |
| Podcast RAG chunking | [`podcast-rag-chunker`](https://github.com/stqnbapxao-source/podcast-rag-chunker) | Source is audio/MP3/RSS without existing `.srt`/`.vtt` transcripts |
| Sitemap, TLS, OWASP & CWV | Local lint/curl on `localhost` | Auditing live deployed domains from an external clean IP with persistent Watch diffs |
