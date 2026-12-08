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
 * Resolve the exported count formula or a direct variable used in a filter.
 * @param {string} expression Make filter operand.
 * @param {object} modules Example module outputs.
 * @returns {unknown} Value used by the filter.
 */
function operand(expression, modules) {
  const shape = '{{length(map(5.data; "filename"; "status"; "downloaded"))}}';
  if (expression === shape) return modules[5].data.filter(row => row.status === "downloaded").length;
  return expression.startsWith("{{") ? valueAt(expression, modules) : expression;
}

/**
 * Apply the exported Make filter to a fixture without making network requests.
 * @param {number} id Make module ID.
 * @param {object} modules Module outputs to evaluate.
 * @returns {boolean} Whether the module can receive the fixture bundle.
 */
function passes(id, modules) {
  const filter = reader.flow.find(node => node.id === id).filter;
  return filter.conditions.some(group => group.every(({ a, b, o }) => {
    const left = operand(a, modules);
    const right = operand(b, modules);
    if (o === "text:equal") return left === right;
    if (o === "number:greater") return Number(left) > Number(right);
    assert.equal(o, "number:equal");
    return Number(left) === Number(right);
  }));
}

/**
 * Apply the blueprint's run-and-archive mappings to an Apify response fixture.
 * @param {object} run Run metadata from the Apify API.
 * @param {object} output OUTPUT record body.
 * @returns {object} Materialized summary bundle.
 */
function batchSummary(run, output) {
  const status = {
    runId: run.id,
    runStatus: run.status,
    runUrl: `https://console.apify.com/view/runs/${run.id}`,
  };
  const modules = { 8: status, 3: { data: output } };
  return Object.fromEntries(reader.flow.find(node => node.id === 4).mapper.variables.map(({ name, value }) => [
    name,
    name === "zipRecordUrl"
      ? value.replace("{{8.runId}}", run.id)
        .replace("{{encodeURL(3.data.zipArchiveKey)}}", encodeURIComponent(output.zipArchiveKey ?? ""))
      : valueAt(value, modules),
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

test("reader keeps only the exact Bulk run and reads OUTPUT after a terminal state", () => {
  const byId = Object.fromEntries(reader.flow.map(node => [node.id, node]));
  assert.deepEqual(reader.flow.filter(node => node.module === "http:ActionSendData").map(node => node.mapper.method), ["get", "get", "get"]);
  assert.equal(byId[2].mapper.url, "https://api.apify.com/v2/actor-runs/{{encodeURL(1.runId)}}?waitForFinish=0");
  assert.equal(byId[3].mapper.url, "https://api.apify.com/v2/actor-runs/{{8.runId}}/key-value-store/records/OUTPUT");
  assert.equal(byId[5].mapper.url, "https://api.apify.com/v2/actor-runs/{{8.runId}}/dataset/items?format=json");
  const run = { id: "existingRun", actId: "szxBZWVjoOwVr1MXL", status: "RUNNING" };
  const moduleOutputs = { 1: { runId: run.id }, 2: { data: { data: run } }, 8: { runStatus: run.status } };
  assert.equal(passes(8, moduleOutputs), true);
  assert.equal(passes(3, moduleOutputs), false);
  assert.equal(passes(8, { ...moduleOutputs, 1: { runId: "anotherRun" } }), false);
  assert.equal(passes(8, {
    ...moduleOutputs,
    2: { data: { data: { ...run, actId: "AnotherActor" } } },
  }), false);
  for (const runStatus of ["SUCCEEDED", "FAILED", "ABORTED", "TIMED-OUT"]) {
    assert.equal(passes(3, { 8: { runStatus } }), true);
  }
});

test("the summary retains partial ZIP output and maps a private archive to an authorized endpoint", () => {
  const run = { id: "existingRun", status: "SUCCEEDED" };
  const summary = batchSummary(run, {
    status: "PARTIAL", downloadedCount: 4, budgetLimitReached: true, budgetSkippedCount: 1,
    zipArchiveKey: "catalog images.zip", zipArchiveUrl: null, zipArchiveBytes: 560914, zipEntryCount: 4,
  });
  assert.equal(summary.runId, run.id);
  assert.equal(summary.runUrl, "https://console.apify.com/view/runs/existingRun");
  assert.equal(summary.outputStatus, "PARTIAL");
  assert.equal(summary.budgetSkippedCount, 1);
  assert.equal(summary.zipArchiveKey, "catalog images.zip");
  assert.equal(summary.zipArchiveUrl, null);
  assert.equal(summary.zipArchiveBytes, 560914);
  assert.equal(summary.zipEntryCount, 4);
  assert.equal(summary.zipRecordUrl, "https://api.apify.com/v2/actor-runs/existingRun/key-value-store/records/catalog%20images.zip");
});

test("the reader withholds empty, truncated, and failed per-file feeds while keeping their summaries", () => {
  const empty = batchSummary({ id: "existingRun", status: "SUCCEEDED" }, {
    status: "SUCCEEDED", downloadedCount: 0, zipArchiveUrl: null,
  });
  assert.equal(empty.downloadedCount, 0);
  assert.equal(empty.zipArchiveUrl, null);
  assert.equal(passes(5, { 8: { runStatus: "SUCCEEDED" }, 4: empty }), false);
  assert.equal(passes(5, { 8: { runStatus: "FAILED" }, 4: { downloadedCount: 2 } }), false);
  assert.equal(passes(5, { 8: { runStatus: "SUCCEEDED" }, 4: { downloadedCount: 2 } }), true);

  const downloaded = { filename: "first.webp", status: "downloaded" };
  const deduplicated = { filename: "same.webp", status: "deduplicated" };
  const modules = { 4: { downloadedCount: 2 }, 5: { data: [downloaded, deduplicated] } };
  assert.equal(passes(6, modules), false);
  assert.equal(passes(6, { ...modules, 5: { data: [downloaded, deduplicated, { ...downloaded, filename: "second.webp" }] } }), true);
  assert.equal(passes(7, { 6: downloaded }), true);
  assert.equal(passes(7, { 6: deduplicated }), false);

  const iterator = reader.flow.find(node => node.id === 6);
  const manifest = reader.flow.find(node => node.id === 7);
  assert.equal(iterator.mapper.array, "{{5.data}}");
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
