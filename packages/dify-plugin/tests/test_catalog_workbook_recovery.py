"""Check the read-only Dify workbook and ZIP workflow and its app package."""

from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile
import json

import pytest
import yaml


PATH = Path(__file__).resolve().parents[3] / "workflows/dify/recover-catalog-workbook.yml"
APP = yaml.safe_load(PATH.read_bytes())
FLOW = APP["workflow"]
GRAPH = FLOW["graph"]
NODES = {node["id"]: node["data"] for node in GRAPH["nodes"]}
RUN_ID = "CatalogRunSample"
CATALOG_ACTOR_ID = "iWnUQnzjymvDBjVAV"
BULK_ACTOR_ID = "szxBZWVjoOwVr1MXL"
DATASET_ID = "FixtureDataset001"


def run_code(node_id: str, **inputs: object) -> dict:
    """Execute the same Code node and verify its declared outputs."""
    node = NODES[node_id]
    namespace = {}
    exec(node["code"], namespace)
    result = namespace["main"](**inputs)
    assert result.keys() == node["outputs"].keys()
    return result


def test_app_package_and_verified_read_routes():
    """Verify the artifact, scoped API requests and no-launch graph."""
    with ZipFile(PATH.with_suffix(".ifpkg")) as archive:
        assert archive.namelist() == ["manifest.yaml", "app.yaml"]
        dsl = PATH.read_bytes()
        assert archive.read("app.yaml") == dsl
        assert yaml.safe_load(archive.read("manifest.yaml"))["apps"] == [
            {"path": "app.yaml", "size": len(dsl), "sha256": sha256(dsl).hexdigest()}
        ]
    assert APP["dependencies"] == []
    [credential] = FLOW["environment_variables"]
    assert (credential["name"], credential["value_type"], credential["value"]) == ("APIFY_TOKEN", "secret", "")
    http_nodes = {key: node for key, node in NODES.items() if node["type"] == "http-request"}
    base = "https://api.apify.com/v2/actor-runs/{{#validate.run_id#}}"
    assert {key: node["url"] for key, node in http_nodes.items()} == {
        "read-run": base,
        "read-workbook-key": base + "/key-value-store/keys?prefix={{#choose-artifact.artifact_key#}}&limit=2",
        "read-run-summary": base + "/key-value-store/records/OUTPUT",
        "read-catalog-dataset": "https://api.apify.com/v2/datasets/{{#verify.dataset_id#}}",
    }
    for name in ("read-run-summary", "read-workbook-key", "read-catalog-dataset"):
        assert http_nodes[name]["error_strategy"] == "default-value"
        assert {field["key"]: field["value"] for field in http_nodes[name]["default_value"]} == {
            "body": "{}", "status_code": 0,
        }
    for node in http_nodes.values():
        assert node["method"] == "get"
        assert node["headers"] == "Authorization:Bearer {{#env.APIFY_TOKEN#}}"
        assert node["ssl_verify"] is True
        assert not node["retry_config"]["retry_enabled"]
    links = {(edge["source"], edge["sourceHandle"], edge["target"]) for edge in GRAPH["edges"]}
    assert ("verify", "source", "succeeded") in links
    assert {edge for edge in links if edge[2] == "read-run-summary"} == {("succeeded", "true", "read-run-summary")}
    assert ("read-run-summary", "source", "choose-artifact") in links
    assert {(source, handle) for source, handle, target in links if target == "read-workbook-key"} == {("choose-artifact", "source")}
    assert ("succeeded", "false", "status-output") in links
    assert ("verify-workbook", "source", "check-catalog-dataset") in links
    assert ("check-catalog-dataset", "false", "workbook-output") in links
    assert ("check-catalog-dataset", "true", "read-catalog-dataset") in links
    assert ("read-catalog-dataset", "source", "compare-catalog-rows") in links
    assert ("compare-catalog-rows", "source", "catalog-output") in links
    [dataset_case] = NODES["check-catalog-dataset"]["cases"]
    assert dataset_case["logical_operator"] == "and"
    assert [(condition["variable_selector"], condition["value"]) for condition in dataset_case["conditions"]] == [
        (["verify", "compare_dataset"], "yes"),
        (["verify-workbook", "artifact_state"], "AVAILABLE"),
    ]
    original_file_fields = NODES["workbook-output"]["outputs"]
    catalog_fields = NODES["catalog-output"]["outputs"]
    assert catalog_fields[:len(original_file_fields)] == original_file_fields
    assert [field["variable"] for field in catalog_fields[len(original_file_fields):]] == [
        "dataset_readiness", "source_dataset_id",
    ]
    [case] = NODES["succeeded"]["cases"]
    [condition] = case["conditions"]
    assert (condition["variable_selector"], condition["value"]) == (["verify", "run_status"], "SUCCEEDED")
    artifact_source = {variable["variable"]: variable["value_selector"] for variable in NODES["verify-workbook"]["variables"]}
    assert artifact_source["artifact_key"] == ["choose-artifact", "artifact_key"]
    assert artifact_source["expected_archive_bytes"] == ["choose-artifact", "expected_archive_bytes"]


