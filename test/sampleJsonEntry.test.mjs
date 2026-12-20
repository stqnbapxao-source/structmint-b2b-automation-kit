import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { readZipEntryPaths } from '../docs/zip-entry-paths.mjs';

const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
const section = html.match(/<details class="sample-json">([\s\S]*?)<\/details>/)[1];
const script = html.match(/<script id="sample-json-script">([\s\S]*?)<\/script>/)[1];

test('opens the three supplier catalog tools from the Shopify landing page', () => {
  const catalogNav = html.match(/<nav[^>]+id="supplier-catalog"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? '';
  const links = [...catalogNav.matchAll(/href="#([^"]+)"/g)].map(([, target]) => target);
  assert.deepEqual(links, ['apify-samples', 'shopify-csv', 'catalog-csv', 'pdf-edition-compare']);
  for (const target of links) {
    assert.equal(html.split(`id="${target}"`).length, 2, `Expected one destination for #${target}`);
  }
  assert.ok(html.indexOf(catalogNav) < html.indexOf('HF MCP Playground'));
});

test('visitors can reach the downloadable results before the sign-in instructions', () => {
  const start = html.indexOf('<section id="apify-samples"');
  const opening = html.slice(start, html.indexOf('<div class="cta-row">', start));
  const preview = opening.indexOf('href="#sample-outputs"');
  const signIn = opening.indexOf('Sign in to Apify');
  assert.ok(preview >= 0 && signIn > preview);
  assert.match(html, /<h3 id="sample-outputs">Download sample results<\/h3>/);
  assert.match(html, /href="\.\/sample-outputs\/catalog-sku-merged\.xlsx" download/);
  assert.match(html, /href="\.\/sample-outputs\/bulk-store-one-webp\.zip" download/);
  assert.match(html, /href="\.\/sample-outputs\/whisper-sample\.vtt" download/);
});

test('the public sample landing offers a capped WebP run via MCP', () => {
  const landing = html.match(/id="apify-samples"[^>]*>([\s\S]*?)<details class="sample-json">/)?.[1];
  const link = landing?.match(/href="([^"]+)">Try one WebP via MCP \(\$0\.01 cap\)<\/a>/)?.[1];
  assert.equal(link, '#bulk-webp-mcp-sample');
  const inline = html.match(/id="bulk-webp-mcp-input"[^>]*>([\s\S]*?)<\/textarea>/)?.[1];
  assert.ok(inline);
  const sample = JSON.parse(inline);
  assert.deepEqual(sample.callOptions, { memory: 1024, maxTotalChargeUsd: 0.01 });
  assert.equal(sample.actor, 'structmint/bulk-file-media-downloader');
  assert.equal(sample.waitSecs, 0);
  assert.equal(sample.input.maxFiles, 1);
  assert.equal(sample.input.maxWidth, 480);
  assert.equal(sample.input.extractFromWebpages, false);
  assert.equal(sample.input.imageFormat, 'webp');
  assert.equal(sample.input.createZipArchive, true);
  assert.match(sample.input.urlsText, /\/assets\/icons\/pdf-structured-tables-watch\.png$/);
  assert.match(html, /href="\.\/sample-outputs\/one-webp-mcp-sample\.zip" download/);
  const archive = readFileSync(new URL('../docs/sample-outputs/one-webp-mcp-sample.zip', import.meta.url));
  assert.equal(archive.length, 7240);
  assert.ok(archive.includes('pdf-structured-tables-watch.webp'));
  const readme = readFileSync(new URL('../docs/mcp-setup.md', import.meta.url), 'utf8');
  const guide = readme.split('### Apify OAuth with a run budget\n')[1];
  const example = JSON.parse(guide.match(/```json\r?\n([\s\S]*?)```/)[1]);
  assert.deepEqual(example, sample);
  const readResult = /get-key-value-store-record[^\n]*\{"keyValueStoreId":"YOUR_STORE_ID","recordKey":"OUTPUT"\}[^\n]*zipArchiveUrl/;
  assert.match(guide, readResult);
  assert.match(landing, readResult);
  assert.match(guide, /storages\.keyValueStores\.default\.id/);
  assert.match(landing, /storages\.keyValueStores\.default\.id/);
});

