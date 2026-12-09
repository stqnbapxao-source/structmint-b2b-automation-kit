import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setupSampleRequestChoices } from '../docs/sample-request.mjs';

const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
const actorIssues = Object.fromEntries([...html.matchAll(
  /data-sample-request="([^"]+)"[^\n]*\n\s*<a data-apify-request href="([^"]+)"/g,
)].map(([, product, href]) => [product, { href }]));

/**
 * Mount request controls in a small DOM double.
 * @param {{writeText: (text: string) => Promise<void>}} clipboard Clipboard stub.
 * @returns {object} Controls and clicks for assertions.
 */
function mount(clipboard) {
  const status = { textContent: '' };
  const fallback = { hidden: true };
  const destinations = { hidden: true };
  const continuation = { href: '', setAttribute(name, value) { this[name] = value; } };
  const discussionLink = { href: '', textContent: '', setAttribute(name, value) { this[name] = value; } };
  const output = {
    value: '',
    focus() { this.focused = true; },
    select() { this.selected = true; },
  };
  const discussions = Object.fromEntries(
    [...html.matchAll(/<a href="(https:\/\/[^"]+)">([^<]+)<\/a>[^\n]*\n\s*<button[^>]+data-sample-request="([^"]+)" data-request-channel="([^"]+)"/g)]
      .map(([, href, textContent, type, channel]) => [type, { href, textContent, channel }]),
  );
  const buttons = Object.fromEntries(Object.keys(discussions).map(id => [id, {
    hidden: true, dataset: { sampleRequest: id, requestChannel: discussions[id].channel },
    closest() { return { querySelector: selector => selector === 'a[data-apify-request]' ? actorIssues[id] : discussions[id] }; },
    addEventListener(_event, callback) { this.click = callback; },
  }]));
  const controls = {
    '#sample-request-status': status, '#sample-request-fallback': fallback, '#sample-request-text': output,
    '#sample-request-destinations': destinations, '#sample-request-continue': continuation,
    '#sample-request-discussion': discussionLink,
  };
  setupSampleRequestChoices({
    querySelector: selector => controls[selector],
    querySelectorAll: () => Object.values(buttons),
  }, clipboard);
  return { status, fallback, output, buttons, destinations, continuation, discussionLink, discussions };
}

