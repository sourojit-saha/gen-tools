(function () {
  'use strict';

  const api = globalThis.browser || globalThis.chrome;

  document.getElementById('open-viewer').addEventListener('click', () => {
    api.tabs.create({ url: api.runtime.getURL('src/viewer.html') });
    window.close();
  });
})();