test('the same WebP sample also has copyable StructMint arguments with a top-level cap', async () => {
  const officialInput = html.match(/id="bulk-webp-mcp-input"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  const value = html.match(/id="bulk-webp-structmint-input"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  const oauth = JSON.parse(officialInput);
  const native = JSON.parse(value);
  const { urlsText, extractFromWebpages, ...imageOptions } = oauth.input;
  assert.deepEqual(native, {
    urls: [urlsText],
    ...imageOptions,
    uploadToS3: false,
    extraInput: { extractFromWebpages },
    maxTotalChargeUsd: oauth.callOptions.maxTotalChargeUsd,
  });
  const readme = readFileSync(new URL('../docs/workflows-and-examples.md', import.meta.url), 'utf8');
  assert.match(readme, /Copy a capped WebP example for your MCP connection[^\n]*#bulk-webp-mcp-sample/);
  assert.match(readme, /\x60rssFeedUrls\x60.*\x60maxEpisodesPerFeed: 1\x60/);
  assert.match(readme, /\x60scale\x60, either \x602\x60 or \x604\x60/);
  assert.match(readme, /\x60strategy\x60 set to \x60mobile\x60 or \x60desktop\x60/);
  const copyControl = html.match(/<button[^>]+data-copy-input="bulk-webp-structmint-input"[^>]+data-copy-status="([^"]+)"/)?.[1];
  assert.equal(copyControl, 'bulk-webp-structmint-status');
  const status = { textContent: '' };
  const input = { value };
  const button = {
    dataset: { copyInput: 'bulk-webp-structmint-input', copyStatus: copyControl },
    hidden: true,
    addEventListener(event, copy) { if (event === 'click') button.copy = copy; },
  };
  const clipboard = { async writeText(text) { clipboard.copied = text; } };
  runInNewContext(script, {
    document: {
      querySelector: () => ({ textContent: '' }),
      querySelectorAll: () => [button],
      getElementById: id => id === copyControl ? status : input,
    },
    navigator: { clipboard },
  });
  await button.copy();
  assert.equal(clipboard.copied, value);
  assert.equal(status.textContent, 'Sample JSON copied.');
});

test('the sample landing links referrals to the customer event estimate for benchmark runs', () => {
  const landing = html.split('<section id="apify-samples"')[1]?.split('<div class="cta-row">')[0];
  const link = landing?.match(/href="([^"]+)">See event estimates for the larger benchmark runs<\/a>/)?.[1];
  assert.equal(link, 'https://github.com/stqnbapxao-source/structmint-b2b-automation-kit/blob/main/docs/benchmarks.md#estimate-the-december-8-scale-examples');
  const readme = readFileSync(new URL('../docs/benchmarks.md', import.meta.url), 'utf8');
  assert.match(readme, /^### Estimate the December 8 scale examples$/m);
});

test('the manual JSON paths offer separate links to the saved capped samples', () => {
  assert.match(section, /Run options[\s\S]*?Maximum cost per run[\s\S]*?before you start/);
  for (const [input, example, actorId, memory] of [
    ['catalog-sample-input', 'dataset-lead-dedupe-normalizer/examples/deduplicate-ecommerce-product-catalog-csv-xlsx', 'iWnUQnzjymvDBjVAV', '512 MB'],
    ['webp-sample-input', 'bulk-file-media-downloader/examples/catalog-product-images-resize-webp-strip-exif', 'szxBZWVjoOwVr1MXL', '1 GB'],
    ['audio-sample-input', 'audio-podcast-transcriber/examples/voice-note-ogg-mp3-to-text-and-srt', 'Dc3moxoOnHkdwRRAI', '2 GB'],
    ['pdf-sample-input', 'pdf-structured-tables-watch/examples/extract-pdf-tables-to-json-csv', 'DCkQiVeERzDAvz1VC', '512 MB'],
  ]) {
    const card = section.split(`id="${input}"`)[1]?.split('</div>')[0];
    assert.ok(card?.includes(`href="https://apify.com/structmint/${example}"`));
    assert.ok(card.includes(`href="https://console.apify.com/actors/${actorId}?addFromActorId=${actorId}"`));
    assert.match(card, /Open manual input/);
    assert.ok(card.includes(`<strong>${memory}</strong> and a <strong>$0.01 cap</strong>`));
    assert.ok(card.indexOf(example) < card.indexOf(`data-copy-input="${input}"`));
  }
});

test('each valid sample input points to its Actor form and retains the intended sample options', () => {
  const inputs = [...section.matchAll(/<textarea id="([^"]+)" rows="\d+" readonly>([\s\S]+?)<\/textarea>/g)];
  const json = Object.fromEntries(inputs.map(([, id, source]) => [id, JSON.parse(source)]));
  assert.deepEqual(Object.keys(json), [
    'catalog-sample-input', 'webp-sample-input', 'bulk-mixed-input', 'audio-sample-input',
    'ocr-hybrid-input', 'pdf-sample-input', 'pdf-compare-input', 'pdf-wrapped-fee-input', 'pdf-section-key-input', 'pdf-footnote-input',
  ]);
  assert.deepEqual(json['catalog-sample-input'].records.map(record => record.sku), ['00105', '00105']);
  assert.deepEqual(json['catalog-sample-input'].dedupeKeys, ['sku']);
  assert.equal(json['catalog-sample-input'].exportFormat, 'both');
  assert.equal(json['webp-sample-input'].imageFormat, 'webp');
  assert.equal(json['webp-sample-input'].createZipArchive, true);
  assert.equal(json['webp-sample-input'].maxFiles, 1);
  assert.equal(json['webp-sample-input'].maxWidth, 1200);
  assert.equal(json['webp-sample-input'].storeInKvs, true);
  assert.equal(json['webp-sample-input'].extractFromWebpages, false);
  const mixed = json['bulk-mixed-input'];
  assert.deepEqual(mixed.urlsText.split('\n').map(url => new URL(url).pathname.split('/').at(-1)),
    ['bulk-file-media-downloader.png', 'public-cloud-fee-schedule-q4-2026.pdf']);
  assert.equal(mixed.imageFormat, 'webp');
  assert.equal(mixed.optimizeImages, true);
  assert.equal(mixed.createZipArchive, true);
  assert.equal(mixed.storeInKvs, true);
  assert.equal(mixed.watchMode, false);
  assert.equal(mixed.maxFiles, 2);
  assert.equal(mixed.maxTotalChargeUsd, 0.01);
  assert.match(html, /href="#bulk-mixed-sample"/);
  assert.match(html, /Apify Store examples below are saved with a <strong>\$0\.01<\/strong> Actor event cap/);
  assert.match(html, /Use <strong>\$0\.02<\/strong> for the two-PDF comparisons/);
  const firstSampleLinks = html.split('id="apify-samples"')[1].split('<details', 1)[0];
  assert.match(firstSampleLinks, /href="https:\/\/apify\.com\/structmint\/bulk-file-media-downloader\/examples\/bulk-download-url-list-to-single-zip">Download a PNG and PDF in one ZIP</);
  assert.match(firstSampleLinks, /href="https:\/\/apify\.com\/structmint\/audio-podcast-transcriber\/examples\/voice-note-ogg-mp3-to-text-and-srt">Transcribe a 12-second voice note</);
  assert.equal(json['audio-sample-input'].byokProvider, 'none');
  assert.equal(json['audio-sample-input'].includeVtt, true);
  assert.equal(json['audio-sample-input'].includeRagChunks, false);
  assert.deepEqual(json['ocr-hybrid-input'], {
    urls: ['https://huggingface.co/datasets/Structmint/scanned-pdf-and-receipt-ocr-benchmark/resolve/f1313a16698c792aa7674cf4461c385777b25d30/02_hybrid_digital_and_scanned_schedule.pdf'],
    ocrMode: 'auto',
    maxFiles: 1,
    maxPagesPerPdf: 2,
    includeMarkdown: true,
    saveFilesToKvs: true,
  });
  const hybrid = section.split('id="ocr-hybrid-sample"')[1].split('id="pdf-sample-input"')[0];
  assert.match(hybrid, /\$0\.00310.*2 GB.*\$0\.01/);
  assert.match(hybrid, /data-copy-input="ocr-hybrid-input"/);
  assert.match(hybrid, /console\.apify\.com\/actors\/lpNKRMJGdNxaqLLgP\?/);
  assert.equal(json['pdf-sample-input'].watchMode, false);
  assert.equal(json['pdf-sample-input'].pdfUrls.length, 1);
  assert.match(json['pdf-sample-input'].pdfUrls[0], /\/samples\/public-cloud-fee-schedule-q4-2026\.pdf$/);
  const comparison = json['pdf-compare-input'];
  assert.deepEqual(comparison.pdfUrls.map(url => url.split('/').at(-1)), [
    'public-cloud-fee-schedule-q4-2026.pdf', 'public-cloud-fee-schedule-q1-2027.pdf',
  ]);
  assert.equal(comparison.watchMode, true);
  assert.equal(comparison.matchBaselineAcrossSeries, true);
  assert.equal(comparison.storeCellValuesForDiff, true);
  assert.equal(comparison.watchNamespace, 'pdf-edition-demo-change-this');
  const wrappedFeeComparison = json['pdf-wrapped-fee-input'];
  assert.deepEqual(wrappedFeeComparison.pdfUrls.map(url => url.split('/').at(-1)), [
    'borderless-fees-before.pdf', 'borderless-fees-after.pdf',
  ]);
  for (const url of wrappedFeeComparison.pdfUrls) {
    const filename = url.split('/').at(-1);
    const pdf = readFileSync(new URL(`../samples/${filename}`, import.meta.url));
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  }
  assert.equal(wrappedFeeComparison.watchMode, true);
  assert.equal(wrappedFeeComparison.matchBaselineAcrossSeries, true);
  assert.equal(wrappedFeeComparison.storeCellValuesForDiff, true);
  assert.equal(wrappedFeeComparison.mergeWrappedContinuationRows, true);
  assert.equal(wrappedFeeComparison.tableStrategy, 'text');
  assert.deepEqual(wrappedFeeComparison.rowKeyColumns, ['Code']);
  const sectionKeyComparison = json['pdf-section-key-input'];
  assert.deepEqual(sectionKeyComparison.pdfUrls, [
    'https://kit.chcbz.net/collections/print/pdf-section-key-before.pdf',
    'https://kit.chcbz.net/collections/print/pdf-section-key-after.pdf',
  ]);
  assert.equal(sectionKeyComparison.watchMode, true);
  assert.equal(sectionKeyComparison.matchBaselineAcrossSeries, true);
  assert.equal(sectionKeyComparison.onlyChanged, false);
  assert.equal(sectionKeyComparison.maxPagesPerPdf, 1);
  assert.equal(sectionKeyComparison.storeCellValuesForDiff, true);
  assert.deepEqual(sectionKeyComparison.rowKeyColumns, ['section', 'local_code']);
  assert.match(section, /data-copy-input="pdf-section-key-input" data-fresh-watch/);
  assert.match(html, /href="#pdf-section-key-sample"/);
  const footnoteComparison = json['pdf-footnote-input'];
  const footnoteFiles = ['multipage-fee-footnotes-before.pdf', 'multipage-fee-footnotes-after.pdf'];
  const sampleBase = 'https://raw.githubusercontent.com/stqnbapxao-source/structmint-b2b-automation-kit/main/samples/';
  assert.deepEqual(footnoteComparison.pdfUrls, footnoteFiles.map(file => sampleBase + file));
  for (const file of footnoteFiles) {
    const pdf = readFileSync(new URL(`../samples/${file}`, import.meta.url));
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  }
  assert.equal(footnoteComparison.watchMode, true);
  assert.equal(footnoteComparison.ignoreNumericFootnoteMarkersInDiff, true);
  assert.equal(footnoteComparison.storeCellValuesForDiff, true);
  assert.equal(footnoteComparison.matchBaselineAcrossSeries, true);
  assert.equal(footnoteComparison.maxPagesPerPdf, 2);
  assert.deepEqual(footnoteComparison.rowKeyColumns, ['Code']);
  assert.match(section, /data-copy-input="pdf-footnote-input" data-fresh-watch/);
  assert.match(html, /href="#pdf-footnote-sample"/);
  assert.match(html, /href="#pdf-compare-sample"/);
  assert.match(section, /id="pdf-compare-sample"[\s\S]*?Maximum cost per run<\/strong> to <strong>\$0\.02/);
  assert.match(html, /href="https:\/\/apify\.com\/structmint\/pdf-structured-tables-watch\/examples\/extract-pdf-tables-to-json-csv"/);
  assert.match(html, /href="\.\/sample-outputs\/pdf-fee-schedule-table\.csv" download/);
  const pdfCsv = readFileSync(new URL('../docs/sample-outputs/pdf-fee-schedule-table.csv', import.meta.url), 'utf8');
  const [headers, ...tableRows] = pdfCsv.trimEnd().split('\n');
  assert.equal(headers, 'Tier,Included Credits,Overage Rate,SLA Uptime');
  assert.equal(tableRows.length, 4);
  assert.match(html, /id="pdf-report-diff-sample"/);
  assert.match(html, /href="\.\/sample-outputs\/pdf-fee-schedule-cell-changes\.csv" download/);
  const diffCsv = readFileSync(new URL('../docs/sample-outputs/pdf-fee-schedule-cell-changes.csv', import.meta.url), 'utf8');
  const [diffHeader, ...changedCells] = diffCsv.trimEnd().split('\n');
  assert.equal(diffHeader, 'Page,Table,Row key,Column,Previous value,Current value');
  assert.equal(changedCells.length, 8);
  assert.equal(changedCells[0], '1,1,Starter,Overage Rate,$0.0040 / unit,$0.0045 / unit');
  const forms = [...section.matchAll(/href="(https:\/\/console\.apify\.com\/actors\/[^"]+)"/g)].map(([, link]) => new URL(link));
  assert.deepEqual(forms.map(url => url.pathname), [
    '/actors/iWnUQnzjymvDBjVAV', '/actors/szxBZWVjoOwVr1MXL', '/actors/szxBZWVjoOwVr1MXL', '/actors/Dc3moxoOnHkdwRRAI',
    '/actors/lpNKRMJGdNxaqLLgP',
    '/actors/DCkQiVeERzDAvz1VC', '/actors/DCkQiVeERzDAvz1VC', '/actors/DCkQiVeERzDAvz1VC', '/actors/DCkQiVeERzDAvz1VC',
    '/actors/DCkQiVeERzDAvz1VC',
  ]);
  assert.ok(forms.every(url => url.pathname.endsWith(`/${url.searchParams.get('addFromActorId')}`)));
});

test('Copy JSON isolates each PDF comparison even when users copy through the fallback', async () => {
  const status = { textContent: '' };
  const value = section.match(/<textarea id="pdf-compare-input"[^>]*>([\s\S]+?)<\/textarea>/)[1];
  const input = { value, focus: () => {}, select: () => { input.selected = true; } };
  const button = { dataset: { copyInput: 'pdf-compare-input', freshWatch: '' }, hidden: true,
    addEventListener: (event, copy) => { button.click = copy; } };
  const navigator = { clipboard: { writeText: async text => { navigator.copied = text; } } };
  const ids = ['one', 'two'];
  runInNewContext(script, {
    document: { querySelector: () => status, querySelectorAll: () => [button], getElementById: () => input },
    navigator,
    crypto: { randomUUID: () => ids.shift() },
  });

  await button.click();
  const first = JSON.parse(navigator.copied);
  assert.equal(first.watchNamespace, 'pdf-edition-demo-one');

  delete navigator.clipboard;
  await button.click();
  const second = JSON.parse(input.value);
  assert.equal(second.watchNamespace, 'pdf-edition-demo-two');
  assert.deepEqual(second.pdfUrls, first.pdfUrls);
  assert.equal(input.selected, true);
});

test('the native Sheets preview uses only the source dataset and copies a dry-run input', async () => {
  assert.ok(html.indexOf('id="sample-json-script"') > html.indexOf('data-copy-input="native-sheets-input"'));
  const value = html.match(/<textarea id="native-sheets-input"[^>]*>([\s\S]+?)<\/textarea>/)[1];
  const payload = JSON.parse(value);
  assert.deepEqual(payload, {
    operationMode: 'export_service_account',
    spreadsheetUrlOrId: '',
    sheetName: 'Catalog',
    writeMode: 'upsert',
    primaryKeyColumn: 'sku',
    valueInputOption: 'RAW',
    sourceDatasetId: '{{resource.defaultDatasetId}}',
    dryRun: true,
    maxRows: 2,
  });
  const status = { textContent: '' };
  const input = { value };
  const button = {
    dataset: { copyInput: 'native-sheets-input', copyStatus: 'native-sheets-status' },
    hidden: true,
    addEventListener(event, copy) { if (event === 'click') button.copy = copy; },
  };
  const clipboard = { async writeText(text) { assert.equal(text, value); } };
  runInNewContext(script, {
    document: {
      querySelector: () => ({ textContent: '' }),
      querySelectorAll: () => [button],
      getElementById: id => id === 'native-sheets-status' ? status : input,
    },
    navigator: { clipboard },
  });
  await button.copy();
  assert.equal(button.hidden, false);
  assert.equal(status.textContent, 'Sample JSON copied.');
});

test('Copy JSON updates the status and selects the sample if the clipboard is unavailable', async () => {
  const status = { textContent: '' };
  const input = { value: '{"exportFormat":"xlsx"}', focus: () => { input.focused = true; }, select: () => { input.selected = true; } };
  const button = { dataset: { copyInput: 'catalog-sample-input' }, hidden: true, addEventListener: (event, copy) => { button.click = copy; } };
  const navigator = { clipboard: { writeText: async value => { navigator.copied = value; } } };
  runInNewContext(script, {
    document: { querySelector: () => status, querySelectorAll: () => [button], getElementById: () => input },
    navigator,
  });
  assert.equal(button.hidden, false);
  await button.click();
  assert.equal(navigator.copied, input.value);
  assert.equal(status.textContent, 'Sample JSON copied.');
  delete navigator.clipboard;
  await button.click();
  assert.ok(input.focused && input.selected);
  assert.match(status.textContent, /selected/);
});

test('the Google Sheets result links the downloaded preview to its prefilled Actor example', () => {
  const output = html.match(/<li id="sheets-example-output">([\s\S]*?)<\/li>/)?.[1];
  assert.ok(output);
  assert.match(html, /href="#sheets-example-output"/);
  assert.match(output, /href="\.\/sample-outputs\/google-sheets-preview\.csv" download/);
  assert.match(output, /href="https:\/\/apify\.com\/structmint\/google-sheets-dataset-sync\/examples\/gsheets-export-apify-dataset-upsert-sync"/);
  const csv = readFileSync(new URL('../docs/sample-outputs/google-sheets-preview.csv', import.meta.url), 'utf8');
  assert.equal(csv, 'id,title,pricing.amount,pricing.currency\r\nsku-001,Sample Record,19.99,USD\r\n');
});

test('each sample result links to the input that produces it', () => {
  const apify = 'https://apify.com/structmint/';
  const samples = [
    ['catalog-example-output', 'catalog-sku-merged.xlsx', apify + 'dataset-lead-dedupe-normalizer/examples/deduplicate-ecommerce-product-catalog-csv-xlsx'],
    ['zip-example-output', 'catalog-webp-preview.zip', '#shopify-csv'],
    ['audio-example-output', 'whisper-sample.vtt', '#audio-clip-example'],
    ['pdf-example-output', 'pdf-fee-schedule-table.csv', apify + 'pdf-structured-tables-watch/examples/extract-pdf-tables-to-json-csv'],
  ];
  for (const [id, file, input] of samples) {
    const sample = html.split(`<li id="${id}">`)[1]?.split('</li>')[0];
    assert.ok(sample?.includes(`href="./sample-outputs/${file}" download`), id);
    assert.ok(sample.includes(`href="${input}"`), id);
  }
  assert.match(html, /id="shopify-csv"[\s\S]*?id="shopify-csv-sample"[^>]*>Try the sample CSV/);
  assert.match(html, /id="audio-clip-example"[\s\S]*?id="audio-clip-load"[^>]*>Load the 12-second clip/);
});

test('the Store image example links to a ZIP containing exactly its one WebP', async () => {
  const task = 'https://apify.com/structmint/bulk-file-media-downloader/examples/catalog-product-images-resize-webp-strip-exif';
  const readme = readFileSync(new URL('../docs/workflows-and-examples.md', import.meta.url), 'utf8');
  const entry = readme.split('\n').find((line) => line.startsWith('| Download or convert product images |'));
  assert.ok(entry.includes(task));
  assert.ok(entry.includes('#bulk-store-example-output'));
  const output = html.split('<li id="bulk-store-example-output">')[1]?.split('</li>')[0];
  assert.ok(output?.includes(`href="${task}"`));
  const filename = 'bulk-store-one-webp.zip';
  assert.ok(output.includes(`href="./sample-outputs/${filename}" download`));
  const archive = readFileSync(new URL(`../docs/sample-outputs/${filename}`, import.meta.url));
  assert.deepEqual([...await readZipEntryPaths(new Blob([archive]))], ['structmint-hub-screenshot.webp']);
});

test('links the Catalog workbook preview to the saved multi-Dataset example', () => {
  const panel = html.match(/<li id="catalog-example-output">([\s\S]*?)<\/li>/)?.[1];
  const example = 'https://apify.com/structmint/dataset-lead-dedupe-normalizer/examples/merge-multiple-apify-datasets-to-excel-xlsx';
  assert.ok(panel.includes(`href="${example}">Merge Datasets to Excel`));
  const guide = readFileSync(new URL('../docs/workflows-and-examples.md', import.meta.url), 'utf8');
  assert.ok(guide.includes(`[Merge Datasets to Excel](${example})`));
  assert.match(guide, /Deduplication Key Fields[\s\S]*?supplier column and SKU[\s\S]*?Case-Sensitive Key Matching/);
});

test('the mixed example offers its exact WebP and PDF archive before a paid run', async () => {
  const sample = html.split('id="bulk-mixed-sample"')[1]?.split('id="audio-sample-input"')[0];
  const filename = 'bulk-webp-and-pdf-sample.zip';
  assert.ok(sample?.includes(`href="./sample-outputs/${filename}" download`));
  assert.match(sample, /Run options[\s\S]*?1 GB[\s\S]*?Maximum cost per run[\s\S]*?\$0\.01/);
  assert.match(sample, /workflows\/make\/README\.md#bulk-media-zip-delivery">Try this ZIP in Make/);
  assert.match(sample, /\$0\.00765[\s\S]*?\$0\.00745/);
  const archive = readFileSync(new URL(`../docs/sample-outputs/${filename}`, import.meta.url));
  assert.deepEqual([...await readZipEntryPaths(new Blob([archive]))].sort(),
    ['bulk-file-media-downloader.webp', 'public-cloud-fee-schedule-q4-2026.pdf']);
});

test('the downloaded audio preview leads to the same capped n8n clip and recovery instructions', () => {
  const sample = html.match(/<li id="audio-example-output">([\s\S]*?)<\/li>/)?.[1];
  assert.match(sample, /href="#audio-n8n-trial">Try in n8n/);
  const apifyTrial = html.match(/<div class="cta-row" id="audio-clip-example">([\s\S]*?)<div id="audio-n8n-trial">/)?.[1];
  const voiceNote = 'https://apify.com/structmint/audio-podcast-transcriber/examples/voice-note-ogg-mp3-to-text-and-srt';
  assert.ok(apifyTrial.includes(`href="${voiceNote}">Open the prefilled clip in Apify`));
  const card = html.split('<h3>Audio &amp; Podcast RSS Transcriber (Whisper + BYOK)</h3>')[1]?.split('</article>')[0];
  assert.ok(card?.includes(`href="${voiceNote}">Try the audio sample`));
  const guide = readFileSync(new URL('../docs/llms.txt', import.meta.url), 'utf8');
  const readme = readFileSync(new URL('../docs/workflows-and-examples.md', import.meta.url), 'utf8');
  assert.ok(guide.includes(`[Transcribe the 12-second clip](${voiceNote})`));
  const migration = readme.split('### Switch an OpenAI BYOK audio job to built-in Whisper')[1]?.split('### ')[0];
  assert.ok(migration?.includes(`[open the prefilled voice-note trial](${voiceNote})`));
  assert.match(migration, /2 GB and a \*\*\$0\.01 cap\*\*/);
  assert.match(apifyTrial, /Maximum cost per run[\s\S]*?\$0\.01[\s\S]*?\$0\.00560/);
  const trial = html.match(/<div id="audio-n8n-trial">([\s\S]*?)<\/div>/)?.[1];
  assert.match(trial, /raw\.githubusercontent\.com\/stqnbapxao-source\/structmint-b2b-automation-kit\/main\/workflows\/n8n\/11-podcast-rss-whisper-to-rag-markdown\.json/);
  assert.match(trial, /Import from File/);
  assert.match(trial, /tryShortClip[\s\S]*?\$0\.01[\s\S]*?Keep Audio Caption Receipt/);
  assert.match(trial, /enter its ID in <strong>Manual Recovery Config/);

  const workflow = JSON.parse(readFileSync(new URL('../workflows/n8n/11-podcast-rss-whisper-to-rag-markdown.json', import.meta.url), 'utf8'));
  assert.equal(workflow.active, false);
  const nodeNames = workflow.nodes.map(node => node.name);
  for (const step of ['Manual Recovery Config', 'Try Sample Feed Manually', 'Keep Audio Caption Receipt', 'Podcast Feed Config']) {
    assert.ok(nodeNames.includes(step), step);
    assert.ok(trial.includes(step), step);
  }
});
