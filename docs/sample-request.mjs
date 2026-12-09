const requests = {
  bulk: [
    'Public sample: [5–10 image links or a small public catalog CSV]',
    'Full batch: [images per batch and how often you run it]',
    'Expected result: [original files or WebP, desired size, ZIP or bucket]',
  ],
  dedupe: [
    'Sample: [small public or synthetic CSV or JSON with column names]',
    'Full batch: [rows per batch and how often you run it]',
    'Expected result: [columns to match, which row to keep, and CSV or Excel]',
  ],
  audio: [
    'Public sample: [audio or RSS URL and the episode to use]',
    'Full batch: [minutes per file, episodes per batch, and frequency]',
    'Expected result: [language and SRT, WebVTT, Markdown, or RAG]',
  ],
  pdf: [
    'Public sample: [PDF URL or earlier and later editions]',
    'Full batch: [pages per PDF and PDFs per month]',
    'Expected result: [page or table name, row key, and which fields to extract or compare]',
    'Budget (optional): [an acceptable range per run or per month. Leave blank if private]',
  ],
  ocr: [
    'Public or synthetic OCR sample: [URL of one scanned PDF or image, with private details removed]',
    'Full batch: [files per batch, pages per file, and how often you run it]',
    'Expected result: [page and text, Markdown, or word boxes you need, plus document language]',
  ],
  sheets: [
    'Synthetic sample: [two rows and the key column, for example a text SKU such as 00105]',
    'Full batch: [approximate rows, append or upsert, and whether you retried a run]',
    'Expected result: [which rows should insert or update, and what happened instead]',
  ],
};

/**
 * Copy a request template and link to support for the selected Actor.
 * @param {HTMLElement} section Section containing the discussion links and fallback textarea.
 * @param {Clipboard|undefined} clipboard Clipboard available in the browser.
 * @returns {void}
 */
export function setupSampleRequestChoices(section, clipboard = navigator.clipboard) {
  const status = section.querySelector('#sample-request-status');
  const fallback = section.querySelector('#sample-request-fallback');
  const output = section.querySelector('#sample-request-text');
  const destinations = section.querySelector('#sample-request-destinations');
  const continuation = section.querySelector('#sample-request-continue');
  const discussionLink = section.querySelector('#sample-request-discussion');
  const buttons = section.querySelectorAll('[data-sample-request]');
  let copying = false;

  for (const button of buttons) {
    const fields = requests[button.dataset.sampleRequest];
    const row = button.closest('li');
    const discussion = row?.querySelector('a[href]');
    const actorIssues = row?.querySelector('a[data-apify-request]');
    if (!Array.isArray(fields) || !discussion || !actorIssues) continue;
    button.hidden = false;
    button.addEventListener('click', async () => {
      if (copying) return;
      copying = true;
      destinations.hidden = true;
      fallback.hidden = true;
      status.textContent = 'Copying request template…';
      const template = fields.join('\n');
      try {
        await clipboard.writeText(template);
        status.textContent = 'Template copied. Paste it into one new Apify issue or one comment in the linked discussion.';
      } catch {
        output.value = template;
        fallback.hidden = false;
        status.textContent = 'Template selected. Copy it, then paste it into one new Apify issue or one comment in the linked discussion.';
      } finally {
        copying = false;
      }
      continuation.href = actorIssues.href;
      const product = discussion.textContent.trim();
      const channel = button.dataset.requestChannel;
      continuation.setAttribute('aria-label', `Open Apify Issues for ${product}`);
      discussionLink.href = discussion.href;
      discussionLink.textContent = `Open ${channel} discussion`;
      discussionLink.setAttribute('aria-label', `Open ${channel} discussion for ${product}`);
      destinations.hidden = false;
      if (!fallback.hidden) {
        output.focus();
        output.select();
      }
    });
  }
}
