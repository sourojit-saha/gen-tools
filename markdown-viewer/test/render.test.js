// Unit tests for the Markdown-to-DOM step (MDV.render) in a jsdom window.
// Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const SCRIPTS = [
  'vendor/marked.umd.js',
  'vendor/purify.min.js',
  'vendor/highlight.min.js',
  'vendor/katex/katex.min.js',
  'src/app.js',
];

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  runScripts: 'outside-only',
  url: 'https://example.test/src/viewer.html',
});
dom.window.matchMedia = () => ({ matches: false, addEventListener() {} });
for (const file of SCRIPTS) dom.window.eval(fs.readFileSync(path.join(ROOT, file), 'utf8'));

const render = (source) => dom.window.MDV.render(source);
const count = (article, selector) => article.querySelectorAll(selector).length;

test('renders GitHub-flavored Markdown', () => {
  const article = render('# Title\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n- [ ] todo\n');
  assert.equal(article.querySelector('h1').id, 'title');
  assert.equal(count(article, '.mdv-table-wrap > table'), 1);
  assert.equal(count(article, 'li.mdv-task'), 2);
});

test('gives duplicate headings unique ids', () => {
  const article = render('## Setup\n\n## Setup\n\n## Setup!\n');
  const ids = [...article.querySelectorAll('h2')].map((heading) => heading.id);
  assert.deepEqual(ids, ['setup', 'setup-1', 'setup-2']);
});

test('strips scripts, event handlers and styles', () => {
  const article = render(
    '<img src="x" onerror="alert(1)">\n\n<script>alert(2)</script>\n\n' +
      '<style>body{display:none}</style>\n\n[link](javascript:alert(3))\n'
  );
  assert.equal(count(article, 'script, style, [onerror]'), 0);
  assert.equal(count(article, 'img'), 1);
  assert.equal(article.querySelector('a').getAttribute('href'), null);
});

test('typesets inline, display and fenced math', () => {
  const article = render('Inline $a^2$ here.\n\n$$\nx = 1\n$$\n\n```math\ny = 2\n```\n');
  assert.equal(count(article, '.mdv-math .katex'), 3);
  assert.equal(count(article, '.mdv-math[data-display="1"]'), 2);
});

test('leaves prices, escaped dollars and code alone', () => {
  const article = render('Costs $5 and $10, or \\$3\\$, and `$x$`.\n\n```sh\necho "$HOME$"\n```\n');
  assert.equal(count(article, '.mdv-math'), 0);
  assert.match(article.textContent, /Costs \$5 and \$10, or \$3\$/);
});

test('keeps invalid TeX visible instead of throwing', () => {
  const article = render('Bad $\\frac{1$ math.\n');
  assert.equal(count(article, '.mdv-math'), 1);
  assert.match(article.textContent, /\\frac\{1/);
});

test('turns mermaid blocks into placeholders and highlights other code', () => {
  const article = render('```mermaid\ngraph LR\n  A --> B\n```\n\n```python\ndef f():\n    pass\n```\n');
  assert.equal(count(article, '.mdv-mermaid > pre'), 1);
  assert.equal(count(article, 'code.language-mermaid'), 0);
  assert.ok(count(article, 'code.language-python .hljs-keyword') > 0);
});

test('folds YAML front matter', () => {
  const article = render('---\ntitle: T\n---\n# Body\n');
  assert.equal(article.querySelector('.mdv-frontmatter pre').textContent, 'title: T');
  assert.equal(count(article, 'hr'), 0);
  assert.equal(count(article, 'h1'), 1);
});
