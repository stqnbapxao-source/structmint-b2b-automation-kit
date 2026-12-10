"""Unit tests for the StructMint Automation Dify tool plugin.

Excluded from the packaged ``.difypkg`` via ``.difyignore``.
"""

from __future__ import annotations

import importlib
import inspect
import json
import sys
from hashlib import sha256
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs
from zipfile import ZipFile

import httpx
import pytest
import yaml
from dify_plugin import Tool
from dify_plugin.errors.tool import ToolProviderCredentialValidationError

PLUGIN_ROOT = Path(__file__).resolve().parents[1]
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from provider.structmint_automation import StructMintAutomationProvider  # noqa: E402
from structmint_client import (  # noqa: E402
    ALLOWED_ACTOR_SLUGS,
    API_BASE_URL,
    USER_AGENT,
    StructMintApifyClient,
    StructMintAuthError,
    StructMintError,
    StructMintInputError,
    redact_sensitive_text,
    validate_http_urls,
    validate_spend_cap,
)
from tools.ai_image_upscaler import AiImageUpscalerTool  # noqa: E402
from tools.bulk_media_downloader import BulkMediaDownloaderTool  # noqa: E402
from tools.dataset_dedupe_export import DatasetDedupeExportTool  # noqa: E402
from tools.extract_diff_pdf_tables import ExtractDiffPdfTablesTool  # noqa: E402
from tools.google_sheets_sync import GoogleSheetsSyncTool  # noqa: E402
from tools.pagespeed_cwv_auditor import PageSpeedCwvAuditorTool  # noqa: E402
from tools.pdf_image_ocr import PdfImageOcrTool  # noqa: E402
from tools.transcribe_audio_podcast import TranscribeAudioPodcastTool  # noqa: E402


class _FakeRuntime:
    def __init__(self, creds: dict[str, Any]) -> None:
        self.credentials = creds


def _make_tool(tool_cls: type, auth_val: str = ("apify_api_" + "testvalue123456789")):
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
        bearer_value=("apify_api_" + "validunit12345678"),
        transport=httpx.MockTransport(handler),
    )
    profile = client.validate_account()
    assert profile["username"] == "structmint"
    assert captured["method"] == "GET"
    assert captured["url"] == f"{API_BASE_URL}/v2/users/me"
    assert captured["auth"] == ("Bearer apify_api_" + "validunit12345678")


def test_validate_account_rejects_empty_bearer() -> None:
    with pytest.raises(StructMintAuthError):
        StructMintApifyClient(bearer_value="   ")


