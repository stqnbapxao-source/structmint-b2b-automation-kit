"""Check the read-only Dify Catalog workflow and its app package."""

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
ACTOR_ID = "iWnUQnzjymvDBjVAV"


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
        "read-workbook-key": base + "/key-value-store/keys?prefix=OUTPUT.xlsx&limit=2",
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


def test_validates_the_run_and_actor_before_looking_for_a_workbook():
    """Reject other resources and pass through genuine Catalog run status."""
    assert run_code("validate", run_id=f" {RUN_ID} ")["run_url"].endswith(f"/runs/{RUN_ID}")
    with pytest.raises(ValueError, match="Apify run ID"):
        run_code("validate", run_id="../anotherRun")
    run = {"id": RUN_ID, "actId": ACTOR_ID, "status": "SUCCEEDED"}
    for status in ("RUNNING", "FAILED", "SUCCEEDED"):
        assert run_code("verify", body=json.dumps({"data": {**run, "status": status}}), run_id=RUN_ID) == {"run_status": status}
    for other in ({"id": "DifferentRun"}, {"actId": "DifferentActor"}):
        with pytest.raises(ValueError, match="StructMint Dataset Merge"):
            run_code("verify", body=json.dumps({"data": {**run, **other}}), run_id=RUN_ID)


def test_only_an_exact_nonempty_workbook_produces_a_download_url():
    """Keep signed response URLs out of the workflow output."""
    near_match = {"key": "OUTPUT.xlsx.bak", "size": 5}
    workbook = {"key": "OUTPUT.xlsx", "size": 322706, "recordPublicUrl": "https://example.com/signed-fixture"}
    payload = {"items": [near_match, workbook], "isTruncated": False}
    assert run_code("verify-workbook", body=json.dumps({"data": payload}), run_id=RUN_ID) == {
        "workbook_state": "AVAILABLE",
        "workbook_bytes": 322706,
        "workbook_api_url": f"https://api.apify.com/v2/actor-runs/{RUN_ID}/key-value-store/records/OUTPUT.xlsx",
    }
    for body, state in (
        ({"data": {"items": [near_match], "isTruncated": False}}, "NOT_FOUND"),
        ({"data": {"items": [near_match], "isTruncated": True}}, "UNVERIFIED"),
        ({"data": {"items": [{**workbook, "size": True}], "isTruncated": False}}, "UNVERIFIED"),
        ({"error": {"type": "record-not-found"}}, "UNVERIFIED"),
    ):
        assert run_code("verify-workbook", body=json.dumps(body), run_id=RUN_ID) == {
            "workbook_state": state, "workbook_bytes": 0, "workbook_api_url": "",
        }
    assert run_code("verify-workbook", body="not JSON", run_id=RUN_ID)["workbook_state"] == "UNVERIFIED"
