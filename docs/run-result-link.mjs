const CONSOLE_ORIGIN = 'https://console.apify.com';
const RUN_ID = /^[A-Za-z0-9_-]{1,64}$/;
const SHARED_RUN_PATH = /^\/view\/runs\/([A-Za-z0-9_-]{1,64})\/?$/;
const CONSOLE_RUN_PATH = /^\/actors\/(?:[A-Za-z0-9_-]{1,64}\/)?runs\/([A-Za-z0-9_-]{1,64})\/?$/;

/**
 * Build the canonical Console link for an existing run. Discard any query or fragment.
 * @param {string} input A run ID, shared run link, or URL copied from Apify Console.
 * @returns {string} Console URL, or an empty string for an unsupported value.
 */
export function savedRunUrl(input) {
  const value = input.trim();
  if (RUN_ID.test(value)) return `${CONSOLE_ORIGIN}/view/runs/${value}`;

  try {
    const url = new URL(value);
    if (url.origin !== CONSOLE_ORIGIN || url.username || url.password) return '';
    const sharedRunId = SHARED_RUN_PATH.exec(url.pathname)?.[1];
    if (sharedRunId) return `${CONSOLE_ORIGIN}/view/runs/${sharedRunId}`;
    const consoleRunId = CONSOLE_RUN_PATH.exec(url.pathname)?.[1];
    return consoleRunId ? `${CONSOLE_ORIGIN}/actors/runs/${consoleRunId}` : '';
  } catch {
    return '';
  }
}

/**
 * Show an explicit Console link as the visitor enters a run ID or URL.
 * @param {HTMLElement} panel The run lookup block.
 * @returns {void}
 */
export function mountSavedRunLink(panel) {
  const input = panel.querySelector('#saved-run-input');
  const link = panel.querySelector('#open-saved-run');
  const status = panel.querySelector('#saved-run-status');

  /** Refresh the link and clear a previous result when the input changes. @returns {void} */
  function updateLink() {
    const url = savedRunUrl(input.value);
    if (url) link.href = url;
    else link.removeAttribute('href');
    link.hidden = !url;
    status.textContent = !url && input.value.trim()
      ? 'Paste a run ID or a link to a specific run in Apify Console.'
      : '';
  }

  input.addEventListener('input', updateLink);
  updateLink();
  panel.hidden = false;
}
