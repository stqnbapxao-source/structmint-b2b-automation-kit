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


def run_code(node_id: str, **inputs: str) -> dict:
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
        "read-workbook-key": base + "/key-value-store/keys?prefix={{#verify.artifact_key#}}&limit=2",
    }
    for node in http_nodes.values():
        assert node["method"] == "get"
        assert node["headers"] == "Authorization:Bearer {{#env.APIFY_TOKEN#}}"
        assert node["ssl_verify"] is True
        assert not node["retry_config"]["retry_enabled"]
    links = {(edge["source"], edge["sourceHandle"], edge["target"]) for edge in GRAPH["edges"]}
    assert ("verify", "source", "succeeded") in links
    assert {(source, handle) for source, handle, target in links if target == "read-workbook-key"} == {("succeeded", "true")}
    assert ("succeeded", "false", "status-output") in links
    [case] = NODES["succeeded"]["cases"]
    [condition] = case["conditions"]
    assert (condition["variable_selector"], condition["value"]) == (["verify", "run_status"], "SUCCEEDED")
    artifact_source = {variable["variable"]: variable["value_selector"] for variable in NODES["verify-workbook"]["variables"]}
    assert artifact_source["artifact_key"] == ["verify", "artifact_key"]


@pytest.mark.parametrize(("actor_id", "key"), ((CATALOG_ACTOR_ID, "OUTPUT.xlsx"), (BULK_ACTOR_ID, "ARCHIVE.zip")))
def test_validates_the_run_and_actor_before_choosing_the_file(actor_id, key):
    """Reject other resources and choose the exact key for the verified run."""
    assert run_code("validate", run_id=f" {RUN_ID} ")["run_url"].endswith(f"/runs/{RUN_ID}")
    with pytest.raises(ValueError, match="Apify run ID"):
        run_code("validate", run_id="../anotherRun")
    run = {"id": RUN_ID, "actId": actor_id, "status": "SUCCEEDED"}
    for status in ("RUNNING", "FAILED", "SUCCEEDED"):
        assert run_code("verify", body=json.dumps({"data": {**run, "status": status}}), run_id=RUN_ID) == {
            "run_status": status,
            "artifact_key": key,
        }
    for other in ({"id": "DifferentRun"}, {"actId": "DifferentActor"}, {"actId": []}):
        with pytest.raises(ValueError, match="existing run ID"):
            run_code("verify", body=json.dumps({"data": {**run, **other}}), run_id=RUN_ID)


@pytest.mark.parametrize("key", ("OUTPUT.xlsx", "ARCHIVE.zip"))
def test_only_an_exact_nonempty_artifact_produces_a_download_url(key):
    """Keep signed response URLs out of the output and preserve Catalog aliases."""
    near_match = {"key": f"{key}.bak", "size": 5}
    artifact = {"key": key, "size": 322706, "recordPublicUrl": "https://example.com/signed-fixture"}
    payload = {"items": [near_match, artifact], "isTruncated": False}
    result = run_code("verify-workbook", body=json.dumps({"data": payload}), run_id=RUN_ID, artifact_key=key)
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
        result = run_code("verify-workbook", body=json.dumps(body), run_id=RUN_ID, artifact_key=key)
        assert (result["artifact_state"], result["artifact_bytes"], result["artifact_api_url"]) == (state, 0, "")
        assert result["workbook_state"] == (state if key == "OUTPUT.xlsx" else "")
    invalid = run_code("verify-workbook", body="not JSON", run_id=RUN_ID, artifact_key=key)
    assert invalid["artifact_state"] == "UNVERIFIED"
    with pytest.raises(ValueError, match="supported file key"):
        run_code("verify-workbook", body="{}", run_id=RUN_ID, artifact_key="INPUT")
