import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readCsvRows } from '../docs/csv-rows.mjs';
import { buildShopifyArchiveMap } from '../docs/shopify-bulk-input.mjs';
import { verifyWebpZip } from '../docs/verify-zip.mjs';
import { buildDeliveryZip } from '../docs/pack-delivery.mjs';
import { parseCatalog, planBatch, reconcileCatalog, deliveryCsv } from '../docs/catalog-delivery.mjs';

const a = 'https://images.example.com/a.jpg';
const b = 'https://images.example.com/b.jpg';
const c = 'https://images.example.com/c.jpg';
const one = parseCatalog('SKU,Image Src\n01,' + a);

/**
 * Return a real older Dataset plus the ZIP retained with that run.
 * @returns {Promise<{rows:object[],files:Map}>} Local sample pair, with no Actor output hash.
 * @throws {Error} If the fixtures are missing or malformed.
 */
async function legacySample() {
  try {
    const base = new URL('../docs/sample-outputs/',import.meta.url);
    const rows = JSON.parse(await readFile(new URL('catalog-webp-dataset.json',base),'utf8'));
    const files = await verifyWebpZip(new Blob([await readFile(new URL('catalog-webp-preview.zip',base))]));
    return {rows,files};
  } catch (cause) { throw new Error('Could not verify retained WebP fixture.',{cause}); }
}

test('keeps blank IDs, blank URLs, textual identifiers, positions and malformed rows', () => {
  const sheet = parseCatalog('\uFEFFsep=;\r\nPart number;asset_url;Image position\r\n"00;1";' + a + ';03\r\n02;;1\r\n;' + b + ';2\r\n003;' + c);
  assert.deepEqual(sheet.rows.map(row => row.issue),['','missing_url','missing_id','row_length']);
  assert.equal(sheet.rows[0].id,'00;1');
  assert.equal(sheet.rows[0].position,'03');
  assert.equal(planBatch(sheet).input.urlsText,a);
  assert.equal(reconcileCatalog(sheet).exceptions,3);
  assert.throws(() => parseCatalog('SKU,Image Src,Variant Image\nAA,,x'),/Multiple image/);
  assert.throws(() => parseCatalog('SKU,SKU,Image Src\nA,B,'+ a),/single/);
  const chosen = parseCatalog('ItemRef\tArtURL\n0001\t' + b,{idColumn:'ItemRef',imageColumn:'ArtURL',delimiter:'\t'});
  assert.equal(chosen.rows[0].id,'0001');
});

test('a later conflicting image position blocks every ambiguous occurrence before charging',() => {
  const sheet = parseCatalog('SKU,Image position,Image Src\nX,1,' + a + '\nX,1,' + a + '\nX,1,' + b);
  assert.deepEqual(sheet.rows.map(row => row.issue),Array(3).fill('position_conflict'));
  assert.equal(planBatch(sheet).input,null);
});

test('keeps IDs and recognized signed or private links out of Actor inputs and URLs out of reports',() => {
  const urls = ['https://user:pass@example.com/path','https://localhost/private','http://127.1/a',
    'https://cdn.example.com/p?X-Amz-Credential=test',b + '?token=hidden',b + '?%73ig=hidden',
    b + '?hmac=private','file:///b','https://[::1]/a',b + '#session'];
  const sheet = parseCatalog(['SKU,Image Src','=x,' + a,...urls.map((url,i) => i + ',' + url)].join('\n'));
  const plan = planBatch(sheet,[],{limit:500,cap:2});
  assert.equal(plan.input.urlsText,a);
  assert.doesNotMatch(JSON.stringify(plan.input),/=x|token|hidden/);
  const report = deliveryCsv(reconcileCatalog(sheet).rows);
  assert.doesNotMatch(report,/https?:|hidden|user:pass/);
  assert.equal(readCsvRows(report)[1][1],"'=x");
});

test('separates untouched URLs from temporary retries at 4,000 rows and estimates per-run limits',() => {
  const urls = Array.from({length:4000},(_,i)=>a+'?item='+i);
  const catalog = parseCatalog(['SKU,Image Src',...urls.map((url,i)=>i+','+url)].join('\n'));
  const failed = {rows:urls.slice(0,500).map(sourceUrl=>({sourceUrl,status:'failed',httpStatus:429})),files:new Map()};
  const options = {limit:500,cap:1.61};
  const fresh = planBatch(catalog,[failed],options);
  assert.equal(fresh.input.urlsText,urls.slice(500,1000).join('\n'));
  assert.equal(fresh.remaining,3000);
  assert.equal(fresh.estimate,1.61445);
  assert.equal(fresh.guard,1.66505);
  assert.equal(fresh.input.maxTotalChargeUsd,1.61);
  assert.equal(fresh.input.storeInKvs,false);
  assert.equal(fresh.input.maxWidth,1200);
  assert.equal(fresh.input.filenameStrategy,'hash');
  assert.equal(planBatch(catalog,[failed],{...options,retry:true}).input.urlsText,urls.slice(0,500).join('\n'));
  assert.equal(Object.hasOwn(planBatch(one,[],{minimum:775}).input,'maxWidth'),false);
  for (const bad of [{limit:501},{cap:0},{cap:1.001},{tier:'toString'},{minimum:-1}]) assert.throws(()=>planBatch(one,[],bad));
});