def test_provider_validate_credentials_maps_401_without_leaking(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_secret = ("apify_api_" + "supersecretvalue999")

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
    jwt_fixture = "eyJhbGci" + "Oi.payload.sig"
    sk_fixture = "sk-" + "proj1234567890abcdef"
    raw = (
        f"Failed auth: Bearer {jwt_fixture} with "
        + "apify_api_"
        + f"abcd1234efgh5678 and {sk_fixture} and custom_s3_val_999"
    )
    cleaned = redact_sensitive_text(raw, ("custom_s3_val_999",))
    assert "apify_api_" not in cleaned
    assert sk_fixture not in cleaned
    assert "custom_s3_val_999" not in cleaned
    assert ("eyJhbGci" + "Oi") not in cleaned
    assert cleaned.count("[REDACTED]") >= 4


def test_client_rejects_unlisted_actor_slug() -> None:
    client = StructMintApifyClient(
        bearer_value=("apify_api_" + "validunit12345678"),
        transport=httpx.MockTransport(lambda req: httpx.Response(200, json=[])),
    )
    with pytest.raises(StructMintInputError, match="Unsupported StructMint Actor slug"):
        client.run_actor_sync("arbitrary-external-actor", {})


def test_client_http_error_redacts_extra_secrets() -> None:
    byok_val = "gsk_myprivatekey_1234567890"
    bearer_val = ("apify_api_" + "topsecret_987654321")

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
        bearer_value=("apify_api_" + "validunit12345678"),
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
            bearer_value=("apify_api_" + "validunit12345678"),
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


def test_bulk_workflow_uses_one_capped_webp_export() -> None:
    """Check the downloadable template against the plugin's current input builder."""
    workflow = PLUGIN_ROOT.parents[1] / "workflows" / "dify" / "product-image-to-webp-zip.yml"
    dsl = workflow.read_bytes()
    with ZipFile(workflow.with_suffix(".ifpkg")) as package:
        assert package.read("app.yaml") == dsl
        manifest = yaml.safe_load(package.read("manifest.yaml"))
    assert manifest["apps"] == [{"path": "app.yaml", "size": len(dsl), "sha256": sha256(dsl).hexdigest()}]
    graph = yaml.safe_load(dsl)["workflow"]["graph"]
    nodes = {node["id"]: node["data"] for node in graph["nodes"]}
    assert [(edge["source"], edge["target"]) for edge in graph["edges"]] == [
        ("start", "convert"), ("convert", "check"), ("check", "result")
    ]
    tool = nodes["convert"]
    assert tool["tool_parameters"]["urls_text"]["value"] == ["start", "image_url"]
    assert tool["retry_config"]["retry_enabled"] is False
    settings = {name: setting["value"] for name, setting in tool["tool_configurations"].items()}
    media_url = "https://example.com/catalog.png"
    actor_input, cap, _ = _make_tool(BulkMediaDownloaderTool).build_actor_input({
        **settings, "urls_text": media_url,
    })
    assert actor_input["urlsText"] == media_url
    assert actor_input["maxFiles"] == 1
    assert actor_input["imageFormat"] == "webp"
    assert actor_input["createZipArchive"] is True
    assert cap == 0.01
    assert {item["variable"]: item["value_selector"] for item in nodes["result"]["outputs"]} == {
        "returned_files": ["convert", "item_count"], "items": ["convert", "items"],
        "result_status": ["check", "result_status"], "matched_zip_entry": ["check", "matched_zip_entry"],
        "next_action": ["check", "next_action"],
    }


def test_bulk_workflow_verifies_the_requested_webp_before_returning_a_matched_entry() -> None:
    """Run the real Code node against matching, partial and mismatched receipts."""
    workflow = PLUGIN_ROOT.parents[1] / "workflows" / "dify" / "product-image-to-webp-zip.yml"
    graph = yaml.safe_load(workflow.read_bytes())["workflow"]["graph"]
    check = next(node["data"] for node in graph["nodes"] if node["id"] == "check")
    assert check["variables"] == [
        {"variable": "image_url", "value_selector": ["start", "image_url"]},
        {"variable": "items", "value_selector": ["convert", "items"]},
    ]
    scope: dict[str, Any] = {}
    exec(compile(check["code"], str(workflow), "exec"), scope)
    validate = scope["main"]
    url = "https://example.com/catalog.png?width=600"
    entry = {"sourceUrl": url, "status": "downloaded", "mimeType": "image/webp", "zipEntryPath": "photo.webp"}
    result = validate(f" {url} ", [entry])
    assert result.keys() == check["outputs"].keys()
    assert (result["result_status"], result["matched_zip_entry"]) == ("MATCHED", "photo.webp")

    for requested, rows, expected in (
        ("https://example.com/product-page", [entry], "SOURCE_MISMATCH"),
        ("https://example.com/catalog.png?width=800", [entry], "SOURCE_MISMATCH"),
        (url, [{**entry, "status": "budget_skipped"}], "NOT_DOWNLOADED"),
        (url, [{**entry, "mimeType": "image/png"}], "NO_WEBP_ENTRY"),
        (url, [{**entry, "zipEntryPath": None}], "NO_WEBP_ENTRY"),
        (url, [], "UNVERIFIED"),
        (url, [entry, entry], "UNVERIFIED"),
    ):
        result = validate(requested, rows)
        assert (result["result_status"], result["matched_zip_entry"]) == (expected, "")
        assert "original" in result["next_action"]


def test_bulk_media_downloader_validation_errors() -> None:
    tool = _make_tool(BulkMediaDownloaderTool)
    with pytest.raises(StructMintInputError, match="Provide at least one"):
        tool.build_actor_input({})
    with pytest.raises(StructMintInputError, match="invalid HTTP/HTTPS URL"):
        tool.build_actor_input({"urls_text": "ftp://example.com/file.bin"})
    with pytest.raises(StructMintInputError, match="s3_bucket is required"):
        tool.build_actor_input({"source_dataset_id": "ds_123", "upload_to_s3": True})


# ---------- Tool 2: dataset_dedupe_export ----------


def test_catalog_workflow_validates_keys_before_building_a_capped_actor_input() -> None:
    """Verify the imported workflow forwards valid composite keys to the current tool."""
    workflow = PLUGIN_ROOT.parents[1] / "workflows" / "dify" / "catalog-dedupe-to-excel.yml"
    package = workflow.with_suffix(".ifpkg")
    yaml_bytes = workflow.read_bytes()
    with ZipFile(package) as archive:
        assert archive.read("app.yaml") == yaml_bytes
        manifest = yaml.safe_load(archive.read("manifest.yaml"))
    assert manifest["apps"] == [{"path": "app.yaml", "size": len(yaml_bytes), "sha256": sha256(yaml_bytes).hexdigest()}]
    graph = yaml.safe_load(yaml_bytes)["workflow"]["graph"]
    nodes = {node["id"]: node["data"] for node in graph["nodes"]}
    assert [(edge["source"], edge["target"]) for edge in graph["edges"]] == [
        ("start", "validate"), ("validate", "merge"), ("merge", "result")
    ]
    merge = nodes["merge"]
    assert merge["tool_parameters"]["dedupe_keys"] == {"type": "variable", "value": ["validate", "keys"]}
    assert not merge["retry_config"]["retry_enabled"]
    result_selectors = {
        output["variable"]: output["value_selector"] for output in nodes["result"]["outputs"]
    }
    assert result_selectors == {
        "input_rows": ["validate", "input_rows"],
        "dataset_rows": ["merge", "item_count"],
        "charge_cap_usd": ["merge", "max_spend_usd"],
        "items": ["merge", "items"],
    }
    code: dict[str, Any] = {}
    exec(compile(nodes["validate"]["code"], str(workflow), "exec"), code)
    validate = code["main"]
    assert validate("sku,Title\n00105,Tee") == {"keys": "sku", "input_rows": 1}
    supplier_csv = "Supplier,sku,Title\r\nA,00105,Tee\r\nB,00105,Blue"
    checked = validate(supplier_csv, " Supplier, sku ")
    assert checked == {"keys": "Supplier,sku", "input_rows": 2}
    config = {key: value["value"] for key, value in merge["tool_configurations"].items()}
    actor = _make_tool(DatasetDedupeExportTool)
    body, cap, _ = actor.build_actor_input({**config, "csv_text": supplier_csv, "dedupe_keys": checked["keys"]})
    assert body["dedupeKeys"] == ["Supplier", "sku"]
    assert body["csvText"] == supplier_csv
    assert body["exportFormat"] == "xlsx"
    assert cap == 0.01
    larger_catalog = "sku,name\n" + "\n".join(f"{i:05d},Product {i}" for i in range(40))
    checked_large = validate(larger_catalog)
    assert checked_large["input_rows"] == 40
    large_body, large_cap, _ = actor.build_actor_input({
        **config, "csv_text": larger_catalog, "dedupe_keys": checked_large["keys"], "max_spend_usd": 0.02,
    })
    assert large_body["csvText"] == larger_catalog
    assert large_cap == 0.02
    with pytest.raises(ValueError, match="Missing or duplicate CSV columns: supplier"):
        validate(supplier_csv, "supplier,sku")
    with pytest.raises(ValueError, match="Missing or duplicate CSV columns: sku"):
        validate("sku,sku\n00105,00105", "sku")
    with pytest.raises(ValueError, match="distinct comma-separated"):
        validate(supplier_csv, "sku,sku")

    assert validate('sku,name,weight_g\n00105,"Cotton, Blue",120\n00106,Plain Tee') == {"keys": "sku", "input_rows": 2}
    assert validate('sku,name,weight_g\n00105,"Cotton\nTee",120\n00106,Plain Tee') == {"keys": "sku", "input_rows": 2}
    with pytest.raises(ValueError, match="line 3 has more columns than the header"):
        validate("sku,name,weight_g\n00105,Cotton Tee,120\n00106,Tee, Blue,220")
    with pytest.raises(ValueError, match="CSV quoting near line 3"):
        validate('sku,name,weight_g\n00105,Cotton Tee,120\n00106,"Unclosed value')

    assert validate("sku,title\n00105,Tee\n00105,Cotton Tee") == {"keys": "sku", "input_rows": 2}
    assert validate("sku,title\nA,Tee\n\u00a0a\u00a0,Cotton Tee") == {"keys": "sku", "input_rows": 2}
    assert validate("sku,title\n,Unkeyed\n,Also unkeyed") == {"keys": "sku", "input_rows": 2}
    with pytest.raises(ValueError, match="data rows 1 and 2 would merge"):
        validate("sku,title\n,Unkeyed\n\n__UNKEYED_0__,Keyed")
    with pytest.raises(ValueError, match="data rows 1 and 2 would merge"):
        validate("sku,variant,title\nA\x1fB,C,First\nA,B\x1fC,Second", "sku,variant")
    with pytest.raises(ValueError, match="data rows 1 and 2 would merge"):
        validate("sku,variant,title\nA\x1f,B,First\nA,\x1fB,Second", "sku,variant")
    with pytest.raises(ValueError, match="data rows 2 and 3 would merge"):
        validate("sku,title\n\x1f,\n,Unkeyed\n__UNKEYED_1__,Keyed")
    assert validate("url,title\nhttps://www.example.com/a,First\nhttps://example.com/a,Second", "url") == {
        "keys": "url", "input_rows": 2
    }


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
            bearer_value=("apify_api_" + "validunit12345678"),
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
        if request.method == "POST":
            recorded["url"] = str(request.url)
            recorded["body"] = json.loads(request.content.decode("utf-8"))
            recorded["query"] = parse_qs(request.url.query.decode("utf-8"))
            return httpx.Response(201, json={"data": {"id": "audioRun001", "status": "READY"}})
        if request.url.path == "/v2/actor-runs/audioRun001":
            assert request.url.params["waitForFinish"] == "60"
            return httpx.Response(200, json={"data": {"id": "audioRun001", "status": "SUCCEEDED"}})
        assert request.url.path == "/v2/actor-runs/audioRun001/dataset/items"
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
            bearer_value=("apify_api_" + "validunit12345678"),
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
        f"{API_BASE_URL}/v2/actors/structmint~audio-podcast-transcriber/runs"
    )
    assert recorded["query"]["maxTotalChargeUsd"] == ["0.3"]
    assert recorded["query"]["waitForFinish"] == ["0"]
    assert recorded["body"]["rssFeedUrls"] == ["https://example.com/feed.xml"]
    assert recorded["body"]["byokProvider"] == "groq"
    assert recorded["body"]["byokApiKey"] == "gsk_testvalue_123456789"
    assert recorded["body"]["ragMaxTokens"] == 400

    var_map = {m[1]: m[2] for m in messages if m[0] == "var"}
    assert var_map["item_count"] == 1
    assert var_map["run_id"] == "audioRun001"
    assert var_map["result_state"] == "COMPLETE"
    assert "Hello from StructMint." in var_map["transcript_markdown"]


