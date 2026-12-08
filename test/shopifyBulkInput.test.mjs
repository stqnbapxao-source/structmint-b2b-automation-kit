import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { prepareShopifyBulkInput } from '../docs/shopify-bulk-input.mjs';

test('the Shopify sample preserves both image URLs and prepares one WebP ZIP run', () => {
  const sample = readFileSync(new URL('../samples/catalog-product-images.csv', import.meta.url), 'utf8');
  const prepared = prepareShopifyBulkInput(sample);
  assert.equal(prepared.count, 2);
  assert.equal(prepared.duplicates, 1);
  assert.equal(prepared.invalid, 0);
  assert.equal(prepared.input.maxFiles, 2);
  assert.equal(prepared.input.imageFormat, 'webp');
  assert.equal(prepared.input.maxWidth, 1200);
  assert.equal(prepared.input.createZipArchive, true);
  assert.equal(prepared.input.extractFromWebpages, false);
  assert.deepEqual(prepared.input.urlsText.split('\n').map(url => url.split('/').at(-1)), [
    'structmint-hub-screenshot.png', 'pdf-structured-tables-watch.png',
  ]);
});

test('reads Shopify product and variant image columns with quoted, multiline and BOM fields', () => {
  const first = 'https://cdn.shopify.com/image.png?token=A%2FZ&crop=left,right';
  const variant = 'https://cdn.shopify.com/variant.png?width=1200';
  const csv = '\uFEFFURL handle,Title,Product image URL,Variant image URL\r\n'
    + `shirt,"Shirt, size ""L""\r\nblue","${first}",${variant}\r\n`
    + `shirt,Another row,"${first}",\r\n`
    + 'shirt,Invalid,file:///image.png,https://user:password@cdn.shopify.com/private.png\r\n';
  const prepared = prepareShopifyBulkInput(csv);
  assert.deepEqual(prepared.input.urlsText.split('\n'), [first, variant]);
  assert.equal(prepared.duplicates, 1);
  assert.equal(prepared.invalid, 2);
});

test('rejects incomplete quotes, missing image columns and exports without usable URLs', () => {
  assert.throws(() => prepareShopifyBulkInput('Image Src\n"https://cdn.shopify.com/unclosed'), /quoted field/);
  assert.throws(() => prepareShopifyBulkInput('Product name,Price\nTee,10'), /Product image URL/);
  assert.throws(() => prepareShopifyBulkInput('Variant Image\nfile:///image.png'), /No HTTP or HTTPS/);
});
