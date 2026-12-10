# Convert a product image to a WebP ZIP in Dify

Use the [StructMint Automation plugin](https://marketplace.dify.ai/plugin/structmint/structmint_automation) in a private Dify Workflow. This example downloads one public image, converts it to WebP and saves `ARCHIVE.zip` in the Apify run.

## Try one product image

Import the [Dify app package](https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/workflows/dify/product-image-to-webp-zip.ifpkg) or the [Workflow YAML](https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/workflows/dify/product-image-to-webp-zip.yml). Both use [StructMint Automation 0.2.1](https://marketplace.dify.ai/plugin/structmint/structmint_automation). Select your Apify credential in **Convert and ZIP**, then paste this public URL into **Product image URL** and run the workflow once. [Dify app import](https://docs.dify.ai/en/cloud/use-dify/workspace/export-import-apps).

```text
https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/docs/structmint-hub-screenshot.png
```

The Workflow limits the run to one file, resizes to at most 1200 px wide, saves the files in Apify and sets a $0.01 Actor charge cap. Automatic retries are disabled. For your own image, copy the direct URL of a public PNG, JPEG, or WebP file. Plugin 0.2.1 can select another asset, such as a logo, when given a page URL.

Use `matched_zip_entry` when `result_status` is `MATCHED`. The check compares the downloaded WebP record with the requested URL and requires a ZIP entry path. For `SOURCE_MISMATCH`, `NOT_DOWNLOADED`, `NO_WEBP_ENTRY`, or `UNVERIFIED`, follow `next_action` and check the original run. The check runs after the Actor returns, so any charge from that run still applies. The `items` output remains available for inspection. [Preview the one-image ZIP](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/sample-outputs/bulk-store-one-webp.zip).

## Get the ZIP from that run

If you have a run ID, import the [read-only Dify app](https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/workflows/dify/recover-catalog-workbook.ifpkg) or its [Workflow YAML](https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/workflows/dify/recover-catalog-workbook.yml) into a private Workflow. Set `APIFY_TOKEN` as a secret for the account that can read the run, then enter the ID. For a successful Bulk Media run, the lookup checks the ZIP key recorded in `OUTPUT`, including a custom name. With `AVAILABLE`, open `run_url` and download `artifact_key` under **Storage → Key-value store**. With `NOT_FOUND` or `UNVERIFIED`, inspect the same run's `OUTPUT` and storage before retrying. An older run can still return an exact `ARCHIVE.zip` record. For a run still processing, use the same ID again once it finishes. The recovery Workflow only reads Apify.

1. Open [Bulk Media in Apify Console](https://console.apify.com/actors/szxBZWVjoOwVr1MXL) in the account connected to Dify. In **Runs**, match the start time and URL in the **Input** tab to your Dify execution. Keep the run URL for later.
2. When that run reaches **Succeeded**, open **Storage → Key-value store** and check `OUTPUT.zipArchiveKey` for the record name. In this trial the key is `ARCHIVE.zip`. Open the ZIP and check that it contains the WebP image.
3. If Dify timed out, check the same Apify run before trying again. A run that is still processing may produce the ZIP once it finishes. [Apify run storage](https://docs.apify.com/storage/key-value-store).

Before processing a larger batch, estimate the charge for its downloads, image conversions and Apify storage, then set the file limit and charge cap for the batch. [Estimate a Bulk Media batch](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#bulk-media-cost).
