import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { StructMintClient } from "../dist/StructMintClient.js";

const baseUrl = "https://api.example.test";
const slug = "dataset-lead-dedupe-normalizer";

test("explicit invalid limits fail before either launch can reach Apify", async (context) => {
  const fetch = context.mock.method(globalThis, "fetch");
  const client = new StructMintClient(randomUUID(), baseUrl);

  for (const maxTotalChargeUsd of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, "0.01", null]) {
    await assert.rejects(client.runSync(slug, {}, { maxTotalChargeUsd }), RangeError);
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
    return Response.json([{ sku: "00105" }]);
  });
  const client = new StructMintClient(randomUUID(), baseUrl);

  await client.runSync(slug, {}, { maxTotalChargeUsd: 0.25 });
  const result = await client.runWithOutput(slug, {}, { maxTotalChargeUsd: 0.01 });
  await client.runSync(slug, {});

  assert.deepEqual(result, { runId: "runReady123", status: "SUCCEEDED", items: [{ sku: "00105" }], output: null });
  assert.deepEqual(requests.filter(({ method }) => method === "POST").map(({ url }) => url.searchParams.get("maxTotalChargeUsd")), ["0.25", "0.01", null]);
});

test("keeps the existing run ID when a status check fails or waiting ends", async (context) => {
  const calls = [];
  let failStatusRead = false;
  context.mock.method(globalThis, "fetch", async (_url, options) => {
    const method = options?.method ?? "GET";
    calls.push(method);
    if (method === "GET" && failStatusRead) throw new Error("connection closed");
    return Response.json({ data: { id: "runAlreadyStarted", status: "RUNNING" } });
  });
  const client = new StructMintClient(randomUUID(), baseUrl);

  await assert.rejects(client.runWithOutput(slug, {}), /run runAlreadyStarted is still RUNNING/);
  assert.deepEqual(calls, ["POST", "GET", "GET", "GET", "GET"]);
  calls.length = 0;
  failStatusRead = true;
  await assert.rejects(client.runWithOutput(slug, {}), /could not read the status of run runAlreadyStarted/);
  assert.deepEqual(calls, ["POST", "GET"]);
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
