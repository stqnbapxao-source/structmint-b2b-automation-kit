# Recover a long audio transcription in Dify

Use an existing Apify run ID to get a transcript while a run is processing or after a tool call times out.

## Try the 12-second clip in Dify

Import the [Workflow YAML](https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/workflows/dify/transcribe-audio-with-recovery.yml) or the [Audio app package](https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/workflows/dify/transcribe-audio-with-recovery.ifpkg) into a private Dify workspace with StructMint Automation 0.2.1. In **Transcribe or recover**, select your Apify credential and confirm the **$0.01 Max Spend Cap (USD)**. [Dify app import](https://docs.dify.ai/en/cloud/use-dify/workspace/export-import-apps).

Paste the [public 12-second sample URL](https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/samples/sample-podcast-clip.mp3) into **Public audio or video URL**, leave the run ID blank, and select **Test Run** once. The template uses local Whisper Base and returns the run link and transcript Markdown. The clip's estimated Actor event charge is **$0.00560** on Free or Bronze at 2 GB. [Preview the expected captions](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#audio-example-output).

## Recover in StructMint Automation 0.2.1

1. In version `0.2.1` of the [Dify Marketplace plugin](https://marketplace.dify.ai/plugin/structmint/structmint_automation), save `run_id` and `run_url` from **Audio & Podcast Transcriber**. If `result_state` is `COMPLETE`, use `transcript_markdown`. The plugin also supplies `items` when you use the tool directly.
2. For `PENDING` or `RESULT_UNAVAILABLE`, pass the saved ID in **Existing Apify Audio Run ID** (`existing_run_id`) and clear the audio URL. If you use the tool directly, clear its RSS and Dataset fields as well. The tool reads that same run over GET. You can repeat the read with the same ID while it is still processing.
3. For `FAILED`, open `run_url` to inspect the status and log. If the first call returned no ID, check the Actor's run list by start time and audio URL before sending another launch request.

The template returns the run receipt and transcript Markdown. Open `run_url` for the full Dataset and captions. Before starting a longer file, estimate its charge and set **Max Spend Cap (USD)** in **Transcribe or recover**. Changing the cap there affects new runs. [Estimate an audio batch](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#audio-cost).

Version `0.2.0` waits for the transcription in the same call. A timeout can leave the original run processing, and calling the node again can start a second billable run. Find the original ID in Apify and use the workflow below if your tool does not have **Existing Apify Audio Run ID**.

## Import the read-only workflow

This fallback uses at most two GET requests per check and can read an existing run independently of the installed plugin version.

Import the [Dify app package](https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/workflows/dify/recover-audio-transcript.ifpkg) or the [Workflow YAML](https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/workflows/dify/recover-audio-transcript.yml) into your private workspace. The workflow uses built-in Dify nodes. Set `APIFY_TOKEN` in the workflow's environment variables using an Apify credential authorized to read the run. If the importer omits the empty placeholder, create `APIFY_TOKEN` as a Secret. Enter the original run ID in **Existing Apify run** and select **Test Run**. If the run has finished successfully, the workflow returns a preview of the first transcript and a link to the original run. Otherwise it returns the run status and link so you can check again with that same ID. [Dify app import](https://docs.dify.ai/en/cloud/use-dify/workspace/export-import-apps).

## Keep the run ID

- **Already timed out?** In the [Actor's Apify Console](https://console.apify.com/actors/Dc3moxoOnHkdwRRAI), open **Runs** and match the start time and the input audio. Copy the ID from the end of the matching run URL. Check this list before submitting the same audio again.
- **Starting a new job?** Start it once from Apify Console with a spending limit you have chosen, then copy the run ID. If you already use the [StructMint MCP gateway](../../README.md#option-a--hosted-streamable-http-endpoint-zero-install--free-discovery), its `structmint_transcribe_audio_podcast` response includes `runId` and `runUrl`. Save the ID even when `outputState` is `PENDING`.

## Build the workflow in the editor

Create a private Dify Workflow. In its **User Input** node, add the required text field `run_id`. Create a secret-type environment variable called `APIFY_TOKEN` with access to the Apify run and its dataset. Use the variable picker to insert that secret after `Bearer ` in the `Authorization` header of both HTTP Request nodes. Keep the workflow private to the people authorized to read the transcript.

### 1. Validate the run ID

Add a Python Code node with the input `run_id` from User Input. Declare `run_id` and `run_url` as string outputs. This limits the URL substitution to an Apify run ID.

```python
import re


def main(run_id: str) -> dict:
    """Return the normalized Apify run ID and Console URL.

    Args:
        run_id: The ID copied from the Apify run, without the URL.

    Returns:
        The validated ID and its Console URL.

    Raises:
        ValueError: If the ID contains characters that cannot appear in a run ID.
    """
    run_id = run_id.strip()
    if not re.fullmatch(r"[A-Za-z0-9]{10,64}", run_id):
        raise ValueError("Paste the Apify run ID from the end of its Console URL.")
    return {
        "run_id": run_id,
        "run_url": f"https://console.apify.com/view/runs/{run_id}",
    }
```

### 2. Check the Actor run status

Add an HTTP Request node using `GET https://api.apify.com/v2/actor-runs/<run_id>`. Replace `<run_id>` via the picker with the validated Code output. Leave the request body empty. A `401`, `403`, or `404` calls for checking the token, run ID, and account access in Apify. A timeout or HTTP error during this workflow is safe to retry using the same ID.

Add a Python Code node. Map its inputs `body` to the HTTP Request's response body and `run_id` to the validated ID. Declare the output `run_status` as a string.

```python
import json


def main(body: str, run_id: str) -> dict:
    """Return the status of the expected StructMint Audio run.

    Args:
        body: JSON response body from the authenticated Apify run endpoint.
        run_id: The validated ID requested by the workflow.

    Returns:
        The Actor run status for branching in Dify.

    Raises:
        ValueError: If Apify returns invalid JSON, another run, or another Actor.
    """
    response = json.loads(body)
    run = response.get("data") if isinstance(response, dict) else None
    if not isinstance(run, dict) or not isinstance(run.get("status"), str):
        raise ValueError("The Apify response did not include a run status.")
    if run.get("id") != run_id or run.get("actId") != "Dc3moxoOnHkdwRRAI":
        raise ValueError("Use a run ID from StructMint Audio & Podcast Transcriber.")
    return {"run_status": run["status"]}
```

Use an **If-Else** node to continue to step 3 only when `run_status` is `SUCCEEDED`. The other branch can return `run_status` and `run_url`. If Apify is still processing, check the same run later. If it failed, timed out or was aborted, inspect its log before choosing whether to start over.

### 3. Read one transcript and keep the link to the full result

Add a second HTTP Request node inside the success branch, with the same secret Authorization header and no body. Select the validated ID for `<run_id>`.

```text
GET https://api.apify.com/v2/actor-runs/<run_id>/dataset/items?format=json&fields=status,title,text,errorCode&limit=1
```

Add a final Python Code node with `body` mapped to that HTTP Request's response body. Declare `item_status` and `transcript_preview` as string outputs and `preview_truncated` as a number. The preview is limited to 8,000 characters so that long text stays manageable inside Dify.

```python
import json


def main(body: str) -> dict:
    """Return the first item's transcription status and a bounded preview.

    Args:
        body: JSON array from the default Apify run dataset.

    Returns:
        The item status, transcript preview, and truncation flag.

    Raises:
        ValueError: If Apify returns an unexpected response format.
    """
    rows = json.loads(body)
    if not isinstance(rows, list):
        raise ValueError("Expected the Apify dataset endpoint to return JSON rows.")
    if not rows:
        return {"item_status": "no_result", "transcript_preview": "", "preview_truncated": 0}

    item = rows[0]
    if not isinstance(item, dict):
        raise ValueError("Expected the first Apify dataset item to be a JSON object.")
    status = item.get("status", "unknown")
    transcript = (item.get("text") or "") if status == "transcribed" else ""
    return {
        "item_status": status,
        "transcript_preview": transcript[:8000],
        "preview_truncated": int(len(transcript) > 8000),
    }
```

In your **Output** node return `run_url`, `run_status` and the three Code outputs so you can tell whether the first item was transcribed. For a complete transcript or for multiple tracks, open the run URL and export its **Dataset**, or download SRT/VTT from the output when enabled. You can [preview an example transcript and VTT](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#sample-outputs) before starting an Actor.

Reference: [Dify HTTP Request](https://docs.dify.ai/en/use-dify/nodes/http-request), [Dify Code](https://docs.dify.ai/en/use-dify/nodes/code), [Apify Get Actor Run](https://docs.apify.com/api/v2/actor-run-get), [Apify Get Run Dataset Items](https://docs.apify.com/api/v2/actor-run-dataset-items-get).
