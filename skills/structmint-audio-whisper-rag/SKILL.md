---
name: structmint-audio-whisper-rag
version: 1.0.1
description: "Transcribe long-form MP3/MP4/WAV audio, video, and Podcast RSS feeds with incremental episode deduplication (`onlyNew: true`), generating timestamped SRT/VTT captions, Markdown, and token-bounded RAG chunks without 25 MB Whisper upload failures ($0.0055/min or $0.0025/min BYOK, $5/mo free Apify credit)."
---

# StructMint Audio & Podcast Whisper RAG Skill

Use this skill when transcribing long MP3/MP4/WAV media URLs or monitoring Podcast RSS feeds for transcripts, subtitles (SRT/VTT), Markdown summaries, and vector-ready RAG chunks — without hitting 25 MB single-file upload limits or installing FFmpeg/Whisper locally.

## Mandatory Consent & Cost Gate

Starting a run executes the Pay-Per-Event Apify Actor [`structmint/audio-podcast-transcriber`](https://apify.com/structmint/audio-podcast-transcriber) billed to the Apify account used for the connection (**`$5/mo` free starter credit** included on all Apify accounts). Before invoking a paid run:
1. Show the user the target audio URLs or Podcast RSS feeds, `modelSize` (local INT8 vs BYOK key if supplied), and `maxEpisodesPerFeed`.
2. Confirm the explicit `maxTotalChargeUsd` hard spend cap (recommended `$0.15`–`$0.25` for tests).
3. Wait for explicit user confirmation before executing `tools/call`. Never transmit third-party BYOK keys unless the user explicitly provides them for that run.

## Pricing Breakdown (Free Tier)

- **Local Whisper `tiny` / `base` INT8:** `$0.0055` / started audio minute (`$0.0045` Gold+).
- **Local Whisper `small` INT8 (`audio-minute-hq`):** `$0.02` / started audio minute.
- **BYOK (`groq` / `openai` / `deepgram` with auto >25 MB chunking):** `$0.0025` / started audio minute (`$0.002` Gold+).
- **Opt-in `includeRagChunks: true` (`rag-pack-generated`):** `+$0.01` / transcribed file (SRT/VTT/Markdown files in Key-Value Store remain included at zero extra surcharge).
- **Incremental RSS Watch Mode (`watchMode: true`, `onlyNew: true`):** **`$0` charged for unchanged episodes**.

## MCP Connection

### Apify OAuth

Add the following remote HTTP MCP URL to a client that supports OAuth and sign in to Apify when prompted.

```text
https://mcp.apify.com?tools=fetch-actor-details,call-actor
```

Use `structmint/audio-podcast-transcriber`. [Try the built-in Whisper sample](https://stqnbapxao-source.github.io/structmint-b2b-automation-kit/#apify-samples) before configuring a podcast feed or a BYOK provider.

Use `fetch-actor-details` to inspect pricing and input fields. For a run, use `call-actor` with the selected Actor ID in `actor`, the Actor fields in `input`, and the confirmed USD limit in `callOptions.maxTotalChargeUsd`. Keep the same run ID for status and output retrieval. [Apify MCP connection and tool reference](https://docs.apify.com/mcp).

### StructMint gateway or pinned stdio

The StructMint tools below use their own input fields and take `maxTotalChargeUsd` at the top level of the tool arguments. Use the gateway or pinned stdio with an Apify token when you need the existing StructMint tool names.


```json
{
  "mcpServers": {
    "structmint": {
      "type": "http",
      "url": "https://structmint-mcp.denkiz-aurora-web.workers.dev/mcp",
      "headers": {
        "Authorization": "Bearer <APIFY_TOKEN>"
      }
    }
  }
}
```

Or pinned stdio CLI (`#mcp-v1.2.0` / commit `fee3f3bee25e9adcf8182fd23495ac1013904580`):

```json
{
  "mcpServers": {
    "structmint": {
      "command": "npx",
      "args": ["-y", "github:stqnbapxao-source/structmint-b2b-automation-kit#mcp-v1.2.0"],
      "env": {
        "APIFY_TOKEN": "<APIFY_TOKEN>"
      }
    }
  }
}
```

## Minimal Example Input (`structmint_transcribe_audio_podcast`)

```json
{
  "rssFeedUrls": ["https://feeds.simplecast.com/54nAGcIl"],
  "maxEpisodesPerFeed": 2,
  "modelSize": "base",
  "vadFilter": true,
  "includeSrt": true,
  "includeVtt": false,
  "includeMarkdown": true,
  "includeRagChunks": true,
  "ragMaxTokens": 450,
  "watchMode": true,
  "onlyNew": true,
  "watchStateKey": "podcast-watch-default",
  "maxTotalChargeUsd": 0.25
}
```
