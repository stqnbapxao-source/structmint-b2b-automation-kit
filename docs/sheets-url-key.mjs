/**
 * Create a Sheets key using the kit's tracking-only URL policy.
 * @param {string} value Absolute HTTP or HTTPS URL.
 * @returns {string} Key for both the incoming record and the existing row.
 * @throws {Error} If the URL is invalid or contains username/password authentication.
 */
export function stableSheetsUrlKey(value) {
  let url;
  try {
    const text = value.trim();
    if (!/^https?:\/\//i.test(text)) throw new Error('Missing HTTP scheme');
    url = new URL(text);
  } catch {
    throw new Error('Enter a full HTTP or HTTPS URL.');
  }
  if (url.username || url.password) throw new Error('Remove the username and password from the URL.');
  const pairs = url.search.slice(1).split('&').filter(pair => {
    const [name = ''] = new URLSearchParams(pair).keys();
    return !/^utm_/i.test(name) && !/^(gclid|fbclid)$/i.test(name);
  });
  url.search = pairs.join('&');
  return url.href;
}

/**
 * Show both keys and their equality without submitting URLs to a service.
 * @param {Document} document Page containing the Sheets comparison form.
 * @returns {void}
 */
export function mountSheetsUrlKeyComparison(document) {
  const form = document.querySelector('#sheets-url-key-form');
  const result = document.querySelector('#sheets-url-key-result');
  const status = document.querySelector('#sheets-url-key-status');
  if (!form || !result || !status) return;
  const { existingUrl, incomingUrl } = form.elements;
  const existingKey = result.querySelector('#sheets-existing-key');
  const incomingKey = result.querySelector('#sheets-incoming-key');
  if (!existingUrl || !incomingUrl || !existingKey || !incomingKey) return;

  form.addEventListener('input', () => {
    result.hidden = true;
    status.textContent = '';
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    result.hidden = true;
    let field = existingUrl;
    try {
      const oldKey = stableSheetsUrlKey(existingUrl.value);
      field = incomingUrl;
      const newKey = stableSheetsUrlKey(incomingUrl.value);
      existingKey.value = oldKey;
      incomingKey.value = newKey;
      result.hidden = false;
      status.textContent = oldKey === newKey
        ? 'Same key. On a test tab with one existing row using this key, an upsert can update that row.'
        : 'Different keys. An upsert treats these as separate rows.';
    } catch (error) {
      const label = field === existingUrl ? 'URL in Sheets' : 'URL in the new batch';
      status.textContent = `${label} — ${error.message}`;
      field.focus();
    }
  });
  form.hidden = false;
}
