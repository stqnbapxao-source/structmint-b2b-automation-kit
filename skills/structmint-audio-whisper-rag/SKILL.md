---
name: structmint-audio-whisper-rag
description: >-
  Use when transcribing MP3/MP4/WAV media URLs or monitoring Podcast RSS feeds
  (`onlyNew: true`) into SRT/VTT captions, Markdown, and timestamped RAG chunks
  with automatic >25 MB chunking via Whisper INT8 or BYOK. Do NOT use when SRT/VTT
  transcripts already exist locally (use `uvx podcast-rag-chunker` at $0 instead).
license: MIT
compatibility: >-
  Requires StructMint MCP (Streamable HTTP or @structmint/mcp-server) and APIFY_TOKEN.
  Local transcript chunking should use MIT `podcast-rag-chunker` first.
metadata:
  author: StructMint
  version: "1.4.0"
---

# StructMint Audio & Podcast Whisper RAG (`v1.4.0`)

## Local-First Boundary (`$0` Before Cloud)

1. If `.srt`, `.vtt`, or `.json` transcripts already exist, run `uvx podcast-rag-chunker` locally (`$0`) to build timestamp-preserved RAG chunks.
2. Call `structmint_transcribe_audio_podcast` ONLY when audio/video URLs or Podcast RSS feeds need Whisper transcription (`$0.0055`/min `tiny`/`base` INT8, `$0.02`/min `small`, `$0.0025`/min BYOK `groq`/`openai`/`deepgram`).

## Cost Gate

Before invoking `structmint_transcribe_audio_podcast` (`readOnlyHint: false`), confirm with the user:
1. Target `mediaUrls` or `rssFeedUrls`, `modelSize` / `byokProvider`, and `maxEpisodesPerFeed`.
2. Explicit `maxTotalChargeUsd` cap (`0.01` for the 12-second sample). Never send BYOK keys unless user-supplied.

## Recovery

Long audio files return `outputState: "PENDING"` after the initial wait window. Always call `structmint_read_run` (`readOnlyHint: true`) with the returned `runId` instead of submitting a duplicate job.

## `$0.01` 12-Second Clip Trial (`call-actor` OAuth)

After explicit user confirmation of URL and `$0.01` cap:

```json
{
  "actor": "structmint/audio-podcast-transcriber",
  "input": {
    "mediaUrls": ["https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/8f71f242cd65cc13253c289075072c2d91699dfb/samples/sample-podcast-clip.mp3"],
    "maxEpisodesPerFeed": 1,
    "modelSize": "base",
    "byokProvider": "none",
    "maxDurationMinutes": 1,
    "includeSrt": true,
    "includeVtt": true,
    "includeMarkdown": true,
    "saveFilesToKvs": true,
    "includeRagChunks": false,
    "watchMode": false
  },
  "waitSecs": 0,
  "callOptions": {
    "memory": 2048,
    "maxTotalChargeUsd": 0.01
  }
}
```
