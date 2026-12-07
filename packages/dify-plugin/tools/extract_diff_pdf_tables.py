"""PDF Tables & Diff Watch tool backed by structmint~pdf-structured-tables-watch."""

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
    parse_int_in_range,
    parse_line_list,
    validate_http_urls,
    validate_spend_cap,
)

TABLE_STRATEGIES = ("auto", "lines", "text")


class ExtractDiffPdfTablesTool(base.StructMintBaseTool):
    """Extract structured PDF tables and compute edition diffs via StructMint on Apify."""

    actor_slug = "pdf-structured-tables-watch"
    default_spend_cap_usd = 0.10

    def build_actor_input(
        self,
        params: dict[str, Any],
    ) -> tuple[dict[str, Any], float, tuple[str, ...]]:
        """Validate Dify parameters and construct the pdf-structured-tables-watch payload.

        Args:
            params: Tool input parameters from Dify.

        Returns:
            Tuple of ``(actor_input, max_spend_usd, extra_scrub_values)``.

        Raises:
            StructMintInputError: If ``pdf_urls`` is empty or contains invalid URLs.
        """
        pdf_urls = parse_line_list(params.get("pdf_urls"))
        if not pdf_urls:
            raise StructMintInputError("pdf_urls is required: provide at least one public HTTP/HTTPS PDF URL.")
        validate_http_urls(pdf_urls, "pdf_urls")

        spend_cap = validate_spend_cap(
            params.get("max_spend_usd"),
            default_cap=self.default_spend_cap_usd,
        )
        table_strategy = parse_choice(
            params.get("table_strategy"),
            "table_strategy",
            TABLE_STRATEGIES,
            default="auto",
        )
        watch_mode = parse_bool(params.get("watch_mode"), default=False)
        only_changed = parse_bool(params.get("only_changed"), default=True)
        watch_state_key = str(params.get("watch_state_key") or "default-pdf-watch").strip() or "default-pdf-watch"
        match_by_key = parse_bool(params.get("match_baseline_by_watch_key"), default=False)
        store_cells = parse_bool(params.get("store_cell_values_for_diff"), default=False)
        row_key_columns = parse_csv_or_line_list(params.get("row_key_columns"))
        include_markdown = parse_bool(params.get("include_markdown"), default=True)
        include_rag_chunks = parse_bool(params.get("include_rag_chunks"), default=True)
        max_pages = parse_int_in_range(
            params.get("max_pages_per_pdf"),
            "max_pages_per_pdf",
            1,
            150,
            default=100,
        )

        payload: dict[str, Any] = {
            "pdfUrls": pdf_urls,
            "tableStrategy": table_strategy,
            "watchMode": watch_mode,
            "onlyChanged": only_changed,
            "watchStateKey": watch_state_key,
            "matchBaselineByWatchKey": match_by_key,
            "storeCellValuesForDiff": store_cells,
            "includeMarkdown": include_markdown,
            "includeRagChunks": include_rag_chunks,
            "maxPagesPerPdf": max_pages,
        }
        if row_key_columns:
            payload["rowKeyColumns"] = row_key_columns

        return payload, spend_cap, ()

    def build_extra_variables(self, result: ActorRunResult) -> dict[str, Any]:
        """Combine extracted document Markdown across returned PDF records."""
        sections: list[str] = []
        for item in result.items:
            md = str(item.get("documentMarkdown") or item.get("markdown") or "").strip()
            if not md:
                continue
            title = str(item.get("title") or item.get("sourceUrl") or "").strip()
            sections.append(f"# {title}\n\n{md}" if title else md)
        return {"document_markdown": "\n\n---\n\n".join(sections)}

    def format_summary(self, result: ActorRunResult) -> str:
        """Summarize extracted tables and optional report diff findings."""
        count = len(result.items)
        lines = [
            f"PDF Tables & Diff Watch returned {count} document item(s) "
            f"(spend cap ${result.max_spend_usd:.2f})."
        ]
        for item in result.items[:5]:
            source = item.get("title") or item.get("sourceUrl") or "pdf"
            table_count = item.get("tableCount")
            if table_count is None and isinstance(item.get("tables"), list):
                table_count = len(item["tables"])
            diff = item.get("reportDiff")
            diff_note = ""
            if isinstance(diff, dict):
                status = diff.get("status") or diff.get("changeStatus") or "checked"
                diff_note = f", diff={status}"
            lines.append(f"- {source}: {table_count if table_count is not None else 0} table(s){diff_note}")
        if count > 5:
            lines.append(f"... and {count - 5} more PDF record(s) in the JSON/items output.")
        return "\n".join(lines)
