import { parseCatalog, planBatch, reconcileCatalog, deliveryCsv } from '../docs/catalog-delivery.mjs';
import { verifyWebpZip } from '../docs/verify-zip.mjs';
import { buildDeliveryZip } from '../docs/pack-delivery.mjs';
import demoArchive from './demo.zip';
import demoRows from './demo.json';

const pageSize = 8;
const demoCsv = [
  'SKU,Image position,Image Src',
  '00105,1,' + demoRows[0].sourceUrl,
  '00105,2,' + demoRows[1].sourceUrl,
  '00106,1,' + demoRows[0].sourceUrl,
].join('\r\n');
const reasons = {
  missing_id:'Add an ID', missing_url:'Add a URL', invalid_url:'Fix the URL', private_url:'Check link privacy',
  row_length:'Fix column count',position_conflict:'Check image position', verified:'Verified',legacy:'Older export',
  failed:'Download failed',skipped:'Check run settings',pending:'Pending',budget_skipped:'Cap reached',
  rejected_size:'Check file size', rejected_mime:'Check file type', rejected_ssrf:'Use a public URL',
  unresolved_duplicate:'Original missing', missing_file:'Missing from ZIP', damaged_file:'Unreadable image',
  conflict:'Conflicting runs', too_small:'Below minimum',metadata_mismatch:'Check size or type',
  hash_mismatch:'SHA-256 mismatch', incomplete_export:'Export All fields',
};
const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(node => [node.id,node]));
const state = {catalog:null, pairs:[], audit:null, page:0, demo:false, dirty:false, thumbnails:new Set(), generation:0};

/**
 * Show a non-blocking notice or a persistent error. Do not inject source markup.
 * @param {string} text Message for the operator.
 * @param {boolean} error Whether focus should move to the alert.
 * @returns {void}
 * @throws {never} Text is assigned through DOM textContent.
 */
function notify(text='',error=false) {
  ui.error.hidden = !text || !error;
  ui.message.hidden = !text || error;
  const node = error ? ui.error : ui.message;
  node.textContent = text;
  if (error) node.scrollIntoView({block:'nearest'});
}

/**
 * Serialize user actions, including slow reads and decompression.
 * @param {() => void|Promise<void>} action State change initiated by the user.
 * @returns {Promise<void>} Settles after error reporting and unlocking.
 * @throws {never} Failures are presented to the operator.
 */
async function perform(action) {
  if (ui.workspace.disabled) return;
  ui.workspace.disabled = ui.demo.disabled = ui.reset.disabled = true;
  notify();
  try {
    await action();
  } catch (error) {
    notify(error.message || 'Cannot process this input. Check the selected files.',true);
  } finally {
    ui.workspace.disabled = ui.demo.disabled = ui.reset.disabled = false;
  }
}

/**
 * Create a browser-managed download without sending a request.
 * @param {string} name Local filename.
 * @param {Blob|string} payload Final archive or Unicode text.
 * @returns {void}
 * @throws {Error} When download preparation fails.
 */
function save(name,payload) {
  try {
    const link = document.createElement('a');
    const mime = name.endsWith('.json') ? 'application/json' : 'text/csv;charset=utf-8';
    link.href = URL.createObjectURL(payload instanceof Blob ? payload : new Blob([payload],{type:mime}));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),60000);
  } catch (cause) {
    throw new Error('Could not prepare ' + name + ' for download.',{cause});
  }
}

/**
 * Read a bounded local text export as strict UTF-8.
 * @param {File|undefined} file Selected raw file.
 * @returns {Promise<string>} File contents without BOM.
 * @throws {Error} If absent, oversized, unreadable or incorrectly encoded.
 */
async function readText(file) {
  if (!file || !file.size || file.size > 32 * 1024 ** 2) throw new Error('Choose a non-empty CSV or JSON file up to 32 MiB.');
  try {
    return new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
  } catch (cause) {
    throw new Error('Cannot read the file. Save it as UTF-8 and try again.',{cause});
  }
}

/**
 * Decode a verified slice for visual inspection without loading any external URL.
 * @param {object} row Matched catalog record.
 * @param {HTMLTableCellElement} cell Thumbnail container on the current page.
 * @param {number} generation Last table refresh.
 * @returns {Promise<void>} Installs the image or a failure notice.
 * @throws {never} A stale or unsupported preview cannot replace current results.
 */
