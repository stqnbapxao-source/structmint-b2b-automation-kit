import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setupSampleRequestChoices } from '../docs/sample-request.mjs';

const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');

/**
 * Mount request controls in a small DOM double.
 * @param {{writeText: (text: string) => Promise<void>}} clipboard Clipboard stub.
 * @returns {object} Controls and clicks for assertions.
 */
function mount(clipboard) {
  const status = { textContent: '' };
  const fallback = { hidden: true };
  const continuation = { hidden: true, href: '', textContent: '' };
  const output = {
    value: '',
    focus() { this.focused = true; },
    select() { this.selected = true; },
  };
  const discussions = Object.fromEntries(
    [...html.matchAll(/<a href="(https:\/\/[^"]+)">([^<]+)<\/a>[^\n]*\n\s*<button[^>]+data-sample-request="([^"]+)"/g)]
      .map(([, href, textContent, type]) => [type, { href, textContent }]),
  );
  const buttons = Object.fromEntries(Object.keys(discussions).map(id => [id, {
    hidden: true, dataset: { sampleRequest: id },
    closest() { return { querySelector: () => discussions[id] }; },
    addEventListener(_event, callback) { this.click = callback; },
  }]));
  const controls = {
    '#sample-request-status': status, '#sample-request-fallback': fallback, '#sample-request-text': output,
    '#sample-request-continue': continuation,
  };
  setupSampleRequestChoices({
    querySelector: selector => controls[selector],
    querySelectorAll: () => Object.values(buttons),
  }, clipboard);
  return { status, fallback, output, buttons, continuation };
}

test('keeps each request template paired with the existing Actor issue', () => {
  const section = html.split('id="sample-request-choices"')[1].split('id="sample-request-status"')[0];
  const links = [...section.matchAll(/\/issues\/(\d+)"[\s\S]*?data-sample-request="([^"]+)"/g)];
  assert.deepEqual(links.map(([, issue, product]) => [product, issue]), [
    ['bulk', '2'], ['dedupe', '4'], ['audio', '3'], ['pdf', '1'],
  ]);
  assert.match(html, /href="#request-bulk-sample"/);
});

test('copies the selected request with a sample, batch size and expected result', async () => {
  const texts = [];
  const { buttons, status, fallback, continuation } = mount({ writeText: async text => texts.push(text) });
  assert.equal(continuation.hidden, true);
  for (const [key, number] of [['bulk', 2], ['dedupe', 4], ['audio', 3], ['pdf', 1]]) {
    assert.equal(buttons[key].hidden, false);
    await buttons[key].click();
    assert.equal(continuation.hidden, false);
    assert.match(continuation.href, new RegExp(`/issues/${number}$`));
  }
  assert.equal(new Set(texts).size, 4);
  for (const text of texts) {
    const lines = text.split('\n');
    assert.equal(lines.length, 3);
    assert.match(lines[0], /sample:/i);
    assert.match(lines[1], /^Full batch:/);
    assert.match(lines[2], /^Expected result:/);
  }
  assert.match(texts[2], /minutes per file/);
  assert.match(texts[3], /earlier and later editions/);
  assert.match(status.textContent, /Template copied/);
  assert.equal(fallback.hidden, true);
});

test('selects the same request template when clipboard access fails', async () => {
  const { buttons, status, fallback, output, continuation } = mount({
    writeText: async () => { throw new Error('clipboard denied'); },
  });
  await buttons.audio.click();
  assert.equal(fallback.hidden, false);
  assert.equal(output.focused, true);
  assert.equal(output.selected, true);
  assert.match(output.value, /audio or RSS URL/);
  assert.match(status.textContent, /Template selected/);
  assert.equal(continuation.hidden, false);
  assert.match(continuation.href, /\/issues\/3$/);
  assert.match(continuation.textContent, /Podcast or audio transcription/);
});

test('routes a synthetic Sheets sync case from the key checker to the existing Hashnode discussion', async () => {
  const { buttons, status, fallback, output, continuation } = mount({
    writeText: async () => { throw new Error('clipboard denied'); },
  });
  assert.match(html, /href="#sheets-support-request"/);
  assert.equal(buttons.sheets.hidden, false);
  await buttons.sheets.click();
  assert.equal(fallback.hidden, false);
  assert.match(output.value, /^Synthetic sample: \[two rows and the key column/);
  assert.match(output.value, /00105/);
  assert.match(output.value, /append or upsert, and whether you retried a run/);
  assert.match(output.value, /rows should insert or update/);
  assert.match(status.textContent, /comment on the linked page/);
  assert.equal(continuation.hidden, false);
  const href = new URL(continuation.href);
  assert.equal(href.origin, 'https://hashnode.com');
  assert.match(href.pathname, /^\/posts\/fixing-unattended-apify-to-google-sheets-.*\/6b176f2a3bd91a85ecfbe1af$/);
  assert.match(continuation.textContent, /Google Sheets sync/);
});
