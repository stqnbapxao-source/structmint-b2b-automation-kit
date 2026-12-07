"""PDF & Image OCR Text Extractor tool backed by structmint~pdf-image-ocr-text-extractor."""

from __future__ import annotations

from typing import Any

# Import module (not class) so Dify discovers exactly one Tool subclass here.
import tools.base as base
from structmint_client import (
    ActorRunResult,
    StructMintInputError,
    parse_bool,
    parse_choice,
    parse_float_in_range,
    parse_int_in_range,
    parse_json_object_list,
    parse_line_list,
    validate_http_urls,
    validate_spend_cap,
)

OCR_MODES = ("auto", "force_ocr", "text_only")


class PdfImageOcrTool(base.StructMintBaseTool):
    """Extract text, Markdown, bounding boxes, and RAG chunks from PDFs and images."""

    actor_slug = "pdf-image-ocr-text-extractor"
    default_spend_cap_usd = 0.25

    def build_actor_input(
        self,
        params: dict[str, Any],
    ) -> tuple[dict[str, Any], float, tuple[str, ...]]:
        """Validate Dify parameters and build the pdf-image-ocr-text-extractor payload.

        Args:
            params: Tool input parameters from Dify.

        Returns:
            Tuple of ``(actor_input, max_spend_usd, extra_scrub_values)``.

        Raises:
            StructMintInputError: If no input source is provided, URLs fail validation,
                or numeric bounds are out of range.
        """
        urls = parse_line_list(params.get("urls_text"))
        if urls:
            validate_http_urls(urls, "urls_text")
        dataset_id = str(params.get("source_dataset_id") or "").strip()
        url_field = str(params.get("url_field") or "").strip()
        base64_files = parse_json_object_list(params.get("base64_files_json"), "base64_files_json")
        for idx, entry in enumerate(base64_files):
            if not str(entry.get("base64") or "").strip():
                raise StructMintInputError(
                    f"base64_files_json[{idx}] must include a non-empty 'base64' string."
                )

        if not urls and not dataset_id and not base64_files:
            raise StructMintInputError(
                "Provide at least one input source: urls_text, source_dataset_id, or base64_files_json."
            )

        spend_cap = validate_spend_cap(
            params.get("max_spend_usd"),
            default_cap=self.default_spend_cap_usd,
        )
        ocr_mode = parse_choice(params.get("ocr_mode"), "ocr_mode", OCR_MODES, default="auto")
        min_text_chars = parse_int_in_range(
            params.get("min_text_chars_per_page"),
            "min_text_chars_per_page",
            0,
            2000,
            default=50,
        )
        dpi = parse_int_in_range(params.get("dpi"), "dpi", 120, 350, default=220)
        auto_rotate = parse_bool(params.get("auto_rotate"), default=True)
        min_confidence = parse_float_in_range(
            params.get("min_confidence"),
            "min_confidence",
            0.0,
            0.99,
            default=0.0,
        )
        include_markdown = parse_bool(params.get("include_markdown"), default=True)
        include_boxes = parse_bool(params.get("include_bounding_boxes"), default=False)
        include_rag = parse_bool(params.get("include_rag_chunks"), default=False)
        rag_max_tokens = parse_int_in_range(
            params.get("rag_max_tokens"),
            "rag_max_tokens",
            50,
            2000,
            default=400,
        )
        save_files = parse_bool(params.get("save_files_to_kvs"), default=True)
        max_file_size_mb = parse_int_in_range(
            params.get("max_file_size_mb"),
            "max_file_size_mb",
            1,
            150,
            default=50,
        )
        max_pages = parse_int_in_range(
            params.get("max_pages_per_pdf"),
            "max_pages_per_pdf",
            1,
            500,
            default=50,
        )
        max_files = parse_int_in_range(
            params.get("max_files"),
            "max_files",
            1,
            500,
            default=100,
        )
        request_timeout = parse_int_in_range(
            params.get("request_timeout_secs"),
            "request_timeout_secs",
            5,
            180,
            default=45,
        )

        payload: dict[str, Any] = {
            "urlField": url_field,
            "ocrMode": ocr_mode,
            "minTextCharsPerPage": min_text_chars,
            "dpi": dpi,
            "autoRotate": auto_rotate,
            "minConfidence": min_confidence,
            "includeMarkdown": include_markdown,
            "includeBoundingBoxes": include_boxes,
            "includeRagChunks": include_rag,
            "ragMaxTokens": rag_max_tokens,
            "saveFilesToKvs": save_files,
            "maxFileSizeMb": max_file_size_mb,
            "maxPagesPerPdf": max_pages,
            "maxFiles": max_files,
            "requestTimeoutSecs": request_timeout,
        }
        if urls:
            payload["urlsText"] = "\n".join(urls)
        if dataset_id:
            payload["sourceDatasetId"] = dataset_id
        if base64_files:
            payload["base64Files"] = base64_files

        return payload, spend_cap, ()

    def build_extra_variables(self, result: ActorRunResult) -> dict[str, Any]:
        """Combine extracted Markdown or plain text across all OCR records."""
        sections: list[str] = []
        for item in result.items:
            content = str(item.get("markdown") or item.get("text") or "").strip()
            if not content:
                continue
            filename = str(item.get("filename") or item.get("sourceUrl") or "").strip()
            if filename and not content.startswith("#"):
                sections.append(f"# {filename}\n\n{content}")
            else:
                sections.append(content)
        return {"extracted_markdown": "\n\n---\n\n".join(sections)}

    def format_summary(self, result: ActorRunResult) -> str:
        """Render concise OCR extraction statistics and preview."""
        count = len(result.items)
        lines = [
            f"PDF & Image OCR processed {count} file(s) "
            f"(spend cap ${result.max_spend_usd:.2f})."
        ]
        for item in result.items[:5]:
            name = item.get("filename") or item.get("sourceUrl") or "document"
            status = item.get("status") or "ok"
            pages = item.get("pageCount", 0)
            conf = item.get("avgConfidence")
            conf_note = f", confidence={conf:.2%}" if isinstance(conf, (int, float)) else ""
            lines.append(f"- {name} [{status}]: {pages} page(s){conf_note}")
        if count > 5:
            lines.append(f"... and {count - 5} more file(s) in the JSON/items output.")
        return "\n".join(lines)
