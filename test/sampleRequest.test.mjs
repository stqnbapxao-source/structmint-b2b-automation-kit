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
  const output = {
    value: '',
    focus() { this.focused = true; },
    select() { this.selected = true; },
  };
  const buttons = Object.fromEntries(['bulk', 'dedupe', 'audio', 'pdf'].map(id => [id, {
    hidden: true, dataset: { sampleRequest: id },
    addEventListener(_event, callback) { this.click = callback; },
  }]));
  const controls = {
    '#sample-request-status': status, '#sample-request-fallback': fallback, '#sample-request-text': output,
  };
  setupSampleRequestChoices({
    querySelector: selector => controls[selector],
    querySelectorAll: () => Object.values(buttons),
  }, clipboard);
  return { status, fallback, output, buttons };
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
  const { buttons, status, fallback } = mount({ writeText: async text => texts.push(text) });
  for (const key of ['bulk', 'dedupe', 'audio', 'pdf']) {
    assert.equal(buttons[key].hidden, false);
    await buttons[key].click();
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
  const { buttons, status, fallback, output } = mount({
    writeText: async () => { throw new Error('clipboard denied'); },
  });
  await buttons.audio.click();
  assert.equal(fallback.hidden, false);
  assert.equal(output.focused, true);
  assert.equal(output.selected, true);
  assert.match(output.value, /audio or RSS URL/);
  assert.match(status.textContent, /Template selected/);
});
