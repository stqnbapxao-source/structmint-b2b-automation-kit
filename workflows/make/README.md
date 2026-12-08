# Make blueprints

## Catalog CSV to Excel

Import the [catalog launcher](./catalog-csv-to-excel-make-blueprint.json) and [workbook lookup](./catalog-csv-to-excel-results-make-blueprint.json) into separate, unscheduled scenarios. Follow the [HTTP credential setup](#launch-and-keep-the-receipt) for each HTTP module. The launcher submits two synthetic catalog rows under a $0.01 Actor cap. It matches `sku` and exports `OUTPUT.xlsx`.

1. Select **Run once** in the launcher. Save `runId` and `runUrl` from **Keep the Apify run receipt**. If **Record ambiguous launch** appears, check the matching input and start time in Apify before you submit again.
2. In the lookup scenario, paste only the saved ID in **Enter the existing Apify run ID**. **Keep Apify run ID** shows its status. A successful Dataset Merger run with an Excel export reaches **Keep the Excel workbook reference**, which returns `workbookRows` and `workbookRecordUrl`. If the run is still processing, use the same ID again later. If Excel output is missing, inspect the run's input and key-value store.
3. Download `OUTPUT.xlsx` from **Storage → Key-value store** in the saved run, or add **HTTP → Download a file** (version 4) after the workbook reference. Set URL to `workbookRecordUrl`. Select **API key**, then use a credential that sends the `Authorization` header with value `Bearer <your Apify token>`. Map the downloaded file data and filename into your destination. The lookup and file download read the same run. [Make HTTP modules](https://apps.make.com/http#download-a-file) · [Apify run file API](https://docs.apify.com/api/v2/actor-run-key-value-store-record-get).
4. If your next step uses a Dataset, attach it to **Pass the verified Dataset downstream** and map `sourceDatasetId` from that module. The lookup reads the original Dataset's metadata with the same Apify credential and only passes a Dataset ID if its ID matches and its nonzero row count equals `workbookRows`. If this step stops, compare the counts in **Keep the Excel workbook reference** and **Check the original Dataset row count**. Use the workbook reference if you need the complete Excel file. The lookup makes read requests against the original run and Dataset. [Apify Dataset metadata](https://docs.apify.com/api/v2/dataset-get).

The sample workbook has one row with SKU `00105` and weight `220`. For your own data, replace the launcher's JSON body with the output from the [CSV checker](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#catalog-csv). Keep Excel output selected. In the launch URL, set `maxTotalChargeUsd` to cover the unique rows you plan to send downstream. At Free or Bronze rates and 512 MB, a Dataset with 7,200 unique rows costs an estimated $2.16005 with the start event. A cap of $2.17 covers the estimate.

## Bulk Media ZIP delivery

Import the [Bulk Media launcher](./bulk-file-media-downloader-make-blueprint.json) and the [existing-run reader](./bulk-file-media-downloader-results-make-blueprint.json) as separate, unscheduled scenarios. Use **Run once** while testing the included image and PDF. Replace them with one URL per line in `urlsText` when you use your own files. The launcher sets the watch namespace to `make-media-sync` and limits the Actor charge to $0.25 per run. The reader only makes GET requests.

### Launch and keep the receipt

1. Use your Apify token in the `Authorization` header of each HTTP module. To store the header as a credential, use [HTTP Version 4](https://apps.make.com/http) with the same method, URL and mappings, and enable **Parse response**. Set header name `Authorization` and value `Bearer <your Apify token>`, then remove the placeholder header. When replacing the launch module, copy its error route and **Skip** handler as well.
2. Run the launcher once. Store `runId` and `runUrl` from **Keep the Apify run receipt** in the execution history or your job record. If the history shows **Record ambiguous launch** or the receipt has no ID, check the Actor's run history before repeating the request. The [Skip handler](https://help.make.com/skip-error-handler) drops the failed launch bundle. Make can otherwise [retry network failures automatically](https://help.make.com/exponential-backoff).

### Read the ZIP and new files

1. Paste the received ID into **Enter the existing Apify run ID**. **Keep Bulk run receipt** verifies the Actor and run ID, then saves the status and Console link. A pending run stops at the receipt. For a terminal run, the reader tries to read `OUTPUT`. If that record is unavailable, use the same Console link to inspect the run.
2. Open **Keep ZIP and batch summary** for `zipArchiveKey`, `zipEntryCount`, `zipRecordUrl`, `downloadedCount` and `budgetSkippedCount`. A partial batch may still have a ZIP. When `zipArchiveKey` is present and `zipArchiveBytes` is greater than zero, use `zipRecordUrl` with **HTTP → Download a file** and the Apify authorization credential. In Console, the same file is under **Storage → Key-value store**. Use the reported key if you chose a custom filename. Check `zipArchiveBytes` before adding the download module. The 50-image sample ZIP is 6.23 MB, which exceeds the 5 MB file limit on Make Free. Download it from the same run in Apify Console. [Make file limits](https://help.make.com/working-with-files) · [Make HTTP modules](https://apps.make.com/http#download-a-file) · [Apify run file API](https://docs.apify.com/api/v2/actor-run-key-value-store-record-get).
3. **Map one newly downloaded file** emits file records from a successful run only when the count of downloaded Dataset rows matches `OUTPUT.downloadedCount`. A mismatch leaves the batch summary available. Use the ZIP or inspect the Dataset, then recover any missing manifest rows from the same run before forwarding the files. Use the run ID and ZIP entry path as the key when updating an existing file record.

For private storage, pass `cloudBucket` and the exact `cloudKey` to your authorized S3-compatible connection. The `kvsUrl` field provides the separate Apify URL when the run saved a copy there. You can read a run started in Apify Console using the same reader. [Try an upload from Actor input](../../README.md#send-one-file-to-s3-r2-or-backblaze-b2)

For unattended results, replace the input step in the reader with [Apify → Watch Actor Runs](https://docs.apify.com/integrations/make#asynchronous-run-using-the-trigger-module) or **Watch Task Runs**, then map its run ID in the three GET URLs. When replacing an existing launcher, disable its schedule and let any active run finish. Preserve the last run's watch checkpoint by copying `watchNamespace` from its stored `INPUT`, or `watchStateKey` if the legacy key is the only value. Use one launcher or task schedule for each namespace.

## Long podcast transcription

Import the [asynchronous podcast launcher](./audio-podcast-transcriber-async-make-blueprint.json) for full episodes. The launcher returns an Apify run ID immediately. Import the [existing-run reader](./audio-podcast-transcriber-results-make-blueprint.json) as a separate, unscheduled scenario to retrieve that episode later. The [short-clip blueprint](./audio-podcast-transcriber-make-blueprint.json) waits for results in the same scenario and is suitable for clips that finish within both platforms' synchronous time limits. Apify's synchronous API times out after 300 seconds.

### Start the run

1. In Make, import the asynchronous blueprint into an unscheduled scenario. Configure `Authorization` with your Apify token using Make's HTTP API-key credentials. If the imported HTTP (legacy) module has no credentials field, use HTTP Version 4 with the same URL, POST method and JSON body. Set the credential's header name to `Authorization`, include the `Bearer ` prefix in the credential value and remove the placeholder header. Enable **Parse response**. Recheck the receipt mappings after changing the HTTP module.
2. For a first end-to-end check, keep the included RSS fixture, which contains a single short clip. Then replace the fixture with your podcast RSS feed. The blueprint watches one new episode per feed per run, uses local Whisper Base, sets a 60-minute input limit and caps the Actor charge at **$0.50 per run**. Review the charge cap and duration limit before running a larger workload.
3. Run once. The first module returns the run metadata and the second exposes `runId`, `runStatus` and `runUrl`. Keep the ID or the URL from Make's execution history. If a launch response is lost, check the Actor's recent runs in Apify Console before retrying the launch.

### Receive the result

For a manual check or a timed-out client, enter the saved `runId` in the existing-run reader. Configure `Authorization` for its three HTTP modules as above and select **Run once**. **Keep Audio run receipt** records the status and Console link. **Read Audio OUTPUT** shows the completed count, failures and charge-limit flag when that record exists. A run still in progress stops at the receipt. A successful run forwards only transcribed rows, after comparing their count with `itemsTranscribed` in `OUTPUT`. If `OUTPUT` is missing, the HTTP module reports the read error and the receipt remains available. A count mismatch or empty run leaves the summary available for inspection.

**Keep transcript and caption files** returns the text, captions, available file links and RAG chunks. Use `itemId` to update an existing episode, or `receiptKey` for a destination that keeps one record per episode per run. The reader uses three GET requests at most.

For unattended delivery:

1. In a separate scenario, add **Apify → Watch Actor Runs** for `structmint/audio-podcast-transcriber`. For a dedicated saved task, use **Watch Task Runs** to receive only that task's results. Follow the [Apify connection guide](https://docs.apify.com/integrations/make#asynchronous-run-using-the-trigger-module).
2. Filter finished runs to `SUCCEEDED`, add **Apify → Get Dataset Items**, and map the trigger's **Default dataset ID** to it. Keep rows whose `status` is `transcribed`.
3. Map `title`, `text`, `srt`, `vtt` or `markdown` into your destination. Use `itemId` as the item key when updating existing rows for the same episode. To download files manually, open the saved run URL and look in **Key-value store** after the run finishes. The run's `OUTPUT` record summarizes transcription counts.

Before switching a feed to the asynchronous launcher, turn off the old launcher for that feed and let any active run finish. Copy `watchStateKey` from the last run's `OUTPUT` record into `watchNamespace` in the new input to keep the same processed-episode history. The result scenario only reads from the finished run's dataset.

## PDF table changes

Use the [PDF Watch blueprint](./pdf-structured-tables-watch-make-blueprint.json) for short report checks and the [existing-run reader](./pdf-structured-tables-watch-results-make-blueprint.json) to retrieve a finished result. Import them as separate, unscheduled scenarios. Configure the same Apify credential for all HTTP modules using the [HTTP credential setup](#launch-and-keep-the-receipt). Keep the launcher's Skip error route.

1. Set `pdfUrls` and `watchNamespace` in the launch body. To keep an existing baseline, use the effective namespace from the last Apify run. Set `matchBaselineAcrossSeries` if the URLs are successive editions of the same report. For tables with aligned text and no grid lines, set `tableStrategy` to `text` in the launch body. Start a fresh `watchNamespace` when changing layouts. The blueprint uses a hash-only baseline and caps the Actor charge at $0.05 per run.
2. Run once. **Keep the Apify run ID** records the Console link and the status after a wait of up to 20 seconds. A successful run passes through **Read PDF processing summary**. Check `status` and `documentsFailed` there before interpreting an empty result. `SUCCEEDED` with `documentsUnchanged` indicates processed PDFs without changes. `COMPLETED_WITH_ERRORS` or `NO_INPUT_URLS` calls for checking the run. If the summary request itself fails, open the run using the saved link.
3. **Keep verified PDF changes** emits one result per complete document with table changes against an existing baseline. Use `changeKey` to recognize the same result after recovery. The result includes the summary's `processingStatus` and `documentsFailed`, so valid changes can still be used when a batch partially fails. Enable `storeCellValuesForDiff` and seed a fresh namespace if you need literal old and new values for a public report.
4. If the run is still processing, paste its saved ID into the reader's **Enter the existing Apify run ID** module and check it again after Apify finishes. If the launch times out before returning an ID, use **Record unknown PDF Watch result** to locate that attempt in Apify run history. The reader uses GET requests for the same run, processing summary and dataset. Keep it unscheduled for recovery. Before switching an existing schedule to the new blueprint, turn off the old schedule and let any active run finish.

## Hourly Remote Jobs Watch (`Only-New Alerts`)

Use the [Remote Jobs Watch launcher](./remote-jobs-watch-only-new-make-blueprint.json) for Jobicy, Remote OK, and We Work Remotely. Import the [existing-run reader](./remote-jobs-watch-results-make-blueprint.json) as a separate, unscheduled scenario for diagnostics or recovery. Both use [Remote Jobs Watch on Apify](https://apify.com/structmint/remote-jobs-watch-aggregator).

### Configure and run

1. Import the launcher into a new, unscheduled scenario. Follow the [HTTP credential setup](#launch-and-keep-the-receipt) for its HTTP modules. Set your `keywords`, `remoteEligibility`, and `watchStateKey` in **Start Remote Jobs Watch**. If replacing a scenario, turn off its schedule, wait for any active run to finish, and keep the same sources, filters, and watch key so the delivery history carries over.
2. Select **Run once**. The launcher makes one request with a `$0.05` Actor charge cap and waits up to 45 seconds for the run status. **Keep Apify run ID** records the ID, status and Console link. **Read Remote Jobs OUTPUT** exposes warnings, delivery status and `perSourceStats` when present, including on a run with an empty Dataset. An empty feed can report zero. An unavailable feed has unknown counts.
3. Attach your intended destination after **Prepare attributed job alert**. Map `{{3.alertLine}}`, `{{3.sourceAttribution}}`, and `{{3.canonicalJobUrl}}`. Use `{{3.deliveryKey}}` to recognize the same listing from a recovered result. Delivery reads require a succeeded run, a recognized checkpoint state and a matching Dataset count. An empty or unverified result ends before the listing alert.
4. For recurring work, configure the launcher every 60 minutes after the manual check. Coordinate callers using the same watch key and respect [Jobicy's hourly polling limit](https://jobicy.com/jobs-rss-feed). Watch suppression is bounded to 90 days, 15,000 IDs, and a 1.8 MB checkpoint.

### Recover an existing result

Paste the saved ID into the reader's **Enter the existing Apify run ID** module and configure its HTTP credentials. Use **Run once** after Apify finishes. If the launcher timed out before returning an ID, open the Actor's run history from **Record unknown launch outcome** and match the original attempt before choosing whether to retry. The reader uses GET requests for the run status, processing summary and Dataset. Keep delivery on the launcher. Use the reader's `deliveryKey` before forwarding a recovered listing to a destination that may already have it.