def test_transcribe_audio_podcast_validation_errors() -> None:
    tool = _make_tool(TranscribeAudioPodcastTool)
    with pytest.raises(StructMintInputError, match="Provide at least one source"):
        tool.build_actor_input({})
    with pytest.raises(StructMintInputError, match="byok_api_key is required"):
        tool.build_actor_input({"media_urls": "https://example.com/a.mp3", "byok_provider": "openai"})
    with pytest.raises(StructMintInputError, match="ISO-639-1"):
        tool.build_actor_input({"media_urls": "https://example.com/a.mp3", "language": "english"})


@pytest.mark.parametrize("use_workflow_template", [False, True])
def test_pending_audio_receipt_can_be_read_without_a_second_launch(
    monkeypatch: pytest.MonkeyPatch, use_workflow_template: bool,
) -> None:
    """Test native tool inputs and the published workflow against the same run lifecycle."""
    requests = []
    run_id = "audioLong001"
    actor_id = "audioActor"
    state = "RUNNING"
    media_url = "https://example.com/episode.mp3"
    expected_cap = 0.25
    launch_parameters = {"media_urls": media_url}
    read_parameters = {"existing_run_id": run_id}
    if use_workflow_template:
        template = PLUGIN_ROOT.parents[1] / "workflows" / "dify" / "transcribe-audio-with-recovery.yml"
        dsl = template.read_bytes()
        with ZipFile(template.with_suffix(".ifpkg")) as package:
            assert package.namelist() == ["manifest.yaml", "app.yaml"]
            assert package.read("app.yaml") == dsl
            manifest = yaml.safe_load(package.read("manifest.yaml"))
            assert manifest["apps"] == [{"path": "app.yaml", "size": len(dsl), "sha256": sha256(dsl).hexdigest()}]
        app = yaml.safe_load(dsl)
        nodes = {node["id"]: node["data"] for node in app["workflow"]["graph"]["nodes"]}
        transcribe = nodes["transcribe"]
        identifier = app["dependencies"][0]["value"]["marketplace_plugin_unique_identifier"]
        assert identifier == transcribe["plugin_unique_identifier"]
        assert identifier.startswith("structmint/structmint_automation:0.2.1@")
        assert transcribe["tool_name"] == "transcribe_audio_podcast"
        assert transcribe["retry_config"]["retry_enabled"] is False
        assert transcribe["tool_parameters"] == {
            name: {"type": "variable", "value": ["validate", name]}
            for name in ("media_urls", "existing_run_id")
        }
        output_fields = {output["variable"] for output in nodes["result"]["outputs"]}
        assert output_fields == {"run_id", "run_url", "run_status", "result_state", "transcript_markdown"}
        scope: dict[str, Any] = {}
        exec(nodes["validate"]["code"], scope)
        prepare = scope["main"]
        invalid_inputs = (
            {},
            {"audio_url": media_url, "existing_run_id": run_id},
            {"audio_url": f"{media_url}\n{media_url}"},
            {"existing_run_id": "../invalid"},
        )
        for invalid in invalid_inputs:
            with pytest.raises(ValueError):
                prepare(**invalid)
        settings = {name: setting["value"] for name, setting in transcribe["tool_configurations"].items()}
        expected_cap = settings["max_spend_usd"]
        assert expected_cap == 0.01
        launch_parameters = {**settings, **prepare(audio_url=media_url)}
        read_parameters = {**settings, **prepare(existing_run_id=run_id)}

    def handler(request: httpx.Request) -> httpx.Response:
        """Record the API method and simulate the original Audio run and its output."""
        requests.append((request.method, request.url.path))
        if request.method == "POST":
            assert float(request.url.params["maxTotalChargeUsd"]) == expected_cap
            assert json.loads(request.content)["mediaUrls"] == [media_url]
            return httpx.Response(201, json={"data": {"id": run_id, "status": "READY"}})
        if request.url.path.endswith("/dataset/items"):
            return httpx.Response(200, json=[{"text": "Finished transcript"}])
        if request.url.path.startswith("/v2/actors/"):
            return httpx.Response(200, json={"data": {"id": actor_id}})
        assert request.url.path == f"/v2/actor-runs/{run_id}"
        return httpx.Response(200, json={"data": {
            "id": run_id, "status": state, "actId": actor_id, "options": {"maxTotalChargeUsd": expected_cap},
        }})

    tool = _make_tool(TranscribeAudioPodcastTool)
    client = StructMintApifyClient("test-token", transport=httpx.MockTransport(handler))
    monkeypatch.setattr(tool, "_create_client", lambda: client)

    pending = list(tool._invoke(launch_parameters))
    values = {message[1]: message[2] for message in pending if message[0] == "var"}
    assert values["run_id"] == run_id
    assert values["result_state"] == "PENDING"
    assert values["items"] == []
    assert "existing_run_id" in pending[-1][1]

    state = "SUCCEEDED"
    completed = list(tool._invoke(read_parameters))
    values = {message[1]: message[2] for message in completed if message[0] == "var"}
    assert values["run_id"] == run_id
    assert values["result_state"] == "COMPLETE"
    assert values["transcript_markdown"] == "Finished transcript"
    assert [method for method, _ in requests] == ["POST", "GET", "GET", "GET", "GET"]


