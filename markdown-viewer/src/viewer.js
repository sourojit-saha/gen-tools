// Standalone viewer page: open or drop a local Markdown file. This is the fallback for
// browsers that do not let extensions run on file:// pages (Safari) or that download
// .md files instead of displaying them.
(function () {
  'use strict';

  async function show(file) {
    if (!file) return;
    try {
      await globalThis.MDV.mount(await file.text(), { title: file.name });
    } catch (err) {
      console.error('Markdown Viewer: failed to render', err);
    }
  }

  document.getElementById('mdv-file').addEventListener('change', (event) => {
    show(event.target.files[0]);
  });

  // Listen on the document so a new file can be dropped onto an already rendered one.
  document.addEventListener('dragover', (event) => event.preventDefault());
  document.addEventListener('drop', (event) => {
    event.preventDefault();
    show(event.dataTransfer.files[0]);
  });
})();
