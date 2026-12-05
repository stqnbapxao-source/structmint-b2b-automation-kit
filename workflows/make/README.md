# Make (Integromat) Blueprint — Hourly Remote Jobs Watch (`Only-New Alerts`)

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
