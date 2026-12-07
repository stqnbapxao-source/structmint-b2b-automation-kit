"""AI Image Upscaler (2x / 4x) tool backed by structmint~ai-image-upscaler-2x-4x-batch."""

from __future__ import annotations

from typing import Any

# Import module (not class) so Dify discovers exactly one Tool subclass here.
import tools.base as base
from structmint_client import (
    ActorRunResult,
    StructMintInputError,
    parse_bool,
    parse_choice,
    parse_int_in_range,
    parse_json_object_list,
    parse_line_list,
    validate_http_urls,
    validate_spend_cap,
)

UPSCALE_MODES = ("ai_neural", "fast_sharpen")
OUTPUT_FORMATS = ("webp", "png", "jpeg")
ALLOWED_SCALES = (2, 4)


def _parse_scale(raw_value: Any) -> int:
    """Parse target upscale factor into exact integer 2 or 4."""
    if raw_value is None or str(raw_value).strip() == "":
        return 2
    if isinstance(raw_value, bool):
        raise StructMintInputError("scale must be 2 or 4")
    cleaned = str(raw_value).strip().lower().rstrip("x")
    try:
        parsed_float = float(cleaned)
        if not parsed_float.is_integer():
            raise ValueError("not an integer")
        scale_int = int(parsed_float)
    except (TypeError, ValueError):
        raise StructMintInputError("scale must be 2 or 4") from None
    if scale_int not in ALLOWED_SCALES:
        raise StructMintInputError("scale must be 2 or 4")
    return scale_int


class AiImageUpscalerTool(base.StructMintBaseTool):
    """Upscale images 2x or 4x in bulk via StructMint local Real-ESRGAN ONNX on Apify."""

    actor_slug = "ai-image-upscaler-2x-4x-batch"
    default_spend_cap_usd = 0.25

    def build_actor_input(
        self,
        params: dict[str, Any],
    ) -> tuple[dict[str, Any], float, tuple[str, ...]]:
        """Validate Dify parameters and build the ai-image-upscaler-2x-4x-batch payload.

        Args:
            params: Tool input parameters from Dify.

        Returns:
            Tuple of ``(actor_input, max_spend_usd, extra_scrub_values)``.

        Raises:
            StructMintInputError: If no image source is supplied, URLs are invalid,
                or options/bounds fail validation.
        """
        urls = parse_line_list(params.get("urls_text"))
        if urls:
            validate_http_urls(urls, "urls_text")
        dataset_id = str(params.get("source_dataset_id") or "").strip()
        image_url_field = str(params.get("image_url_field") or "").strip()
        base64_images = parse_json_object_list(
            params.get("base64_images_json"),
            "base64_images_json",
        )
        for idx, entry in enumerate(base64_images):
            if not str(entry.get("base64") or "").strip():
                raise StructMintInputError(
                    f"base64_images_json[{idx}] must include a non-empty 'base64' string."
                )

        if not urls and not dataset_id and not base64_images:
            raise StructMintInputError(
                "Provide at least one image source: urls_text, source_dataset_id, or base64_images_json."
            )

        spend_cap = validate_spend_cap(
            params.get("max_spend_usd"),
            default_cap=self.default_spend_cap_usd,
        )
        scale = _parse_scale(params.get("scale"))
        mode = parse_choice(params.get("mode"), "mode", UPSCALE_MODES, default="ai_neural")
        preserve_alpha = parse_bool(params.get("preserve_alpha"), default=True)
        auto_orient = parse_bool(params.get("auto_orient"), default=True)
        output_format = parse_choice(
            params.get("output_format"),
            "output_format",
            OUTPUT_FORMATS,
            default="webp",
        )
        quality = parse_int_in_range(params.get("quality"), "quality", 50, 100, default=90)
        strip_metadata = parse_bool(params.get("strip_metadata"), default=True)
        create_zip_archive = parse_bool(params.get("create_zip_archive"), default=False)
        max_input_dim = parse_int_in_range(
            params.get("max_input_dimension"),
            "max_input_dimension",
            256,
            2048,
            default=2048,
        )
        max_file_size_mb = parse_int_in_range(
            params.get("max_file_size_mb"),
            "max_file_size_mb",
            1,
            100,
            default=25,
        )
        max_images = parse_int_in_range(params.get("max_images"), "max_images", 1, 500, default=100)
        request_timeout = parse_int_in_range(
            params.get("request_timeout_secs"),
            "request_timeout_secs",
            5,
            120,
            default=45,
        )

        payload: dict[str, Any] = {
            "imageUrlField": image_url_field,
            "scale": scale,
            "mode": mode,
            "preserveAlpha": preserve_alpha,
            "autoOrient": auto_orient,
            "outputFormat": output_format,
            "quality": quality,
            "stripMetadata": strip_metadata,
            "createZipArchive": create_zip_archive,
            "maxInputDimension": max_input_dim,
            "maxFileSizeMb": max_file_size_mb,
            "maxImages": max_images,
            "requestTimeoutSecs": request_timeout,
        }
        if urls:
            payload["urlsText"] = "\n".join(urls)
        if dataset_id:
            payload["sourceDatasetId"] = dataset_id
        if base64_images:
            payload["base64Images"] = base64_images

        return payload, spend_cap, ()

    def build_extra_variables(self, result: ActorRunResult) -> dict[str, Any]:
        """Extract direct output image URLs from all succeeded items."""
        urls = [
            str(item["outputUrl"]).strip()
            for item in result.items
            if isinstance(item.get("outputUrl"), str) and item["outputUrl"].strip()
        ]
        return {"output_urls": urls}

    def format_summary(self, result: ActorRunResult) -> str:
        """Render concise upscaling results with dimensions and output URLs."""
        total = len(result.items)
        succeeded = sum(
            1 for item in result.items if str(item.get("status") or "").lower() == "succeeded"
        )
        lines = [
            f"AI Image Upscaler processed {total} image(s) ({succeeded} succeeded) "
            f"under ${result.max_spend_usd:.2f} spend cap."
        ]
        for item in result.items[:5]:
            name = item.get("filename") or item.get("outputKey") or "image"
            status = item.get("status") or "unknown"
            in_dim = item.get("inputDimensions") or ""
            out_dim = item.get("outputDimensions") or ""
            dim_note = f" {in_dim}->{out_dim}" if in_dim and out_dim else ""
            out_url = item.get("outputUrl") or ""
            lines.append(f"- {name} [{status}]{dim_note} {out_url}".strip())
        if total > 5:
            lines.append(f"... and {total - 5} more image(s) in the JSON/items output.")
        return "\n".join(lines)