test('keeps each request template paired with the existing Actor issue', () => {
  const section = html.split('id="sample-request-choices"')[1].split('id="sample-request-status"')[0];
  const links = [...section.matchAll(/\/issues\/(\d+)"[\s\S]*?data-sample-request="([^"]+)" data-request-channel="([^"]+)"/g)];
  assert.deepEqual(links.map(([, issue, product]) => [product, issue]), [
    ['bulk', '2'], ['dedupe', '4'], ['audio', '3'], ['pdf', '1'],
  ]);
  assert.deepEqual(Object.entries(actorIssues).map(([product, { href }]) => [product, href]), [
    ['bulk', 'https://apify.com/structmint/bulk-file-media-downloader/issues'],
    ['dedupe', 'https://apify.com/structmint/dataset-lead-dedupe-normalizer/issues'],
    ['audio', 'https://apify.com/structmint/audio-podcast-transcriber/issues'],
    ['pdf', 'https://apify.com/structmint/pdf-structured-tables-watch/issues'],
    ['ocr', 'https://apify.com/structmint/pdf-image-ocr-text-extractor/issues'],
    ['sheets', 'https://apify.com/structmint/google-sheets-dataset-sync/issues'],
  ]);
  assert.match(html, /href="#request-bulk-sample"/);
});

test('copies the selected request with a sample, batch size and expected result', async () => {
  const texts = [];
  const { buttons, status, fallback, destinations, continuation, discussionLink, discussions } = mount({
    writeText: async text => texts.push(text),
  });
  assert.equal(destinations.hidden, true);
  for (const key of ['bulk', 'dedupe', 'audio', 'pdf', 'ocr']) {
    assert.equal(buttons[key].hidden, false);
    await buttons[key].click();
    assert.equal(destinations.hidden, false);
    assert.equal(continuation.href, actorIssues[key].href);
    assert.equal(discussionLink.href, discussions[key].href);
    assert.equal(discussionLink.textContent, 'Open GitHub discussion');
    assert.match(discussionLink['aria-label'], new RegExp(discussions[key].textContent));
  }
  assert.equal(new Set(texts).size, 5);
  for (const [index, text] of texts.entries()) {
    const lines = text.split('\n');
    assert.equal(lines.length, index === 3 ? 4 : 3);
    assert.match(lines[0], /sample:/i);
    assert.match(lines[1], /^Full batch:/);
    assert.match(lines[2], /^Expected result:/);
  }
  assert.match(texts[2], /minutes per file/);
  assert.match(texts[3], /earlier and later editions/);
  assert.match(texts[3], /PDFs per month/);
  assert.match(texts[3], /Budget \(optional\):.*per run or per month/);
  assert.match(html, /https:\/\/apify\.com\/structmint\/pdf-structured-tables-watch\/pricing/);
  assert.match(texts[4], /one scanned PDF or image, with private details removed/);
  assert.match(texts[4], /Markdown, or word boxes/);
  assert.match(status.textContent, /Template copied/);
  assert.equal(fallback.hidden, true);
});

test('selects the same request template when clipboard access fails', async () => {
  const { buttons, status, fallback, output, destinations, continuation, discussionLink, discussions } = mount({
    writeText: async () => { throw new Error('clipboard denied'); },
  });
  await buttons.audio.click();
  assert.equal(fallback.hidden, false);
  assert.equal(output.focused, true);
  assert.equal(output.selected, true);
  assert.match(output.value, /audio or RSS URL/);
  assert.match(status.textContent, /Template selected/);
  assert.equal(destinations.hidden, false);
  assert.equal(continuation.href, actorIssues.audio.href);
  assert.match(continuation['aria-label'], /Podcast or audio transcription/);
  assert.equal(discussionLink.href, discussions.audio.href);
  assert.equal(discussionLink.textContent, 'Open GitHub discussion');
  await buttons.pdf.click();
  assert.match(output.value, /Budget \(optional\):/);
  assert.equal(continuation.href, actorIssues.pdf.href);
  assert.equal(discussionLink.href, discussions.pdf.href);
});

test('keeps the copied text and support links together while a clipboard write is pending', async () => {
  const pending = [];
  const { buttons, destinations, continuation, discussionLink, discussions } = mount({
    writeText: text => new Promise(resolve => pending.push({ text, resolve })),
  });
  const copyBulk = buttons.bulk.click();
  const copyWhilePending = buttons.audio.click();
  const writesWhilePending = pending.length;
  const linksHiddenWhilePending = destinations.hidden;
  for (const write of pending) write.resolve();
  await Promise.all([copyBulk, copyWhilePending]);

  assert.equal(writesWhilePending, 1);
  assert.equal(linksHiddenWhilePending, true);
  assert.match(pending[0].text, /image links/);
  assert.equal(continuation.href, actorIssues.bulk.href);
  assert.equal(discussionLink.href, discussions.bulk.href);

  const copyAudio = buttons.audio.click();
  assert.equal(destinations.hidden, true);
  assert.match(pending[1].text, /audio or RSS URL/);
  pending[1].resolve();
  await copyAudio;
  assert.equal(continuation.href, actorIssues.audio.href);
  assert.equal(discussionLink.href, discussions.audio.href);
});

test('routes a synthetic Sheets sync case to Apify and keeps the existing Hashnode discussion', async () => {
  const { buttons, status, fallback, output, destinations, continuation, discussionLink, discussions } = mount({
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
  assert.match(status.textContent, /one new Apify issue or one comment/);
  assert.equal(destinations.hidden, false);
  assert.equal(continuation.href, actorIssues.sheets.href);
  assert.match(html, /https:\/\/hashnode\.com\/posts\/fixing-unattended-apify-to-google-sheets-[^"/]+\/6b176f2a3bd91a85ecfbe1af/);
  assert.match(continuation['aria-label'], /Google Sheets sync/);
  assert.equal(discussionLink.href, discussions.sheets.href);
  assert.equal(discussionLink.textContent, 'Open Hashnode discussion');
});


test('keeps the OCR request on its own Actor and existing scan discussion after a clipboard failure', async () => {
  const { buttons, fallback, output, continuation, discussionLink } = mount({
    writeText: async () => { throw new Error('clipboard denied'); },
  });
  assert.match(html, /href="#request-ocr-sample"/);
  await buttons.ocr.click();

  assert.equal(fallback.hidden, false);
  assert.equal(output.selected, true);
  assert.match(output.value, /Public or synthetic OCR sample/);
  assert.match(continuation.href, /pdf-image-ocr-text-extractor\/issues$/);
  assert.match(discussionLink.href, /issues\/1#user-content-scanned-pdfs-and-receipts$/);
});
