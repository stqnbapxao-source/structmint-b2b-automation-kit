"""Audio & Podcast Transcriber tool backed by structmint~audio-podcast-transcriber."""

from __future__ import annotations

import re
from typing import Any

# Import module (not class) so Dify discovers exactly one Tool subclass here.
import tools.base as base
from structmint_client import (
    ActorRunResult,
    StructMintInputError,
    parse_bool,
    parse_choice,
    parse_int_in_range,
    parse_line_list,
    validate_http_urls,
    validate_spend_cap,
)

MODEL_SIZES = ("tiny", "base", "small")
BYOK_PROVIDERS = ("none", "groq", "openai", "deepgram")
_LANG_RE = re.compile(r"^[a-z]{2,3}$")


class TranscribeAudioPodcastTool(base.StructMintBaseTool):
    """Transcribe audio, video, or Podcast RSS feeds via StructMint on Apify."""

    actor_slug = "audio-podcast-transcriber"
    default_spend_cap_usd = 0.25

    def build_actor_input(
        self,
        params: dict[str, Any],
    ) -> tuple[dict[str, Any], float, tuple[str, ...]]:
        """Validate Dify parameters and build the audio-podcast-transcriber payload.

        Args:
            params: Tool input parameters from Dify.

        Returns:
            Tuple of ``(actor_input, max_spend_usd, extra_scrub_values)``.

        Raises:
            StructMintInputError: If no audio source is supplied, URLs are invalid,
                or BYOK provider is selected without a key.
        """
        media_urls = parse_line_list(params.get("media_urls"))
        if media_urls:
            validate_http_urls(media_urls, "media_urls")
        rss_feed_urls = parse_line_list(params.get("rss_feed_urls"))
        if rss_feed_urls:
            validate_http_urls(rss_feed_urls, "rss_feed_urls")
        dataset_id = str(params.get("source_dataset_id") or "").strip()

        if not media_urls and not rss_feed_urls and not dataset_id:
            raise StructMintInputError(
                "Provide at least one source: media_urls, rss_feed_urls, or source_dataset_id."
            )

        spend_cap = validate_spend_cap(
            params.get("max_spend_usd"),
            default_cap=self.default_spend_cap_usd,
        )
        max_episodes = parse_int_in_range(
            params.get("max_episodes_per_feed"),
            "max_episodes_per_feed",
            1,
            50,
            default=3,
        )
        model_size = parse_choice(params.get("model_size"), "model_size", MODEL_SIZES, default="base")
        byok_provider = parse_choice(
            params.get("byok_provider"),
            "byok_provider",
            BYOK_PROVIDERS,
            default="none",
        )
        language = str(params.get("language") or "").strip().lower()
        if language and not _LANG_RE.match(language):
            raise StructMintInputError("language must be a two-letter ISO-639-1 code such as en, es, or de.")

        include_srt = parse_bool(params.get("include_srt"), default=True)
        include_vtt = parse_bool(params.get("include_vtt"), default=True)
        include_markdown = parse_bool(params.get("include_markdown"), default=True)
        include_rag_chunks = parse_bool(params.get("include_rag_chunks"), default=True)
        rag_max_tokens = parse_int_in_range(
            params.get("rag_max_tokens"),
            "rag_max_tokens",
            50,
            2000,
            default=300,
        )
        watch_mode = parse_bool(params.get("watch_mode"), default=False)

        payload: dict[str, Any] = {
            "maxEpisodesPerFeed": max_episodes,
            "modelSize": model_size,
            "byokProvider": byok_provider,
            "includeSrt": include_srt,
            "includeVtt": include_vtt,
            "includeMarkdown": include_markdown,
            "includeRagChunks": include_rag_chunks,
            "ragMaxTokens": rag_max_tokens,
            "watchMode": watch_mode,
        }
        if media_urls:
            payload["mediaUrls"] = media_urls
        if rss_feed_urls:
            payload["rssFeedUrls"] = rss_feed_urls
        if dataset_id:
            payload["sourceDatasetId"] = dataset_id
        if language:
            payload["language"] = language

        extra_scrub: list[str] = []
        if byok_provider != "none":
            provider_val = str(params.get("byok_api_key") or "").strip()
            if not provider_val:
                raise StructMintInputError(
                    f"byok_api_key is required when byok_provider is '{byok_provider}'."
                )
            payload["byokApiKey"] = provider_val
            extra_scrub.append(provider_val)

        return payload, spend_cap, tuple(extra_scrub)

    def execute_actor(self, params: dict[str, Any]) -> ActorRunResult:
        """Start an Audio run or recover a transcript from an existing run.

        Args:
            params: Audio tool parameters from Dify.

        Returns:
            A complete result or a receipt for a confirmed Audio run.

        Raises:
            StructMintInputError: If run recovery and new input are both requested.
            StructMintError: If the existing run or the launch cannot be verified.
        """
        run_id = str(params.get("existing_run_id") or "").strip()
        if run_id:
            if any(params.get(field) for field in ("media_urls", "rss_feed_urls", "source_dataset_id")):
                raise StructMintInputError("Clear the media, feed, and dataset inputs when using existing_run_id.")
            return self._create_client().read_audio_run(run_id)
        actor_input, spend_cap, scrub_values = self.build_actor_input(params)
        client = self._create_client()
        return client.start_audio_run(actor_input, max_spend_usd=spend_cap, extra_scrub_values=scrub_values)

    def build_extra_variables(self, result: ActorRunResult) -> dict[str, Any]:
        """Combine Markdown or plain-text transcripts into a single workflow variable."""
        blocks: list[str] = []
        for item in result.items:
            content = str(item.get("markdown") or item.get("text") or "").strip()
            if not content:
                continue
            title = str(item.get("title") or item.get("episodeTitle") or "").strip()
            blocks.append(f"## {title}\n\n{content}" if title else content)
        return {"transcript_markdown": "\n\n---\n\n".join(blocks)}

    def format_summary(self, result: ActorRunResult) -> str:
        """Render concise transcript stats and preview."""
        if result.result_state != "COMPLETE":
            link = f"https://console.apify.com/view/runs/{result.run_id}"
            if result.result_state == "FAILED":
                return f"Audio run {result.run_id} ended with status {result.run_status}. Open its run log: {link}"
            return (
                f"Audio run {result.run_id} returned {result.result_state} (Apify status {result.run_status}). "
                f"Pass {result.run_id} as existing_run_id to read this run. Apify Console: {link}"
            )
        count = len(result.items)
        cap = result.max_spend_usd
        cap_summary = f"spend cap ${cap:.2f}" if cap is not None else "no spend cap reported for this existing run"
        lines = [
            f"Audio & Podcast Transcriber returned {count} transcript item(s) ({cap_summary})."
        ]
        for item in result.items[:3]:
            title = item.get("title") or item.get("episodeTitle") or item.get("sourceUrl") or "audio"
            lang = item.get("language") or "auto"
            preview = str(item.get("text") or item.get("markdown") or "").strip().replace("\n", " ")[:140]
            lines.append(f"- {title} [{lang}]: {preview}")
        if count > 3:
            lines.append(f"... and {count - 3} more transcript(s) in the JSON/items output.")
        return "\n".join(lines)
