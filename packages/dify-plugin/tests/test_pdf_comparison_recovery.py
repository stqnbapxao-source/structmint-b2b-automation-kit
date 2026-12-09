"""Exercise the import package and the read-only PDF comparison graph."""

from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
from zipfile import ZipFile

import pytest
import yaml


RECOVERY = Path(__file__).resolve().parents[3] / "workflows/dify/recover-pdf-comparison.yml"
APP = yaml.safe_load(RECOVERY.read_bytes())
FLOW = APP["workflow"]
GRAPH = FLOW["graph"]
NODES = {node["id"]: node["data"] for node in GRAPH["nodes"]}
RUN_ID = "ComparisonSample1"
ACTOR_ID = "DCkQiVeERzDAvz1VC"


def run_code(node_id: str, **inputs: str) -> dict:
    """Execute the exported Dify Code node and check its output fields.

    Args:
        node_id: ID of the Code node to load.
        **inputs: Values that Dify maps from earlier nodes.

    Returns:
        The result with all declared fields.

    Raises:
        ValueError: If the node rejects its inputs.
        AssertionError: If its fields differ from the exported schema.
    """
    node = NODES[node_id]
    namespace = {}
    exec(node["code"], namespace)
    result = namespace["main"](**inputs)
    assert result.keys() == node["outputs"].keys()
    return result


def test_package_routes_only_to_an_original_succeeded_run():
    """Check app package integrity and the authorized GET routes."""
    dsl = RECOVERY.read_bytes()
    with ZipFile(RECOVERY.with_suffix(".ifpkg")) as package:
        assert package.read("app.yaml") == dsl
        assert yaml.safe_load(package.read("manifest.yaml"))["apps"] == [
            {"path": "app.yaml", "size": len(dsl), "sha256": sha256(dsl).hexdigest()}
        ]
    assert APP["dependencies"] == []
    [credential] = FLOW["environment_variables"]
    assert (credential["name"], credential["value_type"], credential["value"]) == ("APIFY_TOKEN", "secret", "")
    base = "https://api.apify.com/v2/actor-runs/{{#validate.run_id#}}"
    expected_routes = {
        "read-run": base,
        "read-input": base + "/key-value-store/records/INPUT",
        "read-summary": base + "/key-value-store/records/OUTPUT",
        "read-dataset": base + "/dataset/items?limit=3&fields=sourceUrl,extractionComplete,tablesCount,reportDiff",
    }
    nodes = {name: node for name, node in NODES.items() if node["type"] == "http-request"}
    assert {name: node["url"] for name, node in nodes.items()} == expected_routes
    assert not {node["type"] for node in NODES.values()} - {"start", "code", "http-request", "if-else", "end"}
    for node in nodes.values():
        assert node["method"] == "get"
        assert node["headers"] == "Authorization:Bearer {{#env.APIFY_TOKEN#}}"
        assert node["ssl_verify"] is True
        assert not node["retry_config"]["retry_enabled"]
    edges = {(edge["source"], edge["sourceHandle"], edge["target"]) for edge in GRAPH["edges"]}
    assert edges == {
        ("start", "source", "validate"), ("validate", "source", "read-run"),
        ("read-run", "source", "verify"), ("verify", "source", "succeeded"),
        ("succeeded", "true", "read-input"), ("succeeded", "false", "status-output"),
        ("read-input", "source", "read-summary"), ("read-summary", "source", "read-dataset"),
        ("read-dataset", "source", "recover"), ("recover", "source", "comparison-output"),
    }
    [case] = NODES["succeeded"]["cases"]
    [condition] = case["conditions"]
    assert (condition["variable_selector"], condition["value"]) == (["verify", "run_status"], "SUCCEEDED")


def test_metadata_rejects_another_actor_or_run():
    """Ensure that the caller can carry the exact run ID or its pending status."""
    assert run_code("validate", run_id=f" {RUN_ID} ")["run_url"].endswith(f"/runs/{RUN_ID}")
    with pytest.raises(ValueError, match="Apify run ID"):
        run_code("validate", run_id="../anotherRun")
    metadata = {"id": RUN_ID, "actId": ACTOR_ID, "status": "RUNNING"}
    assert run_code("verify", body=json.dumps({"data": metadata}), run_id=RUN_ID) == {"run_status": "RUNNING"}
    for change in ({"id": "AnotherRun0001"}, {"actId": "DifferentActor"}):
        with pytest.raises(ValueError, match="PDF Table Watch"):
            run_code("verify", body=json.dumps({"data": {**metadata, **change}}), run_id=RUN_ID)


def test_recovery_requires_two_ordered_and_complete_editions():
    """Read literal values only when the summary and ordered rows agree."""
    urls = ["https://example.test/before.pdf", "https://example.test/after.pdf"]
    counts = {"tablesAdded": 0, "tablesRemoved": 0, "tablesChanged": 1, "rowsAddedCount": 0, "rowsRemovedCount": 0}
    cells = [{"rowKey": "North|001", "previousValue": "10.00", "currentValue": "12.00"}]
    diff = {"diffGated": False, "hasPreviousBaseline": True, "baselineMode": "cell_values", "cellChanges": cells, **counts}
    items = [
        {"sourceUrl": url, "extractionComplete": True, "tablesCount": 1, "reportDiff": {**diff, "hasPreviousBaseline": index == 1}}
        for index, url in enumerate(urls)
    ]
    summary = {"status": "SUCCEEDED", "urlsRequested": 2, "urlsProcessed": 2, "documentsEmitted": 2, "documentsFailed": 0}
    body = {
        "request_body": json.dumps({"pdfUrls": urls}),
        "summary_body": json.dumps(summary),
        "dataset_body": json.dumps(items),
    }
    result = run_code("recover", **body)
    assert result["comparison_status"] == "COMPARED"
    assert result["change_counts"] == counts
    assert result["changed_cells"] == cells
    hash_only = deepcopy(items)
    hash_only[1]["reportDiff"]["baselineMode"] = "hash_only"
    for change in (
        {"dataset_body": json.dumps(items[:1])},
        {"dataset_body": json.dumps(items + items[:1])},
        {"dataset_body": json.dumps(items[::-1])},
        {"dataset_body": json.dumps(hash_only)},
        {"summary_body": json.dumps({**summary, "documentsFailed": 1})},
        {"summary_body": "not JSON"},
        {"request_body": json.dumps({"pdfUrls": [urls[0], urls[0]]})},
    ):
        review = run_code("recover", **{**body, **change})
        assert review["comparison_status"] == "REVIEW_REQUIRED"
        assert review["changed_cells"] == []
