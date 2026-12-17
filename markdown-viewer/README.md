# Markdown Viewer

Browser extension that renders Markdown files in the tab, as the browser does for HTML.
One Manifest V3 code base for Chrome, Edge, Firefox and Safari. Fully offline.

- GitHub-flavored Markdown, syntax highlighting, table of contents, raw/rendered toggle.
- Math: `$inline$`, `$$display$$`, or a fenced `math` block. Write `\$` for a literal dollar.
- Diagrams: a fenced `mermaid` block.
- 16 themes plus Auto (follows the system).

It acts on URLs ending in `.md`, `.markdown`, `.mdown` or `.mkd` that the browser shows as
plain text. The toolbar button opens a page where a local file can be picked or dropped.

## Install

| Browser | Steps |
|---------|-------|
| Chrome, Edge | `chrome://extensions` > Developer mode > Load unpacked > this folder. For local files, enable "Allow access to file URLs" in the extension's details. |
| Firefox | Temporary: `about:debugging` > This Firefox > Load Temporary Add-on > `manifest.json`. Permanent: sign the zip from `npm run package` at addons.mozilla.org (unlisted). |
| Safari | On a Mac: `xcrun safari-web-extension-converter $FOLDER`, build the Xcode project, enable it in Safari settings. |

## Support

| Browser | http/https | `file://` in a tab | Tested |
|---------|------------|--------------------|--------|
| Edge    | yes | after the file URL toggle | http, with the extension loaded |
| Chrome  | yes | after the file URL toggle | http and `file://`, with the extension loaded |
| Firefox | yes | not in testing; use the toolbar button | http, as a temporary add-on |
| Safari  | yes | no (Safari restriction); use the toolbar button | no |

## Limits

- A file the server sends as a download never reaches the extension.
- The pick-or-drop page cannot load images with relative paths.
- Sites with a strict Content-Security-Policy may block images, math fonts or diagrams.
- Files over 5 million characters are left as plain text.

## Develop

```bash
npm install        # test dependency only
npm test           # unit tests for the Markdown-to-DOM step
npm run package    # dist/markdown-viewer-$VERSION.zip
npm run vendor     # re-create vendor/ from the versions pinned in scripts/vendor.sh
```

| Path | Purpose |
|------|---------|
| `src/app.js` | Renderer and page UI, shared by the two entry points below |
| `src/content.js` | Entry point for Markdown URLs |
| `src/viewer.*`, `src/popup.*` | Pick-or-drop page and the toolbar popup that opens it |
| `src/mermaid-frame.*` | Hidden iframe that runs Mermaid (it cannot run in a Firefox content script) |
| `src/themes.css`, `src/viewer.css` | Theme colors; layout and typography |
| `vendor/` | marked, DOMPurify, highlight.js, KaTeX, Mermaid, unmodified, with licenses |

To add a theme, add a row to `THEMES` in `src/app.js` and a block to `src/themes.css`.
Markdown is sanitized with DOMPurify before it reaches the page; scripts and inline event
handlers in a document do not run.