test('excludes permanent 404s and allows budget recovery only on explicit retry',() => {
  const catalog = parseCatalog('SKU,Image Src\n01,' + a + '\n02,' + b);
  const pair = {files:new Map(),rows:[{sourceUrl:a,status:'failed',httpStatus:404},{sourceUrl:b,status:'budget_skipped'}]};
  assert.equal(planBatch(catalog,[pair]).input,null);
  assert.equal(planBatch(catalog,[pair],{retry:true}).input.urlsText,b);
});

test('requires actual bytes, matching sizes and correct output digests for each row',async () => {
  const {rows,files} = await legacySample();
  const file = files.get(rows[0].zipEntryPath);
  const record = {...rows[0],sourceUrl:a};
  /** @param {object} patch Fields to override. @returns {string} Audit label. @throws {Error} For invalid fixtures. */
  function status(patch) {
    return reconcileCatalog(one,[{rows:[{...record,...patch}],files}]).rows[0].status;
  }
  assert.equal(status({}),'legacy');
  assert.equal(status({imageWidth:null}),'incomplete_export');
  assert.equal(status({outputSha256:file.sha256}),'verified');
  assert.equal(status({outputSha256:'0'.repeat(64)}),'hash_mismatch');
  assert.equal(status({finalBytes:file.bytes+1}),'metadata_mismatch');
  assert.equal(status({zipEntryPath:'absent.webp'}),'missing_file');
  assert.equal(reconcileCatalog(one,[{rows:[record],files}],775).rows[0].status,'too_small');
  assert.throws(()=>reconcileCatalog(one,[{rows,files}]),/no matching URLs/);
  assert.throws(()=>reconcileCatalog(one,[{rows:[record,record],files}]),/Duplicate source/);
  assert.throws(()=>reconcileCatalog(one,[{rows:[record,{...record,sourceUrl:b}],files}]),/claim the same/);
});

test('conflicting outputs block delivery and deduplicated references cannot cross run boundaries',async () => {
  const {rows,files} = await legacySample();
  const pairs = rows.map(record => ({rows:[{...record,sourceUrl:a}],files}));
  const audit = reconcileCatalog(one,pairs);
  assert.equal(audit.rows[0].status,'conflict');
  assert.throws(()=>buildDeliveryZip(audit.rows,deliveryCsv(audit.rows)),/Resolve/);
  const catalog = parseCatalog('SKU,Image Src\n01,' + a + '\n02,' + b);
  const orphan = {rows:[{sourceUrl:b,status:'deduplicated',duplicateOfUrl:a}],files:new Map()};
  assert.equal(reconcileCatalog(catalog,[pairs[0],orphan]).rows[1].status,'unresolved_duplicate');
});

test('reuses actual WebP under distinct safe filenames and keeps all source ordinals',async () => {
  const {rows,files} = await legacySample();
  const catalog = parseCatalog('SKU,Image Src\n../A,' + a + '\nA,' + a + '\nA,' + b);
  const pair = {files,rows:[{...rows[0],sourceUrl:a},{sourceUrl:b,status:'deduplicated',duplicateOfUrl:a}]};
  const audit = reconcileCatalog(catalog,[pair]);
  assert.deepEqual([audit.uniqueFiles,audit.ready,audit.legacy,audit.exceptions],[1,3,3,0]);
  assert.deepEqual(audit.rows.map(row=>row.shared),[false,true,true]);
  const csv = deliveryCsv(audit.rows);
  assert.equal(readCsvRows(csv).length,4);
  assert.equal(new Set(audit.rows.map(row=>row.deliveryPath)).size,3);
  assert.ok(audit.rows.every(row=>/^images\/A--\d+\.webp$/.test(row.deliveryPath)));
  assert.ok(buildDeliveryZip(audit.rows,csv).size>0);
});

test('older Shopify map includes one blank exception per otherwise empty row and retains supplier positions',() => {
  const sheet = 'SKU,Image Src,Variant Image\nA,,\nB,' + a + ',\nC,,' + b;
  const map = buildShopifyArchiveMap(sheet,[]);
  assert.equal(map.unmatched,3);
  assert.equal(readCsvRows(map.csv)[1][5],'missing_url');
  const supplier = buildShopifyArchiveMap('SKU,asset,Image position\n001,,04',[],null,'asset');
  assert.equal(readCsvRows(supplier.csv)[1].at(-1),'04');
});

test('the bundled demo has independent output hashes and works without network access',async () => {
  try {
    const directory = new URL('../delivery/',import.meta.url);
    const rows = JSON.parse(await readFile(new URL('demo.json',directory),'utf8'));
    const files = await verifyWebpZip(new Blob([await readFile(new URL('demo.zip',directory))]));
    const source = parseCatalog(['SKU,Image Src','A,'+rows[0].sourceUrl,'B,'+rows[1].sourceUrl,'C,'+rows[0].sourceUrl].join('\n'));
    const audit = reconcileCatalog(source,[{rows,files}]);
    assert.deepEqual([audit.ready,audit.legacy,audit.uniqueFiles],[3,0,2]);
    const html = await readFile(new URL('../docs/catalog-delivery.html',import.meta.url),'utf8');
    assert.match(html,/default-src 'none'/);
    assert.doesNotMatch(html,/<script\s+src=|\/\*APP\*\//);
    for (const row of rows) assert.ok(html.includes(row.outputSha256));
  } catch (cause) { throw new Error('Rebuild and verify the standalone demonstration.',{cause}); }
});
