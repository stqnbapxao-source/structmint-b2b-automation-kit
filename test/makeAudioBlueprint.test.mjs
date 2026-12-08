import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../workflows/make/", import.meta.url);

/**
 * Reads a Make blueprint from the kit.
 * @param {string} filename Blueprint file name.
 * @returns {object} Parsed blueprint.
 * @throws {Error} If the file cannot be read or parsed.
 */
function readBlueprint(filename) {
  try {
    return JSON.parse(readFileSync(new URL(filename, root), "utf8"));
  } catch (cause) {
    throw new Error(`Could not read ${filename}.`, { cause });
  }
}

const shortClip = readBlueprint("audio-podcast-transcriber-make-blueprint.json");
const asyncPodcast = readBlueprint("audio-podcast-transcriber-async-make-blueprint.json");
const readPodcast = readBlueprint("audio-podcast-transcriber-results-make-blueprint.json");

test("the podcast launcher makes one capped asynchronous request and exposes the existing run ID", () => {
  const [request, receipt] = asyncPodcast.flow;
  const endpoint = new URL(request.mapper.url);
  const input = JSON.parse(request.mapper.data);

  assert.equal(asyncPodcast.flow.length, 2);
  assert.equal(asyncPodcast.flow.filter(module => module.mapper.method === "post").length, 1);
  assert.equal(endpoint.origin, "https://api.apify.com");
  assert.equal(endpoint.pathname, "/v2/actors/structmint~audio-podcast-transcriber/runs");
  assert.deepEqual([...endpoint.searchParams], [["maxTotalChargeUsd", "0.50"]]);
  assert.equal(request.mapper.parseResponse, true);
  assert.equal(receipt.module, "util:SetVariables");
  assert.deepEqual(Object.fromEntries(receipt.mapper.variables.map(({ name, value }) => [name, value])), {
    runId: "{{1.data.data.id}}",
    runStatus: "{{1.data.data.status}}",
    datasetId: "{{1.data.data.defaultDatasetId}}",
    keyValueStoreId: "{{1.data.data.defaultKeyValueStoreId}}",
    runUrl: "https://console.apify.com/view/runs/{{1.data.data.id}}",
  });
  assert.equal(input.maxEpisodesPerFeed, 1);
  assert.equal(input.onlyNew, true);
  assert.equal(input.watchMode, true);
  assert.equal(input.watchNamespace, JSON.parse(shortClip.flow[0].mapper.data).watchStateKey);
});

test("the short-clip template only forwards transcribed rows", () => {
  const [request, iterator, result] = shortClip.flow;
  assert.match(request.mapper.url, /\/run-sync-get-dataset-items\?/);
  assert.equal(iterator.mapper.array, "{{1.data}}");
  assert.deepEqual(result.filter.conditions, [[{ a: "{{2.status}}", b: "transcribed", o: "text:equal" }]]);
  assert.equal(result.mapper.variables.find(variable => variable.name === "srt").value, "{{2.srt}}");
});

test("the Audio reader makes only GET requests and verifies the exact Audio run", () => {
  const [, run, receipt, summary, dataset] = readPodcast.flow;
  const httpModules = readPodcast.flow.filter(module => module.module.startsWith("http:"));
  assert.equal(httpModules.length, 3);
  for (const module of httpModules) {
    assert.equal(module.mapper.method, "get");
    assert.equal(module.mapper.parseResponse, true);
    assert.equal(new URL(module.mapper.url).origin, "https://api.apify.com");
    assert.deepEqual(module.mapper.headers, [{ name: "Authorization", value: "Bearer YOUR_APIFY_API_TOKEN" }]);
  }
  assert.match(run.mapper.url, /\/actor-runs\/\{\{1.runId\}\}\?waitForFinish=0$/);
  assert.deepEqual(receipt.filter.conditions, [[
    { a: "{{2.data.data.id}}", b: "{{1.runId}}", o: "text:equal" },
    { a: "{{2.data.data.actId}}", b: "Dc3moxoOnHkdwRRAI", o: "text:equal" },
  ]]);
  assert.deepEqual(summary.filter.conditions, ["SUCCEEDED", "FAILED", "TIMED-OUT", "ABORTED"].map(status =>
    [{ a: "{{3.runStatus}}", b: status, o: "text:equal" }]));
  assert.match(summary.mapper.url, /\/\{\{3.runId\}\}\/key-value-store\/records\/OUTPUT$/);
  assert.match(dataset.mapper.url, /\/\{\{3.runId\}\}\/dataset\/items\?format=json$/);
});

test("the Audio reader guards the episode count and maps captions with a stable receipt key", () => {
  const [, , , , dataset, iterator, output] = readPodcast.flow;
  assert.deepEqual(dataset.filter.conditions, [[
    { a: "{{3.runStatus}}", b: "SUCCEEDED", o: "text:equal" },
    { a: "{{4.data.status}}", b: "SUCCEEDED", o: "text:equal" },
    { a: "{{4.data.itemsTranscribed}}", b: "0", o: "number:greater" },
  ]]);
  assert.deepEqual(iterator.filter.conditions, [[{
    a: '{{length(map(5.data; "itemId"; "status"; "transcribed"))}}', b: "{{4.data.itemsTranscribed}}", o: "number:equal",
  }]]);
  assert.equal(iterator.mapper.array, "{{5.data}}");
  assert.deepEqual(output.filter.conditions, [[{ a: "{{6.status}}", b: "transcribed", o: "text:equal" }]]);
  const fields = Object.fromEntries(output.mapper.variables.map(({ name, value }) => [name, value]));
  assert.equal(fields.receiptKey, "{{3.runId}}:{{6.itemId}}");
  assert.equal(fields.itemId, "{{6.itemId}}");
  assert.equal(fields.vttUrl, "{{6.kvsArtifacts.vttUrl}}");
  assert.equal(fields.ragChunks, "{{6.ragChunks}}");
  assert.equal(fields.chargeLimitReached, "{{4.data.chargeLimitReached}}");
});
