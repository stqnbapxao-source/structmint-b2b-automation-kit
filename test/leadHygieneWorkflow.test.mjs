import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const path = new URL('../workflows/n8n/01-b2b-lead-dedupe-email-phone-hygiene.json', import.meta.url);
const workflow = JSON.parse(readFileSync(path, 'utf8'));
const nodes = new Map(workflow.nodes.map(node => [node.id, node]));

/**
 * Evaluate an exported n8n Code node with the supplied items and earlier node results.
 * @param {string} id Node ID in the workflow export.
 * @param {object[]} items JSON payloads entering the code node.
 * @param {object[]} records Prepared lead records from the preceding node.
 * @param {string} defaultCountry Country configured for local numbers.
 * @returns {object[]} Output items in JSON form.
 * @throws {Error} If the imported node rejects its input.
 */
function runCode(id, items, records = [], defaultCountry = 'US') {
  const code = nodes.get(id).parameters.jsCode;
  return JSON.parse(JSON.stringify(runInNewContext(`(function () {\n${code}\n})()`, {
    $input: { all: () => items.map(json => ({ json })) },
    $: name => {
      assert.equal(name, 'Prepare Lead Sample');
      return { first: () => ({ json: { records, defaultCountry } }) };
    },
  })));
}

test('three manual requests share one $0.10 combined event cap and use Header Auth', () => {
  assert.equal(workflow.active, false);
  const requestNodes = workflow.nodes.filter(node => node.type === 'n8n-nodes-base.httpRequest');
  assert.deepEqual(requestNodes.map(node => new URL(node.parameters.url).searchParams.get('maxTotalChargeUsd')), ['0.02', '0.05', '0.03']);
  for (const node of requestNodes) {
    assert.equal(node.parameters.authentication, 'genericCredentialType');
    assert.equal(node.parameters.genericAuthType, 'httpHeaderAuth');
    assert.equal(node.retryOnFail, false);
    assert.equal(node.parameters.headerParameters, undefined);
  }
});

test('prepares one synthetic or supplied batch and rejects oversized or malformed input before sending', () => {
  const fields = Object.fromEntries(nodes.get('lead-batch-config').parameters.assignments.assignments.map(({ name, value }) => [name, value]));
  assert.equal(runCode('prepare-lead-sample', [fields])[0].json.records.length, 2);
  assert.equal(runCode('prepare-lead-sample', [{ ...fields, defaultCountry: ' gb ' }])[0].json.defaultCountry, 'GB');
  assert.deepEqual(runCode('prepare-lead-sample', [{ records: [] }]), []);
  const records = Array.from({ length: 50 }, () => ({ company: 'Sample' }));
  assert.equal(runCode('prepare-lead-sample', [{ recordsJson: JSON.stringify(records) }])[0].json.records.length, 50);
  assert.throws(() => runCode('prepare-lead-sample', [{ records: [...records, {}] }]), /up to 50/);
  assert.throws(() => runCode('prepare-lead-sample', [{ records: [null] }]), /record objects/);
  assert.throws(() => runCode('prepare-lead-sample', [{ recordsJson: '[invalid' }]), /recordsJson/);
  assert.throws(() => runCode('prepare-lead-sample', [{ ...fields, defaultCountry: 'UK local' }]), /defaultCountry/);
  assert.throws(() => runCode('prepare-lead-sample', [{ records }, { records }]), /one item/);
  assert.equal(workflow.connections['When clicking Execute workflow'].main[0][0].node, 'Lead Batch Config');
  assert.equal(workflow.connections['Lead Batch Config'].main[0][0].node, 'Prepare Lead Sample');
});

test('batches DNS and phone inputs once, keeps international numbers, and skips empty branches', () => {
  const records = [{ phone: '0044 20 7946 0921 ext 204' }, { phone: '+1 (415) 555-0100' }, { phone: '07700 900123' }];
  const deduped = [
    { normalizedPhoneDigits: '00442079460921204', canonicalEmail: 'lead@example.com' },
    { normalizedPhoneDigits: '14155550100', canonicalEmail: 'lead@example.com' },
    { normalizedPhoneDigits: '14155550100' },
    { normalizedPhoneDigits: '07700900123' },
  ];
  const [result] = runCode('batch-deduped-leads', deduped, records, 'GB');
  assert.deepEqual(result.json, { emails: ['lead@example.com'], phones: records, defaultCountry: 'GB', dedupedCount: 4 });
  const phoneBody = nodes.get('format-phones').parameters.jsonBody.match(/^=\{\{\s*([\s\S]+?)\s*\}\}$/)[1];
  assert.equal(runInNewContext(`(${phoneBody})`, { $json: result.json }).defaultCountry, 'GB');
  const [empty] = runCode('batch-deduped-leads', [{ fullName: 'Sample' }], records);
  const conditionalNodes = ['has-lead-emails', 'has-lead-phones'];
  assert.deepEqual(workflow.connections['1b. Batch Emails & Preserve Phone Semantics'].main[0].map(link => link.node), conditionalNodes.map(id => nodes.get(id).name));
  for (const id of conditionalNodes) {
    const node = nodes.get(id);
    const [rule] = node.parameters.conditions.conditions;
    const expression = rule.leftValue.match(/^=\{\{\s*([\s\S]+?)\s*\}\}$/)[1];
    assert.equal(runInNewContext(expression, { $json: empty.json }), 0);
    assert.ok(runInNewContext(expression, { $json: result.json }) > 0);
    assert.equal(rule.rightValue, 0);
    assert.equal(rule.operator.operation, 'gt');
    assert.deepEqual(workflow.connections[node.name].main[1], []);
  }
});
