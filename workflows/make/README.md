# Make (Integromat) Blueprint — Hourly Remote Jobs Watch (`Only-New Alerts`)

Import [`remote-jobs-watch-only-new-make-blueprint.json`](./remote-jobs-watch-only-new-make-blueprint.json) into any Make scenario to receive **zero-duplicate hourly remote job alerts** across **Jobicy**, **Remote OK**, and **We Work Remotely** via [`structmint/remote-jobs-watch-aggregator`](https://apify.com/structmint/remote-jobs-watch-aggregator).

## 3-Minute Setup

1. Open Make -> **Scenarios** -> **Create a new scenario** -> click the `...` menu at the bottom -> **Import Blueprint** -> select `remote-jobs-watch-only-new-make-blueprint.json`.
2. Click Module 1 (**HTTP — Make a request**):
   - Replace `YOUR_APIFY_API_TOKEN` in the `Authorization` header with your Apify personal API token (or store it in a Make custom variable).
   - Customize `keywords`, `remoteEligibility` (`worldwide`, `us-remote`, `eu-remote`, `uk-remote`, `americas`, `emea`, `apac`), and `watchStateKey` inside the JSON body.
3. Attach your destination module after Module 3 (**Slack**, **Discord**, **Email**, **Airtable**, **Notion**, or **Google Sheets**) and map `{{3.alertLine}}`, `{{3.sourceAttribution}}`, and `{{3.canonicalJobUrl}}`.
4. Set the scenario schedule to **Every 60 minutes** (sequential execution is already enabled in the blueprint so Watch checkpoints never collide, and hourly cadence respects Jobicy's rate guidance).

## Built-In Safety & Attribution

- **Spend protection:** Query string includes `?maxTotalChargeUsd=0.05` (`$0.00005` start + `$0.0009–$0.0012` per delivered new row; runs with `0` new jobs incur `0` listing events).
- **Zero-noise filter:** Module 2 stops empty Watch runs before touching downstream channels.
- **Required board attribution:** Always keep `sourceAttribution` and `canonicalJobUrl` visible wherever listings are forwarded (Jobicy, Remote OK, and We Work Remotely).
