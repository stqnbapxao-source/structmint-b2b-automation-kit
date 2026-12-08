# Make blueprints

## Bulk Media ZIP delivery

Import the [Bulk Media launcher](./bulk-file-media-downloader-make-blueprint.json) and the [existing-run reader](./bulk-file-media-downloader-results-make-blueprint.json) as separate, unscheduled scenarios. Use **Run once** while testing the included image and PDF. Replace them with one URL per line in `urlsText` when you use your own files. The launcher sets the watch namespace to `make-media-sync` and limits the Actor charge to $0.25 per run. The reader only makes GET requests.

### Launch and keep the receipt

1. Use your Apify token in the `Authorization` header of each HTTP module. To store the header as a credential, use [HTTP Version 4](https://apps.make.com/http) with the same method, URL and mappings, and enable **Parse response**. Set header name `Authorization` and value `Bearer <your Apify token>`, then remove the placeholder header. When replacing the launch module, copy its error route and **Skip** handler as well.
2. Run the launcher once. Store `runId` and `runUrl` from **Keep the Apify run receipt** in the execution history or your job record. If the history shows **Record ambiguous launch** or the receipt has no ID, check the Actor's run history before repeating the request. The [Skip handler](https://help.make.com/skip-error-handler) drops the failed launch bundle. Make can otherwise [retry network failures automatically](https://help.make.com/exponential-backoff).

### Read the ZIP and new files

1. Paste the received ID into the reader's **Enter the existing Apify run ID** module and run the reader when Apify reports `SUCCEEDED`. A pending or failed run stops at the status check. You can repeat the reader for the same ID.
2. Open **Keep ZIP and batch summary** for `zipArchiveUrl`, `zipArchiveKey`, `outputStatus`, `downloadedCount` and `budgetSkippedCount`. Check these even when there are no new file rows. A partial run may still produce a ZIP. If the archive URL is unavailable, use the run's **Key-value store** in Apify Console or [read its record with authorization](https://docs.apify.com/api/v2/actor-run-key-value-store-record-get).
3. **Map one newly downloaded file** emits one bundle per new download. Connect your destination there for per-file records, or attach it after the batch summary for one record per run. Use the run ID and ZIP entry path as the key when updating an existing file record.

For private storage, pass `cloudBucket` and the exact `cloudKey` to your authorized S3-compatible connection. The `kvsUrl` field provides the separate Apify URL when the run saved a copy there. You can read a run started in Apify Console using the same reader. [Try an upload from Actor input](../../README.md#send-one-file-to-s3-r2-or-backblaze-b2)

For unattended results, replace the input step in the reader with [Apify → Watch Actor Runs](https://docs.apify.com/integrations/make#asynchronous-run-using-the-trigger-module) or **Watch Task Runs**, then map its run ID in the three GET URLs. When replacing an existing launcher, disable its schedule and let any active run finish. Preserve the last run's watch checkpoint by copying `watchNamespace` from its stored `INPUT`, or `watchStateKey` if the legacy key is the only value. Use one launcher or task schedule for each namespace.

## Long podcast transcription

Import the [asynchronous podcast launcher](./audio-podcast-transcriber-async-make-blueprint.json) for full episodes. The launcher returns an Apify run ID immediately. The [short-clip blueprint](./audio-podcast-transcriber-make-blueprint.json) waits for results in the same scenario and is suitable for clips that finish within both platforms' synchronous time limits. Apify's synchronous API times out after 300 seconds.

### Start the run

1. In Make, import the asynchronous blueprint into an unscheduled scenario. Configure `Authorization` with your Apify token using Make's HTTP API-key credentials. If the imported HTTP (legacy) module has no credentials field, use HTTP Version 4 with the same URL, POST method and JSON body. Set the credential's header name to `Authorization`, include the `Bearer ` prefix in the credential value and remove the placeholder header. Enable **Parse response**. Recheck the receipt mappings after changing the HTTP module.
2. For a first end-to-end check, keep the included RSS fixture, which contains a single short clip. Then replace the fixture with your podcast RSS feed. The blueprint watches one new episode per feed per run, uses local Whisper Base, sets a 60-minute input limit and caps the Actor charge at **$0.50 per run**. Review the charge cap and duration limit before running a larger workload.
3. Run once. The first module returns the run metadata and the second exposes `runId`, `runStatus` and `runUrl`. Keep the ID or the URL from Make's execution history. If a launch response is lost, check the Actor's recent runs in Apify Console before retrying the launch.

### Receive the result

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

Import [`remote-jobs-watch-only-new-make-blueprint.json`](./remote-jobs-watch-only-new-make-blueprint.json) into any Make scenario to receive hourly remote job alerts across **Jobicy**, **Remote OK**, and **We Work Remotely** via [`structmint/remote-jobs-watch-aggregator`](https://apify.com/structmint/remote-jobs-watch-aggregator). Watch mode suppresses previously delivered IDs across sequential runs of the same watch (90-day / 15,000-ID / 1.8 MB retention).

## 3-Minute Setup

1. Open Make -> **Scenarios** -> **Create a new scenario** -> click the `...` menu at the bottom -> **Import Blueprint** -> select `remote-jobs-watch-only-new-make-blueprint.json`.
2. Click Module 1 (**HTTP — Make a request**):
   - Replace `YOUR_APIFY_API_TOKEN` in the `Authorization` header with your Apify personal API token (or store it in a Make custom variable).
   - Customize `keywords`, `remoteEligibility` (`worldwide`, `eu-remote`, `us-remote`, `americas-remote`, `apac-remote`, `uk-remote`, `region-restricted`, `unknown`), and `watchStateKey` inside the JSON body.
3. Attach your destination module after Module 3 (**Slack**, **Discord**, **Email**, **Airtable**, **Notion**, or **Google Sheets**) and map `{{3.alertLine}}`, `{{3.sourceAttribution}}`, and `{{3.canonicalJobUrl}}`.
4. Set the scenario schedule to **Every 60 minutes** and choose a start minute other than 00. Sequential execution is enabled for this scenario. Avoid overlapping runs of the same watch from other callers, and coordinate polling across schedules to respect Jobicy's hourly limit.

## Built-In Safety & Attribution

- **Spend protection:** Query string includes `?maxTotalChargeUsd=0.05` (`$0.00005` start + `$0.0009–$0.0012` per delivered new row, with a `$0.01` minimum configurable cap; runs with `0` new jobs incur `0` listing events).
- **Zero-noise filter:** Module 2 stops empty Watch runs before touching downstream channels.
- **Required board attribution:** Always keep `sourceAttribution` and `canonicalJobUrl` visible wherever listings are forwarded (Jobicy, Remote OK, and We Work Remotely).
