import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { StructMintClient, StructMintRunError } from "../dist/StructMintClient.js";

const baseUrl = "https://api.example.test";
const slug = "dataset-lead-dedupe-normalizer";

test("explicit invalid limits fail before either launch can reach Apify", async (context) => {
  const fetch = context.mock.method(globalThis, "fetch");
  const client = new StructMintClient(randomUUID(), baseUrl);

  for (const maxTotalChargeUsd of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, "0.01", null]) {
    await assert.rejects(client.runSync(slug, {}, { maxTotalChargeUsd }), RangeError);
    await assert.rejects(client.startRun(slug, {}, { maxTotalChargeUsd }), RangeError);
    await assert.rejects(client.runWithOutput(slug, {}, { maxTotalChargeUsd }), RangeError);
  }

  assert.equal(fetch.mock.callCount(), 0);
});

test("forwards valid caps and preserves the default when a cap is omitted", async (context) => {
  const requests = [];
  context.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push({ url: new URL(url), method: options?.method ?? "GET" });
    if (new URL(url).pathname.endsWith("/runs")) {
      return Response.json({ data: { id: "runReady123", status: "SUCCEEDED", defaultDatasetId: "fixtureDataset" } });
    }
    if (new URL(url).pathname.endsWith("/OUTPUT")) return new Response(null, { status: 404 });
    return Response.json([{ sku: "00105" }]);
  });
  const client = new StructMintClient(randomUUID(), baseUrl);

  await client.runSync(slug, {}, { maxTotalChargeUsd: 0.25 });
  const result = await client.runWithOutput(slug, {}, { maxTotalChargeUsd: 0.01 });
  await client.runSync(slug, {});

  assert.deepEqual(result, { runId: "runReady123", status: "SUCCEEDED", items: [{ sku: "00105" }], output: null });
  assert.deepEqual(requests.filter(({ method }) => method === "POST").map(({ url }) => url.searchParams.get("maxTotalChargeUsd")), ["0.25", "0.01", null]);
  assert.equal(requests.find(({ url }) => url.pathname.endsWith("/runs")).url.searchParams.get("waitForFinish"), "0");
});

test("keeps the existing run ID when a status check fails or waiting ends", async (context) => {
  const calls = [];
  const waits = [];
  let failStatusRead = false;
  context.mock.method(globalThis, "fetch", async (url, options) => {
    const method = options?.method ?? "GET";
    calls.push(method);
    waits.push(new URL(url).searchParams.get("waitForFinish"));
    if (method === "GET" && failStatusRead) throw new Error("connection closed");
    return Response.json({ data: { id: "runAlreadyStarted", status: "RUNNING" } });
  });
  const client = new StructMintClient(randomUUID(), baseUrl);

  await assert.rejects(client.runWithOutput(slug, {}, { waitForFinishSecs: 12 }), { name: "StructMintRunError", runId: "runAlreadyStarted", status: "RUNNING", message: /run runAlreadyStarted is still RUNNING/ });
  assert.deepEqual(calls, ["POST", "GET", "GET", "GET", "GET", "GET"]);
  assert.deepEqual(waits, ["0", "12", "60", "60", "60", "60"]);
  calls.length = 0;
  failStatusRead = true;
  await assert.rejects(client.runWithOutput(slug, {}), /could not read the status of run runAlreadyStarted/);
  assert.deepEqual(calls, ["POST", "GET"]);
});

