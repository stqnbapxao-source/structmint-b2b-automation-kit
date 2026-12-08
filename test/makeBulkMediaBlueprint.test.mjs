import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

/**
 * Reads a Make blueprint for the Bulk Media integration.
 * @param {string} suffix File suffix after the Actor slug.
 * @returns {object} Parsed Make blueprint.
 * @throws {Error} If the blueprint cannot be read or parsed.
 */
function blueprint(suffix) {
  try {
    return JSON.parse(readFileSync(new URL(
      `../workflows/make/bulk-file-media-downloader-${suffix}.json`, import.meta.url,
    ), "utf8"));
  } catch (cause) {
    throw new Error(`Could not read the Bulk Media ${suffix} blueprint.`, { cause });
  }
}

const launcher = blueprint("make-blueprint");
const reader = blueprint("results-make-blueprint");

/**
 * Resolves a single Make field reference against HTTP response fixtures.
 * @param {string} expression A direct module field reference.
 * @param {object} modules Make module outputs by ID.
 * @returns {unknown} The referenced field value.
 * @throws {AssertionError} If the blueprint no longer uses a direct reference.
 */
function valueAt(expression, modules) {
  const field = expression.match(/^\{\{([\w.]+)\}\}$/)?.[1];
  assert.ok(field, `Expected a direct mapping, received ${expression}`);
  return field.split(".").reduce((value, key) => value?.[key], modules);
}

/**
 * Applies a blueprint's batch summary mappings to sampled Apify responses.
 * @param {object} run Response body from the status endpoint.
 * @param {object} output Response body from the OUTPUT record.
 * @returns {object} Materialized run and archive mappings.
 * @throws {AssertionError} If a summary mapping has an unexpected shape.
 */
function batchSummary(run, output) {
  const outputModules = { 2: { data: run }, 3: { data: output } };
  return Object.fromEntries(reader.flow[3].mapper.variables.map(({ name, value }) => [
    name,
    name === "runUrl" ? value.replace("{{2.data.data.id}}", run.data.id) : valueAt(value, outputModules),
  ]));
}

test("launcher sends one capped request and reports an ambiguous response without a retry branch", () => {
  const [request, receipt] = launcher.flow;
  const endpoint = new URL(request.mapper.url);
  const input = JSON.parse(request.mapper.data);
  const [capture, skip] = request.onerror;
  assert.equal(launcher.flow.filter(node => node.mapper?.method === "post").length, 1);
  assert.equal(request.parameters.handleErrors, true);
  assert.equal(endpoint.pathname, "/v2/actors/structmint~bulk-file-media-downloader/runs");
  assert.equal(endpoint.searchParams.get("waitForFinish"), "0");
  assert.equal(endpoint.searchParams.get("maxTotalChargeUsd"), "0.25");
  assert.equal(input.watchNamespace, "make-media-sync");
  assert.equal(input.urls, undefined);
  assert.deepEqual(input.urlsText.split("\n").map(link => new URL(link).pathname.split("/").at(-1)), [
    "pdf-structured-tables-watch.png", "public-cloud-fee-schedule-q4-2026.pdf",
  ]);
  assert.equal(input.onlyNew, true);
  assert.equal(input.createZipArchive, true);
  const receiptFields = Object.fromEntries(receipt.mapper.variables.map(({ name, value }) => [name, value]));
  assert.equal(valueAt(receiptFields.runId, { 1: { data: { data: { id: "existingRun" } } } }), "existingRun");
  assert.deepEqual(request.onerror.map(node => node.module), ["util:SetVariables", "builtin:Ignore"]);
  assert.equal(capture.mapper.variables.find(({ name }) => name === "launchState").value, "UNKNOWN");
  assert.equal(skip.mapper.method, undefined);
});

test("reader gets ZIP and budget details by run ID, including partial batches", () => {
  const [input, status, output, summary, dataset] = reader.flow;
  assert.equal(input.mapper.variables[0].name, "runId");
  const requests = reader.flow.filter(node => node.module === "http:ActionSendData");
  assert.deepEqual(requests.map(node => node.mapper.method), ["get", "get", "get"]);
  assert.equal(status.mapper.url, "https://api.apify.com/v2/actor-runs/{{1.runId}}?waitForFinish=0");
  assert.equal(output.mapper.url, "https://api.apify.com/v2/actor-runs/{{1.runId}}/key-value-store/records/OUTPUT");
  assert.equal(dataset.mapper.url, "https://api.apify.com/v2/actor-runs/{{1.runId}}/dataset/items?format=json");
  assert.deepEqual(output.filter.conditions, [[{ a: "{{2.data.data.status}}", b: "SUCCEEDED", o: "text:equal" }]]);
  assert.equal(summary.filter, undefined);
  const run = { data: { id: "existingRun", status: "SUCCEEDED" } };
  const storageOutput = {
    status: "PARTIAL", downloadedCount: 4, budgetLimitReached: true, budgetSkippedCount: 1, failedCount: 0,
    zipArchiveKey: "ARCHIVE.zip", zipArchiveUrl: "https://example.com/ARCHIVE.zip", zipArchiveBytes: 560914,
  };
  const mapped = batchSummary(run, storageOutput);
  assert.equal(mapped.runId, "existingRun");
  assert.equal(mapped.runUrl, "https://console.apify.com/view/runs/existingRun");
  assert.equal(mapped.outputStatus, "PARTIAL");
  assert.equal(mapped.budgetSkippedCount, 1);
  assert.equal(mapped.zipArchiveKey, "ARCHIVE.zip");
  assert.equal(mapped.zipArchiveUrl, storageOutput.zipArchiveUrl);
  assert.equal(mapped.zipArchiveBytes, 560914);
});

test("empty batches keep a summary and only downloaded rows reach the per-file module", () => {
  const run = { data: { id: "existingRun", status: "SUCCEEDED" } };
  const empty = batchSummary(run, { status: "SUCCEEDED", downloadedCount: 0, zipArchiveUrl: null });
  assert.equal(empty.downloadedCount, 0);
  assert.equal(empty.zipArchiveUrl, null);
  const [, , , , dataset, iterator, manifest] = reader.flow;
  assert.deepEqual(dataset.filter.conditions, [[{ a: "{{4.downloadedCount}}", b: "0", o: "number:greater" }]]);
  assert.equal(iterator.mapper.array, "{{5.data}}");
  assert.deepEqual(manifest.filter.conditions, [[{ a: "{{6.status}}", b: "downloaded", o: "text:equal" }]]);
  assert.equal(manifest.mapper.variables.find(({ name }) => name === "zipArchiveUrl").value, "{{4.zipArchiveUrl}}");
  assert.equal(manifest.mapper.variables.find(({ name }) => name === "targetUrl").value, "{{ifempty(6.cloudUrl; 6.kvsUrl)}}");
});

test("private bucket references are mapped directly from the existing run dataset", () => {
  const manifest = reader.flow.find(node => node.id === 7);
  const datasetRow = {
    cloudProvider: "r2", cloudBucket: "private-catalog", cloudKey: "catalog/áo xanh.webp",
    cloudUrl: "https://example.com/private", kvsUrl: "https://example.com/apify/record",
  };
  const variables = Object.fromEntries(manifest.mapper.variables.map(({ name, value }) => [name, value]));
  for (const [field, expected] of Object.entries(datasetRow)) {
    assert.equal(valueAt(variables[field], { 6: datasetRow }), expected);
  }
});
