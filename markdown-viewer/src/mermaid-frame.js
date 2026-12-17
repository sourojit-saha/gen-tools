// Runs inside the hidden iframe created by app.js. Receives Mermaid source from the parent
// page, renders it here and posts the SVG back.
import mermaid from '../vendor/mermaid/mermaid.esm.min.mjs';

let counter = 0;
let queue = Promise.resolve();

async function render(message) {
  // The id ends up inside the parent document, so it must be unique there.
  const id = 'mdv-mermaid-' + ++counter;
  try {
    mermaid.initialize(message.config);
    const { svg } = await mermaid.render(id, message.source);
    return { type: 'mdv-mermaid-result', id: message.id, svg };
  } catch (err) {
    // Mermaid can leave its scratch element behind when a diagram fails to parse.
    for (const stale of document.querySelectorAll('#' + id + ', #d' + id)) stale.remove();
    const error = String(err && err.message ? err.message : err);
    return { type: 'mdv-mermaid-result', id: message.id, error };
  }
}

window.addEventListener('message', (event) => {
  if (event.source !== window.parent) return;
  const message = event.data;
  if (!message || message.type !== 'mdv-mermaid-render') return;
  // One at a time: Mermaid keeps global state between initialize() and render().
  // The target origin is "*" because a file:// parent has an opaque origin.
  queue = queue.then(() => render(message)).then((reply) => window.parent.postMessage(reply, '*'));
});

window.parent.postMessage({ type: 'mdv-mermaid-ready' }, '*');
