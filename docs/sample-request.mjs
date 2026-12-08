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
  ],
};

/**
 * Add clipboard actions to the existing GitHub issue links.
 * @param {HTMLElement} section Section containing the issue links and fallback textarea.
 * @param {Clipboard|undefined} clipboard Clipboard available in the browser.
 * @returns {void}
 */
export function setupSampleRequestChoices(section, clipboard = navigator.clipboard) {
  const status = section.querySelector('#sample-request-status');
  const fallback = section.querySelector('#sample-request-fallback');
  const output = section.querySelector('#sample-request-text');

  for (const button of section.querySelectorAll('[data-sample-request]')) {
    const fields = requests[button.dataset.sampleRequest];
    if (!Array.isArray(fields)) continue;
    button.hidden = false;
    button.addEventListener('click', async () => {
      const template = fields.join('\n');
      try {
        await clipboard.writeText(template);
        fallback.hidden = true;
        status.textContent = 'Template copied. Fill in the fields and paste it into a GitHub comment.';
      } catch {
        output.value = template;
        fallback.hidden = false;
        output.focus();
        output.select();
        status.textContent = 'Template selected. Use your device’s Copy command.';
      }
    });
  }
}
