import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { mountSavedRunLink, savedRunUrl } from '../docs/run-result-link.mjs';

const runId = '3qfag5BXjRclyGJYJ';
const expected = 'https://console.apify.com/view/runs/' + runId;
const consoleRun = 'https://console.apify.com/actors/runs/' + runId;

test('normalizes a run ID or Console run URL to an existing-run path', () => {
  assert.equal(savedRunUrl('  ' + runId + '  '), expected);
  assert.equal(savedRunUrl(expected), expected);
  assert.equal(savedRunUrl(consoleRun + '?source=history#output'), consoleRun);
  assert.equal(savedRunUrl('https://console.apify.com/actors/Dc3moxoOnHkdwRRAI/runs/' + runId + '#storage'), consoleRun);
  assert.equal(savedRunUrl(expected + '/?extra=discarded#storage'), expected);
  assert.equal(savedRunUrl('abc_1-2'), 'https://console.apify.com/view/runs/abc_1-2');

  for (const invalid of [
    '', 'several words', 'a'.repeat(65), '../actors/runs', 'javascript:alert(1)',
    'https://console.apify.com.example.invalid/view/runs/' + runId,
    'https://console.apify.com@other.example/view/runs/' + runId,
    'https://user@console.apify.com/view/runs/' + runId,
    'http://console.apify.com/view/runs/' + runId,
    'https://console.apify.com/storage/key-value-stores/' + runId,
    'https://console.apify.com/actors/runs',
    'https://console.apify.com/actors/runs/' + runId + '/archive',
    'https://console.apify.com/actors/abc%2Fdef/runs/' + runId,
    'https://console.apify.com/actors/runs/abc%2Fdef',
    'https://console.apify.com/view/runs/abc%2Fdef',
    'https://console.apify.com/view/runs/' + runId + '/archive',
    'https://api.apify.com/v2/actor-runs/' + runId,
  ]) {
    assert.equal(savedRunUrl(invalid), '', invalid);
  }
});

test('shows a deliberate Console link and removes it when the input becomes invalid', () => {
  const input = {
    value: '',
    /** Capture the input listener used by the lookup. @param {string} event @param {Function} handler @returns {void} */
    addEventListener(event, handler) {
      assert.equal(event, 'input');
      this.update = handler;
    },
  };
  const link = {
    href: undefined,
    /** Simulate removing a stale navigation target. @param {string} attribute @returns {void} */
    removeAttribute(attribute) {
      assert.equal(attribute, 'href');
      this.href = undefined;
    },
  };
  const status = {};
  const panel = {
    hidden: true,
    /** Return the lookup control for a selector. @param {string} selector @returns {object} */
    querySelector(selector) {
      return { '#saved-run-input': input, '#open-saved-run': link, '#saved-run-status': status }[selector];
    },
  };
  mountSavedRunLink(panel);
  assert.equal(panel.hidden, false);
  assert.equal(link.hidden, true);

  input.value = expected + '/?extra=discarded#storage';
  input.update();
  assert.equal(link.href, expected);
  assert.equal(link.hidden, false);
  assert.equal(status.textContent, '');

  input.value = consoleRun + '#output';
  input.update();
  assert.equal(link.href, consoleRun);
  assert.equal(link.hidden, false);
  assert.equal(status.textContent, '');

  input.value = 'https://example.invalid/view/runs/' + runId;
  input.update();
  assert.equal(link.href, undefined);
  assert.equal(link.hidden, true);
  assert.match(status.textContent, /Paste a run ID/);
  input.value = '';
  input.update();
  assert.equal(status.textContent, '');
});

test('the public page places the lookup beside the storage instructions and retains the history fallback', () => {
  const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  const section = html.split('id="own-run-files"')[1].split('id="native-sheets-preview"')[0];
  assert.match(section, /id="saved-run-input"/);
  assert.match(section, /id="open-saved-run"[^>]+target="_blank" rel="noopener noreferrer"/);
  assert.match(section, /href="https:\/\/console\.apify\.com\/actors\/runs"/);
  assert.match(section, /Storage (?:&rarr;|→) Key-value store/);
  assert.match(section, /kvsArtifacts[\s\S]*?srtKey[\s\S]*?vttKey[\s\S]*?markdownKey/);
  for (const title of ['pricing-comparison-title', 'community-benchmarks-title']) {
    assert.ok(html.includes(`class="table-scroll" role="region" aria-labelledby="${title}" tabindex="0"`));
  }
});