def test_audio_recovery_rejects_other_actors_and_mixed_inputs(monkeypatch: pytest.MonkeyPatch) -> None:
    requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append((request.method, request.url.path))
        if request.url.path.startswith("/v2/actors/"):
            return httpx.Response(200, json={"data": {"id": "audioActor"}})
        return httpx.Response(200, json={"data": {"id": "otherRun123", "actId": "differentActor"}})

    tool = _make_tool(TranscribeAudioPodcastTool)
    client = StructMintApifyClient("test-token", transport=httpx.MockTransport(handler))
    monkeypatch.setattr(tool, "_create_client", lambda: client)
    with pytest.raises(StructMintInputError, match="Clear the media"):
        list(tool._invoke({"existing_run_id": "otherRun123", "media_urls": "https://example.com/file.mp3"}))
    with pytest.raises(StructMintInputError, match="valid Apify run ID"):
        client.read_audio_run("../different")
    assert not requests
    with pytest.raises(StructMintInputError, match="must belong to StructMint Audio"):
        client.read_audio_run("otherRun123")
    assert [method for method, _ in requests] == ["GET", "GET"]


@pytest.mark.parametrize("reported_cap", [None, 120.0])
def test_audio_recovery_reads_existing_runs_with_no_cap_or_a_higher_historical_cap(
    monkeypatch: pytest.MonkeyPatch, reported_cap: float | None,
) -> None:
    """Recover through GETs and report only the cap recorded against the original run."""
    run_id = "existingAudioRun"
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        """Serve metadata, status, or the completed transcript from Apify fixtures."""
        calls.append(request.method)
        if request.url.path.startswith("/v2/actors/"):
            return httpx.Response(200, json={"data": {"id": "audioActor"}})
        if request.url.path.endswith("/dataset/items"):
            return httpx.Response(200, json=[{"text": "Earlier transcript"}])
        return httpx.Response(200, json={"data": {
            "id": run_id, "actId": "audioActor", "status": "SUCCEEDED",
            "options": {"maxTotalChargeUsd": reported_cap},
        }})

    client = StructMintApifyClient("test-token", transport=httpx.MockTransport(handler))
    tool = _make_tool(TranscribeAudioPodcastTool)
    monkeypatch.setattr(tool, "_create_client", lambda: client)
    messages = list(tool._invoke({"existing_run_id": run_id}))
    values = {message[1]: message[2] for message in messages if message[0] == "var"}
    payload = next(message[1] for message in messages if message[0] == "json")
    assert values["result_state"] == "COMPLETE"
    assert values["transcript_markdown"] == "Earlier transcript"
    assert ("max_spend_usd" in values) == (reported_cap is not None)
    assert payload["max_spend_usd"] == reported_cap
    assert calls == ["GET", "GET", "GET"]


def test_audio_keeps_existing_id_on_read_failure_and_does_not_retry_an_ambiguous_post() -> None:
    methods = []
    confirm_launch = True

    def handler(request: httpx.Request) -> httpx.Response:
        methods.append(request.method)
        if request.method == "POST" and confirm_launch:
            return httpx.Response(201, json={"data": {"id": "knownAudioRun", "status": "READY"}})
        raise httpx.ReadTimeout("test timeout", request=request)

    client = StructMintApifyClient("test-token", transport=httpx.MockTransport(handler))
    result = client.start_audio_run({}, max_spend_usd=0.25)
    assert result.run_id == "knownAudioRun"
    assert result.result_state == "RESULT_UNAVAILABLE"
    assert methods == ["POST", "GET"]
    methods.clear()
    confirm_launch = False
    with pytest.raises(StructMintError, match="Check the Actor's runs") as exc_info:
        client.start_audio_run({}, max_spend_usd=0.25)
    assert not exc_info.value.retryable
    assert methods == ["POST"]


def test_spend_cap_rejects_nonfinite_values() -> None:
    for value in (float("nan"), float("inf"), float("-inf")):
        with pytest.raises(StructMintInputError):
            validate_spend_cap(value)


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
            bearer_value=("apify_api_" + "validunit12345678"),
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


# ---------- SSRF & Google key redaction tests ----------


