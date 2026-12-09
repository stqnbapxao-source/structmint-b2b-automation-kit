"""Regression checks for the standalone, read-only Audio workflow."""

from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile
import json

import pytest
import yaml


WORKFLOWS = Path(__file__).resolve().parents[3] / "workflows" / "dify"
DSL = (WORKFLOWS / "recover-audio-transcript.yml").read_bytes()
WORKFLOW = yaml.safe_load(DSL)["workflow"]
GRAPH = WORKFLOW["graph"]
NODES = {entry["id"]: entry["data"] for entry in GRAPH["nodes"]}
RUN_ID = "ExistingAudioRun"
AUDIO_ACTOR = "Dc3moxoOnHkdwRRAI"


def run_code(node_id: str, **inputs: str) -> dict:
    """Run one embedded Python Code node with fixture values and return its outputs."""
    scope = {}
    exec(NODES[node_id]["code"], scope)
    outputs = scope["main"](**inputs)
    assert outputs.keys() == NODES[node_id]["outputs"].keys()
    return outputs


def test_app_package_matches_yaml_and_contains_only_read_routes():
    """Confirm the exported package, empty secret and success-only Dataset branch."""
    with ZipFile(WORKFLOWS / "recover-audio-transcript.ifpkg") as package:
        assert package.namelist() == ["manifest.yaml", "app.yaml"]
        assert package.read("app.yaml") == DSL
        assert yaml.safe_load(package.read("manifest.yaml"))["apps"] == [
            {"path": "app.yaml", "size": len(DSL), "sha256": sha256(DSL).hexdigest()}
        ]
    assert yaml.safe_load(DSL)["dependencies"] == []
    [secret] = WORKFLOW["environment_variables"]
    assert (secret["name"], secret["value_type"], secret["value"]) == ("APIFY_TOKEN", "secret", "")
    requests = {key: data for key, data in NODES.items() if data["type"] == "http-request"}
    assert set(requests) == {"read-run", "read-transcript"}
    run_url = "https://api.apify.com/v2/actor-runs/{{#validate.run_id#}}"
    assert requests["read-run"]["url"] == run_url
    assert requests["read-transcript"]["url"] == f"{run_url}/dataset/items?format=json&fields=status,text&limit=1"
    for data in requests.values():
        assert data["method"] == "get"
        assert data["body"] == {"type": "none", "data": []}
        assert data["headers"] == "Authorization:Bearer {{#env.APIFY_TOKEN#}}"
        assert data["ssl_verify"] is True
        assert data["retry_config"]["retry_enabled"] is False
    assert [(edge["sourceHandle"], edge["target"]) for edge in GRAPH["edges"] if edge["source"] == "succeeded"] == [
        ("true", "read-transcript"), ("false", "status-output")
    ]
    [case] = NODES["succeeded"]["cases"]
    [condition] = case["conditions"]
    assert (case["case_id"], condition["variable_selector"], condition["value"]) == ("true", ["verify", "run_status"], "SUCCEEDED")


@pytest.mark.parametrize("package_path", sorted(WORKFLOWS.glob("*.ifpkg")), ids=lambda path: path.stem)
def test_app_package_contains_the_yaml_without_aliases(package_path: Path) -> None:
    """Check that both downloads contain the same DSL and that Dify can parse it."""
    with ZipFile(package_path) as package:
        app_dsl = package.read("app.yaml")
    assert app_dsl == package_path.with_suffix(".yml").read_bytes()
    assert not any(isinstance(event, yaml.AliasEvent) for event in yaml.parse(app_dsl))


def test_marketplace_workflows_pin_the_same_plugin_release() -> None:
    """Prevent the same Dify workspace from seeing mismatched dependency requests."""
    manifest = yaml.safe_load((Path(__file__).resolve().parents[1] / "manifest.yaml").read_bytes())
    identifiers: set[str] = set()
    for name in ("catalog-dedupe-to-excel", "product-image-to-webp-zip", "transcribe-audio-with-recovery"):
        app = yaml.safe_load((WORKFLOWS / f"{name}.yml").read_bytes())
        [dependency] = app["dependencies"]
        identifier = dependency["value"]["marketplace_plugin_unique_identifier"]
        [tool] = [node["data"] for node in app["workflow"]["graph"]["nodes"] if node["data"]["type"] == "tool"]
        assert identifier == tool["plugin_unique_identifier"]
        assert identifier.startswith(f'{manifest["author"]}/{manifest["name"]}:{manifest["version"]}@')
        identifiers.add(identifier)
    assert len(identifiers) == 1


def test_checks_run_identity_and_bounds_results():
    """Validate receipts, reject wrong Actors and return a bounded transcript only when present."""
    assert run_code("validate", run_id=f" {RUN_ID} ")["run_url"].endswith(f"/runs/{RUN_ID}")
    with pytest.raises(ValueError, match="run ID"):
        run_code("validate", run_id="../anotherActor")
    for status in ("RUNNING", "FAILED", "SUCCEEDED"):
        run = {"id": RUN_ID, "actId": AUDIO_ACTOR, "status": status}
        assert run_code("verify", run_id=RUN_ID, body=json.dumps({"data": run}))["run_status"] == status
    for patch in ({"id": "AnotherRun"}, {"actId": "AnotherActor"}):
        with pytest.raises(ValueError, match="StructMint Audio"):
            run_code("verify", run_id=RUN_ID, body=json.dumps({"data": {**run, **patch}}))
    assert run_code("preview", body="[]")["item_status"] == "no_result"
    assert run_code("preview", body='[{"status":"failed","text":"skip"}]')["transcript_preview"] == ""
    result = run_code("preview", body=json.dumps([{"status": "transcribed", "text": "x" * 8001}]))
    assert result == {"item_status": "transcribed", "transcript_preview": "x" * 8000, "preview_truncated": 1}