test("retains receipts across invocations and reads an existing run without sending another POST", async (context) => {
  const calls = [];
  const runId = "existingRun";
  let finished = false;
  context.mock.method(globalThis, "fetch", async (input, options) => {
    const url = new URL(input);
    const method = options?.method ?? "GET";
    calls.push([method, url.pathname]);
    if (method === "POST") {
      assert.equal(url.searchParams.get("waitForFinish"), "0");
      assert.equal(url.searchParams.get("maxTotalChargeUsd"), "0.01");
      assert.equal(url.searchParams.get("memory"), "1024");
      return Response.json({ data: { id: runId, status: "READY" } });
    }
    if (url.pathname.endsWith("/items")) return Response.json([{ sku: "00105" }]);
    if (url.pathname.endsWith("/OUTPUT")) return Response.json({ count: 1 });
    assert.equal(url.searchParams.get("waitForFinish"), "0");
    return Response.json({ data: { id: runId, status: finished ? "SUCCEEDED" : "RUNNING" } });
  });
  const client = new StructMintClient(randomUUID(), baseUrl);
  const receipt = await client.startRun(slug, {}, { maxTotalChargeUsd: 0.01, memoryMbytes: 1024 });
  assert.deepEqual(receipt, { runId, status: "READY", runUrl: "https://console.apify.com/view/runs/existingRun" });
  assert.equal(calls.length, 1);
  await assert.rejects(client.getRunResult(receipt.runId), { name: "StructMintRunError", runId, status: "RUNNING" });
  finished = true;
  assert.deepEqual(await client.getRunResult(receipt.runId), { runId, status: "SUCCEEDED", items: [{ sku: "00105" }], output: { count: 1 } });
  assert.deepEqual(calls.map(([method]) => method), ["POST", "GET", "GET", "GET", "GET"]);
});

test("preserves run IDs on dataset and OUTPUT errors while allowing an actually empty dataset", async (context) => {
  const runId = "paidRun123";
  let datasetStatus = 429;
  let outputStatus = 404;
  const fetch = context.mock.method(globalThis, "fetch", async (url, options) => {
    if (options?.method === "POST" || new URL(url).pathname === `/v2/actor-runs/${runId}`) {
      return Response.json({ data: { id: runId, status: "SUCCEEDED" } });
    }
    if (url.endsWith("/items")) return datasetStatus === 200 ? Response.json([]) : new Response(null, { status: datasetStatus });
    return new Response(null, { status: outputStatus });
  });
  const client = new StructMintClient(randomUUID(), baseUrl);
  await assert.rejects(client.runWithOutput(slug, {}), (error) =>
    error instanceof StructMintRunError && error.runId === runId && /Dataset HTTP 429/.test(error.cause.message));
  datasetStatus = 200;
  outputStatus = 403;
  await assert.rejects(client.getRunResult(runId), (error) =>
    error instanceof StructMintRunError && error.runId === runId && /OUTPUT HTTP 403/.test(error.cause.message));
  outputStatus = 404;
  assert.deepEqual(await client.getRunResult(runId), { runId, status: "SUCCEEDED", items: [], output: null });
  assert.equal(fetch.mock.calls.filter(({ arguments: [, options] }) => options?.method === "POST").length, 1);
});

test("an ambiguous launch failure does not retry or invent a run ID", async (context) => {
  const fetch = context.mock.method(globalThis, "fetch", async () => { throw new Error("connection closed"); });
  const client = new StructMintClient(randomUUID(), baseUrl);
  await assert.rejects(client.startRun(slug, {}), (error) =>
    error.runId === undefined && /Check Apify run history/.test(error.message));
  await assert.rejects(client.getRunResult(".."), TypeError);
  assert.equal(fetch.mock.callCount(), 1);
});

test("downloads an existing binary record using one authenticated GET", async (context) => {
  const data = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
  const token = randomUUID();
  const fetch = context.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, `${baseUrl}/v2/actor-runs/runReady123/key-value-store/records/OUTPUT.xlsx`);
    assert.equal(options?.method ?? "GET", "GET");
    assert.equal(new Headers(options?.headers).get("Authorization"), `Bearer ${token}`);
    return new Response(data);
  });
  const client = new StructMintClient(token, baseUrl);

  const response = await client.getRunFile("runReady123", "OUTPUT.xlsx");
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), data);
  assert.equal(fetch.mock.callCount(), 1);
});

