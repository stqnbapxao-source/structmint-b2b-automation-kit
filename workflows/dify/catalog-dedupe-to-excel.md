# Merge a catalog CSV in Dify and download the Excel file

Use the [StructMint Automation plugin](https://marketplace.dify.ai/plugin/structmint/structmint_automation) in a private Dify Workflow. The **Dataset Merge, Dedupe & Export** tool accepts CSV text directly, so you can test without publishing your spreadsheet. Authorize the tool with an Apify credential for the account where you want the run and its output stored.

## Run the two-row sample

[Download the Dify app package](https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/workflows/dify/catalog-dedupe-to-excel.ifpkg) or use the [Workflow YAML](https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/workflows/dify/catalog-dedupe-to-excel.yml) on a Dify installation with YAML import. Both use [StructMint Automation 0.2.1](https://marketplace.dify.ai/plugin/structmint/structmint_automation). After importing the private Workflow, select your Apify credential in **Merge catalog rows**, leave **Matching columns** at `sku`, and paste the sample into **Catalog CSV**. Automatic retry is disabled so you can check Apify after a timeout before starting another run. [Dify app import](https://docs.dify.ai/en/cloud/use-dify/workspace/export-import-apps).

```csv
sku,name,weight_g
00105,Cotton Tee,
00105,Cotton Tee,220
```

If you are adding this to an existing Workflow, add **Dataset Merge, Dedupe & Export** as a [Tool node](https://docs.dify.ai/en/cloud/use-dify/nodes/tools). Paste the CSV into **Inline CSV Text** or connect it to a text input node. Use these settings and leave the other data sources empty.

| Tool setting | Value |
| --- | --- |
| Deduplication Key Fields | `sku` |
| Deduplication Mode | **Universal Dataset Mode** (`generic`) |
| Duplicate Merge Rule | **Most Complete (Backfill Blanks)** (`most-complete`) |
| Export Format | **JSON + Downloadable Excel (.xlsx)** (`xlsx`) |
| Max Spend Cap (USD) | `0.01` |

Run the workflow once. The sample reports `input_rows: 2`, `dataset_rows: 1` and `charge_cap_usd: 0.01`. The returned row has SKU `00105` and `weight_g` `220`. Use `items` for the Dataset rows and open the original run to download the workbook. [Preview a sample workbook](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/sample-outputs/catalog-sku-merged.xlsx).

## Set the cap for a larger catalog

In **Merge catalog rows**, edit **Max Spend Cap (USD)** before running your own CSV. At 512 MB on Free or Bronze, a $0.01 cap covers up to 33 Dataset rows at the current event rates. For 40 expected rows, budget $0.01205 in Actor events and set a cap of $0.02. Use the [Catalog calculator](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#dedupe-cost) if you expect more rows or use another tier.

Dedupe and the charge cap can both reduce `dataset_rows`. If you need the full result, check `data.uniqueCount` and `OUTPUT.xlsx` from the original run before launching again.

## Prepare an Excel CSV or copied spreadsheet cells

The **Catalog CSV** field expects comma-separated text. In the CSV checker, select one or more supplier exports or paste rows with their headers, choose the separator, and click **Read CSV columns**. Use **Copy CSV for Dify** and paste into **Catalog CSV**. The checker aligns columns by name and preserves text such as `00105` and `12,50`. For a catalog over the Workflow’s 20,000-character limit, prepare the workbook JSON and run the whole catalog in Apify so matches can span the original files. For JSON that exceeds the checker’s size limit, use Apify Datasets as inputs to a single run. [Open the CSV checker](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#catalog-csv).

Choose the key columns in the checker, then use **Copy Dify matching columns** and paste them into **Matching columns**. For suppliers that can reuse the same SKU, use `Supplier,sku`. The Workflow checks every row before starting Apify. It reports missing or duplicated key headers, invalid quoting, and rows with more values than the header. It also stops before the run when distinct plain-text keys would merge because of an internal separator or an unkeyed-row marker. The message shows the affected data row numbers so you can correct the values or choose other matching columns. If a product name contains a comma, enclose the name in double quotes before running again. The Dify sample ignores letter case and normalizes URL keys. The checker compares the expected Dify row count with the exact-match workbook count for the same columns. If normalized keys would collide, choose other columns or use the exact-match workbook JSON. For exact keys, use the workbook JSON in Apify.

## Download the workbook from the same run

If you already have the run ID, import the [read-only recovery app](https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/workflows/dify/recover-catalog-workbook.ifpkg) or its [Workflow YAML](https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/workflows/dify/recover-catalog-workbook.yml). Set the `APIFY_TOKEN` secret in the private Workflow and paste the ID from the end of the original Apify run URL. The Workflow checks the run and the `OUTPUT.xlsx` record before showing `workbook_bytes` and its authenticated API URL. **AVAILABLE** means you can download the workbook from the original run in Console. **NOT_FOUND** means the run has no `OUTPUT.xlsx` record. **UNVERIFIED** means the lookup could not establish whether the file exists. For a run still processing, check the same run ID again.

When the workbook and the original Dataset are available for inspection, the app also returns `dataset_readiness` with the cleaned row count reported by the run and the current Dataset row count. Use `source_dataset_id` in another workflow only when the state is **READY**. For **INCOMPLETE**, download the original workbook and check its rows. **UNVERIFIED** means one of the counts could not be checked, and the existing workbook link stays available.

1. Open [Dataset Merge & Dedupe in Apify Console](https://console.apify.com/actors/iWnUQnzjymvDBjVAV) using the account connected to the Dify tool. In **Runs**, match the run start to the Workflow execution and check its **Input** tab. Save the run URL before making any retry decision.
2. When the run reaches **Succeeded**, open **Storage → Key-value store** and download `OUTPUT.xlsx` from that run. Check the header and confirm that SKU `00105` is text.
3. If Dify timed out, check the same Apify run. When the run is still processing, wait and open that URL again. If Apify shows a failure, inspect the run status, log and existing files before submitting anything again. [Apify key-value stores](https://docs.apify.com/storage/key-value-store).

Dify reports `item_count` for the rows returned in its Dataset response. The charge cap can limit those rows while the workbook contains more. In the [larger published example](https://huggingface.co/datasets/Structmint/pdf-tables-and-podcast-rag-eval-samples/resolve/9311f079428c1f668acbc61792ccd1f115bf5f7b/scale-proof-2026-12-08/dedupe-10k-output.xlsx), the Dataset had 1,166 rows and the Excel export had 7,200 data rows. Use the workbook to check the Excel row count. [Estimate the cost of returning Dataset rows](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#dedupe-cost) before applying the Workflow to a larger catalog.
