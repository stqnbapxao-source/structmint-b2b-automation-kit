"""Dataset Merge, Dedupe & Export tool backed by structmint~dataset-lead-dedupe-normalizer."""

from __future__ import annotations

from typing import Any

# Import module (not class) so Dify discovers exactly one Tool subclass here.
import tools.base as base
from structmint_client import (
    ActorRunResult,
    StructMintInputError,
    parse_bool,
    parse_choice,
    parse_csv_or_line_list,
    parse_line_list,
    parse_records_json,
    validate_http_urls,
    validate_spend_cap,
)

DEDUPE_MODES = ("auto", "generic", "lead")
SURVIVORSHIP_RULES = ("most-complete", "first-seen", "last-seen")
EXPORT_FORMATS = ("dataset", "csv", "xlsx", "both")


class DatasetDedupeExportTool(base.StructMintBaseTool):
    """Merge, deduplicate, normalize, and export datasets via StructMint on Apify."""

    actor_slug = "dataset-lead-dedupe-normalizer"
    default_spend_cap_usd = 0.25

    def build_actor_input(
        self,
        params: dict[str, Any],
    ) -> tuple[dict[str, Any], float, tuple[str, ...]]:
        """Validate Dify parameters and build the dataset-lead-dedupe-normalizer payload.

        Args:
            params: Tool input parameters from Dify.

        Returns:
            Tuple of ``(actor_input, max_spend_usd, extra_scrub_values)``.

        Raises:
            StructMintInputError: If no data source is provided or input format is invalid.
        """
        records = parse_records_json(params.get("records_json"))
        csv_text = str(params.get("csv_text") or "").strip()
        source_urls = parse_line_list(params.get("source_urls"))
        if source_urls:
            validate_http_urls(source_urls, "source_urls")
        dataset_ids = parse_csv_or_line_list(params.get("source_dataset_ids"))

        if not records and not csv_text and not source_urls and not dataset_ids:
            raise StructMintInputError(
                "Provide at least one data source: records_json, csv_text, source_urls, or source_dataset_ids."
            )

        spend_cap = validate_spend_cap(
            params.get("max_spend_usd"),
            default_cap=self.default_spend_cap_usd,
        )
        dedupe_keys = parse_csv_or_line_list(params.get("dedupe_keys"))
        mode = parse_choice(params.get("mode"), "mode", DEDUPE_MODES, default="auto")
        survivorship = parse_choice(
            params.get("survivorship"),
            "survivorship",
            SURVIVORSHIP_RULES,
            default="most-complete",
        )
        export_format = parse_choice(
            params.get("export_format"),
            "export_format",
            EXPORT_FORMATS,
            default="dataset",
        )
        flatten_nested = parse_bool(params.get("flatten_nested"), default=False)
        normalize_urls = parse_bool(params.get("normalize_urls"), default=True)

        payload: dict[str, Any] = {
            "mode": mode,
            "survivorship": survivorship,
            "exportFormat": export_format,
            "flattenNested": flatten_nested,
            "normalizeUrls": normalize_urls,
        }
        if records:
            payload["records"] = records
        if csv_text:
            payload["csvText"] = csv_text
        if source_urls:
            payload["sourceUrls"] = source_urls
        if dataset_ids:
            payload["sourceDatasetIds"] = dataset_ids
        if dedupe_keys:
            payload["dedupeKeys"] = dedupe_keys

        return payload, spend_cap, ()

    def format_summary(self, result: ActorRunResult) -> str:
        """Summarize deduplicated dataset output."""
        count = len(result.items)
        sample_keys: list[str] = []
        if result.items and isinstance(result.items[0], dict):
            sample_keys = list(result.items[0].keys())[:8]
        columns_note = f" Columns: {', '.join(sample_keys)}." if sample_keys else ""
        return (
            f"Dataset Merge & Dedupe returned {count} clean record(s) "
            f"(spend cap ${result.max_spend_usd:.2f}).{columns_note}"
        )
