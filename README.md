# StructMint B2B & Remote Jobs Automation Kit (Live Apify Storefront · `n8n` + `Make` + MCP + TypeScript SDK)

[![Storefront](https://img.shields.io/badge/Apify_Store-Live_B2B_Extractors-10B981?style=flat-square)](https://apify.com/structmint)
[![Dify Marketplace](https://img.shields.io/badge/Dify_Marketplace-Official_Plugin-2563EB?style=flat-square)](https://marketplace.dify.ai/plugin/structmint/structmint_automation)
[![Glama MCP](https://glama.ai/mcp/servers/stqnbapxao-source/structmint-b2b-automation-kit/badges/score.svg)](https://glama.ai/mcp/servers/stqnbapxao-source/structmint-b2b-automation-kit)
[![Grok Build Directory](https://img.shields.io/badge/Grok_Build-Live_MCP_Plugin-111827?style=flat-square)](https://grok-build.directory/plugins/structmint-media-pdf-audio-sheets-mcp)
[![HF Space Playground](https://img.shields.io/badge/Hugging_Face_Space-Live_MCP_Playground-F59E0B?style=flat-square)](https://huggingface.co/spaces/Structmint/b2b-automation-mcp-playground)
[![ClawHub](https://img.shields.io/badge/ClawHub-4%2F4_Public_Skills-EA580C?style=flat-square)](https://clawhub.ai/stqnbapxao-source/skills/structmint-automation)
[![agentskill.sh](https://img.shields.io/badge/agentskill.sh-4%2F4_Live_%C2%B7_Security_100-0F766E?style=flat-square)](https://agentskill.sh/@stqnbapxao-source)
[![Security: A — Skills Directory](https://www.skillsdirectory.com/api/skills/stqnbapxao-source-structmint-pdf-ocr-tables/badge)](https://www.skillsdirectory.com/skills/stqnbapxao-source-structmint-pdf-ocr-tables)
[![Agensi](https://img.shields.io/badge/Agensi-Live_Skill_v2.1-0EA5E9?style=flat-square)](https://www.agensi.io/skills/structmint-media-pdf-automation)
[![MCP Catalog](https://img.shields.io/badge/MCP_Catalog-Listed_Live-7C3AED?style=flat-square)](https://mcpcatalog.dev/servers/structmint-automation-mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](./LICENSE)
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/stqnbapxao-source-github-io-structmint-blue-ocean-benchmarks-bb429140/badge.svg)](https://www.tensorblock.co/mcp/servers/stqnbapxao-source-github-io-structmint-blue-ocean-benchmarks-bb429140)


> **Works with Apify's Free `$5/mo` Platform Allowance (approximate volume equivalents — ~2,000 OCR pages · ~1,400 Lighthouse audits · ~900 min local Whisper `tiny`/`base` · ~625 AI 2x/4x upscales — varying by selected Actor, model/tier, and run start overhead) · Zero Personal PII · Transparent Pay-Per-Event Pricing · Built-in `?maxTotalChargeUsd` Guards · [Live 0-Token MCP Tester](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/) · [Hugging Face Space Playground](https://huggingface.co/spaces/Structmint/b2b-automation-mcp-playground)**

Production-ready **MIT open-source Remote Streamable HTTP (`https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp` · SEP-1649 [`/.well-known/mcp/server-card.json`](https://structmint-mcp.denkiz-aurora-web.workers.dev/.well-known/mcp/server-card.json)) & zero-dependency `npx` stdio MCP server** ([`packages/mcp-server/`](./packages/mcp-server/), root [`Dockerfile`](./Dockerfile), and [`glama.json`](./glama.json), rated **`92%` Discovery & `A` Tool Quality (`8/8` Grade `A` tools, `v0.1.1`) on [Glama](https://glama.ai/mcp/servers/stqnbapxao-source/structmint-b2b-automation-kit)**, **Healthy (`100%` Profile, `3.9/5` Grade A)** on [Glama Connectors](https://glama.ai/mcp/connectors/io.github.stqnbapxao-source/structmint-media-pdf-mcp), published in the **[Official MCP Registry (`v1.2.4`)](https://registry.modelcontextprotocol.io/v0/servers?search=structmint)**, **[MCP Catalog](https://mcpcatalog.dev/servers/structmint-automation-mcp)**, **[Agensi (`v2.1.0`)](https://www.agensi.io/skills/structmint-media-pdf-automation)**, **[ClawHub (`4/4` Public Skills)](https://clawhub.ai/stqnbapxao-source/skills/structmint-automation)**, **[agentskill.sh (`4/4` Live, `Security 100`)](https://agentskill.sh/@stqnbapxao-source)**, **[SkillsDirectory (`Grade A 100/100`)](https://www.skillsdirectory.com/skills/stqnbapxao-source-structmint-pdf-ocr-tables)**, and **[Grok Build Directory](https://grok-build.directory/plugins/structmint-media-pdf-audio-sheets-mcp)**), **Official [Dify Marketplace Plugin](https://marketplace.dify.ai/plugin/structmint/structmint_automation)** (`structmint/structmint_automation`), **`n8n` & `Make` automation templates**, **Zero-PII JSONL sample datasets**, and a **compiled TypeScript SDK** (`@structmint/b2b-automation-kit`) for [**apify.com/structmint**](https://apify.com/structmint).

---

## Try a sample or use your own data

| Task | Try a small sample | Use your own data |
| --- | --- | --- |
| Merge duplicate catalog rows | [Preview matching groups in your browser](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#catalog-csv) · [Run the Apify sample](https://apify.com/structmint/dataset-lead-dedupe-normalizer/examples/deduplicate-ecommerce-product-catalog-csv-xlsx) · [Preview the Excel result](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#catalog-example-output) | [Prepare a supplier CSV or copied cells](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#catalog-csv) |
| Deliver an image ZIP by SKU | [Inspect a WebP ZIP and manifest locally](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/catalog-delivery.html) · [Request a five-link check](https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/issues/2) | [Prepare a capped trial with Bulk Media](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/catalog-delivery.html#catalog) |
| Download or convert product images | [Resize one product image to WebP](https://apify.com/structmint/bulk-file-media-downloader/examples/catalog-product-images-resize-webp-strip-exif) · [Preview the one-image ZIP](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#bulk-store-example-output) | [Choose images from a Shopify or supplier CSV](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#shopify-csv) |
| Transcribe a podcast | [Prepare a 12-second clip with a $0.01 cap](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#audio-clip-example) · [Preview the captions](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#audio-example-output) | [Estimate and prepare a podcast run](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#audio-cost) |
| Extract tables from a text-based PDF | [Run a two-page fee schedule](https://apify.com/structmint/pdf-structured-tables-watch/examples/extract-pdf-tables-to-json-csv) · [Preview the first table as CSV](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#pdf-example-output) | [Extract tables from a public PDF](https://apify.com/structmint/pdf-structured-tables-watch) · [Compare two editions](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#pdf-edition-compare) |
| Read a PDF with digital and scanned pages | [Copy the two-page benchmark input](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#ocr-hybrid-sample) | [Extract text and Markdown from your PDF](https://apify.com/structmint/pdf-image-ocr-text-extractor) |

For the small Apify samples above, set **Run options → Maximum cost per run** to **$0.01** before you start. If you change the input or run options, check the estimate for the new batch.

In the browser preview, choose **Try two sample supplier CSVs**. With `Supplier` and `sku` selected, the two North rows match and South stays separate. Clear `Supplier` to see all three inputs match on `00105`. The preview runs locally. [Try the same match keys in local MCP](#preview-catalog-matches-in-local-mcp), or use the capped Apify sample to produce a workbook.

Using a StructMint skill from a directory? [Copy a capped WebP example for your MCP connection](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#bulk-webp-mcp-sample) and use the live tool schema when configuring a different tool.

### StructMint MCP fields

| Tool | Input fields |
| --- | --- |
| `structmint_transcribe_audio_podcast` | `mediaUrls` for files or `rssFeedUrls` for feeds. Both take arrays. Set `maxEpisodesPerFeed: 1` for a first feed run. |
| `structmint_ai_image_upscaler_2x_4x` | Public image URLs in `urls` and a number in `scale`, either `2` or `4`. |
| `structmint_pagespeed_lighthouse_cwv_auditor` | Public page URLs in `urls` and `strategy` set to `mobile` or `desktop`. |

On the StructMint gateway or stdio server set `maxTotalChargeUsd` at the top level of the tool arguments. On the Apify OAuth server use the selected Actor’s input schema and set the cap in `callOptions.maxTotalChargeUsd`.

## Live Community Benchmarks & Open Edge-Case Challenges

We benchmark our Actors openly against nasty public edge cases submitted by developers, publish honest Before/After pass/fail numbers, and ship fixes within hours:

| Tool | Verified Cloud Benchmark | Open Edge-Case Challenge |
|---|---|---|
| **PDF Structured Tables & Watch (`v1.1`)** | **15/16 PASS** on `pdf-slice` fixtures (merged banners, 2-col order, Persian RTL `0→100%`, 120p in `214 ms / 1.44 MB` heap, scanned diff-gating) + **2/2 exact cell diffs** on swapped `(section, local_code)` PDFs (`~$0.00013` compute) | [Issue #1 — Drop tricky public PDFs](https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/issues/1) |
| **Bulk File & Media Downloader (R2/S3/WebP)** | `2.80s` @ `1024 MB` (`$0.000206` compute), PNG→WebP `-96.1%`, streaming `ARCHIVE.zip`, `2/2` SHA-256 skip, `octet-stream` PDF fix | [Issue #2 — Drop tricky public asset URLs](https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/issues/2) |
| **Audio & Podcast Transcriber (`v1.0.5`)** | **59.1-min LibriVox stress test:** `8,678` words, `691` segments, `46` RAG chunks, `755 MB` peak RAM via 5-min WAV chunking (`$0.159` compute) + BYOK Groq/OpenAI/Deepgram + native `LIMITED_PERMISSIONS` Dataset `Add integration` | [Issue #3 — Drop tricky public RSS / audio](https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/issues/3) |
| **Lead / List Deduplicator & Normalizer** | **10,000 input rows → 7,200 rows** in both `OUTPUT.csv` and native `OUTPUT.xlsx` in the verified Dec 8 sample | [Download the Excel workbook](https://huggingface.co/datasets/Structmint/pdf-tables-and-podcast-rag-eval-samples/resolve/9311f079428c1f668acbc61792ccd1f115bf5f7b/scale-proof-2026-12-08/dedupe-10k-output.xlsx) · [Issue #4](https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/issues/4) |
| **PDF & Image OCR Extractor (`v1.0.3`)** | **99.23% confidence** on 3p `scanned.pdf`; **92.40% mean token recall** across 5 skewed/hybrid/EXIF/`180°` fixtures (`100%` on `180°` scans) | [Hugging Face](https://huggingface.co/datasets/Structmint/scanned-pdf-and-receipt-ocr-benchmark) · [Kaggle Dataset](https://www.kaggle.com/datasets/structmint/scanned-pdf-and-receipt-ocr-benchmark-zero-pii) · [Kaggle EDA Notebook](https://www.kaggle.com/code/structmint/scanned-pdf-receipt-ocr-benchmark-eda-zero-pii) |
| **PageSpeed & Lighthouse CWV Auditor (`v1.0.3`)** | **12 AI & DevTools homepages** (`apify.com`, `dify.ai`, `n8n.io`, `huggingface.co`, `cloudflare.com`, `stripe.com`, `linear.app`, `posthog.com`, `glama.ai`, etc.) with mobile and desktop results from the benchmark | [Hugging Face](https://huggingface.co/datasets/Structmint/ai-devtools-core-web-vitals-2026) · [Kaggle Dataset](https://www.kaggle.com/datasets/structmint/ai-and-devtools-core-web-vitals-benchmark-2026) · [Kaggle EDA Notebook](https://www.kaggle.com/code/structmint/2026-ai-devtools-core-web-vitals-benchmark-eda) |

### Estimate the December 8 scale examples

These estimates apply the listed Apify event prices to the verified workloads. Choose your tier and set the cap for the next run before submitting it. [Apify event pricing](https://docs.apify.com/actors/monetize/pay-per-event).

| Verified workload | Free | Bronze |
|---|---:|---:|
| [50 images to WebP ZIP](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#bulk-media-cost) at 2 GB with one 10 MiB storage block | $0.16760 | $0.16250 |
| [7,200-row Excel and CSV](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#dedupe-cost) at 1 GB, with 1,166 Dataset items published under the run's $0.35 cap | $0.34985 | $0.34985 |
| [59-minute LibriVox audio](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#sample-outputs) at 4 GB, 60 billed minutes, and one RAG pack | $0.34020 | $0.33920 |

Publishing all 7,200 rows to the Dataset at 1 GB costs an estimated **$2.16005** on Free or Bronze. Enter a maximum cost per run of **$2.17** or more. The capped benchmark still produced both complete exports. Check the Dataset count before passing it to another workflow. [Download the benchmark Excel and CSV](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#dedupe-scale-output).

---

## Native Apify `Add integration` (`LIMITED_PERMISSIONS`) & Transparent Batch Cost Guide

Connect Bulk Media, Dataset Merger, Audio, or Sheets Sync after an upstream Apify Actor using **Integrations → Add integration**. Use the **Dataset Resource Picker** field in the table to give the target Actor read-only access to the incoming dataset under `LIMITED_PERMISSIONS`.

| Flagship Post-Processing Actor | Native `Add integration` Input (`READ`-Only) | Transparent Per-Batch Cost Guide |
|---|---|---|
| **[Bulk File & Image Downloader](https://apify.com/structmint/bulk-file-media-downloader)** (`bulk-file-media-downloader`) | `sourceDatasetId` (`{{resource.defaultDatasetId}}`) + `urlFieldPaths` | **`$0.34005` on Free** for 100 downloads converted to WebP, 20 MiB sent to S3/R2, no Apify file storage, and 1 GB memory. [Estimate your batch](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#bulk-media-cost). |
| **[Dataset Deduplicator & CSV/Excel Exporter](https://apify.com/structmint/dataset-lead-dedupe-normalizer)** (`dataset-lead-dedupe-normalizer`) | `sourceDatasetIds: ["{{resource.defaultDatasetId}}"]` | **`$1.80005` on Free or Bronze** for 6,000 cleaned output rows and Actor start at 512 MB. CSV and native Excel are included. |
| **[Audio & Podcast Transcriber](https://apify.com/structmint/audio-podcast-transcriber)** (`audio-podcast-transcriber`) | `sourceDatasetId` (`{{resource.defaultDatasetId}}`) + `audioUrlField` for [RSS Normalizer output](#connect-rss-normalizer-to-audio-in-apify) | For one 60-minute file at 2 GB on Free or Bronze, Actor events total **`$0.33010`** with local Whisper `tiny`/`base` or **`$0.15010`** with BYOK. Optional RAG adds an Actor charge. BYOK provider usage is billed by the provider. |
| **[Google Sheets Dataset Sync](https://apify.com/structmint/google-sheets-dataset-sync)** | `sourceDatasetId` (`{{resource.defaultDatasetId}}`), `operationMode: "export_service_account"`, and `dryRun: true` for preview | [Preview two rows before writing to a sheet](#preview-an-apify-dataset-for-google-sheets). |

Download the [sample Excel, CSV, WebP ZIP, and Whisper captions](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#sample-outputs) produced from the public demo inputs.

[Prepare your own CSV files for Excel](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#catalog-csv) in the browser. **Try two sample supplier CSVs** shows how one SKU remains separate between suppliers before you start an Actor. For your own supplier exports, select the files together. Columns align by header name even if they appear in a different order. Choose the columns that must match together and preview the output rows and Actor charges before copying the input. Select `Supplier` and `sku` if suppliers can reuse the same identifier, or `sku` and `Image Src` to keep distinct photos for the same SKU.

When two matching rows contain different values, choose whether the most complete row, an earlier row, or a later row takes priority. Check the merge order shown for multiple files. For example, prefer later rows when your latest supplier export is last and should supply the current price. Other rows can still fill empty cells. This setting travels with the workbook JSON. If you start with Excel, copy cells with headers and choose **Tab (copied cells)** or save the worksheet as **CSV UTF-8**. Check that SKUs keep their leading zeros before copying the input for `OUTPUT.xlsx`.

Already have Apify Datasets? Open [Merge Datasets to Excel](https://apify.com/structmint/dataset-lead-dedupe-normalizer/examples/merge-multiple-apify-datasets-to-excel-xlsx) and select them with the Resource Picker. Set **Deduplication Key Fields** to the supplier column and SKU if suppliers reuse SKUs. Turn on **Case-Sensitive Key Matching** if codes such as `AB-1` and `ab-1` are different products. Estimate the charge cap for the expected output rows.

### Turn a catalog CSV into a WebP ZIP

Use the [three-row sample CSV](./samples/catalog-product-images.csv) to test a catalog that has two distinct photos for the same SKU and one duplicate row. To use prefilled input, open the [CSV and JSON example](https://apify.com/structmint/dataset-lead-dedupe-normalizer/examples/merge-csv-json-urls-normalize-columns), keep the $0.01 cap at 512 MB, and confirm the run's Dataset contains two rows before continuing to step 2. If you already have a plain list of unique image URLs, paste it directly into [Bulk Media](https://apify.com/structmint/bulk-file-media-downloader) to run one Actor.

1. In [Dataset Merger](https://apify.com/structmint/dataset-lead-dedupe-normalizer), paste the CSV into **Inline CSV Text** (`csvText`). The supplied CSV takes precedence over the built-in catalog sample. Select **Universal Dataset Mode** and set the key fields to `sku` and `Image Src`. Enable **Case-Sensitive Key Matching**, turn off **Canonicalize URLs When Deduplicating**, and use **Apify Dataset Only (JSON)**. Run once and check for two output rows. The paired key keeps both photos for one SKU and removes the repeated URL for that SKU.
2. Open the [WebP ZIP task](https://apify.com/structmint/bulk-file-media-downloader/examples/bulk-image-downloader-webp-optimizer) and choose the resulting Dataset under **Source Apify Dataset**. The selected Dataset takes precedence over the built-in image sample. Set **Dataset URL Field Paths** to `Image Src`, or use the exact image column header in your own CSV. Enable image optimization, choose WebP, set the width to `1200`, enable the streaming ZIP, and set **Maximum Files to Process** to `2` for this sample. Check the maximum charge in each Actor's run options before starting it.
3. In the Bulk Media run, check for two downloaded rows and download `ARCHIVE.zip` from **Key-value store**. The sample processed in this configuration has an estimated Actor charge of **$0.00980 on Free** or **$0.00950 on Bronze** across both Actors. This assumes two output rows, two WebP conversions, one started 10 MiB storage unit, and both run starts.

Before passing a real batch downstream, compare `OUTPUT.data.uniqueCount` with the row count of the run's default Dataset. A successful Dedupe run can produce a complete Excel file while the charge cap limits the Dataset rows visible to Bulk Media. In [the n8n workbook template](./workflows/n8n/17-catalog-csv-to-excel-dedupe.json), connect Bulk Media or Sheets to the true output of **Complete Dataset?** and map `sourceDatasetId`. This branch requires a verified nonempty Dataset with the same count as the workbook. To check an existing run without downloading its workbook, use [workflow 18](./workflows/n8n/18-dedupe-dataset-readiness.json) and copy `sourceDatasetId` when **Dataset Readiness** returns `READY`. When **Dataset Readiness** returns `INCOMPLETE`, **CSV From Existing Run** checks the original run for `OUTPUT.csv`. If `csvStatus` is `AVAILABLE`, download that file from **Storage → Key-value store** or use its authenticated `csvRecordUrl`. Compare the CSV row count with `expectedRows` and [prepare image URLs from the saved CSV](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#shopify-csv). If the lookup returns `NOT_FOUND` or `UNVERIFIED`, check the original run for an Excel export before starting another run.

In [Bulk Media workflow 10](./workflows/n8n/10-bulk-media-downloader-webp-to-r2-s3.json), paste the verified `sourceDatasetId` into **Media Source Config** and enter the image column, such as `Image Src`, in `datasetUrlFields`. Put each field path on its own line. When the Dataset ID is set, the workflow sends that Dataset alone. Give each catalog a stable watch key. Set `maxFiles` to the intended batch size from 1 to 50,000 and estimate the charge cap separately. The default queues up to 1,000 unique URLs. If the receipt reports `FILE_LIMIT`, keep the ZIP from that run and check `fileLimit` for the discovered count and queue limit. Split the remaining URLs into a separate batch before starting another run. The Actor needs read access to the source. If the Dataset cannot be read, select it with the Resource Picker in Apify Console, then use **Manual Recovery Config** with the resulting run ID.

For a recurring catalog, save the Dataset Merger input as a task. In that task's **Integrations**, add Bulk Media and set **Start when** to **Run succeeded** once you have verified that the Dedupe cap can deliver the full Dataset for the catalog. This trigger checks run status and can forward a partial Dataset if a later batch hits the cap. Keep the manual check for batches with uncertain size. Set `sourceDatasetId` to `{{resource.defaultDatasetId}}`, keep `urlFieldPaths` set to your image column header, and set the file limit and maximum charge for the real batch. Use one downstream trigger for the catalog. [Apify integration guide](https://docs.apify.com/integrations/actors).

#### Shopify product images from CSV

For a supplier CSV, open **Use a supplier image column** in the [image ZIP tool](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#shopify-csv) and enter the header that contains one public image URL per cell. Select **Semicolon** for a semicolon-separated export or **Tab (copied cells)** for pasted worksheet cells. A first-line Excel `sep=` declaration takes precedence. Use the same header and separator when preparing another batch or mapping the ZIP to product SKUs.

For a ZIP of the images, open the [Shopify CSV tool](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#shopify-csv). Choose original files for a backup or WebP for web delivery. The tool reads your export in the browser, keeps one copy of each image URL and builds JSON for one Bulk Media run. Choose a 5- or 10-image sample, set a custom batch size from 1 to 50,000, or select all eligible images. The event cap defaults to $0.25. For a larger batch, provide the successful sample run’s **OUTPUT** summary from **Storage → Key-value store**, using the same archive format and similar images. Select your Apify plan. The estimate and smaller-batch button use its event rates and the sample’s billed storage bytes at 1 GB. Without a summary, the estimate includes one 10 MiB block. Paste the JSON into the Actor input and set the same cap in **Run options → Maximum cost per run**.

For later batches, keep the Output JSON export next to its ZIP and select all earlier exports in the tool. Export every row with **All fields** from the run that produced each ZIP. When you select the ZIPs too, the tool compares each ZIP's file list with the paths in the export before preparing the next batch. It skips images covered by those ZIPs and lets you download one product-to-ZIP CSV that identifies the matching export for each image. The map keeps product image positions and alt text when those columns are present in Shopify's original export. Save the original Products CSV alongside your ZIP files and use the map to find each image before restoring media in Shopify.

In **Match ZIP files to Shopify products**, enter your minimum width and height to add a size check to the same CSV. Review **Below minimum** for images where at least one measured dimension falls short. **Unknown** covers files left unmeasured by the Actor or absent from the selected ZIPs. The check uses the stored file's dimensions, which may differ from the source image after resizing. To verify one downloaded backup, select that ZIP and its corresponding Dataset JSON. The CSV includes a **ZIP listing** column showing paths present or missing from the file listing.

If an exported WebP is too small, check the source image first. If the source is also too small, [try 2× upscaling on one image](https://apify.com/structmint/ai-image-upscaler-2x-4x-batch/examples/ai-image-upscaler-2x-ecommerce-photos) with a **$0.01** Actor event cap at 2 GB. Replace the sample URL with one public source image and compare `inputDimensions` and `outputDimensions`. Download the WebP or `ARCHIVE.zip` from the same run and inspect the result before using it in a product listing.

To estimate a larger batch, use **Estimate from a completed sample run** in the [Bulk Media calculator](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#bulk-media-cost). It uses the sample run's converted-file count and measured bytes for Apify storage and cloud uploads. Use a sample with the planned conversion and storage settings. Enter the expected download count, select the pricing tier and run memory, and review the estimate before setting the run cap.

In a Shopify product export, look for `URL handle` and `Product image URL`. Older exports can use `Handle` and `Image Src`. Extra images can have their own rows with the same handle and a blank SKU. Use the handle and image URL headers together as your Dedupe keys, then set **Dataset URL Field Paths** in Bulk Media to the exact image URL header from your export. This keeps each distinct photo in the merged dataset, even when the SKU is blank. Shopify lists the column names and explains how image rows are laid out. [Shopify CSV guide](https://help.shopify.com/en/manual/products/import-export/using-csv)

When you only need the image files, copy the image URL column, omit the header and empty cells, and paste one public URL per line into Bulk Media. Choose WebP and ZIP, then set your file limit and review the maximum run charge. [Open Bulk Media input](https://console.apify.com/actors/szxBZWVjoOwVr1MXL?addFromActorId=szxBZWVjoOwVr1MXL)

### Send one file to S3, R2 or Backblaze B2

Open [Bulk Media input](https://console.apify.com/actors/szxBZWVjoOwVr1MXL?addFromActorId=szxBZWVjoOwVr1MXL) and paste this example in JSON mode. Replace `s3Bucket` with your existing bucket and choose a fresh test prefix. Set the region and endpoint for your provider, then enter `accessKeyId` and `secretAccessKey` in the Actor's secret fields using a key with write access to that bucket.

```json
{
  "urlsText": "https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/docs/structmint-hub-screenshot.png",
  "extractFromWebpages": false,
  "maxFiles": 1,
  "optimizeImages": true,
  "imageFormat": "webp",
  "maxWidth": 1200,
  "storeInKvs": false,
  "createZipArchive": false,
  "uploadToS3": true,
  "s3Bucket": "replace-with-your-bucket",
  "s3Prefix": "structmint-test",
  "s3Region": "us-east-1",
  "s3Acl": ""
}
```

| Provider | `s3Region` | `s3Endpoint` |
| :--- | :--- | :--- |
| [AWS S3](https://docs.aws.amazon.com/general/latest/gr/s3.html) | Your bucket's region, such as `us-east-1` | Omit this field |
| [Cloudflare R2](https://developers.cloudflare.com/r2/api/s3/api/) | `auto` | Your bucket's S3 API endpoint, typically `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` |
| [Backblaze B2](https://www.backblaze.com/apidocs/introduction-to-the-s3-compatible-api) | Your bucket's region, such as `us-west-004` | Your bucket's S3 endpoint, such as `https://s3.us-west-004.backblazeb2.com` |

Set the maximum Actor charge to **$0.02** in Run options for this one-file trial. In Output, check for `status: downloaded` and use `cloudKey` to locate the WebP in your bucket. Before scaling up, estimate Actor charges for the planned batch size and check your storage provider's charges. For recurring watch runs, set a unique `watchNamespace` to keep the catalog's watch state separate. [Bulk Media cost calculator](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#bulk-media-cost)

When the images are already in an Apify Dataset, [open the Dataset-to-R2/S3 example](https://apify.com/structmint/bulk-file-media-downloader/examples/apify-dataset-to-cloudflare-r2-s3-sync) and select a Dataset you can read. Export one representative row as JSON and set **Dataset URL Field Paths** to the image field you see. Use `featuredImage` for TroveVault's documented Shopify product row, or `images[]` for a row with an array of URL strings. For Autofacts, use `medias[].url` only for an image-only Dataset. For mixed media, use a one-row test Dataset and a confirmed image path, such as `medias[0].url` when the first entry is an image. A product page URL can expand to multiple unrelated files, so turn off webpage extraction for this trial. Start with one asset you own or have permission to use. A top-level `sku` can be carried into the output. For nested variants, check your source mapping before using product images as variant images.

To send the existing result to your workflow, enter the run ID in **Manual Recovery Config** in n8n or in **Enter the existing Apify run ID** in Make. Both return `cloudBucket` and `cloudKey` for access using your bucket credential. The n8n manifest also returns `sourceSku` as text when the source Dataset has a `sku` field, and `sourceDatasetItemIndex` when the Actor reports it. Match repeated image URLs to all of their SKU rows using the original catalog and the returned `sourceUrl`. [n8n Bulk Media template](./workflows/n8n/10-bulk-media-downloader-webp-to-r2-s3.json) · [Make result reader](./workflows/make/bulk-file-media-downloader-results-make-blueprint.json)

To match uploaded images back to a Shopify catalog, select the original CSV and the run’s **All fields → JSON** export under **Match ZIP files or bucket objects to Shopify products**. Download the product-to-bucket CSV to get the reported provider, bucket and object key for each SKU. It includes existing keys reported by the Actor. If exports name different destinations for one URL, the CSV leaves the destination blank for review. [Shopify CSV tools](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#shopify-csv)

---

## Store availability — Flagship Media, Audio, Document & B2B Automation Actors

| # | Extractor | Best Used For | Transparent PPE Rate | Status & Samples |
|---|---|---|---|---|
| 1 | **Audio & Podcast Transcriber — Whisper Audio to Text, SRT & RAG** | Local pre-baked Whisper INT8 (`tiny`/`base`/`small`) + Silero VAD + **BYOK Groq/OpenAI/Deepgram** for **MP3/MP4/WAV/OGG, 1h+ Podcast RSS Watch Mode (`onlyNew: true`) & native Apify Datasets (`sourceDatasetId`)**, exporting JSON, SRT, VTT, Markdown & RAG chunks | `$0.00005` per started GB of memory at launch + `$0.0045–$0.0055` per started audio minute for local `tiny`/`base`, `$0.018–$0.02` for local `small`, or `$0.002–$0.0025` for BYOK plus provider fees. Optional RAG is billed per file. Failed, silent and watch-skipped files incur no transcription events. | **Live** · [Open Tool](https://apify.com/structmint/audio-podcast-transcriber) · [Sample MP3](./samples/sample-podcast-clip.mp3) · [Sample RSS](./samples/sample-podcast-feed.xml) |
| 2 | **Bulk File & Media Downloader (S3, Cloudflare R2, ZIP & WebP)** | Parallel download from URL lists or Apify Datasets with **sharp WebP/AVIF optimization**, **SHA-256 Watch Mode dedup**, **streaming `ARCHIVE.zip`** & direct **AWS S3 / Cloudflare R2 / Backblaze B2** sync | `$0.00005` per started GB of memory at launch + `$0.0014–$0.0018` per file downloaded and `$0.0012–$0.0015` per image optimized. Per started 10 MiB, Apify storage adds `$0.0022–$0.0025` and cloud upload adds `$0.004–$0.005`. Failed or skipped files incur no download event. | **Live** · [Open Tool](https://apify.com/structmint/bulk-file-media-downloader) · [n8n Workflow](./workflows/n8n/10-bulk-media-downloader-webp-to-r2-s3.json) |
| 3 | **PDF Structured Tables & Report-Change Watch** | Text-based PDFs (`512 MB`) to **structured JSON/CSV tables**, page-cited RAG chunks & **composite-key / series-URL report-change diffs** with scanned-page diff gating | `$0.00005` start + `$0.004–$0.006 / PDF` (`$0.01` min cap; `0` item fee when unchanged) | **Live (`v1.1`)** · [Open Tool](https://apify.com/structmint/pdf-structured-tables-watch) · [Sample Q4 PDF](./samples/public-cloud-fee-schedule-q4-2026.pdf) · [Q1 Diff PDF](./samples/public-cloud-fee-schedule-q1-2027.pdf) |
| 4 | **PDF & Image OCR Text Extractor** | Local **RapidOCR ONNX** (`99.23%` mean OCR confidence on `scanned.pdf`, 4-angle EXIF auto-rotation) + fast path for digital PDFs | `$0.00005` per run-start event + **`$0.0025 / OCR page`** (`$0.0005` per digital text page) on Free | **Live (`v1.0.3`)** · [Try the three-page scan](https://apify.com/structmint/pdf-image-ocr-text-extractor/examples/scanned-pdf-to-markdown-ocr) · [HF Benchmark](https://huggingface.co/datasets/Structmint/scanned-pdf-and-receipt-ocr-benchmark) |
| 5 | **AI Image Upscaler (2x / 4x Batch)** | Pre-baked Qualcomm **Real-ESRGAN ONNX** upscaling with overlapping tiles & RGBA alpha transparency to WebP/PNG + `ARCHIVE.zip` | `$0.00005` start + **`$0.008 / image`** (`60%` cheaper than `$0.02` competitors; `$0` errors) | **Live (`v1.0.2`)** · [Open Tool](https://apify.com/structmint/ai-image-upscaler-2x-4x-batch) |
| 6 | **PageSpeed & Lighthouse CWV Auditor** | Bulk **Google Lighthouse 12** + PSI v5 CrUX audits (`LCP`, `CLS`, `TBT`, `SEO`, `A11y`), Mobile/Desktop, Watch Mode & `OUTPUT.csv` | `$0.00005` per started GB at launch plus **`$0.0035` per completed URL/strategy on Free** | **Live (`v1.0.6`)** · [Open Tool](https://apify.com/structmint/pagespeed-lighthouse-cwv-auditor) · [2026 CWV Benchmark](https://huggingface.co/datasets/Structmint/ai-devtools-core-web-vitals-2026) |
| 7 | **Google Sheets Sync — Export, Upsert & Import** | OAuth-crash-free Apify Dataset ↔ Google Sheets sync (Service Account JSON, 1-click Apps Script Webhook, nested flatten, 429 retry) | `$0.00005` start at up to 1 GB + **`$0.005 / successful sync`** + `$0.10 / 1,000 rows written or imported` on Free | **Live (`v1.0.4`)** · [Open Tool](https://apify.com/structmint/google-sheets-dataset-sync) |
| 8 | **Sitemap Diff, Crawl Health & Security Header Audit** | Recursive XML/`.xml.gz` sitemap diff (`ADDED`/`REMOVED`/`LASTMOD_CHANGED`), `404`/redirect chains, TLS expiry & 6 OWASP headers (`A–F`) | `$0.00005` start + `$3.00–$4.50 / 1k URLs` (`$0.01` min cap; `0` item fee when unchanged) | **Live** · [Open Tool](https://apify.com/structmint/sitemap-diff-crawl-security-audit) · [n8n Workflow](./workflows/n8n/12-sitemap-diff-and-security-header-audit.json) |
| 9 | **Remote Jobs Watch & Aggregator** | Live **Jobicy + Remote OK + We Work Remotely** feeds, USD salary bounds, geo buckets & **only-new Watch Mode** (`onlyNew: true`) | `$0.00005` start + `$0.90–$1.20 / 1k` (`$0.01` min cap) | **Live** · [Open Tool](https://apify.com/structmint/remote-jobs-watch-aggregator) · [Sample JSONL](./samples/remote-jobs-watch-aggregator.jsonl) |
| 10 | **Lever Jobs & B2B Hiring Velocity API** | Public Lever boards, remote ratios & hiring velocity | `$4.00 / 1k records` (`$0` start) | **Live** · [Open Tool](https://apify.com/structmint/lever-jobs-hiring-velocity-extractor) · [Sample JSONL](./samples/lever-jobs-hiring-velocity-extractor.jsonl) |
| 11 | **Ashby Jobs & Compensation Tiers API** | Public Ashby boards, salary tiers & equity signals | `$4.00 / 1k records` (`$0` start) | **Live** · [Open Tool](https://apify.com/structmint/ashby-jobs-compensation-tiers-extractor) · [Sample JSONL](./samples/ashby-jobs-compensation-tiers-extractor.jsonl) |
| 12 | **Greenhouse Jobs & Department Signals API** | Public Greenhouse boards, department & office tags | `$4.00 / 1k records` (`$0` start) | **Live** · [Open Tool](https://apify.com/structmint/greenhouse-jobs-department-signals-api) · [Sample JSONL](./samples/greenhouse-jobs-department-signals-api.jsonl) |
| 13 | **Shopify App Store Delta & Developer Tracker** | App ratings, reviews, pricing tiers & Built-for-Shopify badge | `$5.00 / 1k records` (`$0` start) | **Live** · [Open Tool](https://apify.com/structmint/shopify-app-store-delta-tracker) · [Sample JSONL](./samples/shopify-app-store-delta-tracker.jsonl) |
| 14 | **SEC EDGAR Corporate Filings & Form D Extractor** | SEC EDGAR Form D & D/A filing notices, CIK/SIC/EIN & links | `$5.00 / 1k records` (`$0` start) | **Live** · [Open Tool](https://apify.com/structmint/sec-edgar-corporate-form-d-extractor) · [Sample JSONL](./samples/sec-edgar-corporate-form-d-extractor.jsonl) |
| 15 | **Corporate Entity Graph & Industry Signal Lookup** | Historical EU TED awards (`CC BY 4.0`), GLEIF LEIs (`CC0`), SEC filings | `$2.50 / 1k records` (`$0` start) | **Live** · [Open Tool](https://apify.com/structmint/corporate-entity-graph-lookup) |

> **605-Row German Public IT Awards Open Sample (`CPV 72`, W49 Snapshot):** Live on Hugging Face Datasets ([`Structmint/german-public-it-procurement-cpv72-sample`](https://huggingface.co/datasets/Structmint/german-public-it-procurement-cpv72-sample), `CC BY 4.0` EU TED + `CC0 1.0` GLEIF attribution, `0` personal emails or contacts) showcasing historical public-sector IT winners in Germany paired with verified LEIs.

## Live Wave-1 Data Hygiene Utilities

| # | Utility | Best Used For | Transparent PPE Rate | Apify Store Link |
|---|---|---|---|---|
| 8 | **B2B Email, MX, SPF & DMARC Verifier** | Bounce protection, alias dedup, role/disposable filtering | `$0.0005` start + `$0.75 / 1k emails` | [Open Tool](https://apify.com/structmint/b2b-email-dns-deliverability-verifier) |
| 9 | **B2B Lead Dataset Deduplicator & Normalizer** | Merge messy 10k+ CSV/JSON/CRM lists via Jaro-Winkler + canonical keys & export **`OUTPUT.csv` + native `.xlsx`** | `$0.00005` per started GB of memory at launch + **`$0.20–$0.30 / 1k cleaned output rows`** | [Open Tool](https://apify.com/structmint/dataset-lead-dedupe-normalizer) |
| 10 | **Invoice XML, Table & PDF-Text Extractor** | UBL/Peppol e-invoices, Markdown tables & subtotal math checks | `$0.0020` start + `$0.004 / document` | [Open Tool](https://apify.com/structmint/structured-document-invoice-extractor) |
| 11 | **E.164 Phone Formatter & Timezone Validator** | Offline ITU-T E.164 formatting, line types & dialing timezones | `$0.0005` start + `$0.50 / 1k phones` | [Open Tool](https://apify.com/structmint/phone-e164-region-validator) |
| 12 | **RSS, Podcast & App Store Feed Normalizer** | RSS 2.0, Atom, JSON Feed, iTunes & Apple App Reviews to JSON | `$0.0010` start + `$0.80 / 1k items` | [Open Tool](https://apify.com/structmint/rss-podcast-appstore-feed-json) |

<details>
<summary><strong>Wave-3 Held Technical Utilities (5 Actors · Scheduled After Core Demand Validation)</strong></summary>

The following 5 specialized technical utilities are currently held in staging while release capacity prioritizes live job & B2B intelligence tools:
- `domain-rdap-dns-ssl-auditor`, `tech-stack-security-header-detector`, `url-redirect-broken-link-utm-auditor`, `jsonld-opengraph-seo-schema-auditor`, `iban-vat-bic-tax-id-validator`.

</details>

---

## Installable MCP Server (Claude Desktop, Cursor, VS Code & Glama Inspector)

Run StructMint locally as a lightweight **MIT open-source stdio MCP server** ([`packages/mcp-server/`](./packages/mcp-server/), root [`Dockerfile`](./Dockerfile), and [`glama.json`](./glama.json)) built on `@modelcontextprotocol/sdk`. It exposes **all 8 flagship StructMint Apify tools** with transparent pay-per-event cost hints, built-in `?maxTotalChargeUsd` spend guards, and clean unauthenticated `initialize` + `tools/list` inspection (never crashes when `APIFY_TOKEN` is unset):

| MCP Tool | StructMint Apify Actor | Default `maxTotalChargeUsd` |
|---|---|---|
| `structmint_bulk_media_download` | [`structmint/bulk-file-media-downloader`](https://apify.com/structmint/bulk-file-media-downloader) — bulk download images/PDFs to WebP/AVIF, ZIP, S3, or Cloudflare R2 | `$0.25` |
| `structmint_dedupe_merge_dataset` | [`structmint/dataset-lead-dedupe-normalizer`](https://apify.com/structmint/dataset-lead-dedupe-normalizer) — merge & deduplicate Apify datasets/CSV/JSON and export `.xlsx`/`.csv` | `$0.25` |
| `structmint_transcribe_audio_podcast` | [`structmint/audio-podcast-transcriber`](https://apify.com/structmint/audio-podcast-transcriber) — transcribe audio/video/Podcast RSS to text, SRT/VTT, Markdown & RAG chunks | `$0.25` |
| `structmint_extract_diff_pdf_tables` | [`structmint/pdf-structured-tables-watch`](https://apify.com/structmint/pdf-structured-tables-watch) — extract & diff structured PDF tables (including rotated Form XObjects) | `$0.15` |
| `structmint_sync_google_sheets` | [`structmint/google-sheets-dataset-sync`](https://apify.com/structmint/google-sheets-dataset-sync) — import/export/upsert Apify Datasets & JSON with Google Sheets (OAuth2 or Apps Script) | `$0.15` |
| `structmint_pdf_image_ocr_text_extractor` | [`structmint/pdf-image-ocr-text-extractor`](https://apify.com/structmint/pdf-image-ocr-text-extractor) — hybrid local RapidOCR (ONNX) + digital PDF text-layer OCR to text, Markdown, boxes & RAG | `$0.25` |
| `structmint_ai_image_upscaler_2x_4x` | [`structmint/ai-image-upscaler-2x-4x-batch`](https://apify.com/structmint/ai-image-upscaler-2x-4x-batch) — local Real-ESRGAN ONNX 2x/4x batch super-resolution with RGBA alpha & WebP/PNG/JPEG/ZIP | `$0.25` |
| `structmint_pagespeed_lighthouse_cwv_auditor` | [`structmint/pagespeed-lighthouse-cwv-auditor`](https://apify.com/structmint/pagespeed-lighthouse-cwv-auditor) — bulk Google Lighthouse & Core Web Vitals (Mobile/Desktop, sitemaps, CrUX, regression watch & CSV) | `$0.25` |

### Try Online on Glama MCP Directory & Inspector

Visit the StructMint MCP listing on Glama ([`glama.ai/mcp/servers/@stqnbapxao-source/structmint-b2b-automation-kit`](https://glama.ai/mcp/servers/@stqnbapxao-source/structmint-b2b-automation-kit) · hosted connector badge: [`glama.ai/mcp/connectors/io.github.stqnbapxao-source/structmint-media-pdf-mcp`](https://glama.ai/mcp/connectors/io.github.stqnbapxao-source/structmint-media-pdf-mcp)) so you can try the server before installing it locally:

- browse the server's tools and check its quality score (`100%` Connector Profile · `3.9/5` Grade A TDQS across all 8 tools)
- test the server online using [MCP Inspector](https://glama.ai/mcp/inspector)

### Install in Claude Code

Run these commands inside Claude Code, then select an install scope in the plugin panel.

```text
/plugin marketplace add stqnbapxao-source/structmint-b2b-automation-kit
/plugin install structmint-automation@structmint-b2b-automation-kit
```

To run Actors from Claude Code, add the Apify connection from a terminal in your project directory.

```bash
claude mcp add --transport http apify-structmint 'https://mcp.apify.com?tools=fetch-actor-details,call-actor'
```

In Claude Code, open `/mcp`, select `apify-structmint`, and sign in to Apify. Start with the [one-image WebP recipe and its $0.01 cap](#apify-oauth-with-a-run-budget). You can [download the recorded ZIP](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/sample-outputs/one-webp-mcp-sample.zip) before connecting. [Claude Code plugin installation](https://code.claude.com/docs/en/plugins/install) · [Claude Code MCP setup](https://code.claude.com/docs/en/mcp)

For Claude Code, Cursor, Codex, and Antigravity, you can also install the agent skills directly.

```bash
npx -y skills add stqnbapxao-source/structmint-b2b-automation-kit
```

### Option A — Hosted Streamable HTTP Endpoint (Zero Install · Free Discovery)

Connect any Streamable HTTP MCP client directly to StructMint's Cloudflare edge gateway (`initialize` and `tools/list` return all 8 tools with **zero credentials**, plus machine-readable SEP-1649 [`/.well-known/mcp/server-card.json`](https://structmint-mcp.denkiz-aurora-web.workers.dev/.well-known/mcp/server-card.json) and our [Hugging Face Static Space Playground](https://huggingface.co/spaces/Structmint/b2b-automation-mcp-playground); supply your `APIFY_TOKEN` only when calling `tools/call`):

- **Claude Code (`.mcp.json`) / Cursor (`.cursor/mcp.json`):** (`type: "http"` for Claude Code; Cursor also accepts `"url"` directly, and VS Code `.vscode/mcp.json` uses `"servers"` instead of `"mcpServers"`)

```json
{
  "mcpServers": {
    "structmint": {
      "type": "http",
      "url": "https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_APIFY_TOKEN"
      }
    }
  }
}
```

- **OpenAI Codex (`~/.codex/config.toml`):**

```toml
[mcp_servers.structmint]
url = "https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp"
bearer_token_env_var = "APIFY_TOKEN"
```

An MCP tool call starts an Apify run and may incur charges. The hosted gateway returns `runId`, `status`, and `runUrl` after starting that run. A successful reply can include a preview of up to 1,000 dataset rows. If `itemsTruncated` is true, use `datasetItemsUrl` with your Apify token to fetch the stored rows. For file outputs such as ZIP and Excel, use `outputSummaryUrl` with the same token to open the run's `OUTPUT` record when the Actor provides one. For long runs or request timeouts, check `runUrl` or your recent Apify runs before starting the same work again.

For Dataset Merger, check `datasetCoverage` before forwarding the result to Bulk Media, Sheets, or another workflow. `READY` means the stored row count matches a nonempty `OUTPUT` summary. `INCOMPLETE` means the run can report `SUCCEEDED` while its Dataset has fewer rows. Read the requested Excel or CSV from the same run when available. With `COUNT_MISMATCH` or `UNVERIFIED`, inspect the existing run before forwarding its data. `itemsTruncated` describes the preview size only.

#### Apify OAuth sign-in

Add `https://mcp.apify.com?tools=fetch-actor-details,call-actor` as a remote HTTP MCP connection and sign in when Apify prompts you. With this connection, review pricing with `fetch-actor-details` and set `callOptions.maxTotalChargeUsd` when you use `call-actor`. Keep the returned run ID for reading the results. [Capped connection and example](#apify-oauth-with-a-run-budget).

- [Compare two PDF editions](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#pdf-edition-compare). Enter the two public PDF URLs, prepare the comparison, and use **Copy MCP arguments** at 512 MB with a **$0.02** Actor event cap.
- [Transcribe a 12-second clip](./skills/structmint-audio-whisper-rag/SKILL.md#try-the-12-second-clip-and-retrieve-the-captions). Use built-in Whisper Base at 2 GB and a **$0.01** Actor event cap, then retrieve SRT or WebVTT from the same run.
- [Try OCR on a hybrid scanned PDF](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#ocr-hybrid-sample). Copy the sample JSON into the linked Actor input and set 2 GB and a **$0.01** Actor event cap in Run options.

For the larger benchmark files, see the [customer charge estimates](#estimate-the-december-8-scale-examples) along with the recorded resource usage.

For a client that expects the individual StructMint Actor tools, add this remote HTTP MCP URL:

```text
https://mcp.apify.com?tools=structmint/pdf-structured-tables-watch,structmint/pdf-image-ocr-text-extractor,structmint/audio-podcast-transcriber,structmint/bulk-file-media-downloader,structmint/google-sheets-dataset-sync,structmint/dataset-lead-dedupe-normalizer,structmint/ai-image-upscaler-2x-4x-batch,structmint/pagespeed-lighthouse-cwv-auditor
```

See [Apify's remote client setup](https://docs.apify.com/mcp#streamable-http-with-oauth-recommended) and the [ready-to-copy presets below](#quickstart-1--split-live-mcp-configs-zero-404-errors). The Apify-hosted connection supplies its own tools for checking a run and reading stored outputs.

The direct Audio and Dataset Merger tools omit `callOptions`. Use the capped setup when you need to pass `callOptions.maxTotalChargeUsd`.

#### Apify OAuth with a run budget

Import the [OAuth configuration for capped runs](./mcp/apify_oauth_capped_runs.json) or add `https://mcp.apify.com?tools=fetch-actor-details,call-actor` as a remote connection. `call-actor` can run any Actor your signed-in Apify account can access. Select the intended StructMint Actor and confirm its price with `fetch-actor-details`.

Use these `call-actor` arguments to convert one PNG. The `input` limits the work to one file and `callOptions.maxTotalChargeUsd` sets the run budget. Review the target and budget before starting. [Recorded WebP ZIP](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/sample-outputs/one-webp-mcp-sample.zip) · [Apify run options](https://docs.apify.com/mcp#available-tools).

```json
{
  "actor": "structmint/bulk-file-media-downloader",
  "input": {
    "urlsText": "https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/assets/icons/pdf-structured-tables-watch.png",
    "extractFromWebpages": false,
    "optimizeImages": true,
    "imageFormat": "webp",
    "maxWidth": 480,
    "createZipArchive": true,
    "storeInKvs": true,
    "maxFiles": 1
  },
  "waitSecs": 0,
  "callOptions": {
    "memory": 1024,
    "maxTotalChargeUsd": 0.01
  }
}
```

Save the returned run ID and check its status with `get-actor-run`. When the run is `SUCCEEDED`, copy `storages.keyValueStores.default.id` from the run response. Use that ID to call `get-key-value-store-record` with `{"keyValueStoreId":"YOUR_STORE_ID","recordKey":"OUTPUT"}`. Open `zipArchiveUrl` from the returned JSON. You can also download `ARCHIVE.zip` from **Storage → Key-value store** in the [same Apify run](https://console.apify.com/actors/runs). Keep signed download URLs private. If the launch response times out before returning an ID, check the Actor's recent runs by time and input before submitting the same request.

#### Recover an Excel workbook or captions with Apify MCP

Call `get-actor-run` with the original `runId`. When it reports `SUCCEEDED`, take the Dataset ID from `storages.datasets.default.id` and the key-value store ID from `storages.keyValueStores.default.id`.

- **Catalog workbook.** Call `get-dataset-items` with `datasetId` and `limit: 1` to check `totalItemCount`. Read `OUTPUT` with `get-key-value-store-record`, using the store ID as `keyValueStoreId`. Compare `value.data.uniqueCount` with the Dataset total before passing rows to another workflow. The published catalog benchmark has **7,200 workbook rows** and **1,166 Dataset rows**. If the `OUTPUT.xlsx` tool response shows only the file size or type, download the workbook from the same run under **Storage → Key-value store**. An authorized API token can also download the workbook with the command below.
- **Audio captions.** Use `get-dataset-items` with `datasetId`, `limit: 1`, and `fields: "srt,vtt,markdown,kvsArtifacts"` to read one episode. For a saved file, copy its `kvsArtifacts.srtKey`, `vttKey`, or `markdownKey`, then call `get-key-value-store-record` with that `recordKey` and the run's `keyValueStoreId`. You can also download the file by that name in the same run.

```bash
# Set RUN_ID to your completed Catalog run and export APIFY_TOKEN locally.
curl --fail --silent --show-error \
  --header "Authorization: Bearer ${APIFY_TOKEN}" \
  "https://api.apify.com/v2/actor-runs/${RUN_ID}/key-value-store/records/OUTPUT.xlsx" \
  --output OUTPUT.xlsx
```

[Use Apify Console to find files from a run](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#own-run-files) · [Read a record from a run](https://docs.apify.com/api/v2/actor-run-key-value-store-record-get)

#### Use a prepaid Apify token

If you already have an Apify AGI prepaid token, connect your MCP client to `https://mcp.apify.com?tools=fetch-actor-details,call-actor`. Set its `Authorization` header to `Bearer <your prepaid token>` using your client's local secret configuration. Bulk Media, Dataset Merger and Audio Transcriber use limited permissions and are eligible for this connection. Apify's documentation lists the $1 prepaid minimum, 14-day token lifetime and non-refundable unused balance. [Apify prepaid tokens](https://docs.apify.com/agents/payments)

Use [the same capped one-image arguments](#apify-oauth-with-a-run-budget) with `call-actor`. Check your prepaid balance and the per-run cap before starting. Keep the returned run ID and use `get-actor-run` to confirm that it finished. You can retrieve results through the API with the same credential.

```bash
# Set RUN_ID to your completed Bulk Media run and export APIFY_PREPAID_TOKEN locally.
curl --fail --silent --show-error \
  --header "Authorization: Bearer ${APIFY_PREPAID_TOKEN}" \
  "https://api.apify.com/v2/actor-runs/${RUN_ID}/key-value-store/records/ARCHIVE.zip" \
  --output ARCHIVE.zip
```

For Dataset Merger, request `OUTPUT.xlsx` after selecting Excel export. For Audio Transcriber, use `get-actor-run` to find the default key-value store, then list its keys and use the caption filename from that run in the record URL. Keep a local copy before the prepaid account expires. [List record keys](https://docs.apify.com/api/v2/key-value-store-keys-get) · [Read a record from a run](https://docs.apify.com/api/v2/actor-run-key-value-store-record-get)

Using Dify? [Convert a product image to a WebP ZIP](./workflows/dify/product-image-to-webp-zip.md), [merge a catalog CSV and download Excel](./workflows/dify/catalog-dedupe-to-excel.md), [compare two public PDF editions](./workflows/dify/compare-public-pdf-editions.md), or [recover a long audio transcript from an existing Apify run](./workflows/dify/recover-audio-transcript.md).

[Check current Actor prices and set a per-run cap in Dify](https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/tree/main/packages/dify-plugin#transparent-pay-per-event-pricing--spend-guard).

### Option B — One-Command Zero-Dependency `npx` (Claude Desktop, Cursor & VS Code)

Inspect the eight Actor launch tools, the run reader, and the offline CSV preview in the prebuilt GitHub package. Tool discovery and the CSV preview need no Apify token.

```bash
npx -y https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/archive/refs/heads/main.tar.gz --list
```

Add to **Claude Desktop** (`claude_desktop_config.json`) or **Cursor** (`.cursor/mcp.json`) — for **VS Code** (`.vscode/mcp.json`), replace the top-level `"mcpServers"` key with `"servers"` and add `"type": "stdio"`. Replace `YOUR_APIFY_TOKEN` and override `maxTotalChargeUsd` per tool call whenever you want a tighter or higher spend guard:

```json
{
  "mcpServers": {
    "structmint": {
      "command": "npx",
      "args": [
        "-y",
        "https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/archive/refs/heads/main.tar.gz"
      ],
      "env": {
        "APIFY_TOKEN": "YOUR_APIFY_TOKEN"
      }
    }
  }
}
```

*(Prefer cloning? `git clone https://github.com/stqnbapxao-source/structmint-b2b-automation-kit.git && cd structmint-b2b-automation-kit/packages/mcp-server && npm ci && npm run build` and point to `packages/mcp-server/dist/index.js`.)*

#### Preview Catalog matches in local MCP

For a local trial in Claude Code, install the tested stdio package before configuring an Apify account:

```bash
claude mcp add --transport stdio structmint -- npx -y --ignore-scripts https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/archive/0bbf65b243ddea103d3db839006d92127f0c0235.tar.gz
```

Call `structmint_catalog_preview` with these arguments:

```json
{
  "csvText": "Supplier,sku,Title\nNorth,00105,Cotton Tee\nNorth,00105,Blue Tee\nSouth,00105,Tee",
  "dedupeKeys": ["Supplier", "sku"]
}
```

The tool reports three input rows, two expected groups, and the repeated key `["North", "00105"]`. Comparisons preserve letter case and SKU text. It runs inside the stdio process and makes no network requests. The Actor launch and run reader still use `APIFY_TOKEN`.

When `structmint_dedupe_merge_dataset` receives standalone comma-separated `csvText` and explicit `dedupeKeys` in generic or auto mode, the pinned stdio package checks supported keys before sending the run. If distinct keys would collapse in the current Actor, it reports the data row numbers so you can correct the values or choose different matching columns. The check covers text keys and URL keys with `normalizeUrls: false`. If the free preview's case-sensitive grouping is what you want, send `caseSensitive: true` when you launch.

#### Run or recover an Apify task

Set `maxTotalChargeUsd` as a JSON number from `0.01` to `50` in the prebuilt `npx` package. Leaving it out uses the tool's listed cap. A valid lower cap in `extraInput.maxTotalChargeUsd` also limits the launch. The package rejects invalid caps before calling Apify.

Each launch tool starts one capped Apify run and waits briefly for its result. Use `runUrl` to open the same run if `outputState` is `PENDING`, if a read fails, or if the text response shows `truncated: true`. After the run succeeds, use its **Storage → Key-value store** for a ZIP, Excel workbook or caption file. An unconfirmed launch includes the Actor run history so you can check whether the request started a run before trying again.

If a stdio tool returns a run ID, pass the receipt's `actor` and `runId` to `structmint_read_run`. For example, use `{"actor":"structmint/bulk-file-media-downloader","runId":"YOUR_RUN_ID"}`. This checks the original run's status and returns up to ten Dataset rows and any `OUTPUT` summary after success. The Audio preview includes the caption keys in `kvsArtifacts`. Use the authenticated `datasetItemsUrl` for the full Dataset and `runUrl` for stored files. [Apify Dataset API](https://docs.apify.com/api/v2/actor-run-dataset-items-get).

### Option C — Docker (Zero Local Node Setup)

Pull the published image. Docker selects the Linux AMD64 or ARM64 variant for your machine.

```bash
docker pull ghcr.io/stqnbapxao-source/structmint-mcp-server:1.1.5
```

Then configure your MCP client:

```json
{
  "mcpServers": {
    "structmint": {
      "command": "docker",
      "args": [
        "run",
        "-i",
        "--rm",
        "-e",
        "APIFY_TOKEN",
        "ghcr.io/stqnbapxao-source/structmint-mcp-server:1.1.5"
      ],
      "env": {
        "APIFY_TOKEN": "YOUR_APIFY_TOKEN"
      }
    }
  }
}
```

> Starting with Docker image `1.1.4`, each call returns `runId` and `runUrl`. Collect `items` when `outputState` is `COMPLETE`. For a pending run or a temporary read error, open `runUrl` to check the same run before submitting a new call. The default `maxTotalChargeUsd` remains `$0.25` for media, dedupe, and audio or `$0.15` for PDF tables and Google Sheets. You can override it per call.

---

## Quickstart 1 — Split Live MCP Configs (Zero 404 Errors)

Choose a remote HTTP preset and sign in to Apify when your client prompts you. If your client only supports local servers in its JSON configuration, use the Claude Desktop stdio option below.

- [Apify OAuth with a run budget](#apify-oauth-with-a-run-budget) — Configuration and example for `call-actor` with a per-run spending limit.
- [`mcp/mcp_media_audio_pdf_kit.json`](./mcp/mcp_media_audio_pdf_kit.json) — **Recommended (Media, Audio & Document AI Kit)**: `audio-podcast-transcriber`, `bulk-file-media-downloader`, and `pdf-structured-tables-watch`.
- [`mcp/cursor_mcp_b2b_core.json`](./mcp/cursor_mcp_b2b_core.json) — **Minimal B2B Core**: the 7 live flagship Remote Jobs Watch & B2B Actors.
- [`mcp/cursor_mcp.json`](./mcp/cursor_mcp.json) — Remote OAuth preset with **15 public Actors**.
- [`mcp/claude_desktop_config.json`](./mcp/claude_desktop_config.json) — Local stdio preset with the same 15 Actors. Set `APIFY_TOKEN` in your private Desktop config. To use browser sign-in instead, add the remote URL as a connector in Claude.
- [`mcp/mcp_remote_jobs_addon.json`](./mcp/mcp_remote_jobs_addon.json) & [`mcp/mcp_entity_graph_addon.json`](./mcp/mcp_entity_graph_addon.json) — Standalone single-Actor configs for `remote-jobs-watch-aggregator` and `corporate-entity-graph-lookup` (both **Live**).

---

## Quickstart 2 — Ready-to-Import `n8n` & `Make` Workflows

Import a `.json` file from [`workflows/n8n/`](./workflows/n8n/) with **Import from File**, or import a blueprint from [`workflows/make/`](./workflows/make/). Follow the template's credential instructions and review its run cap before starting.

### Install the StructMint node on self-hosted n8n

The workflow templates above use built-in n8n nodes and can be imported as-is. If your self-hosted instance allows community nodes, install the compiled [StructMint v0.1.3 release](https://github.com/stqnbapxao-source/n8n-nodes-structmint/releases/tag/v0.1.3) from GitHub. This package was checked with Node.js 24 and n8n 2.49.9.

Run these commands as the n8n service user. For Docker, use the shell inside the n8n container and its persistent data directory. Set `N8N_USER_FOLDER` in that shell to the same value used by your n8n service if you configured a custom folder.

```sh
n8n_nodes_dir="${N8N_USER_FOLDER:-$HOME}/.n8n/nodes"
mkdir -p "$n8n_nodes_dir"
npm install --prefix "$n8n_nodes_dir" --omit=peer \
  https://github.com/stqnbapxao-source/n8n-nodes-structmint/releases/download/v0.1.3/n8n-nodes-structmint-0.1.3.tgz
```

Restart n8n and select **StructMint** in the node picker. Add a **StructMint (Apify API)** credential and set the maximum charge before starting an Actor. [n8n manual installation](https://docs.n8n.io/integrations/community-nodes/installation-and-management/manual-installation)

#### Try the installed node with two catalog rows

[Import the native StructMint sample](./workflows/n8n/20-native-catalog-sample.json) on the self-hosted instance where you installed the package. In **Merge Catalog by SKU**, select your **StructMint (Apify API)** credential. Start the workflow manually. It submits two synthetic rows with SKU `00105`, merges by `sku`, requests both Excel and CSV, and sets a `$0.01` run cap.

Open the node output and keep `runId`. Use `consoleRunUrl` to check the run. Once it succeeds, download `OUTPUT.xlsx` from **Storage → Key-value store** and check that it contains one row with SKU `00105`. For `PENDING` or `STATUS_UNAVAILABLE`, check that same run before starting another. If your instance cannot load the native node, [import the built-in workbook workflow](./workflows/n8n/17-catalog-csv-to-excel-dedupe.json).

When passing Catalog output into another workflow step, check `datasetCoverage.status` for `READY` and use `datasetCoverage.sourceDatasetId`. The node checks the stored Dataset total against the run's expected output. For other coverage states, check `nextAction` for how to recover the complete file export or inspect the original run.

#### Recover the result of an existing run

With the native StructMint node, select **Read Existing Run**, use the same **StructMint (Apify API)** credential, and paste `runId` into **Existing Run ID**. The node reads the status, result preview and file links for the original run without submitting another Actor run. Open `consoleRunUrl` for the full storage view. The built-in workflows below also support recovery with the original `runId` and an Apify Header Auth credential.

- [Bulk Media](./workflows/n8n/10-bulk-media-downloader-webp-to-r2-s3.json) uses **Manual Recovery Config** to open an existing run. **Keep Bulk ZIP Receipt** returns the archive key, byte count, and `zipRecordUrl` before checking the file manifest. The receipt includes `batchStatus` even when the manifest has zero rows. If it says `BUDGET_LIMIT`, check `budgetSkippedCount` and use the ZIP for files already processed. A `NO_DOWNLOADS` receipt includes `watchSkippedCount` when available. The manifest includes that same batch status on each downloaded asset. If a read fails, the error includes the original run link. Enter that run ID in **Manual Recovery Config** to read it again. If launch returns no confirmed ID, open [Bulk Media run history](https://console.apify.com/actors/structmint~bulk-file-media-downloader/runs) from the error and check the start time before launching again. If the Dataset count differs from `OUTPUT`, use the receipt to inspect or download the ZIP from that same run.
- [Podcast transcription](./workflows/n8n/11-podcast-rss-whisper-to-rag-markdown.json) uses **Manual Recovery Config**. Open **Keep Audio Caption Receipt** for the episode’s SRT, VTT and Markdown, including runs with RAG disabled. If a format has a `recordUrl`, use it with the Apify Header Auth credential and **Response Format → File**. If it has `inlineText`, use that text as the file content. The receipt also returns `episodes[].text` for voice-note workflows. If the receipt shows `outputReadState: UNVERIFIED`, open the original run URL and check the read that failed. The receipt still lists readable captions. To check again, enter the same run ID in **Manual Recovery Config → existingRunId**. The vector step sends existing RAG chunks when both reads succeed and the available counts agree.
- [Catalog workbook](./workflows/n8n/17-catalog-csv-to-excel-dedupe.json) uses **Workbook Config** to recover `OUTPUT.xlsx` when the existing run was configured to export Excel. If a status request or workbook download fails, open the original run link in the error and check **Storage → Key-value store**. Use the original `existingRunId` to retry the read.
- [PDF Table Watch](./workflows/n8n/09-pdf-structured-tables-change-watch.json) includes the original run link in errors reading its status, `OUTPUT` or Dataset. Paste that run ID into **Manual Recovery Config → existingRunId** and select **Manual Test** to read it again. A recovered change keeps the original `digestId` for downstream deduplication.

To download a Bulk archive in n8n, add an **HTTP Request** after **Keep Bulk ZIP Receipt** when `zipRecordUrl` is present. Use `GET`, map `zipRecordUrl` as the URL, keep the same Apify Header Auth credential, and choose **Response Format → File**. The archive can also be downloaded in the matching Apify run under **Storage → Key-value store**. [n8n HTTP Request](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.httprequest/#response) · [Apify run file API](https://docs.apify.com/api/v2/actor-run-key-value-store-record-get).

### Ready & Live Today (`n8n`)
0. [`00-ats-hiring-and-disclosed-salary-tracker.json`](./workflows/n8n/00-ats-hiring-and-disclosed-salary-tracker.json) — **Ashby Salary Tiers + Lever Hiring Velocity + Greenhouse Departments** (`$0` Actor start).
1. [`01-b2b-lead-dedupe-email-phone-hygiene.json`](./workflows/n8n/01-b2b-lead-dedupe-email-phone-hygiene.json) — [Clean a small contact list](#clean-a-contact-list-in-n8n) with one credential and a $0.10 combined Actor event cap.
3. [`03-invoice-extraction-and-iban-vat-reconciliation.json`](./workflows/n8n/03-invoice-extraction-and-iban-vat-reconciliation.json) — **UBL/Text Invoice Math Extraction -> Offline EU VAT & ISO-13616 MOD-97 IBAN Check**.
5. [`05-rss-podcast-and-appstore-review-monitor.json`](./workflows/n8n/05-rss-podcast-and-appstore-review-monitor.json) — **RSS/Podcast/App Store Review Normalizer** (`6h` schedule).
6. [`06-sec-form-d-to-ats-hiring-radar.json`](./workflows/n8n/06-sec-form-d-to-ats-hiring-radar.json) — **SEC Form D Offerings -> Verified Ashby & Lever Hiring Signals**.

### Clean a contact list in n8n

[Import the contact cleanup workflow](./workflows/n8n/01-b2b-lead-dedupe-email-phone-hygiene.json). Select the same Apify Header Auth credential in each of the three HTTP nodes and run the two-record synthetic sample manually.

To try your own data, paste a JSON array of up to 50 contact records in **Lead Batch Config → recordsJson**. Each record can contain `name`, `company`, `email`, and `phone`. Set **defaultCountry** for local phone numbers and use international `+` prefixes for contacts from other countries. A phone extension such as `ext 204` stays attached.

Open **Dedupe & Normalize Leads** for the merged rows, **Verify Email MX/SPF/DMARC** for DNS checks, and **Format E.164 & Timezones** for formatted phone numbers. The event caps are $0.02, $0.05 and $0.03 respectively. If a request times out, check its Actor run history before rerunning. To merge a larger CSV or Excel-ready batch, [estimate the Dataset Merger charge](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#dedupe-cost) and export `OUTPUT.xlsx` from the Dedupe run.

### Transcribe a podcast episode from an RSS Dataset

Start with the [12-second Podcast RSS sample](https://apify.com/structmint/audio-podcast-transcriber/examples/podcast-rss-to-transcript-and-rag-chunks) to check SRT, VTT, Markdown, and a RAG chunk from one episode. At 2 GB, the estimated Free-tier Actor event charge is $0.01560. Before you start, confirm the $0.02 charge limit in your copy. For your own feed, estimate the first episode separately.

Already have output from [RSS, Atom, Podcast & App Store Feed Normalizer](https://apify.com/structmint/rss-podcast-appstore-feed-json)? Open its Dataset and check that the first row contains the episode you want in `enclosureAudioUrl`. If it appears later, use the episode's `enclosureAudioUrl` directly in the Transcriber's **Audio / Video URLs** field. To quote several selected episodes from a saved export, open **Use a saved RSS Normalizer export** in the [Audio calculator](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#audio-run-config) and paste the Dataset JSON. Review which enclosure URLs and durations were loaded before starting.

To try the first Dataset row, open the [Audio Dataset sample](https://apify.com/structmint/audio-podcast-transcriber/examples/apify-dataset-audio-media-batch-transcriber). Choose the completed RSS Dataset in **Source Apify Dataset**, enter `enclosureAudioUrl` in **Dataset Audio / Media URL Field**, and keep **Max Dataset Items to Inspect** at 1. The saved $0.01 cap is for the short clip. Set a cap for the duration of your own episode before starting. If you use JSON input, replace `YOUR_RSS_DATASET_ID` below and grant the run Read access if prompted.

```json
{
  "sourceDatasetId": "YOUR_RSS_DATASET_ID",
  "audioUrlField": "enclosureAudioUrl",
  "maxDatasetItems": 1,
  "modelSize": "base",
  "includeSrt": true,
  "includeVtt": true
}
```

Set a run charge limit after checking the episode duration with the [audio cost estimator](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#audio-cost). For a podcast feed or an Apple Podcasts show link, enter the duration of its newest episode and choose **Apple Podcasts show, RSS or Atom feed** under **Prepare Actor input for this batch**. The generated input limits the first run to one episode. For a specific Apple Podcasts episode, choose **Audio/video files or episode links** and paste the link with its `?i=` parameter. Open the run's Output to check the transcript and captions.

If you plan to keep watching that feed after the trial, enter a unique **Watch namespace** before preparing the first input. Then copy the same value to `watchNamespace` in n8n or Make and use the same Apify account. This preserves the history of successfully transcribed episodes. Review the first run's receipt before starting another run.

For built-in Whisper, open **Use this quote with Apify MCP** after preparing the input. Copy the `call-actor` arguments with the same RAM and charge cap. Keep the returned ID and use `get-actor-run` to check that run. Its Dataset row names the caption files in `kvsArtifacts`. [Connect to Apify MCP](#apify-oauth-with-a-run-budget).

For a large WAV or video, enter the largest source download size in the estimate. The Actor defaults to 150 MiB per file and supports up to 500 MiB. If the generated JSON includes `maxFileSizeMb`, use that same value in n8n **Podcast Feed Config**, or copy the JSON into the Make launch body.

In n8n, use a **built-in Whisper Tiny or Base** quote, since the template runs Whisper Base. Match the maximum duration, episode count, RAM and charge limit in **Podcast Feed Config**. Set `memoryMbytes` to `1024`, `2048`, or `4096`. Turn `includeRagChunks` off if the quote has RAG off and you only need SRT, WebVTT or Markdown. Read those files in **Keep Audio Caption Receipt**. The receipt includes billed minutes per episode, the event counts from the Actor’s `OUTPUT`, and counts for failed, silent, and previously processed episodes. Check the Apify run for the Actor-start charge. If Watch skipped an episode, use the earlier completed run for that feed and namespace to get its captions. Turn RAG on when you want the separate vector-ready output and include the per-episode RAG charge in the quote. Watch skips previously processed episodes in that namespace. To index an episode you already transcribed with RAG off, use the Markdown from that run.

To transcribe older episodes, open the feed's Dataset and copy the exact `enclosureAudioUrl` values for those episodes. The Actor selects the newest `maxEpisodesPerFeed` entries before checking Watch history, so repeating a run with a small feed limit won't advance through old episodes. In [the n8n podcast template](./workflows/n8n/11-podcast-rss-whisper-to-rag-markdown.json), enter the file URLs one per line in **Manual Recovery Config → manualEpisodeUrls**. Leave the existing run ID blank. Use the same watch namespace for the same feed and make sure no other run is active in that namespace. Set the duration and charge cap for the batch in **Podcast Feed Config**. The manual run uses the specified URLs, and the schedule uses the feed.

### Connect RSS Normalizer to Audio in Apify

Use a completed RSS Normalizer run to check that the first row contains the public audio URL and title of the episode you want. Some feeds have article rows with an empty `enclosureAudioUrl`. For a one-episode test, choose a source run whose first row has the enclosure.

From the RSS Normalizer's **Integrations → Add integration**, pick **Audio & Podcast Transcriber**. Use **Run succeeded** and paste the following in the target input. The Dataset reference comes from the source run, and `audioUrlField` tells the current Audio build to use the enclosure.

```json
{
  "sourceDatasetId": "{{resource.defaultDatasetId}}",
  "audioUrlField": "enclosureAudioUrl",
  "maxDatasetItems": 1,
  "modelSize": "base",
  "includeSrt": true,
  "includeVtt": true
}
```

Before testing with that completed run, choose a maximum charge for its episode duration and RAM. **Test integration** launches a real target run. When it finishes, find the episode in the Dataset and use `kvsArtifacts` to locate the caption files. Use one trigger for the feed if you enable recurring delivery. [Apify integration setup](https://docs.apify.com/integrations/actors) · [Estimate the Audio run](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#audio-cost).

### Switch an OpenAI BYOK audio job to built-in Whisper

OpenAI has scheduled `whisper-1` to shut down on February 26, 2027. The Audio Actor defaults to that model for OpenAI BYOK and uses its timestamped `verbose_json` response to create captions. Verify the response format and segment timestamps before using any replacement model for captions. [OpenAI retirement schedule](https://developers.openai.com/api/docs/deprecations) · [OpenAI transcription and timestamps](https://developers.openai.com/api/docs/guides/speech-to-text#timestamps).

For a quick check, [preview the three caption cues](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#audio-example-output) or [open the prefilled voice-note trial](https://apify.com/structmint/audio-podcast-transcriber/examples/voice-note-ogg-mp3-to-text-and-srt) at 2 GB and a **$0.01 cap**. The saved trial uses Whisper Base without a provider key and writes SRT, WebVTT and Markdown to the run's key-value store.

1. In the [Audio estimator](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#audio-cost), select **Built-in Whisper Tiny or Base** and prepare one representative episode. The JSON uses `byokProvider: "none"` and `modelSize: "base"`. Set the quoted Apify charge limit, RAM and run timeout. The existing [59-minute built-in Whisper run](https://console.apify.com/view/runs/ZfusjCHaTrf9o9fcR) finished in 9 minutes 5 seconds at 4 GB with a 40-minute timeout and produced SRT, VTT, and RAG output.
2. Try it with a separate test watch namespace or with Watch disabled. Check the transcript, the caption timestamps, and any RAG output used by your downstream workflow.
3. When switching a recurring job, let the old run finish before enabling the updated launcher. Use the same production `watchNamespace` to preserve previously transcribed episodes. Keep the same source and check the first new run's output before sending it downstream.

For an n8n voice-note workflow that expects `text` from its old transcription node, import [workflow 11](./workflows/n8n/11-podcast-rss-whisper-to-rag-markdown.json) and first run the short clip with RAG off. For files already reachable by Apify, connect your next step after **Keep Audio Caption Receipt**. Check that `datasetComplete` is `true`, `chargeLimitReached` is `false`, and `itemsFailed` is `0`. Split Out `episodes`, set **Destination Field Name** to `episode`, and keep `runId` and `runUrl` if needed for recovery. Pass a nonempty `episode.text` to the next node and keep your existing voice-note or CRM record ID when updating the destination. [n8n Split Out documentation](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.splitout/).

For a podcast summary with timed quotes, pass `episode.segments` from the same receipt. Each Whisper segment carries `startSec`, `endSec`, and the original `text`. These timestamps are available with RAG disabled. If the saved run has no segment list, use its SRT or VTT file.

### Featured Live Workflows (`Audio/Podcast Whisper`, `Bulk Media S3/R2/WebP`, `PDF Tables Watch` & `Remote Jobs Watch`)
- **n8n (Catalog CSV to Excel):** [`17-catalog-csv-to-excel-dedupe.json`](./workflows/n8n/17-catalog-csv-to-excel-dedupe.json) — connect a Header Auth credential and try the two-row SKU sample. To use your [CSV preview](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#catalog-csv), paste **Copy workbook JSON** into `workbookInputJson` in **Workbook Config**. Leave `csvText` and `publicCsvUrl` empty, and enter your selected cap in `maxTotalChargeUsd`. The JSON keeps the matching columns and row priority. Download `OUTPUT.xlsx` from the last node's Binary tab. The JSON tab shows workbook rows and published Dataset items separately. [Estimate your batch](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#dedupe-cost) before changing the sample's $0.01 cap. Use an existing Apify run ID to recover its workbook without starting another run.

  Before launch, the workflow checks pasted CSV for malformed rows, missing or duplicate headers, and distinct exact-match keys that the current Actor would combine. For `publicCsvUrl`, download the CSV and use the preview before submitting its URL.

  For manual setup, enter `csvText` or `publicCsvUrl` in **Workbook Config**. When the same SKU has multiple photos, enter `sku` as `dedupeColumn` and `Image Src` as `additionalDedupeColumns`. Put each additional header on its own line. The template uses the CSV preview's matching rules by default. It trims surrounding spaces and preserves letter case and URL parameters. A catalog with two distinct image URLs and one repeat for SKU `00105` yields two workbook rows. If your catalog treats case variants as one key, set `caseSensitive` to `false`. To match canonical URLs, set `normalizeUrls` to `true`. In **Workbook Config**, set `survivorship` to the row priority you want. `most-complete` is the default. Use `first-seen` for earlier rows and `last-seen` when the latest supplier data comes last.
- **n8n Google Sheets Upsert:** [`13-google-sheets-dataset-upsert-sync.json`](./workflows/n8n/13-google-sheets-dataset-upsert-sync.json) syncs an Apify Dataset through a private saved task. Start with a [manual dry run and a stable key](#keep-the-same-google-sheets-row-across-syncs).
- **n8n (Scanned PDF & Receipt OCR):** [`14-scanned-pdf-ocr-markdown-extract.json`](./workflows/n8n/14-scanned-pdf-ocr-markdown-extract.json) — select the same Header Auth credential in the three HTTP nodes and try the pinned three-page scan at 2 GB with a $0.01 charge cap. The sample estimates $0.00760 on Free or $0.00610 on Bronze. For your files, set `urlsText` and `maxTotalChargeUsd` in **Target PDF / Receipt URLs**. The workflow returns Markdown and RAG Dataset rows with an Apify run link. Download the combined `OUTPUT.md` from the same run's key-value store. If waiting or reading fails, enter the run ID in **Manual Recovery Config** to read the existing result. [OCR benchmark](https://huggingface.co/datasets/Structmint/scanned-pdf-and-receipt-ocr-benchmark).
- **n8n (Featured — AI Image Upscaler 2x/4x):** [`15-ai-image-upscaler-2x-4x-batch.json`](./workflows/n8n/15-ai-image-upscaler-2x-4x-batch.json) — **Real-ESRGAN ONNX Batch Upscaler** with RGBA alpha preservation & WebP/ZIP export (`$0.008/image`).
- **n8n (Featured — Core Web Vitals Watch):** [`16-pagespeed-lighthouse-cwv-regression-watch.json`](./workflows/n8n/16-pagespeed-lighthouse-cwv-regression-watch.json) keeps the run ID while Lighthouse audits and archives verified metrics in Google Sheets. Set the same Apify Header Auth credential in all four Apify HTTP nodes. If a run times out or a downstream write is uncertain, paste its ID into **Manual Recovery Config** and use **Manual Test Trigger** to read its receipt and CSV link without starting another audit or sending Sheets or Slack updates. If the start returned no ID, check [Apify Runs](https://console.apify.com/actors/runs) for the Actor and start time before trying again. Open **Read CWV Result** for the recorded Actor-start and completed audit event counts in `chargeEvents`. An incomplete run can retain audited rows and billable events. Check the same run before deciding what remains.
- **n8n (Featured — Podcast RSS & Voice-Note Whisper RAG):** [`11-podcast-rss-whisper-to-rag-markdown.json`](./workflows/n8n/11-podcast-rss-whisper-to-rag-markdown.json) — select the same Apify Header Auth credential in all four HTTP nodes. For the first test, run **Try Sample Feed Manually** once. The imported workflow has `tryShortClip` on and the run ID and episode URLs blank in **Manual Recovery Config**. The 12-second clip uses 2 GB and a $0.01 Actor event cap. Estimated Actor event charges are $0.00560 on Free or Bronze. Open **Keep Audio Caption Receipt** for SRT, VTT and Markdown. Turn off `tryShortClip` to use the RSS path, which defaults to a $0.50 Actor event cap and imports with the schedule inactive. To resume a read, enter the existing run ID in **Manual Recovery Config**. Use `chunkId` to upsert RAG chunks from that run.
- **n8n (Featured — Bulk Media WebP + R2/S3 Sync):** [`10-bulk-media-downloader-webp-to-r2-s3.json`](./workflows/n8n/10-bulk-media-downloader-webp-to-r2-s3.json) — select the same Apify Header Auth credential in all four HTTP nodes. With **Manual Recovery Config → trySample** on and the run ID blank, **Run Sample Manually** converts one public image to WebP and saves its ZIP at 1 GB, with a **$0.01** Actor charge cap. Watch history stays untouched. Turn **trySample** off to run your configured source manually. The daily schedule always uses **Media Source Config**. Enter an existing Apify run ID to recover its ZIP and manifest with read requests only.
- **n8n (Featured — Remote Jobs):** [`08-remote-jobs-watch-only-new-alerts.json`](./workflows/n8n/08-remote-jobs-watch-only-new-alerts.json) — **Hourly Remote Jobs Watch (`onlyNew: true`)** across **Jobicy, Remote OK & We Work Remotely** with built-in source attribution. Watch mode suppresses previously delivered IDs across sequential runs of the same watch (90-day / 15,000-ID / 1.8 MB retention). Connect the true output of **Notify on Jobs or Warnings** to your notification channel. A quiet hour ends without an alert by default. Turn on **notifyEmptyFeeds** in **Digest Settings** to get an `EMPTY_FEED` notice when per-source statistics confirm a feed returned zero listings and no jobs were delivered. If `OUTPUT` or the Dataset is unreadable, the channel receives a review notice with the original run link and no unverified job rows. Use **Manual Recovery Config** with that run ID to check again. Review notices use a separate `:read-review` digest ID, so a downstream deduplication step can still send the verified digest after recovery. The digest reports delivered jobs by feed and, when `OUTPUT.perSourceStats` is present, shows which feeds were empty or unavailable and where listings were dropped.
- **n8n PDF Tables:** [`09-pdf-structured-tables-change-watch.json`](./workflows/n8n/09-pdf-structured-tables-change-watch.json) starts one run with a $0.05 Actor charge cap, retains its ID, and reports changed tables. To try two public editions at 512 MB and a $0.02 cap, [prepare the comparison JSON](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#pdf-edition-compare), paste it into `comparisonInputJson` in **Manual Recovery Config**, leave `existingRunId` empty, and run **Manual Test** once. The schedule reads a single PDF from **Watch Config** and stops if `previousPdfUrl` is still set. Select the same Header Auth credential in all four HTTP nodes. The workflow reads `OUTPUT` to distinguish a failed PDF batch from an unchanged report. A valid digest from a partially successful batch includes the number of failed PDFs. If waiting or reading fails, use **Manual Recovery Config** to read the same run. Downstream alerts can use `digestId` to recognize a recovered result. For a table with aligned text and no grid lines, set `tableStrategy` to `text` in **Watch Config** and start a fresh watch key when changing layouts. The watch baseline stores hashes by default. For public reports, enable `storeCellValuesForDiff` in **Watch Config** to include literal before-and-after cell values. For a spreadsheet lookup, [match a PDF table row to a Sheets reference](#match-a-pdf-table-row-to-a-google-sheets-reference).
- **n8n (Featured — Sitemap & Security Audit):** [`12-sitemap-diff-and-security-header-audit.json`](./workflows/n8n/12-sitemap-diff-and-security-header-audit.json) — **Weekly XML Sitemap Diff + 404/TLS/OWASP Header Audit (`onlyChanges: true`)**.
- **Make podcasts:** [Asynchronous launcher for full episodes](./workflows/make/audio-podcast-transcriber-async-make-blueprint.json) · [Synchronous short-clip blueprint](./workflows/make/audio-podcast-transcriber-make-blueprint.json) · [Configure the result trigger](./workflows/make/README.md#receive-the-result).
- **Make Bulk Media:** [Try a WebP and PDF ZIP with a $0.01 cap](./workflows/make/bulk-file-media-downloader-make-blueprint.json) · [Read an existing run and its ZIP](./workflows/make/bulk-file-media-downloader-results-make-blueprint.json) · [Configure ZIP delivery](./workflows/make/README.md#bulk-media-zip-delivery).
- **Make Catalog CSV:** [Start a $0.01 capped trial](./workflows/make/catalog-csv-to-excel-make-blueprint.json) · [Find an existing run's Excel workbook](./workflows/make/catalog-csv-to-excel-results-make-blueprint.json) · [Connect the workbook to your destination](./workflows/make/README.md#catalog-csv-to-excel).
- **Make PDF Tables:** [Check for changed tables](./workflows/make/pdf-structured-tables-watch-make-blueprint.json) · [Read an existing run](./workflows/make/pdf-structured-tables-watch-results-make-blueprint.json) · [Configure the watcher](./workflows/make/README.md#pdf-table-changes). For literal cell diffs on a public report, enable `storeCellValuesForDiff`, seed a new namespace and read `reportDiff.cellChanges` from the Iterator.
- **Make Remote Jobs:** [Start a capped Watch run](./workflows/make/remote-jobs-watch-only-new-make-blueprint.json) · [Read diagnostics or recover an existing run](./workflows/make/remote-jobs-watch-results-make-blueprint.json) · [Configure and run](./workflows/make/README.md#hourly-remote-jobs-watch-only-new-alerts).
- **Make Sitemap Watch:** [`sitemap-diff-security-audit-make-blueprint.json`](./workflows/make/sitemap-diff-security-audit-make-blueprint.json).
- **n8n:** [`07-eu-ted-procurement-and-lei-vendor-audit.json`](./workflows/n8n/07-eu-ted-procurement-and-lei-vendor-audit.json) — **EU TED (`CC BY 4.0`) + GLEIF LEI (`CC0`) + Local ISO-17442 MOD-97 Checksum + Historical Entity Graph Lookup**.

### Check cell order in rotated PDF tables

Use the [three-page synthetic PDF](./samples/rotated-table-reordered-text.pdf) and compare the extracted cells with the [expected rows](./samples/rotated-table-expected-rows.csv). Page 1 is upright. Pages 2 and 3 rotate the same table Form XObject by 90° and 270° while writing the cells and the words within each cell in reverse order. All three pages have a page rotation of zero. The visual rows should stay `001`, `007`, `019`, with the matching service and rate on each row.

Open the [rotated-table example](https://apify.com/structmint/pdf-structured-tables-watch/examples/rotated-and-multipage-pdf-table-extractor) to use the prefilled three-page sample. Confirm **512 MB** and a **$0.01** maximum cost before starting. To use the Actor's JSON tab, paste this input.

```json
{
  "pdfUrls": ["https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/bfa1453490f08096c74a2688a09ab1c768640026/samples/rotated-table-reordered-text.pdf"],
  "tableStrategy": "auto",
  "includeMarkdown": true,
  "watchMode": false,
  "includeRagChunks": false,
  "maxPagesPerPdf": 3
}
```

Open the Dataset item and check the `pageNumber`, `headers`, and `rows` in each `tables` entry. Compare the strings in order so leading zeros and values attached to the wrong row can be checked. You can also export the full Dataset JSON and use the [per-page cell order check](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#pdf-rotation-check). The local StructMint extractor matched all 27 data cells and all three header rows in this independent synthetic check.

To try the checker without an Apify account, download the [local extraction JSON](./docs/sample-outputs/pdf-rotation-local-output.json) and open it in the checker. It contains the observed headers and rows from running the `1.0.12` extractor source locally on the PDF above.

For an MCP client, use the [PDF skill's capped example](./skills/structmint-pdf-ocr-tables/SKILL.md#check-row-order-on-one-digital-pdf) to check the same document and retrieve the existing run's Dataset.

#### Mixed upright rows and rotated labels

[Kamal Mosadegh's one-page fixture](https://gist.github.com/kamalmosadegh/aa4f6ef8d616edfbfabd7b09c2f62d59/0242eb3d8ecad587d547aa038ca76414370a98a0) uses upright values with a vertical label in one row and another label spanning two rows. The current Apify build `1.0.12` identifies a partial table and misses the last value. In a local candidate, [the extracted CSV](./docs/sample-outputs/pdf-ruled-rotated-labels-candidate.csv) retains all three data rows, attaches `TOTAL` to A2, and records `SUBTOTAL` on A3 and A4. The fixture has no column headings, so the CSV uses `column_1` and `column_2` for the upright cells and `Rotated label` for the vertical text.

In a second local edition, only the value on A4 changed from `56.00` to `59.00`. Watch reported one changed cell using `column_1` as the row key, with zero added or removed rows. The candidate evaluation is local. Before scheduling Watch on the rotated layout, confirm that all rows and labels appear in the Dataset.

On build `1.0.12`, use `tableStrategy: "text"` to spot-check the last two prices in the original layout. Local replay kept A3 and A4 and detected the A4 change. A2 appeared as the header and the vertical labels were missing from the table.

For a PDF you cannot re-export, use [PDF & Image OCR](https://apify.com/structmint/pdf-image-ocr-text-extractor) to review the original layout. Select `ocrMode: "force_ocr"`, `dpi: 220`, `autoRotate: true`, and `includeBoundingBoxes: true`. For a one-page trial, set `maxPagesPerPdf: 1`, use **2 GB**, and set **Maximum cost per run** to **$0.01**. Estimated Free-tier Actor events for one OCR page are **$0.00260**, including start. [OCR pricing](https://apify.com/structmint/pdf-image-ocr-text-extractor/pricing).

Open `pages[].lines` in the Dataset. Compare each vertical label's Y range with the row centers, and match the prices on the right at the same height. In a local replay of OCR build `1.0.3` source, the boxes put `TOTAL` on A2 and `SUBTOTAL` across A3 and A4. The edited fixture kept those associations and changed only A4 from `56.00` to `59.00`. Use the boxes for visual review. The OCR output describes lines and coordinates, and automated Watch comparison uses the structured table route below.

If you control the PDF export, add a header row and put each label horizontally in its own column. Repeat a merged label on each row it describes. [Earlier example](./samples/upright-fee-table-before.pdf) · [Later example](./samples/upright-fee-table-after.pdf).

For a one-time comparison of these two public examples, paste the input below into [PDF Table Watch](https://apify.com/structmint/pdf-structured-tables-watch). Change the example namespace to a fresh one, use 512 MB, and set **Maximum cost per run** to **$0.02**.

```json
{
  "pdfUrls": [
    "https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/samples/upright-fee-table-before.pdf",
    "https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/samples/upright-fee-table-after.pdf"
  ],
  "tableStrategy": "auto",
  "watchMode": true,
  "watchNamespace": "upright-fee-table-change-this",
  "matchBaselineAcrossSeries": true,
  "rowKeyColumns": ["Item"],
  "storeCellValuesForDiff": true,
  "maxPagesPerPdf": 1,
  "includeRagChunks": false
}
```

In the later Dataset item, check that all three rows retain their labels. The only entry in `reportDiff.cellChanges` should be **Item A4**, **Amount**, **56.00 → 59.00**. The comparison was verified locally with the source of build `1.0.12`.

### Compare a sparse vector PDF with a scan

In this [two-page synthetic PDF](./samples/sparse-vector-and-raster-tables.pdf), both pages have the same 18 extractable characters. Page 1 has a fully populated vector grid. Page 2 paints that same grid as an image and carries a hidden text layer.

Use [PDF Table Watch](https://apify.com/structmint/pdf-structured-tables-watch) build `1.0.12` or later. Paste the input below into its **JSON** tab, keep the default 25-character floor, and set **Maximum cost per run** to `$0.01` before starting.

```json
{
  "pdfUrls": ["https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/samples/sparse-vector-and-raster-tables.pdf"],
  "tableStrategy": "auto",
  "watchMode": false,
  "includeRagChunks": false
}
```

In the Dataset item, expect one table on `pageNumber: 1`, with `Code` equal to `001` and `Fee` equal to `12.50`. `scannedPagesDetected` should be `[2]`. These expected values were checked using the local Actor service. In Watch runs, raster pages can still gate removals when the extraction cannot support a comparison.

### Check a PDF Watch result

On the PDF Watch 1.0.12 build, a recurring input with `onlyChanged: false` can return `PARTIAL_SUCCESS` and no tables when the source responds with HTTP 304. When you need the current tables, use a separate extraction with `watchMode: false`. For an existing change-alert schedule, use `onlyChanged: true`. A separate extraction starts a new run, so check its cost cap before you start.

When a code repeats across sections, use both the section and the code column as the row key. The [sample comparison by section and code](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#pdf-section-key-sample) pairs two public editions and shows how to check the two rate changes after the sections move.

If numeric footnotes renumber between editions, run the [two-page fee schedule sample](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#pdf-footnote-sample). The checked input uses `Code` as the row key and enables `ignoreNumericFootnoteMarkersInDiff`. The later edition reports one rate change on `020` and zero rows added or removed. The raw values `25.00 (2)` and `27.50 (4)` stay visible. With the option off, the comparison reports three changed cells, including the two changes to markers alone.

For a Watch that stores only hashes, keep the numeric footnote option consistent across editions. To change it, use [Compare your own PDF editions](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#pdf-edition-compare) with the last verified PDF and the new edition together. The form creates a fresh comparison namespace so both PDFs use the selected option.

To review changes in Excel, export the full Apify Dataset as JSON and open the [PDF cell CSV exporter](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#pdf-cell-export). It reads the file locally and downloads the reported cell values with their page and row key. To check that you downloaded every PDF record, also select the same run’s `OUTPUT` JSON from **Storage → Key-value store**. Import the key and value columns as text to preserve the displayed format. For added or removed rows and tables, check `reportDiff` in the Dataset. When one PDF comparison reaches 200 detailed changes, the CSV exporter flags the report limit. Review the extracted tables from both editions for a full comparison.

Keep the Apify run URL and open **Storage → Key-value store → OUTPUT** for that run. Its processing status and document counts explain what happened before you read the Dataset or repeat the request. [Apify run file API](https://docs.apify.com/api/v2/actor-run-key-value-store-record-get).

| What you see | What to check |
| --- | --- |
| `status: SUCCEEDED`, `documentsFailed: 0`, and `documentsUnchanged` accounts for the whole batch | The reports were unchanged. With `onlyChanged: true`, the Dataset can be empty. |
| The Dataset contains fewer PDF records than `OUTPUT.documentsEmitted` | Check the Dataset and the run limit before using the change report. The n8n template stops before formatting a digest and returns the existing run link. |
| `status: PARTIAL_SUCCESS` | Review the failed PDFs in `OUTPUT` even if the Dataset is empty. The n8n template includes `documentsFailed` in verified change digests. With no verified change to send, it stops with a link to the existing run for review. |
| `status: COMPLETED_WITH_ERRORS` or `NO_INPUT_URLS` | Inspect `errors`, `notes` and the original Input. A failed fetch can leave the Dataset empty. Check `urlsProcessed` against `urlsRequested` for a partial batch. |
| The later edition has `reportDiff.hasPreviousBaseline: false` or `reportDiff.diffGated: true` | Check the earlier edition, the reported reason and any unreadable pages. Review the source or [try the OCR sample for a scanned PDF](https://apify.com/structmint/pdf-image-ocr-text-extractor/examples/scanned-pdf-to-markdown-ocr). |
| The Actor’s `reportDiff.note` says it captured a new baseline after a settings change | The run skipped the cell comparison. For a one-off comparison, use the same settings on both editions in a fresh namespace. The [CSV exporter](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#pdf-cell-export) shows which entry was skipped. |

When switching an existing comparison to n8n or Make, set `watchNamespace` to the `watchStateKey` in the last verified `OUTPUT`. Preserve the series setting and table layout. Use `matchBaselineAcrossSeries: true` when successive editions use different URLs. Stop the previous launch schedule and let its active runs finish before starting the replacement. [n8n Watch template](./workflows/n8n/09-pdf-structured-tables-change-watch.json) · [Make Watch template and recovery](./workflows/make/README.md#pdf-table-changes).

### Keep the same Google Sheets row across syncs

1. Save a private [Google Sheets Dataset Sync task](https://apify.com/structmint/google-sheets-dataset-sync) in Apify with your source Dataset, target spreadsheet and tab. Set **Export via Service Account** and enter the key in the Actor's **Google Service Account JSON** secret field. The service account needs write access to that spreadsheet. [Apify task setup](https://docs.apify.com/actors/running/tasks) · [Secret input](https://docs.apify.com/actors/development/actor-definition/input-schema/secret-input).
2. Import [Google Sheets Upsert Sync](./workflows/n8n/13-google-sheets-dataset-upsert-sync.json). Select the same [Header Auth credential](https://docs.n8n.io/integrations/builtin/credentials/httprequest/#header-auth) in all six HTTP nodes with header `Authorization: Bearer <your Apify token>`. In **Configure Sheet & Dataset**, enter the task ID and the exact key column. Leave the Dataset field empty to use the task's source, or enter the ID for the current batch.
3. Run **Try Sheets Sync** with `dryRun: true`. Open the saved run URL and check `OUTPUT.csv` for the intended columns and key values. When ready, choose `maxTotalChargeUsd` in **Configure Sheet & Dataset**, then use `dryRun: false` on a test tab. Check `rowsInserted`, `rowsUpdated`, `rowsSkippedUnchanged` and `rowsSkippedBudget` in `OUTPUT`. If a launch result is unknown, **Review Recent Sheets Runs** lists up to 10 recent runs of the selected task with their start times and statuses. Compare those with the request time and use the recovery branch once you identify the original run. If the list is empty or unavailable, the launch remains unresolved. Recheck [Apify Runs](https://console.apify.com/actors/runs) for the task and time before trying again.
4. If replacing a scheduled sync, turn off the previous trigger and let its active run finish before activating the new one. Use the same task and key when you intend to update the existing worksheet.

With Service Account upsert on build `1.0.4`, a changed row can replace formula cells with their calculated values. For the first write, use a copy of the tab and check the formula bar after changing one non-key value. Keep formulas on a separate tab that references the synced rows when using this build. [Google Sheets API cell writes](https://developers.google.com/workspace/sheets/api/samples/writing#write_selectively_to_a_range).

At 512 MB, the Free-tier estimate for a successful sync of 1,000 rows is **$0.10505**, including the start and sync events. The current Actor checks budget at Free-tier rates before comparing incoming rows with the destination, so the template’s default **$0.10** admits up to **949 queued rows**. Set **$0.11** to cover 1,000 queued rows and check for a lower cap in the saved task. A preview can include rows that the same cap would skip in a live sync. [Current Sheets pricing](https://apify.com/structmint/google-sheets-dataset-sync/pricing) · [Apify run cap](https://docs.apify.com/api/v2/actor-task-runs-post)

To check an existing run, enter its ID in **Manual Recovery Config** and run **Try Sheets Sync**. **Read Sheets Result** reports the Actor mode, row counts and whether this was a preview, import, export or partial result. The recovery path reads Apify without sending another sync. Download `csvRecordUrl` with the Apify Header Auth credential. When a finished run's summary omits the CSV key, the template checks whether the CSV was saved in that run's storage. Clear the recovery ID when you intend to start a new manual run.

If a write failed, timed out or has no readable `OUTPUT`, inspect the destination tab and compare the intended rows with `OUTPUT.csv` when available before trying again. If the Actor reports an uncertain write and a batch number, start the comparison with that batch. Google may have accepted a write before the error reached Apify. For append, resend only rows you have verified are missing. For upsert, check that existing rows have the expected keys before running again.

If duplicate or missing rows persist, use the [Sheets support template](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#sheets-support-request) to share two synthetic rows, the key column, and the expected insert or update in the existing Hashnode discussion. Leave out private spreadsheet links, credentials, and customer data.

For a full-tab replacement on the current Actor, keep `watchMode` off, review the complete `OUTPUT.csv` in a dry run, and check that the run cap covers every row before enabling writes. Treat a cap-sized subset as an incomplete replacement. For recurring updates that should keep other rows, choose `upsert` with a stable key.

For example, use the string `00105` in the `sku` column as `primaryKeyColumn` in both batches. The `url` can change with tracking while the matching SKU stays the same. This template sends `valueInputOption: RAW` so Sheets stores a string SKU as text. `USER_ENTERED` can turn `00105` into numeric `105`. If you need Google Sheets to evaluate formulas from the source, select `USER_ENTERED` only after testing the key column as plain text. [Google Sheets value input options](https://developers.google.com/workspace/sheets/api/reference/rest/v4/ValueInputOption).

In a test tab, run one row with a text SKU of `00105`, change a non-key value, and run it again. Check for `rowsUpdated: 1` and `rowsInserted: 0` in the second `OUTPUT`. If the tab already contains numeric `105` for this SKU, check the original source and restore the verified text key before switching a live sync. Also check for blank or repeated keys.

To check the whole destination tab, export it as CSV and use the [Sheet key checker](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#sheets-key-audit). It reports the original row numbers for blank keys and each group of repeated keys. With exact matching, the Service Account upsert targets the first existing row with that key. Review the other rows before enabling live writes.

Add the incoming `OUTPUT.csv` in the same checker to see which keys match existing rows and which are new. A Sheets Sync `dryRun` prepares the source CSV without reading the destination tab. The browser comparison checks keys and row numbers. Google Sheets Sync still checks cell values at write time to decide whether to update a matching row.

If a URL is your only identifier, generate a separate `stableUrlKey` for incoming records and existing Sheet rows. [Compare two sample URLs in your browser](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#sheets-url-key) before choosing the key. New and existing rows must use the same rule. This JavaScript example removes common tracking fields and preserves the other query pairs, including resource IDs and repeated parameters. Use the original `url` column for the link.

In the [Sheet key checker](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#sheets-key-audit), select the original URL column and **URL without tracking parameters**. The checker withholds the comparison when a saved `stableUrlKey` is blank or differs from the original URL after tracking fields are removed. For files without the key column, use **Keys for** to copy the destination and incoming keys separately. Keep each file’s row order and test the upsert using `stableUrlKey`.

```js
const source = new URL(row.url);
const stableQuery = source.search.slice(1).split('&').filter(pair => {
  const [name = ''] = new URLSearchParams(pair).keys();
  return !/^utm_/i.test(name) && !/^(gclid|fbclid)$/i.test(name);
});
source.search = stableQuery.join('&');
const preparedRow = { ...row, stableUrlKey: source.href };
```

Use `stableUrlKey` as `primaryKeyColumn`. Dataset Merger's `normalizeUrls` groups matching URLs within one input batch and the surviving row keeps its original URL.

### Preview an Apify Dataset for Google Sheets

To try Google Sheets Sync with a single sample record, [see the preview CSV or open the prefilled example](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#sheets-example-output). Keep `dryRun: true`, set the run cap to $0.01, and check for `DRY_RUN` and `rowsSynced: 0` in `OUTPUT`. Use the steps below to preview your own Dataset.

1. In your saved Dataset Merger task, open **Integrations → Add integration**, select **Google Sheets Sync**, and choose **Run succeeded**. Open **Actor input → JSON** and paste the [preview input](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#native-sheets-preview). It maps the triggering run's default Dataset and keeps `dryRun: true`.
2. Set **Maximum cost per run** to **$0.01** for the preview. Use Apify's integration test with a past catalog run. This starts a Sheets Actor run and uses Apify resources. Keep one integration for the same source and destination while you test. [Apify integration setup and testing](https://docs.apify.com/integrations/actors#test-your-integration).
3. Open the **Sheets Sync** run, then **Storage → Key-value store → OUTPUT.csv**. Check the key values in the CSV and `status: DRY_RUN` in its `OUTPUT` summary. This preview uses up to two source rows and skips Google writes.
4. Before enabling live writes, verify that the source run delivered the complete Dataset, choose a stable key and fill the target spreadsheet, tab and Service Account secret. Keep `valueInputOption: RAW` for a text SKU with leading zeros. Adjust the row limit and charge cap for the actual batch. If you already run a schedule for the same target, stop it and let any current run finish before switching over. [Check Dataset completeness](#turn-a-catalog-csv-into-a-webp-zip) · [Choose an upsert key](#keep-the-same-google-sheets-row-across-syncs).

### Match a PDF table row to a Google Sheets reference

Use the [synthetic fee schedule](https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/samples/borderless-fees-before.pdf) to test against the reference `003`. The PDF actor accepts public document URLs. Keep private payment records in your approved document-processing workflow and use a synthetic file for this example.

1. Open [PDF Table Watch input in Apify](https://console.apify.com/actors/DCkQiVeERzDAvz1VC/input) and paste the JSON below. Set **Memory** to **512 MB** and **Maximum cost per run** to **$0.01** in **Run options**. Run once and keep the successful run ID.

   ```json
   {
     "pdfUrls": ["https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/samples/borderless-fees-before.pdf"],
     "tableStrategy": "text",
     "watchMode": false,
     "includeRagChunks": false
   }
   ```

2. Import [PDF Reference Lookup](./workflows/n8n/19-pdf-reference-lookup.json). Under **PDF Run and Lookup**, enter the run ID and paste the exact input URL above into `expectedPdfUrl`. Select the same Apify Header Auth credential in all three HTTP nodes. The workflow checks the existing run's OUTPUT first. It reads the Dataset only when the summary confirms one requested, processed and emitted PDF with zero failures. An incomplete or unavailable summary returns `REVIEW_SOURCE` with the original run link.
3. Run manually with the default reference `003` and headers `Code` and `Rate`. Check that **Match PDF Reference** returns `MATCHED`, value `19.00`, and page `1` of the sample PDF. The workflow reads the same run each time you check a different reference. Use the exact table headers for a different layout. When `expectedPdfUrl` is set and the run contains another source, the lookup returns `REVIEW_SOURCE` with reason `PDF_SOURCE_URL_MISMATCH` and the original run link.
4. Add an **If** node to send only `MATCHED` rows to [Google Sheets → Append or Update Row](https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.googlesheets/sheet-operations/#append-or-update-row). Set **Options → Cell Format → Let n8n format** to preserve text input such as `003`. Choose a unique **Column to Match On** and map the reference to it. For a sheet shared by multiple report series, use the `upsertKey` setup below. Test twice with the same run ID on a scratch tab and confirm that one row with text key `003` remains. Route zero or multiple matches, repeated Sheet references, incomplete extraction, and scan-only pages to review.

If the run status can't be read, **Verify PDF Run** reports the original run link before the workflow reads any document output. If the Dataset read fails, `PDF_DATASET_UNAVAILABLE` includes that link on the review item. Check the Apify credential or service and retry **the lookup with the same run ID**. Send only `MATCHED` items to Sheets.

To connect existing Google Sheets rows, insert **Edit Fields** after **Google Sheets → Get Row(s)** and connect it to **Validate Lookup**. Map the calculated text value for each row into `reference`, for example `{{ $json["Payment Reference"] }}`. When the reference has leading zeros, return it as text from the Sheet formula. Set `existingRunId`, `expectedPdfUrl`, `referenceColumn`, and `valueColumn` to the same values on every item. The lookup makes one set of read requests for that PDF. Use the result's own `reference` field as the destination key for a one-column lookup.

When a publisher replaces the PDF at the same URL, set `expectedPdfSha256` to the 64-character SHA-256 of your own saved copy of the intended edition. Run `shasum -a 256 report.pdf` on macOS, `sha256sum report.pdf` on Linux, or `Get-FileHash report.pdf -Algorithm SHA256` on Windows and copy just the hash. Use that same hash for every item in the lookup. The workflow compares it with the fingerprint stored in the existing run. It returns `REVIEW_SOURCE` and withholds the Sheet key when the PDF hash is missing or different. This check only reads the existing run.

If a reference repeats in different accounts or sections, set `qualifierColumn` to the exact second column header, or use `section` for the PDF table's section title. Map the calculated text value from Sheets into `qualifier`. The output returns both `reference` and `qualifier`. For one report, map a text column in Sheets to `{{ JSON.stringify([$json.qualifier, $json.reference]) }}` and match on that column. In the [public section-key sample](https://kit.chcbz.net/collections/print/pdf-section-key-after.pdf), use `Local code` and `Rate (USD)` as the headers, `001` as the reference, and `North depot` or `South depot` as the qualifier. They resolve to `12.00` and `18.00` respectively. Repeated input keys or multiple matching PDF rows go to `REVIEW_MATCH` before appending values.

For a shared Sheet, set `reportKey` in **PDF Run and Lookup** (for example, `monthly-fees`) and use the same key in **Edit Fields** for every item in a batch. Give different report series different keys. Update `expectedPdfUrl` to the exact edition you are checking. In **Append or Update Row**, create a text column backed by `upsertKey` and choose that column for **Column to Match On**. The lookup returns this key on verified `MATCHED` rows and keeps the reference, including its leading zeros. A later edition of the same report updates the same row. Start with a scratch tab, or populate the key column for existing rows before switching the matching column.

### Held Wave-3 Reference Templates (Requires Wave-3 Utilities)
- [`02-domain-rdap-ssl-and-tech-stack-enrichment.json`](./workflows/n8n/02-domain-rdap-ssl-and-tech-stack-enrichment.json)
- [`04-url-redirect-404-and-jsonld-seo-audit.json`](./workflows/n8n/04-url-redirect-404-and-jsonld-seo-audit.json)

---

## Quickstart 3 — Compiled TypeScript SDK (`@structmint/b2b-automation-kit`)

The SDK is available from the GitHub repository.

```bash
npm install https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/archive/refs/heads/main.tar.gz
```

Set `APIFY_API_TOKEN` in your environment. Save the following as `dedupe.mjs` and run `node dedupe.mjs` to merge two catalog rows and save the Excel output. The sample sets a maximum Actor charge of $0.01.

```js
import { writeFile } from "node:fs/promises";
import { StructMintClient } from "@structmint/b2b-automation-kit";

const client = new StructMintClient(process.env.APIFY_API_TOKEN);
const { runId } = await client.runWithOutput(
  "dataset-lead-dedupe-normalizer",
  {
    mode: "generic",
    dedupeKeys: ["sku"],
    exportFormat: "xlsx",
    records: [
      { sku: "00105", name: "Cotton Tee" },
      { sku: "00105", weight_g: 220 },
    ],
  },
  { maxTotalChargeUsd: 0.01 },
);
const workbook = await client.getRunFile(runId, "OUTPUT.xlsx");
await writeFile("OUTPUT.xlsx", new Uint8Array(await workbook.arrayBuffer()));
```

For a long batch, call `startRun(actorSlug, input, { maxTotalChargeUsd })` once and save the returned `runId`. After Apify reports completion, call `getRunResult(runId)` to read the dataset and optional `OUTPUT` record. Use `getRunFile(runId, "OUTPUT.xlsx")` or `getRunFile(runId, "ARCHIVE.zip")` for file bytes.

Before sending the finished Dataset Merger result to Bulk Media or Sheets, call `await client.getDedupeDatasetReadiness(runId)`. Use its `sourceDatasetId` only when the status is `READY`. The check compares `expectedRows` from `OUTPUT` with `datasetRows` from the original Dataset. It reads metadata and the summary without downloading the rows or starting another Actor. If coverage is incomplete, check the existing Excel or CSV export before rerunning. [Apify run metadata](https://docs.apify.com/api/v2/actor-run-get) · [Dataset metadata](https://docs.apify.com/api/v2/dataset-get).

If `runWithOutput` stops waiting or the result read fails, `StructMintRunError` includes the confirmed `runId`. Pass it to `getRunResult` to recover the same result. If the launch request fails before returning an ID, check the Actor's run history in Apify Console before submitting it again.

Use `watchRemoteJobs` for job monitoring.

```ts
import { StructMintClient } from "@structmint/b2b-automation-kit";

const client = new StructMintClient(process.env.APIFY_API_TOKEN!);
const { items, output } = await client.watchRemoteJobs(
  { keywords: ["software engineer"], onlyNew: true, watchStateKey: "eng-hourly", maxJobs: 25 },
  { maxTotalChargeUsd: 0.05 },
);
```

From a fresh checkout, run `npm ci` and `npm test` to rebuild and verify `dist/StructMintClient.js` + `dist/StructMintClient.d.ts`, and inspect [`samples/manifest.json`](./samples/manifest.json) plus [`samples/remote-jobs-watch-aggregator.jsonl`](./samples/remote-jobs-watch-aggregator.jsonl) for Zero-PII fixtures.

## License & Source Attributions

MIT © [StructMint](https://apify.com/structmint) · Remote job listings retain [Jobicy](https://jobicy.com/jobs-rss-feed), [Remote OK](https://remoteok.com/faq), and [We Work Remotely](https://weworkremotely.com/remote-job-rss-feed) attributions; sample public procurement rows retain EU TED `CC BY 4.0` and GLEIF `CC0 1.0` attributions.
