// Content script: runs on URLs that look like Markdown files and replaces the browser's
// plain-text view with the rendered document.
(function () {
  'use strict';

  // Only take over when the browser is showing the file as text. A URL ending in .md that
  // serves a real HTML page (for example a GitHub blob page) is left alone.
  const TEXT_TYPES = ['text/plain', 'text/markdown', 'text/x-markdown'];
  if (!TEXT_TYPES.includes(document.contentType) || !document.body) return;

  let name = location.pathname.split('/').pop() || '';
  try {
    name = decodeURIComponent(name);
  } catch (err) {
    // Keep the undecoded name.
  }

  // Rendering is synchronous; leave very large files as plain text rather than freeze the tab.
  const MAX_CHARS = 5000000;
  const source = document.body.textContent;
  if (source.length > MAX_CHARS) return;
  globalThis.MDV.mount(source, { title: name }).catch((err) => {
    console.error('Markdown Viewer: failed to render', err);
  });
})();
