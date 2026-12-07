"""Bulk File & Media Downloader tool backed by structmint~bulk-file-media-downloader."""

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
    parse_line_list,
    validate_http_urls,
    validate_spend_cap,
)

IMAGE_FORMATS = ("webp", "avif", "jpeg", "png", "original")


class BulkMediaDownloaderTool(base.StructMintBaseTool):
    """Download, optimize, zip, or upload bulk files/images via StructMint on Apify."""

    actor_slug = "bulk-file-media-downloader"
    default_spend_cap_usd = 0.25

    def build_actor_input(
        self,
        params: dict[str, Any],
    ) -> tuple[dict[str, Any], float, tuple[str, ...]]:
        """Validate Dify parameters and construct the bulk-file-media-downloader payload.

        Args:
            params: Tool input parameters from Dify.

        Returns:
            Tuple of ``(actor_input, max_spend_usd, extra_scrub_values)``.

        Raises:
            StructMintInputError: If neither URLs nor a dataset ID is provided, or
                if S3 upload settings or URLs are invalid.
        """
        urls = parse_line_list(params.get("urls_text"))
        if urls:
            validate_http_urls(urls, "urls_text")
        dataset_id = str(params.get("source_dataset_id") or "").strip()

        if not urls and not dataset_id:
            raise StructMintInputError(
                "Provide at least one public URL in urls_text or an Apify Dataset ID in source_dataset_id."
            )

        spend_cap = validate_spend_cap(
            params.get("max_spend_usd"),
            default_cap=self.default_spend_cap_usd,
        )
        max_files = parse_int_in_range(params.get("max_files"), "max_files", 1, 50000, default=100)
        optimize_images = parse_bool(params.get("optimize_images"), default=False)
        image_format = parse_choice(params.get("image_format"), "image_format", IMAGE_FORMATS, default="webp")
        image_quality = parse_int_in_range(params.get("image_quality"), "image_quality", 1, 100, default=82)
        max_width = parse_int_in_range(params.get("max_width"), "max_width", 16, 16384, default=None)
        store_in_kvs = parse_bool(params.get("store_in_kvs"), default=True)
        create_zip_archive = parse_bool(params.get("create_zip_archive"), default=False)
        deduplicate_by_hash = parse_bool(params.get("deduplicate_by_hash"), default=True)
        upload_to_s3 = parse_bool(params.get("upload_to_s3"), default=False)

        payload: dict[str, Any] = {
            "maxFiles": max_files,
            "optimizeImages": optimize_images,
            "imageFormat": image_format,
            "imageQuality": image_quality,
            "storeInKvs": store_in_kvs,
            "createZipArchive": create_zip_archive,
            "deduplicateByHash": deduplicate_by_hash,
            "uploadToS3": upload_to_s3,
            "maxTotalChargeUsd": spend_cap,
        }
        if urls:
            payload["urlsText"] = "\n".join(urls)
        if dataset_id:
            payload["sourceDatasetId"] = dataset_id
        if max_width is not None:
            payload["maxWidth"] = max_width

        extra_scrub: list[str] = []
        if upload_to_s3:
            bucket = str(params.get("s3_bucket") or "").strip()
            s3_id = str(params.get("s3_access_key_id") or "").strip()
            s3_val = str(params.get("s3_secret_access_key") or "").strip()
            if not bucket:
                raise StructMintInputError("s3_bucket is required when upload_to_s3 is enabled.")
            if not s3_id or not s3_val:
                raise StructMintInputError(
                    "s3_access_key_id and s3_secret_access_key are required when upload_to_s3 is enabled."
                )
            endpoint = str(params.get("s3_endpoint") or "").strip()
            if endpoint:
                validate_http_urls([endpoint], "s3_endpoint")
                payload["s3Endpoint"] = endpoint
            payload["s3Bucket"] = bucket
            payload["s3Region"] = str(params.get("s3_region") or "auto").strip() or "auto"
            prefix = str(params.get("s3_prefix") or "").strip()
            if prefix:
                payload["s3Prefix"] = prefix
            payload["accessKeyId"] = s3_id
            payload["secretAccessKey"] = s3_val
            extra_scrub.extend([s3_id, s3_val])

        return payload, spend_cap, tuple(extra_scrub)

    def format_summary(self, result: ActorRunResult) -> str:
        """Summarize downloaded, deduplicated, and skipped files."""
        total = len(result.items)
        succeeded = sum(
            1 for item in result.items if str(item.get("status") or "").lower() in {"downloaded", "ok", "uploaded"}
        )
        lines = [
            f"Bulk Media Downloader processed {total} item(s) ({succeeded} downloaded) "
            f"under ${result.max_spend_usd:.2f} spend cap."
        ]
        for item in result.items[:5]:
            status = item.get("status", "unknown")
            link = item.get("cloudUrl") or item.get("kvsUrl") or item.get("url") or ""
            filename = item.get("filename") or item.get("kvsKey") or "file"
            lines.append(f"- {filename} [{status}] {link}".strip())
        if total > 5:
            lines.append(f"... and {total - 5} more item(s) in the JSON/items output.")
        return "\n".join(lines)