@pytest.mark.parametrize(("actor_id", "key"), ((CATALOG_ACTOR_ID, "OUTPUT.xlsx"), (BULK_ACTOR_ID, "ARCHIVE.zip")))
def test_validates_the_run_and_actor_before_choosing_the_file(actor_id, key):
    """Reject other resources and choose the exact key for the verified run."""
    assert run_code("validate", run_id=f" {RUN_ID} ")["run_url"].endswith(f"/runs/{RUN_ID}")
    with pytest.raises(ValueError, match="Apify run ID"):
        run_code("validate", run_id="../anotherRun")
    run = {"id": RUN_ID, "actId": actor_id, "status": "SUCCEEDED", "defaultDatasetId": DATASET_ID}
    for status in ("RUNNING", "FAILED", "SUCCEEDED"):
        assert run_code("verify", body=json.dumps({"data": {**run, "status": status}}), run_id=RUN_ID) == {
            "run_status": status,
            "artifact_key": key,
            "compare_dataset": "yes" if key == "OUTPUT.xlsx" else "no",
            "dataset_id": DATASET_ID if key == "OUTPUT.xlsx" else "",
        }
    for unusable in ("../../private", 123, None):
        outputs = run_code("verify", body=json.dumps({"data": {**run, "defaultDatasetId": unusable}}), run_id=RUN_ID)
        assert outputs["compare_dataset"] == "no"
        assert outputs["dataset_id"] == ""
    for other in ({"id": "DifferentRun"}, {"actId": "DifferentActor"}, {"actId": []}):
        with pytest.raises(ValueError, match="existing run ID"):
            run_code("verify", body=json.dumps({"data": {**run, **other}}), run_id=RUN_ID)


@pytest.mark.parametrize("key", ("OUTPUT.xlsx", "ARCHIVE.zip"))
def test_only_an_exact_nonempty_artifact_produces_a_download_url(key):
    """Keep signed response URLs out of the output and preserve Catalog aliases."""
    near_match = {"key": f"{key}.bak", "size": 5}
    artifact = {"key": key, "size": 322706, "recordPublicUrl": "https://example.com/signed-fixture"}
    payload = {"items": [near_match, artifact], "isTruncated": False}
    args = {"run_id": RUN_ID, "artifact_key": key, "expected_archive_bytes": -1 if key == "OUTPUT.xlsx" else 322706}
    result = run_code("verify-workbook", body=json.dumps({"data": payload}), **args)
    url = f"https://api.apify.com/v2/actor-runs/{RUN_ID}/key-value-store/records/{key}"
    assert (result["artifact_key"], result["artifact_state"], result["artifact_bytes"], result["artifact_api_url"]) == (
        key, "AVAILABLE", 322706, url,
    )
    assert (result["workbook_state"], result["workbook_bytes"], result["workbook_api_url"]) == (
        ("AVAILABLE", 322706, url) if key == "OUTPUT.xlsx" else ("", 0, "")
    )
    for body, state in (
        ({"data": {"items": [near_match], "isTruncated": False}}, "NOT_FOUND"),
        ({"data": {"items": [near_match], "isTruncated": True}}, "UNVERIFIED"),
        ({"data": {"items": [{**artifact, "size": True}], "isTruncated": False}}, "UNVERIFIED"),
        ({"error": {"type": "record-not-found"}}, "UNVERIFIED"),
    ):
        result = run_code("verify-workbook", body=json.dumps(body), **args)
        assert (result["artifact_state"], result["artifact_bytes"], result["artifact_api_url"]) == (state, 0, "")
        assert result["workbook_state"] == (state if key == "OUTPUT.xlsx" else "")
    invalid = run_code("verify-workbook", body="not JSON", run_id=RUN_ID, artifact_key=key)
    assert invalid["artifact_state"] == "UNVERIFIED"
    with pytest.raises(ValueError, match="supported file key"):
        run_code("verify-workbook", body="{}", run_id=RUN_ID, artifact_key="INPUT")


def test_bulk_recovery_uses_the_custom_zip_key_reported_by_the_run():
    """Use the original output receipt to recover a named ZIP rather than a default key."""
    summary = {"status": "SUCCEEDED", "zipArchiveKey": "catalog-2026.ZIP", "zipArchiveBytes": 7240}
    selected = run_code("choose-artifact", default_key="ARCHIVE.zip", summary_status=200, summary_body=json.dumps(summary))
    assert selected == {"artifact_key": "catalog-2026.ZIP", "expected_archive_bytes": 7240}
    keys = {"data": {"items": [{"key": "catalog-2026.ZIP", "size": 7240}], "isTruncated": False}}
    result = run_code("verify-workbook", body=json.dumps(keys), run_id=RUN_ID, **selected)
    assert result["artifact_state"] == "AVAILABLE"
    assert result["artifact_api_url"].endswith("/catalog-2026.ZIP")
    assert result["workbook_api_url"] == ""
    keys["data"]["items"][0]["size"] = 7241
    mismatch = run_code("verify-workbook", body=json.dumps(keys), run_id=RUN_ID, **selected)
    assert (mismatch["artifact_state"], mismatch["artifact_api_url"]) == ("UNVERIFIED", "")


