# Make blueprints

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