@pytest.mark.parametrize(
    "blocked_url",
    [
        "http://127.0.0.1/secret",
        "http://localhost:8080/admin",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.5/internal.pdf",
        "http://192.168.1.10/image.png",
        "http://metadata.internal/token",
    ],
)
def test_validate_http_urls_blocks_ssrf_hosts(blocked_url: str) -> None:
    with pytest.raises(StructMintInputError, match="private, loopback, or metadata"):
        validate_http_urls([blocked_url], "urls_text")


def test_redact_sensitive_text_scrubs_google_api_keys() -> None:
    raw = "Google PSI rejected key AIzaSyD-ExampleKey1234567890abcdef"
    cleaned = redact_sensitive_text(raw)
    assert "AIzaSyD" not in cleaned
    assert "[REDACTED]" in cleaned


# ---------- Tool 5: google_sheets_sync ----------


def test_google_sheets_sync_import_public_and_invoke(monkeypatch: pytest.MonkeyPatch) -> None:
    recorded: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        recorded["url"] = str(request.url)
        recorded["body"] = json.loads(request.content.decode("utf-8"))
        recorded["query"] = parse_qs(request.url.query.decode("utf-8"))
        return httpx.Response(200, json=[{"Student Name": "Alexandra", "Major": "English"}])

    tool = _make_tool(GoogleSheetsSyncTool)
    monkeypatch.setattr(
        tool,
        "_create_client",
        lambda: StructMintApifyClient(
            bearer_value=("apify_api_" + "validunit12345678"),
            transport=httpx.MockTransport(handler),
        ),
    )
    messages = list(
        tool._invoke(
            {
                "operation_mode": "import_public",
                "spreadsheet_url_or_id": "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms",
                "sheet_name": "Class Data",
                "infer_types": True,
                "max_rows": 500,
                "max_spend_usd": 0.2,
            }
        )
    )
    assert recorded["url"].startswith(
        f"{API_BASE_URL}/v2/acts/structmint~google-sheets-dataset-sync/run-sync-get-dataset-items"
    )
    assert recorded["query"]["maxTotalChargeUsd"] == ["0.2"]
    assert recorded["body"]["operationMode"] == "import_public"
    assert recorded["body"]["spreadsheetUrlOrId"] == "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms"
    assert recorded["body"]["sheetName"] == "Class Data"
    assert recorded["body"]["maxRows"] == 500
    assert recorded["body"]["maxTotalChargeUsd"] == 0.2

    var_map = {m[1]: m[2] for m in messages if m[0] == "var"}
    assert var_map["item_count"] == 1
    assert var_map["actor_slug"] == "structmint~google-sheets-dataset-sync"