@pytest.mark.parametrize(("body", "status"), [
    ('{}', 403),
    ('invalid JSON', 200),
    ('{"zipArchiveKey":"../catalog.zip","zipArchiveBytes":7240}', 200),
    ('{"zipArchiveKey":"a.zip&limit=100","zipArchiveBytes":7240}', 200),
    ('{"zipArchiveKey":"a.zip","zipArchiveBytes":true}', 200),
])
def test_unknown_archive_key_preserves_an_exact_legacy_zip_but_does_not_rule_out_other_keys(body, status):
    """Keep the default lookup useful while treating an unknown custom key as unverified."""
    selected = run_code("choose-artifact", default_key="ARCHIVE.zip", summary_status=status, summary_body=body)
    assert selected == {"artifact_key": "ARCHIVE.zip", "expected_archive_bytes": -1}
    empty = '{"data":{"items":[],"isTruncated":false}}'
    exact = '{"data":{"items":[{"key":"ARCHIVE.zip","size":7240}],"isTruncated":false}}'
    assert run_code("verify-workbook", body=empty, run_id=RUN_ID, **selected)["artifact_state"] == "UNVERIFIED"
    assert run_code("verify-workbook", body=exact, run_id=RUN_ID, **selected)["artifact_state"] == "AVAILABLE"


def test_explicitly_empty_bulk_receipt_and_catalog_selection():
    """Honor a zero-archive receipt and keep the workbook key fixed for Catalog."""
    summary = '{"zipArchiveKey":null,"zipArchiveBytes":0}'
    bulk = run_code("choose-artifact", default_key="ARCHIVE.zip", summary_status=200, summary_body=summary)
    workbook = run_code("choose-artifact", default_key="OUTPUT.xlsx", summary_status=200, summary_body=summary)
    assert bulk == {"artifact_key": "ARCHIVE.zip", "expected_archive_bytes": 0}
    assert workbook == {"artifact_key": "OUTPUT.xlsx", "expected_archive_bytes": -1}
    exact = '{"data":{"items":[{"key":"ARCHIVE.zip","size":7240}],"isTruncated":false}}'
    assert run_code("verify-workbook", body=exact, run_id=RUN_ID, **bulk)["artifact_state"] == "NOT_FOUND"


@pytest.mark.parametrize(
    ("expected", "actual", "status", "source"),
    ((7200, 1166, "INCOMPLETE", ""), (7200, 7200, "READY", DATASET_ID),
     (0, 0, "EMPTY", ""), (7200, 7201, "COUNT_MISMATCH", "")),
)
def test_qualifies_a_dataset_from_the_original_run(expected, actual, status, source):
    """Pass through the Dataset ID only when both sources confirm all cleaned rows."""
    summary = {"actorSlug": "dataset-lead-dedupe-normalizer", "status": "SUCCEEDED",
               "data": {"uniqueCount": expected, "exportedFiles": ["OUTPUT.xlsx"]}}
    metadata = {"data": {"id": DATASET_ID, "actRunId": RUN_ID, "itemCount": actual}}
    result = run_code("compare-catalog-rows", summary_body=json.dumps(summary), summary_status=200,
                      dataset_body=json.dumps(metadata), dataset_status=200, run_id=RUN_ID, dataset_id=DATASET_ID)
    assert result == {"dataset_readiness": {"status": status, "expected_rows": expected, "dataset_rows": actual},
                      "source_dataset_id": source}


@pytest.mark.parametrize("variation", ["metadata-http", "summary-http", "wrong-dataset", "wrong-run",
                                       "missing-count", "boolean-count", "malformed", "missing-export"])
def test_withholds_the_dataset_id_when_counts_cannot_be_verified(variation):
    """Separate unavailable evidence from the workbook file availability output."""
    exported_files = [] if variation == "missing-export" else ["OUTPUT.xlsx"]
    summary = {"actorSlug": "dataset-lead-dedupe-normalizer", "status": "SUCCEEDED",
               "data": {"uniqueCount": 1, "exportedFiles": exported_files}}
    metadata = {"data": {"id": "DifferentDataset" if variation == "wrong-dataset" else DATASET_ID,
                         "actRunId": "DifferentRun" if variation == "wrong-run" else RUN_ID,
                         "itemCount": True if variation == "boolean-count" else 1}}
    if variation == "missing-count":
        del metadata["data"]["itemCount"]
    output = run_code(
        "compare-catalog-rows", summary_body=json.dumps(summary),
        summary_status=403 if variation == "summary-http" else 200,
        dataset_body="invalid JSON" if variation == "malformed" else json.dumps(metadata),
        dataset_status=0 if variation == "metadata-http" else 200, run_id=RUN_ID, dataset_id=DATASET_ID,
    )
    assert output["dataset_readiness"]["status"] == "UNVERIFIED"
    assert output["source_dataset_id"] == ""