async function thumbnail(row,cell,generation) {
  try {
    const file = row.file;
    const data = file.method === 0 ? file.compressed :
      await new Response(file.compressed.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    if (generation !== state.generation) return;
    const src = URL.createObjectURL(new Blob([data],{type:'image/webp'}));
    state.thumbnails.add(src);
    const img = new Image();
    img.alt = 'Inspect ' + row.id;
    img.src = src;
    await img.decode();
    if (generation !== state.generation) return;
    const button = document.createElement('button');
    button.className = 'thumb';
    button.append(img);
    button.onclick = () => {
      ui.caption.textContent = row.id + ' · ' + file.width + ' × ' + file.height;
      ui.preview.src = src;
      ui.viewer.showModal();
    };
    cell.replaceChildren(button);
  } catch {
    cell.textContent = 'No preview';
  }
}

/**
 * Determine whether a row belongs in the search results.
 * @param {object} row Audit record.
 * @returns {boolean} Whether it passes the current controls.
 * @throws {never} Filters use exact statuses or plain text.
 */
function selected(row) {
  if (!row.id.toLowerCase().includes(ui.search.value.toLowerCase().trim())) return false;
  switch (ui.filter.value) {
    case 'issues': return !row.deliveryPath && row.status !== 'pending';
    case 'ready': return Boolean(row.deliveryPath);
    case 'reused': return Boolean(row.shared);
    case 'all': return true;
    default: return row.status === ui.filter.value;
  }
}

/**
 * Draw one page in original row order and release old preview URLs.
 * @returns {void}
 * @throws {never} Entries are rendered as text only.
 */
function drawTable() {
  state.generation++;
  for (const url of state.thumbnails) URL.revokeObjectURL(url);
  state.thumbnails.clear();
  ui.items.replaceChildren();
  const rows = state.audit?.rows.filter(selected) ?? [];
  const start = state.page * pageSize;
  for (const row of rows.slice(start,start + pageSize)) {
    const tr = ui.items.insertRow();
    tr.insertCell().textContent = row.number;
    const preview = tr.insertCell();
    preview.textContent = '—';
    if (row.file) void thumbnail(row,preview,state.generation);
    const label = tr.insertCell();
    const id = document.createElement('b');
    id.textContent = row.id || 'Missing ID';
    const file = document.createElement('small');
    file.textContent = row.deliveryPath || (row.position ? 'Position ' + row.position : '');
    label.append(id,file);
    tr.insertCell().textContent = row.file ? row.file.width + ' × ' + row.file.height : '—';
    const result = tr.insertCell();
    const status = document.createElement('span');
    status.className = 'pill ' + (row.status === 'verified' ? 'pass' : row.status === 'pending' ? '' : 'warn');
    status.textContent = reasons[row.status] + (row.httpStatus ? ' · ' + row.httpStatus : '');
    result.append(status);
    const detail = document.createElement('small');
    detail.textContent = [row.batch ? 'Run ' + row.batch : '', row.shared ? 'Reused':'',row.retryable ? 'Retry available':''].filter(Boolean).join(' · ');
    result.append(detail);
  }
  ui.range.textContent = rows.length ? (start + 1) + '–' + Math.min(start + pageSize,rows.length) + ' of ' + rows.length + ' rows'
    : state.catalog ? 'No matching rows' : 'Load a catalog or try the demo.';
  ui.prev.disabled = start === 0;
  ui.next.disabled = start + pageSize >= rows.length;
}

/**
 * Rebuild the local Actor input and conservative budget notice.
 * @returns {void}
 * @throws {never} An invalid input clears the previous payload.
 */
function quote() {
  ui.copy.disabled = ui.saveInput.disabled = true;
  ui.budget.hidden = true;
  ui.input.value = '';
  if (!state.catalog || state.dirty) {
    ui.estimate.textContent = 'Check your catalog to prepare a batch.';
    return;
  }
  try {
    const plan = planBatch(state.catalog,state.pairs,{
      limit:Number(ui.limit.value), cap:ui.cap.valueAsNumber, retry:ui.retry.checked,
      tier:ui.tier.value, minimum:ui.minimum.valueAsNumber,
    });
    if (!plan.input) {
      ui.estimate.textContent = ui.retry.checked ? 'No temporary failures to retry.' :
        'No new URLs to run. Review exceptions or add another catalog.';
      return;
    }
    ui.input.value = JSON.stringify(plan.input,null,2);
    ui.copy.disabled = ui.saveInput.disabled = false;
    ui.estimate.textContent = plan.count + ' URLs · ' + plan.remaining + ' left after this batch · about $' +
      plan.estimate.toFixed(5) + ' at 0.12 MiB per WebP, 1 GB RAM. ' +
      (ui.minimum.valueAsNumber ? 'Full size preserved. Larger images can cost more.' : 'Maximum width 1,200 px.');
    ui.budget.hidden = plan.guard <= ui.cap.valueAsNumber;
    ui.budget.textContent = 'This cap may stop early. At the sample size the Actor checks about $' +
      (Math.ceil(plan.guard * 100) / 100).toFixed(2) + ' against its internal rates. Reduce batch size or review the cap.';
  } catch (error) {
    ui.estimate.textContent = error.message;
  }
}

/**
 * Compute the active controls for the current audit.
 * @returns {void}
 * @throws {never} Unchecked edits cannot release an earlier ZIP.
 */
function permissions() {
  const ready = Boolean(state.audit && !state.dirty && ui.minimum.validity.valid);
  ui.add.disabled = !ready;
  ui.download.disabled = !ready || state.audit.ready !== state.audit.rows.length || (state.audit.legacy > 0 && !ui.ack.checked);
  ui.report.disabled = !ready;
  ui.exceptions.disabled = !ready || !state.audit.exceptions;
  ui.runs.querySelectorAll('button').forEach(button => { button.disabled = !ready; });
}

/**
 * Apply validated data and replace the visible audit atomically.
 * @param {object|null} catalog Proposed catalog.
 * @param {object[]} pairs Verified runs to retain.
 * @param {boolean} demo Whether these are bundled fixtures.
 * @returns {void}
 * @throws {Error} If the new data are inconsistent with the settings.
 */
function commit(catalog,pairs,demo=false) {
  const audit = catalog ? reconcileCatalog(catalog,pairs,ui.minimum.valueAsNumber) : null;
  Object.assign(state,{catalog,pairs,audit,demo,page:0,dirty:false});
  ui.ack.checked = false;
  ui.legacyRow.hidden = !audit?.legacy;
  ui.search.value = '';
  ui.filter.value = 'all';
  ui.title.textContent = demo ? 'Sample delivery' : 'Delivery review';
  ui.workspace.classList.toggle('demo',demo);
  ui.source.textContent = catalog ? (demo ? 'Demo · ' : '') + catalog.idColumn + ' → ' + catalog.imageColumn + ' · ' +
    catalog.rows.length + ' rows. ' + (demo ? 'The demo uses two built-in WebP files with pinned checksums.' : 'Only URLs go into the Actor input.') : 'No catalog loaded.';
  ui.total.textContent = audit?.rows.length ?? 0;
  ui.ready.textContent = audit?.ready ?? 0;
  ui.pending.textContent = audit?.pending ?? 0;
  ui.issues.textContent = audit?.exceptions ?? 0;
  ui.progress.style.width = (audit ? 100 * audit.ready / audit.rows.length : 0) + '%';
  ui.badge.textContent = !audit ? 'No catalog' : audit.exceptions ? 'Review required' :
    audit.pending ? 'In progress' : audit.legacy ? 'Confirm older export' : 'Ready to pack';
  ui.verdict.className = 'note' + (audit?.exceptions || audit?.legacy ? ' warn' : '');
  ui.verdict.textContent = !audit ? 'Check a catalog to get started.' :
    audit.exceptions ? 'Resolve ' + audit.exceptions + ' exception(s) before packing. Fix the source CSV or replace the mismatched run. Pending rows require a run.' :
    audit.pending ? 'Prepare the next run and import its outputs. The ZIP unlocks after every row is matched.' :
    audit.ready + ' client filenames from ' + audit.uniqueFiles + ' unique WebP files. ' +
      (audit.legacy ? audit.legacy + ' rows have no Actor output hash. Confirm the originals before delivery.' : 'Every output checksum matches. Click an image to inspect it.');
  ui.runs.replaceChildren();
  for (const [index,pair] of pairs.entries()) {
    const entry = document.createElement('div');
    entry.className = 'run';
    const label = document.createElement('span');
    label.textContent = (index + 1) + ' · ' + pair.name + ' · ' + pair.files.size + ' files';
    const remove = document.createElement('button');
    remove.className = 'quiet';
    remove.textContent = 'Remove';
    remove.onclick = () => perform(() => commit(state.catalog, state.pairs.filter(other => other !== pair),state.demo));
    entry.append(label,remove);
    ui.runs.append(entry);
  }
  drawTable();
  quote();
  permissions();
}

/**
 * Invalidate all downloads until the proposed edits have been accepted.
 * @returns {void}
 * @throws {never} Leaves verified inputs available for correction.
 */
function invalidate() {
  state.dirty = true;
  ui.badge.textContent = 'Check edits';
  ui.source.textContent = 'Edits pending. Check the catalog again to update the previous review.';
  quote();
  permissions();
}

/**
 * Accept a corrected sheet and keep only earlier runs that still have matching URLs.
 * @returns {void}
 * @throws {Error} For missing, malformed or ambiguous CSV data.
 */
function applySheet() {
  invalidate();
  const catalog = parseCatalog(ui.csv.value,{
    idColumn:ui.idCol.value.trim(), imageColumn:ui.urlCol.value.trim(),
    delimiter:ui.delimiter.value === 'tab' ? '\t' : ui.delimiter.value,
  });
  const active = new Set(catalog.rows.map(row => row.url));
  const matches = state.demo ? [] : state.pairs.filter(pair => pair.rows.some(row => active.has(row.sourceUrl)));
  const retained = matches.length && confirm('Reuse the earlier run(s) for matching URLs? Reuse only for corrections to the same project. Cancel to start fresh.') ? matches : [];
  commit(catalog,retained);
  ui.dataset.value = ui.zip.value = '';
  ui.pasteBox.open = false;
  if (retained.length) notify('Reused ' + retained.length + ' previous run(s) with matching URLs. Clear the project to start a separate client.');
}

/**
 * Verify a completed run before retaining it in the current workspace.
 * @returns {Promise<void>} Updates the review in place.
 * @throws {Error} For unreadable exports, missing archives or invalid pairings.
 */
async function addPair() {
  try {
    const raw = await readText(ui.dataset.files[0]);
    let rows;
    try { rows = JSON.parse(raw); } catch (cause) {
      throw new Error('Choose Dataset JSON exported with All fields.',{cause});
    }
    if (!Array.isArray(rows) || !rows.length) throw new Error('Expected a nonempty Dataset JSON array, not the summary.');
    const zip = ui.zip.files[0];
    if (!zip && rows.some(row => row?.status === 'downloaded')) throw new Error('Choose ARCHIVE.zip from this run.');
    const files = zip ? await verifyWebpZip(zip,(done,total) => notify('Verifying ' + done + ' of ' + total + ' files…')) : new Map();
    const pair = {name:ui.dataset.files[0].name,rows,files};
    commit(state.catalog,[...state.pairs,pair],state.demo);
    ui.dataset.value = ui.zip.value = '';
    notify('Added run ' + state.pairs.length + '. Inspect any exceptions before packing.');
  } catch (cause) {
    throw new Error('Run not added. ' + cause.message,{cause});
  }
}

/**
 * Remove all previous sheet values and unconfirmed settings.
 * @returns {void}
 * @throws {never} Only local control state is changed.
 */
function clear() {
  ui.sheet.value = ui.dataset.value = ui.zip.value = ui.csv.value = ui.idCol.value = ui.urlCol.value = '';
  ui.delimiter.value = ',';
  ui.minimum.value = '0';
  ui.cap.value = '0.01';
  ui.limit.value = '1';
  ui.retry.checked = ui.manual.open = ui.pasteBox.open = false;
  commit(null,[]);
}

/**
 * Demonstrate real local verification and optional exceptions without network access.
 * @param {boolean} problems Include missing, credentialed and failed rows.
 * @returns {Promise<void>} Loads the complete demo.
 * @throws {Error} If a bundled asset is missing or corrupted.
 */
async function loadDemo(problems=false) {
  try {
    clear();
    const bytes = Uint8Array.from(atob(demoArchive),letter => letter.charCodeAt(0));
    const files = await verifyWebpZip(new Blob([bytes]));
    const rows = [...demoRows];
    ui.csv.value = demoCsv;
    if (problems) {
      const url = 'https://example.org/unavailable.jpg';
      ui.csv.value += '\r\n00107,1,\r\n00108,1,' + url + '\r\n00109,1,https://example.org/photo?signature=demo';
      rows.push({sourceUrl:url,status:'failed',httpStatus:404});
    }
    commit(parseCatalog(ui.csv.value),[{name:'Demo',rows,files}],true);
  } catch (cause) {
    throw new Error('Unable to load demo. ' + cause.message,{cause});
  }
}

/**
 * Copy JSON using the browser clipboard, with a selectable fallback.
 * @returns {Promise<void>} Shows the manual text area when clipboard permissions are unavailable.
 * @throws {never} Copy failures leave the full original text for manual copying.
 */
async function copyInput() {
  try {
    await navigator.clipboard.writeText(ui.input.value);
    notify('JSON copied. Start the run separately in Apify and import its Dataset and ZIP.');
  } catch {
    ui.manual.open = true;
    ui.input.select();
    notify('Select the JSON in step 2 and copy it manually. Clipboard access is unavailable.');
  }
}

/**
 * Confirm replacing active customer work that cannot be recovered after clearing.
 * @returns {boolean} Whether to discard local state.
 * @throws {never} Declining keeps the current review.
 */
function mayReplaceProject() {
  return (!state.dirty && (!state.catalog || state.demo)) ||
    confirm('Clear this catalog and all imported runs from memory? Your original files stay on your device.');
}

ui.demo.onclick = () => mayReplaceProject() && perform(() => loadDemo());
ui.example.onclick = () => mayReplaceProject() && perform(() => loadDemo(true));
ui.reset.onclick = () => mayReplaceProject() && perform(clear);
ui.template.onclick = () => perform(() => save('catalog-template.csv',demoCsv));
ui.apply.onclick = () => perform(applySheet);
ui.sheet.onchange = () => perform(async () => {
  const file = ui.sheet.files[0];
  if (!file) return;
  ui.pasteBox.open = true;
  invalidate();
  try {
    ui.csv.value = await readText(file);
    ui.delimiter.value = file.name.toLowerCase().endsWith('.tsv') ? 'tab' : ',';
    applySheet();
  } catch (cause) {
    throw new Error('Sheet not loaded. ' + cause.message,{cause});
  } finally { ui.sheet.value = ''; }
});
for (const field of [ui.csv,ui.idCol,ui.urlCol,ui.delimiter]) field.oninput = invalidate;
for (const field of [ui.limit,ui.cap,ui.tier,ui.retry]) field.oninput = quote;
ui.minimum.oninput = () => {
  if (state.dirty) return;
  if (!ui.minimum.validity.valid) {
    ui.badge.textContent = 'Check minimum';
    permissions();
    quote();
    return;
  }
  try { commit(state.catalog,state.pairs,state.demo); } catch (error) { invalidate(); notify(error.message,true); }
};
ui.add.onclick = () => perform(addPair);
ui.copy.onclick = () => perform(copyInput);
ui.saveInput.onclick = () => perform(() => save('bulk-media-input.json',ui.input.value));
ui.close.onclick = () => ui.viewer.close();
ui.ack.onchange = permissions;
ui.prev.onclick = () => { state.page--; drawTable(); };
ui.next.onclick = () => { state.page++; drawTable(); };
ui.search.oninput = ui.filter.onchange = () => { state.page = 0; drawTable(); };
ui.download.onclick = () => perform(() => {
  const rows = state.audit.rows;
  save('catalog-delivery.zip',buildDeliveryZip(rows,deliveryCsv(rows)));
});
ui.report.onclick = () => perform(() => save('catalog-review.csv',deliveryCsv(state.audit.rows)));
ui.exceptions.onclick = () => perform(() => save('catalog-exceptions.csv',
  deliveryCsv(state.audit.rows.filter(row => !row.deliveryPath && row.status !== 'pending'))));
void perform(() => loadDemo());
