"""Unit tests for the StructMint Automation Dify tool plugin.

Excluded from the packaged ``.difypkg`` via ``.difyignore``.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs

import httpx
import pytest
from dify_plugin.errors.tool import ToolProviderCredentialValidationError

PLUGIN_ROOT = Path(__file__).resolve().parents[1]
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from provider.structmint_automation import StructMintAutomationProvider  # noqa: E402
from structmint_client import (  # noqa: E402
    API_BASE_URL,
    StructMintApifyClient,
    StructMintAuthError,
    StructMintError,
    StructMintInputError,
    redact_sensitive_text,
)
from tools.bulk_media_downloader import BulkMediaDownloaderTool  # noqa: E402
from tools.dataset_dedupe_export import DatasetDedupeExportTool  # noqa: E402
from tools.extract_diff_pdf_tables import ExtractDiffPdfTablesTool  # noqa: E402
from tools.transcribe_audio_podcast import TranscribeAudioPodcastTool  # noqa: E402


class _FakeRuntime:
    def __init__(self, creds: dict[str, Any]) -> None:
        self.credentials = creds


def _make_tool(tool_cls: type, auth_val: str = "apify_api_testvalue123456789"):
    """Instantiate a Dify Tool subclass with mocked runtime credentials and message helpers."""
    tool = tool_cls.__new__(tool_cls)
    tool.runtime = _FakeRuntime({"apify_api_token": auth_val})
    tool.create_variable_message = lambda name, value: ("var", name, value)
    tool.create_json_message = lambda payload: ("json", payload)
    tool.create_text_message = lambda text: ("text", text)
    return tool


# ---------- Credential validation tests ----------


def test_validate_account_success() -> None:
    captured: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["method"] = request.method
        captured["url"] = str(request.url)
        captured["auth"] = request.headers.get("Authorization")
        return httpx.Response(200, json={"data": {"id": "usr_123", "username": "structmint"}})

    client = StructMintApifyClient(
        bearer_value="apify_api_validunit12345678",
        transport=httpx.MockTransport(handler),
    )
    profile = client.validate_account()
    assert profile["username"] == "structmint"
    assert captured["method"] == "GET"
    assert captured["url"] == f"{API_BASE_URL}/v2/users/me"
    assert captured["auth"] == "Bearer apify_api_validunit12345678"


def test_validate_account_rejects_empty_bearer() -> None:
    with pytest.raises(StructMintAuthError):
        StructMintApifyClient(bearer_value="   ")


def test_provider_validate_credentials_maps_401_without_leaking(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_secret = "apify_api_supersecretvalue999"

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            401,
            json={"error": {"message": f"Invalid key {fake_secret}"}},
        )

    orig_init = StructMintApifyClient.__init__

    def patched_init(self, bearer_value: str, **kwargs: Any) -> None:
        kwargs["transport"] = httpx.MockTransport(handler)
        orig_init(self, bearer_value, **kwargs)

    monkeypatch.setattr(StructMintApifyClient, "__init__", patched_init)
    provider = StructMintAutomationProvider()
    with pytest.raises(ToolProviderCredentialValidationError) as exc_info:
        provider._validate_credentials({"apify_api_token": fake_secret})
    assert fake_secret not in str(exc_info.value)
    assert "401" in str(exc_info.value)


# ---------- Redaction & security tests ----------


def test_redact_sensitive_text_scrubs_patterns_and_literals() -> None:
    raw = (
        "Failed auth: Bearer eyJhbGciOi.payload.sig with apify_api_abcd1234efgh5678 "
        "and sk-proj1234567890abcdef and custom_s3_val_999"
    )
    cleaned = redact_sensitive_text(raw, ("custom_s3_val_999",))
    assert "apify_api_" not in cleaned
    assert "sk-proj1234567890abcdef" not in cleaned
    assert "custom_s3_val_999" not in cleaned
    assert "eyJhbGciOi" not in cleaned
    assert cleaned.count("[REDACTED]") >= 4


def test_client_rejects_unlisted_actor_slug() -> None:
    client = StructMintApifyClient(
        bearer_value="apify_api_validunit12345678",
        transport=httpx.MockTransport(lambda req: httpx.Response(200, json=[])),
    )
    with pytest.raises(StructMintInputError, match="Unsupported StructMint Actor slug"):
        client.run_actor_sync("arbitrary-external-actor", {})


def test_client_http_error_redacts_extra_secrets() -> None:
    byok_val = "gsk_myprivatekey_1234567890"
    bearer_val = "apify_api_topsecret_987654321"

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            400,
            json={"error": {"message": f"Bad input containing {byok_val} and {bearer_val}"}},
        )

    client = StructMintApifyClient(
        bearer_value=bearer_val,
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(StructMintInputError) as exc_info:
        client.run_actor_sync(
            "audio-podcast-transcriber",
            {"mediaUrls": ["https://example.com/a.mp3"]},
            extra_scrub_values=(byok_val,),
        )
    message = str(exc_info.value)
    assert byok_val not in message
    assert bearer_val not in message
    assert "[REDACTED]" in message


def test_client_timeout_returns_safe_retryable_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timed out")

    client = StructMintApifyClient(
        bearer_value="apify_api_validunit12345678",
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(StructMintError) as exc_info:
        client.run_actor_sync("pdf-structured-tables-watch", {"pdfUrls": ["https://example.com/a.pdf"]})
    assert exc_info.value.retryable is True


# ---------- Tool 1: bulk_media_downloader ----------


def test_bulk_media_downloader_builds_payload_and_invokes(monkeypatch: pytest.MonkeyPatch) -> None:
    recorded: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        recorded["url"] = str(request.url)
        recorded["body"] = json.loads(request.content.decode("utf-8"))
        recorded["query"] = parse_qs(request.url.query.decode("utf-8"))
        return httpx.Response(
            200,
            json=[
                {
                    "filename": "photo.webp",
                    "status": "downloaded",
                    "kvsUrl": "https://api.apify.com/v2/key-value-stores/abc/records/photo.webp",
                }
            ],
        )

    tool = _make_tool(BulkMediaDownloaderTool)
    monkeypatch.setattr(
        tool,
        "_create_client",
        lambda: StructMintApifyClient(
            bearer_value="apify_api_validunit12345678",
            transport=httpx.MockTransport(handler),
        ),
    )
    messages = list(
        tool._invoke(
            {
                "urls_text": "# sample\nhttps://example.com/a.png\nhttps://example.com/b.jpg",
                "optimize_images": True,
                "image_format": "webp",
                "image_quality": 85,
                "max_width": 1200,
                "create_zip_archive": True,
                "max_spend_usd": 0.5,
            }
        )
    )
    assert recorded["url"].startswith(
        f"{API_BASE_URL}/v2/acts/structmint~bulk-file-media-downloader/run-sync-get-dataset-items"
    )
    assert recorded["query"]["maxTotalChargeUsd"] == ["0.5"]
    assert recorded["body"]["urlsText"] == "https://example.com/a.png\nhttps://example.com/b.jpg"
    assert recorded["body"]["optimizeImages"] is True
    assert recorded["body"]["imageFormat"] == "webp"
    assert recorded["body"]["maxWidth"] == 1200
    assert recorded["body"]["createZipArchive"] is True
    assert recorded["body"]["maxTotalChargeUsd"] == 0.5

    var_map = {m[1]: m[2] for m in messages if m[0] == "var"}
    assert var_map["item_count"] == 1
    assert var_map["actor_slug"] == "structmint~bulk-file-media-downloader"
    assert any(m[0] == "json" for m in messages)
    assert any(m[0] == "text" and "photo.webp" in m[1] for m in messages)


def test_bulk_media_downloader_validation_errors() -> None:
    tool = _make_tool(BulkMediaDownloaderTool)
    with pytest.raises(StructMintInputError, match="Provide at least one"):
        tool.build_actor_input({})
    with pytest.raises(StructMintInputError, match="invalid HTTP/HTTPS URL"):
        tool.build_actor_input({"urls_text": "ftp://example.com/file.bin"})
    with pytest.raises(StructMintInputError, match="s3_bucket is required"):
        tool.build_actor_input({"source_dataset_id": "ds_123", "upload_to_s3": True})


# ---------- Tool 2: dataset_dedupe_export ----------


def test_dataset_dedupe_export_builds_payload_and_invokes(monkeypatch: pytest.MonkeyPatch) -> None:
    recorded: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        recorded["url"] = str(request.url)
        recorded["body"] = json.loads(request.content.decode("utf-8"))
        recorded["query"] = parse_qs(request.url.query.decode("utf-8"))
        return httpx.Response(200, json=[{"sku": "SKU-1", "url": "https://example.com/p1"}])

    tool = _make_tool(DatasetDedupeExportTool)
    monkeypatch.setattr(
        tool,
        "_create_client",
        lambda: StructMintApifyClient(
            bearer_value="apify_api_validunit12345678",
            transport=httpx.MockTransport(handler),
        ),
    )
    messages = list(
        tool._invoke(
            {
                "records_json": json.dumps(
                    [
                        {"sku": "SKU-1", "url": "https://example.com/p1?utm_source=x"},
                        {"sku": "SKU-1", "url": "https://example.com/p1"},
                    ]
                ),
                "dedupe_keys": "sku, url",
                "mode": "generic",
                "survivorship": "most-complete",
                "export_format": "xlsx",
                "flatten_nested": True,
                "max_spend_usd": 0.15,
            }
        )
    )
    assert recorded["url"].startswith(
        f"{API_BASE_URL}/v2/acts/structmint~dataset-lead-dedupe-normalizer/run-sync-get-dataset-items"
    )
    assert recorded["query"]["maxTotalChargeUsd"] == ["0.15"]
    assert recorded["body"]["dedupeKeys"] == ["sku", "url"]
    assert recorded["body"]["exportFormat"] == "xlsx"
    assert recorded["body"]["flattenNested"] is True
    assert len(recorded["body"]["records"]) == 2

    var_map = {m[1]: m[2] for m in messages if m[0] == "var"}
    assert var_map["item_count"] == 1
    assert var_map["items"][0]["sku"] == "SKU-1"


def test_dataset_dedupe_export_validation_errors() -> None:
    tool = _make_tool(DatasetDedupeExportTool)
    with pytest.raises(StructMintInputError, match="Provide at least one data source"):
        tool.build_actor_input({})
    with pytest.raises(StructMintInputError, match="not valid JSON"):
        tool.build_actor_input({"records_json": "{broken"})
    with pytest.raises(StructMintInputError, match="JSON array of objects"):
        tool.build_actor_input({"records_json": "[1, 2, 3]"})


# ---------- Tool 3: transcribe_audio_podcast ----------


def test_transcribe_audio_podcast_builds_payload_and_invokes(monkeypatch: pytest.MonkeyPatch) -> None:
    recorded: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        recorded["url"] = str(request.url)
        recorded["body"] = json.loads(request.content.decode("utf-8"))
        recorded["query"] = parse_qs(request.url.query.decode("utf-8"))
        return httpx.Response(
            200,
            json=[
                {
                    "title": "Episode 1",
                    "language": "en",
                    "text": "Hello from StructMint.",
                    "markdown": "[00:00] Hello from StructMint.",
                }
            ],
        )

    tool = _make_tool(TranscribeAudioPodcastTool)
    monkeypatch.setattr(
        tool,
        "_create_client",
        lambda: StructMintApifyClient(
            bearer_value="apify_api_validunit12345678",
            transport=httpx.MockTransport(handler),
        ),
    )
    messages = list(
        tool._invoke(
            {
                "rss_feed_urls": "https://example.com/feed.xml",
                "max_episodes_per_feed": 2,
                "byok_provider": "groq",
                "byok_api_key": "gsk_testvalue_123456789",
                "language": "en",
                "include_rag_chunks": True,
                "rag_max_tokens": 400,
                "max_spend_usd": 0.30,
            }
        )
    )
    assert recorded["url"].startswith(
        f"{API_BASE_URL}/v2/acts/structmint~audio-podcast-transcriber/run-sync-get-dataset-items"
    )
    assert recorded["query"]["maxTotalChargeUsd"] == ["0.3"]
    assert recorded["body"]["rssFeedUrls"] == ["https://example.com/feed.xml"]
    assert recorded["body"]["byokProvider"] == "groq"
    assert recorded["body"]["byokApiKey"] == "gsk_testvalue_123456789"
    assert recorded["body"]["ragMaxTokens"] == 400

    var_map = {m[1]: m[2] for m in messages if m[0] == "var"}
    assert var_map["item_count"] == 1
    assert "Hello from StructMint." in var_map["transcript_markdown"]


def test_transcribe_audio_podcast_validation_errors() -> None:
    tool = _make_tool(TranscribeAudioPodcastTool)
    with pytest.raises(StructMintInputError, match="Provide at least one source"):
        tool.build_actor_input({})
    with pytest.raises(StructMintInputError, match="byok_api_key is required"):
        tool.build_actor_input({"media_urls": "https://example.com/a.mp3", "byok_provider": "openai"})
    with pytest.raises(StructMintInputError, match="ISO-639-1"):
        tool.build_actor_input({"media_urls": "https://example.com/a.mp3", "language": "english"})


# ---------- Tool 4: extract_diff_pdf_tables ----------


def test_extract_diff_pdf_tables_builds_payload_and_invokes(monkeypatch: pytest.MonkeyPatch) -> None:
    recorded: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        recorded["url"] = str(request.url)
        recorded["body"] = json.loads(request.content.decode("utf-8"))
        recorded["query"] = parse_qs(request.url.query.decode("utf-8"))
        return httpx.Response(
            200,
            json=[
                {
                    "title": "Q4 Fee Schedule",
                    "tableCount": 2,
                    "documentMarkdown": "| Plan | Price |\n| --- | --- |\n| Pro | $20 |",
                    "reportDiff": {"status": "changed"},
                }
            ],
        )

    tool = _make_tool(ExtractDiffPdfTablesTool)
    monkeypatch.setattr(
        tool,
        "_create_client",
        lambda: StructMintApifyClient(
            bearer_value="apify_api_validunit12345678",
            transport=httpx.MockTransport(handler),
        ),
    )
    messages = list(
        tool._invoke(
            {
                "pdf_urls": "https://example.com/q4.pdf\nhttps://example.com/q1.pdf",
                "table_strategy": "lines",
                "watch_mode": True,
                "watch_state_key": "fee-series",
                "match_baseline_by_watch_key": True,
                "row_key_columns": "section, code",
                "max_pages_per_pdf": 50,
                "max_spend_usd": 0.05,
            }
        )
    )
    assert recorded["url"].startswith(
        f"{API_BASE_URL}/v2/acts/structmint~pdf-structured-tables-watch/run-sync-get-dataset-items"
    )
    assert recorded["query"]["maxTotalChargeUsd"] == ["0.05"]
    assert recorded["body"]["pdfUrls"] == ["https://example.com/q4.pdf", "https://example.com/q1.pdf"]
    assert recorded["body"]["tableStrategy"] == "lines"
    assert recorded["body"]["watchMode"] is True
    assert recorded["body"]["matchBaselineByWatchKey"] is True
    assert recorded["body"]["rowKeyColumns"] == ["section", "code"]
    assert recorded["body"]["maxPagesPerPdf"] == 50

    var_map = {m[1]: m[2] for m in messages if m[0] == "var"}
    assert var_map["item_count"] == 1
    assert "| Pro | $20 |" in var_map["document_markdown"]


def test_extract_diff_pdf_tables_validation_errors() -> None:
    tool = _make_tool(ExtractDiffPdfTablesTool)
    with pytest.raises(StructMintInputError, match="pdf_urls is required"):
        tool.build_actor_input({})
    with pytest.raises(StructMintInputError, match="max_spend_usd must be between"):
        tool.build_actor_input({"pdf_urls": "https://example.com/a.pdf", "max_spend_usd": 0.001})