test("reports a missing file with its run ID without launching another run", async (context) => {
  const fetch = context.mock.method(globalThis, "fetch", async () => new Response(null, { status: 404 }));
  const client = new StructMintClient(randomUUID(), baseUrl);

  await assert.rejects(client.getRunFile("runReady123", "ARCHIVE.zip"), /ARCHIVE\.zip from Apify run runReady123: HTTP 404/);
  await assert.rejects(client.getRunFile("..", "ARCHIVE.zip"), TypeError);
  await assert.rejects(client.getRunFile("runReady123", ".."), TypeError);
  assert.equal(fetch.mock.callCount(), 1);
});

test("checks Dataset Merger row counts with three reads before supplying a downstream ID", async (context) => {
  const runId = "existingDedupeRun";
  const datasetId = "catalogDataset";
  let expectedRows = 7200;
  let itemCount = 1166;
  let observedId = datasetId;
  const paths = [];
  const token = randomUUID();
  context.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options?.method ?? "GET", "GET");
    assert.equal(new Headers(options?.headers).get("Authorization"), `Bearer ${token}`);
    const path = new URL(url).pathname;
    paths.push(path);
    if (path.endsWith("/OUTPUT")) {
      return Response.json({ actorSlug: slug, status: "SUCCEEDED", data: { uniqueCount: expectedRows } });
    }
    if (path === `/v2/datasets/${datasetId}`) return Response.json({ data: { id: observedId, itemCount } });
    return Response.json({ data: { id: runId, actId: "iWnUQnzjymvDBjVAV", status: "SUCCEEDED", defaultDatasetId: datasetId } });
  });
  const client = new StructMintClient(token, baseUrl);
  assert.deepEqual(await client.getDedupeDatasetReadiness(runId), {
    runId, status: "INCOMPLETE", expectedRows, datasetRows: itemCount, sourceDatasetId: null,
  });
  assert.deepEqual(paths, [`/v2/actor-runs/${runId}`, `/v2/actor-runs/${runId}/key-value-store/records/OUTPUT`, `/v2/datasets/${datasetId}`]);
  itemCount = 7200;
  assert.deepEqual(await client.getDedupeDatasetReadiness(runId), {
    runId, status: "READY", expectedRows, datasetRows: itemCount, sourceDatasetId: datasetId,
  });
  itemCount = 7201;
  assert.equal((await client.getDedupeDatasetReadiness(runId)).status, "COUNT_MISMATCH");
  expectedRows = itemCount = 0;
  assert.equal((await client.getDedupeDatasetReadiness(runId)).status, "EMPTY");
  observedId = "differentDataset";
  await assert.rejects(client.getDedupeDatasetReadiness(runId), { name: "StructMintRunError", runId });
});

test("stops before reading storages for other Actors, pending runs and malformed Dataset IDs", async (context) => {
  const runId = "existingDedupeRun";
  const run = { id: runId, actId: "otherActor", status: "SUCCEEDED", defaultDatasetId: "catalogDataset" };
  const fetch = context.mock.method(globalThis, "fetch", async url => {
    assert.equal(new URL(url).pathname, `/v2/actor-runs/${runId}`);
    return Response.json({ data: run });
  });
  const client = new StructMintClient(randomUUID(), baseUrl);
  await assert.rejects(client.getDedupeDatasetReadiness(runId), { name: "StructMintRunError", runId });
  run.actId = "iWnUQnzjymvDBjVAV";
  run.status = "RUNNING";
  await assert.rejects(client.getDedupeDatasetReadiness(runId), { name: "StructMintRunError", runId, status: "RUNNING" });
  run.status = "SUCCEEDED";
  run.defaultDatasetId = "..";
  await assert.rejects(client.getDedupeDatasetReadiness(runId), { name: "StructMintRunError", runId });
  assert.equal(fetch.mock.callCount(), 3);
});