def test_google_sheets_sync_export_service_account_upsert_and_scrub(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sa_json = json.dumps(
        {
            "client_email": "sync-bot@project.iam.gserviceaccount.com",
            "private_key": "dummy-pem-material-1234567890",
        }
    )
    recorded: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        recorded["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(
            200,
            json=[
                {
                    "status": "SUCCEEDED",
                    "operationMode": "export_service_account",
                    "rowsSynced": 2,
                    "rowsInserted": 1,
                    "rowsUpdated": 1,
                }
            ],
        )

    tool = _make_tool(GoogleSheetsSyncTool)
    payload, cap, scrub = tool.build_actor_input(
        {
            "operation_mode": "export_service_account",
            "spreadsheet_url_or_id": "1SheetExportId",
            "sheet_name": "Catalog",
            "write_mode": "upsert",
            "primary_key_column": "sku",
            "records_json": json.dumps([{"sku": "A1", "pricing": {"amount": 29}}]),
            "service_account_json": sa_json,
            "value_input_option": "raw",
            "columns": "sku, pricing.amount",
            "watch_mode": True,
            "only_new": True,
            "watch_state_key": "catalog-daily",
        }
    )
    assert cap == 0.15
    assert payload["writeMode"] == "upsert"
    assert payload["primaryKeyColumn"] == "sku"
    assert payload["valueInputOption"] == "RAW"
    assert payload["columns"] == ["sku", "pricing.amount"]
    assert payload["watchMode"] is True
    assert sa_json in scrub
    assert "dummy-pem-material-1234567890" in scrub

    monkeypatch.setattr(
        tool,
        "_create_client",
        lambda: StructMintApifyClient(
            bearer_value=("apify_api_" + "validunit12345678"),
            transport=httpx.MockTransport(handler),
        ),
    )
    messages = list(
        tool._invoke(
            {
                "operation_mode": "export_service_account",
                "spreadsheet_url_or_id": "1SheetExportId",
                "write_mode": "upsert",
                "primary_key_column": "sku",
                "records_json": json.dumps([{"sku": "A1"}]),
                "service_account_json": sa_json,
            }
        )
    )
    assert any(m[0] == "text" and "2 row(s) synced" in m[1] for m in messages)


def test_google_sheets_sync_validation_errors() -> None:
    tool = _make_tool(GoogleSheetsSyncTool)
    with pytest.raises(StructMintInputError, match="spreadsheet_url_or_id is required"):
        tool.build_actor_input({"operation_mode": "import_public"})
    with pytest.raises(StructMintInputError, match="Export modes require at least one source"):
        tool.build_actor_input(
            {
                "operation_mode": "export_service_account",
                "spreadsheet_url_or_id": "1abc",
                "service_account_json": '{"client_email":"a@b.com"}',
            }
        )
    with pytest.raises(StructMintInputError, match="primary_key_column is required"):
        tool.build_actor_input(
            {
                "operation_mode": "export_apps_script",
                "write_mode": "upsert",
                "records_json": '[{"id":1}]',
                "apps_script_url": "https://script.google.com/macros/s/abc/exec",
            }
        )
    with pytest.raises(StructMintInputError, match="apps_script_url is required"):
        tool.build_actor_input(
            {
                "operation_mode": "export_apps_script",
                "records_json": '[{"id":1}]',
            }
        )
    with pytest.raises(StructMintInputError, match="invalid HTTPS URL"):
        tool.build_actor_input(
            {
                "operation_mode": "export_apps_script",
                "records_json": '[{"id":1}]',
                "apps_script_url": "http://script.google.com/macros/s/abc/exec",
            }
        )
    with pytest.raises(StructMintInputError, match="gid must be a numeric"):
        tool.build_actor_input(
            {
                "operation_mode": "import_public",
                "spreadsheet_url_or_id": "1abc",
                "gid": "not-a-number",
            }
        )


# ---------- Tool 6: pdf_image_ocr ----------


def test_pdf_image_ocr_builds_payload_and_invokes(monkeypatch: pytest.MonkeyPatch) -> None:
    recorded: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        recorded["url"] = str(request.url)
        recorded["body"] = json.loads(request.content.decode("utf-8"))
        recorded["query"] = parse_qs(request.url.query.decode("utf-8"))
        return httpx.Response(
            200,
            json=[
                {
                    "filename": "scanned.pdf",
                    "status": "succeeded",
                    "pageCount": 2,
                    "avgConfidence": 0.985,
                    "markdown": "# scanned.pdf\n\n## Page 1\n\nInvoice #1042",
                    "text": "Invoice #1042",
                }
            ],
        )

    tool = _make_tool(PdfImageOcrTool)
    monkeypatch.setattr(
        tool,
        "_create_client",
        lambda: StructMintApifyClient(
            bearer_value=("apify_api_" + "validunit12345678"),
            transport=httpx.MockTransport(handler),
        ),
    )
    messages = list(
        tool._invoke(
            {
                "urls_text": "https://example.com/scanned.pdf",
                "ocr_mode": "force_ocr",
                "dpi": 250,
                "min_confidence": 0.75,
                "include_bounding_boxes": True,
                "include_rag_chunks": True,
                "rag_max_tokens": 500,
                "max_pages_per_pdf": 20,
                "max_spend_usd": 0.35,
            }
        )
    )
    assert recorded["url"].startswith(
        f"{API_BASE_URL}/v2/acts/structmint~pdf-image-ocr-text-extractor/run-sync-get-dataset-items"
    )
    assert recorded["query"]["maxTotalChargeUsd"] == ["0.35"]
    assert recorded["body"]["urlsText"] == "https://example.com/scanned.pdf"
    assert recorded["body"]["ocrMode"] == "force_ocr"
    assert recorded["body"]["dpi"] == 250
    assert recorded["body"]["minConfidence"] == 0.75
    assert recorded["body"]["includeBoundingBoxes"] is True
    assert recorded["body"]["includeRagChunks"] is True
    assert recorded["body"]["ragMaxTokens"] == 500
    assert recorded["body"]["maxPagesPerPdf"] == 20

    var_map = {m[1]: m[2] for m in messages if m[0] == "var"}
    assert var_map["item_count"] == 1
    assert "Invoice #1042" in var_map["extracted_markdown"]
    assert any(m[0] == "text" and "scanned.pdf" in m[1] for m in messages)


def test_pdf_image_ocr_validation_errors() -> None:
    tool = _make_tool(PdfImageOcrTool)
    with pytest.raises(StructMintInputError, match="Provide at least one input source"):
        tool.build_actor_input({})
    with pytest.raises(StructMintInputError, match="private, loopback, or metadata"):
        tool.build_actor_input({"urls_text": "http://127.0.0.1/scan.pdf"})
    with pytest.raises(StructMintInputError, match="dpi must be between 120 and 350"):
        tool.build_actor_input({"urls_text": "https://example.com/scan.pdf", "dpi": 600})
    with pytest.raises(StructMintInputError, match="min_confidence must be between"):
        tool.build_actor_input({"urls_text": "https://example.com/scan.pdf", "min_confidence": 1.2})
    with pytest.raises(StructMintInputError, match="non-empty 'base64'"):
        tool.build_actor_input({"base64_files_json": '[{"filename": "a.png"}]'})


# ---------- Tool 7: ai_image_upscaler ----------


def test_ai_image_upscaler_builds_payload_and_invokes(monkeypatch: pytest.MonkeyPatch) -> None:
    recorded: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        recorded["url"] = str(request.url)
        recorded["body"] = json.loads(request.content.decode("utf-8"))
        recorded["query"] = parse_qs(request.url.query.decode("utf-8"))
        return httpx.Response(
            200,
            json=[
                {
                    "filename": "logo.png",
                    "status": "succeeded",
                    "inputDimensions": "512x512",
                    "outputDimensions": "2048x2048",
                    "outputUrl": "https://api.apify.com/v2/key-value-stores/kvs1/records/upscaled-001.webp",
                }
            ],
        )

    tool = _make_tool(AiImageUpscalerTool)
    monkeypatch.setattr(
        tool,
        "_create_client",
        lambda: StructMintApifyClient(
            bearer_value=("apify_api_" + "validunit12345678"),
            transport=httpx.MockTransport(handler),
        ),
    )
    messages = list(
        tool._invoke(
            {
                "urls_text": "https://example.com/logo.png",
                "scale": "4",
                "mode": "ai_neural",
                "output_format": "webp",
                "quality": 95,
                "preserve_alpha": True,
                "create_zip_archive": True,
                "max_input_dimension": 1024,
                "max_spend_usd": 0.4,
            }
        )
    )
    assert recorded["url"].startswith(
        f"{API_BASE_URL}/v2/acts/structmint~ai-image-upscaler-2x-4x-batch/run-sync-get-dataset-items"
    )
    assert recorded["query"]["maxTotalChargeUsd"] == ["0.4"]
    assert recorded["body"]["scale"] == 4
    assert isinstance(recorded["body"]["scale"], int)
    assert recorded["body"]["mode"] == "ai_neural"
    assert recorded["body"]["outputFormat"] == "webp"
    assert recorded["body"]["quality"] == 95
    assert recorded["body"]["createZipArchive"] is True
    assert recorded["body"]["maxInputDimension"] == 1024

    var_map = {m[1]: m[2] for m in messages if m[0] == "var"}
    assert var_map["item_count"] == 1
    assert var_map["output_urls"] == [
        "https://api.apify.com/v2/key-value-stores/kvs1/records/upscaled-001.webp"
    ]
    assert any(m[0] == "text" and "512x512->2048x2048" in m[1] for m in messages)


def test_ai_image_upscaler_validation_errors() -> None:
    tool = _make_tool(AiImageUpscalerTool)
    with pytest.raises(StructMintInputError, match="Provide at least one image source"):
        tool.build_actor_input({})
    with pytest.raises(StructMintInputError, match="scale must be 2 or 4"):
        tool.build_actor_input({"urls_text": "https://example.com/a.png", "scale": 3})
    with pytest.raises(StructMintInputError, match="quality must be between 50 and 100"):
        tool.build_actor_input({"urls_text": "https://example.com/a.png", "quality": 20})
    with pytest.raises(StructMintInputError, match="private, loopback, or metadata"):
        tool.build_actor_input({"urls_text": "http://169.254.169.254/img.png"})


# ---------- Tool 8: pagespeed_cwv_auditor ----------


def test_pagespeed_cwv_auditor_builds_payload_and_invokes(monkeypatch: pytest.MonkeyPatch) -> None:
    recorded: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        recorded["url"] = str(request.url)
        recorded["body"] = json.loads(request.content.decode("utf-8"))
        recorded["query"] = parse_qs(request.url.query.decode("utf-8"))
        return httpx.Response(
            200,
            json=[
                {
                    "url": "https://example.com/",
                    "strategy": "mobile",
                    "status": "audited",
                    "performanceScore": 92,
                    "accessibilityScore": 98,
                    "bestPracticesScore": 100,
                    "seoScore": 96,
                    "lcpMs": 1420.4,
                    "cls": 0.012,
                    "tbtMs": 45.0,
                    "scoreDelta": {"performanceDelta": -7, "regressionDetected": True},
                }
            ],
        )

    tool = _make_tool(PageSpeedCwvAuditorTool)
    psi_dummy = "AIzaSyTestKeyValue1234567890abcdef"
    _, _, scrub = tool.build_actor_input(
        {
            "sitemap_url": "https://example.com/sitemap.xml",
            "engine": "hybrid",
            "psi_api_key": psi_dummy,
        }
    )
    assert psi_dummy in scrub

    monkeypatch.setattr(
        tool,
        "_create_client",
        lambda: StructMintApifyClient(
            bearer_value=("apify_api_" + "validunit12345678"),
            transport=httpx.MockTransport(handler),
        ),
    )
    messages = list(
        tool._invoke(
            {
                "urls_text": "https://example.com/",
                "strategy": "both",
                "engine": "lighthouse_local",
                "categories": "performance, seo",
                "max_urls": 10,
                "watch_mode": True,
                "watch_state_key": "acme-weekly",
                "regression_threshold_points": 5,
                "max_spend_usd": 0.3,
            }
        )
    )
    assert recorded["url"].startswith(
        f"{API_BASE_URL}/v2/acts/structmint~pagespeed-lighthouse-cwv-auditor/run-sync-get-dataset-items"
    )
    assert recorded["query"]["maxTotalChargeUsd"] == ["0.3"]
    assert recorded["body"]["urlsText"] == "https://example.com/"
    assert recorded["body"]["strategy"] == "both"
    assert recorded["body"]["engine"] == "lighthouse_local"
    assert recorded["body"]["categories"] == ["performance", "seo"]
    assert recorded["body"]["maxUrls"] == 10
    assert recorded["body"]["watchMode"] is True
    assert recorded["body"]["watchStateKey"] == "acme-weekly"
    assert recorded["body"]["maxTotalChargeUsd"] == 0.3

    var_map = {m[1]: m[2] for m in messages if m[0] == "var"}
    assert var_map["item_count"] == 1
    assert "| https://example.com/ | mobile | audited | 92 |" in var_map["audit_summary_markdown"]
    assert "| YES |" in var_map["audit_summary_markdown"]
    assert any(m[0] == "text" and "1 regression(s)" in m[1] for m in messages)


def test_pagespeed_cwv_auditor_validation_errors() -> None:
    tool = _make_tool(PageSpeedCwvAuditorTool)
    with pytest.raises(StructMintInputError, match="Provide at least one target source"):
        tool.build_actor_input({})
    with pytest.raises(StructMintInputError, match="unsupported value 'pwa'"):
        tool.build_actor_input({"urls_text": "https://example.com/", "categories": "performance,pwa"})
    with pytest.raises(StructMintInputError, match="max_urls must be between 1 and 200"):
        tool.build_actor_input({"urls_text": "https://example.com/", "max_urls": 500})
    with pytest.raises(StructMintInputError, match="private, loopback, or metadata"):
        tool.build_actor_input({"sitemap_url": "http://localhost/sitemap.xml"})


# ---------- Manifest, Provider & 8-Tool YAML / Module Integrity ----------


def test_manifest_provider_and_all_8_tools_integrity() -> None:
    manifest = yaml.safe_load((PLUGIN_ROOT / "manifest.yaml").read_text(encoding="utf-8"))
    assert USER_AGENT == f"structmint-automation-dify-plugin/{manifest['version']}"
    assert manifest["label"]["en_US"] and manifest["label"]["zh_Hans"]
    assert manifest["description"]["en_US"] and manifest["description"]["zh_Hans"]
    assert manifest["network"]["domains"] == ["api.apify.com"]

    provider = yaml.safe_load(
        (PLUGIN_ROOT / "provider" / "structmint_automation.yaml").read_text(encoding="utf-8")
    )
    tool_yaml_paths = provider["tools"]
    assert len(tool_yaml_paths) == 8
    assert len(ALLOWED_ACTOR_SLUGS) == 8

    expected_new_zh = {
        "google_sheets_sync",
        "pdf_image_ocr",
        "ai_image_upscaler",
        "pagespeed_cwv_auditor",
    }
    discovered_slugs: set[str] = set()

    for rel_yaml in tool_yaml_paths:
        yaml_path = PLUGIN_ROOT / rel_yaml
        assert yaml_path.exists(), f"Missing tool YAML: {rel_yaml}"
        spec = yaml.safe_load(yaml_path.read_text(encoding="utf-8"))
        tool_name = spec["identity"]["name"]
        py_rel = spec["extra"]["python"]["source"]
        py_path = PLUGIN_ROOT / py_rel
        assert py_path.exists(), f"Missing tool Python source: {py_rel}"

        # Enforce crisp en_US + zh_Hans coverage on all 4 new tools.
        if tool_name in expected_new_zh:
            assert spec["identity"]["label"].get("en_US")
            assert spec["identity"]["label"].get("zh_Hans")
            assert spec["description"]["human"].get("en_US")
            assert spec["description"]["human"].get("zh_Hans")
            for param in spec["parameters"]:
                assert param["label"].get("en_US"), f"{tool_name}.{param['name']} missing en_US label"
                assert param["label"].get("zh_Hans"), f"{tool_name}.{param['name']} missing zh_Hans label"
                assert param["human_description"].get("en_US")
                assert param["human_description"].get("zh_Hans")
                for opt in param.get("options", []):
                    assert opt["label"].get("en_US")
                    assert opt["label"].get("zh_Hans")

        # Verify each tool module exposes EXACTLY ONE dify_plugin.Tool subclass (Dify loader rule).
        module_name = py_rel.removesuffix(".py").replace("/", ".")
        mod = importlib.import_module(module_name)
        tool_subclasses = [
            cls
            for _, cls in inspect.getmembers(mod, inspect.isclass)
            if issubclass(cls, Tool) and cls is not Tool
        ]
        assert len(tool_subclasses) == 1, f"{py_rel} must expose exactly 1 Tool subclass, found {tool_subclasses}"
        slug = tool_subclasses[0].actor_slug
        assert slug in ALLOWED_ACTOR_SLUGS
        discovered_slugs.add(slug)

    assert discovered_slugs == ALLOWED_ACTOR_SLUGS


def test_dify_pdf_edition_workflow_starts_one_capped_run_and_checks_both_results(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Execute the published Code nodes and the native Tool with a mocked Apify response."""
    workflow = PLUGIN_ROOT.parents[1] / "workflows/dify/compare-public-pdf-editions.yml"
    dsl = workflow.read_bytes()
    with ZipFile(workflow.with_suffix(".ifpkg")) as package:
        assert package.namelist() == ["manifest.yaml", "app.yaml"]
        assert package.read("app.yaml") == dsl
        manifest = yaml.safe_load(package.read("manifest.yaml"))
    assert (manifest["format"], manifest["format_version"]) == ("dify.app", 1)
    assert manifest["apps"] == [{"path": "app.yaml", "size": len(dsl), "sha256": sha256(dsl).hexdigest()}]
    app = yaml.safe_load(dsl)
    graph = app["workflow"]["graph"]
    nodes = {node["id"]: node["data"] for node in graph["nodes"]}
    assert [(edge["source"], edge["target"]) for edge in graph["edges"]] == list(
        zip(["start", "prepare", "compare", "verify"], ["prepare", "compare", "verify", "result"])
    )
    compare = nodes["compare"]
    assert compare["tool_name"] == "extract_diff_pdf_tables"
    assert compare["retry_config"]["retry_enabled"] is False
    dependency = app["dependencies"][0]["value"]["marketplace_plugin_unique_identifier"]
    assert dependency == compare["plugin_unique_identifier"]
    code: dict[str, dict[str, Any]] = {"prepare": {}, "verify": {}}
    for name, scope in code.items():
        exec(compile(nodes[name]["code"], str(workflow), "exec"), scope)
    prepare, verify = code["prepare"]["main"], code["verify"]["main"]
    earlier = "https://example.com/fee-schedule-before.pdf"
    later = "https://example.com/fee-schedule-after.pdf"
    with pytest.raises(ValueError, match="distinct URL"):
        prepare(earlier, earlier + "#page=2")
    with pytest.raises(ValueError, match="without credentials"):
        prepare(earlier, "ftp://example.com/after.pdf")
    prepared = prepare(earlier, later, "section, local_code")
    assert prepared["watch_state_key"] != prepare(earlier, later)["watch_state_key"]
    assert set(prepared) == set(compare["tool_parameters"])
    for name, field in compare["tool_parameters"].items():
        assert field == {"type": "variable", "value": ["prepare", name]}

    counts = {"tablesAdded": 0, "tablesRemoved": 0, "tablesChanged": 1, "rowsAddedCount": 0, "rowsRemovedCount": 0}
    cell = {"rowKey": "North depot / 001", "column": "Rate", "previousValue": "10.00", "currentValue": "12.00"}
    diff = {**counts, "hasPreviousBaseline": True, "diffGated": False, "baselineMode": "cell_values", "cellChanges": [cell]}
    first = {"sourceUrl": earlier, "tablesCount": 1, "extractionComplete": True,
             "reportDiff": {"hasPreviousBaseline": False, "diffGated": False}}
    second = {"sourceUrl": later, "tablesCount": 1, "extractionComplete": True, "reportDiff": diff}
    posts: list[httpx.Request] = []

    def handle(request: httpx.Request) -> httpx.Response:
        """Capture the Tool's request and supply a verified two-edition result."""
        posts.append(request)
        return httpx.Response(201, json=[first, second])

    tool = _make_tool(ExtractDiffPdfTablesTool)
    client = StructMintApifyClient("test-token", transport=httpx.MockTransport(handle))
    monkeypatch.setattr(tool, "_create_client", lambda: client)
    constants = {key: field["value"] for key, field in compare["tool_configurations"].items()}
    result = tool.execute_actor({**constants, **prepared})
    [post] = posts
    assert post.method == "POST"
    assert post.url.path == "/v2/acts/structmint~pdf-structured-tables-watch/run-sync-get-dataset-items"
    assert post.url.params["maxTotalChargeUsd"] == "0.02"
    payload = json.loads(post.content)
    assert payload["pdfUrls"] == [earlier, later]
    assert payload["watchStateKey"] == prepared["watch_state_key"]
    assert payload["watchMode"] and payload["matchBaselineByWatchKey"] and payload["storeCellValuesForDiff"]
    assert payload["onlyChanged"] is False
    assert payload["rowKeyColumns"] == ["section", "local_code"]
    output = verify(result.items, prepared["pdf_urls"])
    assert output["comparison_status"] == "COMPARED"
    assert output["changed_cells"] == [cell]
    assert output["change_counts"] == counts
    for bad in (
        [first],
        [second, first],
        [first, {**second, "extractionComplete": False}],
        [first, {**second, "reportDiff": {**diff, "diffGated": True}}],
        [first, {**second, "reportDiff": {**diff, "note": "Baseline mode switched"}}],
        [first, {**second, "reportDiff": {**diff, "baselineMode": "hash_only"}}],
    ):
        unverified = verify(bad, prepared["pdf_urls"])
        assert unverified["comparison_status"] == "REVIEW_REQUIRED"
        assert unverified["changed_cells"] == []
