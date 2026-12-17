// Shared renderer: turns Markdown source into the viewer UI inside the current document.
// Used by the content script (content.js) and by the standalone viewer page (viewer.js).
(function (global) {
  'use strict';

  const api = global.browser || global.chrome;
  const store = api && api.storage && api.storage.local;
  const DEFAULT_PREFS = { mdvTheme: 'auto', mdvToc: true };
  // [id, label, dark]. Each id has a matching block in themes.css. The stored preference
  // may also be "auto", which follows the system between Light and Dark.
  const THEMES = [
    ['light', 'Light', false],
    ['dark', 'Dark', true],
    ['dimmed', 'Dimmed', true],
    ['sepia', 'Sepia', false],
    ['solarized-light', 'Solarized Light', false],
    ['solarized-dark', 'Solarized Dark', true],
    ['nord', 'Nord', true],
    ['dracula', 'Dracula', true],
    ['gruvbox', 'Gruvbox', true],
    ['green', 'Green', true],
    ['blue', 'Blue', true],
    ['chrome', 'Chrome', false],
    ['safari', 'Safari', false],
    ['edge', 'Edge', true],
    ['firefox', 'Firefox', true],
  ];
  const NARROW_PX = 900;

  async function loadPrefs() {
    if (!store) return { ...DEFAULT_PREFS };
    try {
      return await store.get(DEFAULT_PREFS);
    } catch (err) {
      return { ...DEFAULT_PREFS };
    }
  }

  function savePrefs(prefs) {
    if (!store) return;
    try {
      const pending = store.set(prefs);
      if (pending && pending.catch) pending.catch(() => {});
    } catch (err) {
      // Preferences are a convenience; rendering must not depend on them.
    }
  }

  // URL of a file bundled with the extension. Outside an extension (viewer.html opened
  // straight from disk or a web server) fall back to a path relative to src/.
  function assetUrl(path) {
    if (api && api.runtime && api.runtime.getURL) return api.runtime.getURL(path);
    return new URL('../' + path, document.baseURI).href;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function errorText(err) {
    return String(err && err.message ? err.message : err);
  }

  function escapeHtml(text) {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Math syntax for marked: $inline$, $$display$$ and a $$ block on its own lines. The
  // TeX source is emitted as escaped text in a placeholder and typeset after sanitizing.
  const mathExtension = {
    extensions: [
      {
        name: 'mathBlock',
        level: 'block',
        start(src) {
          const index = src.search(/(?:^|\n)\$\$/);
          if (index < 0) return undefined;
          return src[index] === '\n' ? index + 1 : index;
        },
        tokenizer(src) {
          const match = /^\$\$([\s\S]+?)\$\$[ \t]*(?:\n+|$)/.exec(src);
          if (!match) return undefined;
          return { type: 'mathBlock', raw: match[0], text: match[1].trim() };
        },
        renderer(token) {
          return '<div class="mdv-math" data-display="1">' + escapeHtml(token.text) + '</div>\n';
        },
      },
      {
        name: 'mathInline',
        level: 'inline',
        start(src) {
          let index = src.indexOf('$');
          while (index > 0 && src[index - 1] === '\\') index = src.indexOf('$', index + 1);
          return index < 0 ? undefined : index;
        },
        tokenizer(src) {
          let match = /^\$\$([^$]+?)\$\$/.exec(src);
          if (match) {
            return { type: 'mathInline', raw: match[0], text: match[1].trim(), display: true };
          }
          // Stricter than pandoc so that prices like "$5 and $10" stay text: no space just
          // inside the delimiters and no letter or digit right after the closing one.
          match = /^\$(?!\s)((?:\\[\s\S]|[^\\$])+?)\$(?![0-9A-Za-z])/.exec(src);
          if (!match || /\s$/.test(match[1])) return undefined;
          return { type: 'mathInline', raw: match[0], text: match[1], display: false };
        },
        renderer(token) {
          return (
            '<span class="mdv-math" data-display="' +
            (token.display ? '1' : '0') +
            '">' +
            escapeHtml(token.text) +
            '</span>'
          );
        },
      },
    ],
  };
  const markdown = new global.marked.Marked({ gfm: true, async: false }, mathExtension);

  function splitFrontMatter(source) {
    const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
    const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(text);
    if (!match) return { frontMatter: null, body: text };
    return { frontMatter: match[1], body: text.slice(match[0].length) };
  }

  function slugify(text, used) {
    const base =
      text
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replace(/\s+/g, '-') || 'section';
    let slug = base;
    for (let n = 1; used.has(slug); n++) slug = base + '-' + n;
    used.add(slug);
    return slug;
  }

  // Mermaid source of each diagram placeholder, kept for re-rendering on theme changes.
  const diagramSources = new WeakMap();

  // Heading text without the "#" anchor and without KaTeX's duplicate (visual) copy.
  function headingText(heading) {
    const copy = heading.cloneNode(true);
    for (const extra of copy.querySelectorAll('.mdv-anchor, .katex-html, annotation')) {
      extra.remove();
    }
    return copy.textContent.trim();
  }

  function typesetMath(article) {
    // GitHub style: a fenced block tagged "math" is display math.
    for (const code of article.querySelectorAll('pre > code.language-math')) {
      const block = el('div', 'mdv-math', code.textContent.trim());
      block.dataset.display = '1';
      code.parentElement.replaceWith(block);
    }

    const nodes = article.querySelectorAll('.mdv-math');
    for (const node of nodes) {
      const tex = node.textContent;
      try {
        global.katex.render(tex, node, {
          displayMode: node.dataset.display === '1',
          throwOnError: false,
        });
      } catch (err) {
        node.textContent = tex;
        node.classList.add('mdv-math-error');
        node.title = errorText(err);
      }
    }

    // The stylesheet is only needed (and only fetched) when the document has math. A link
    // element is used so that the font URLs inside it resolve relative to the extension.
    if (nodes.length && !document.querySelector('link[data-mdv-katex]') && document.head) {
      const link = el('link');
      link.rel = 'stylesheet';
      link.href = assetUrl('vendor/katex/katex.min.css');
      link.dataset.mdvKatex = '1';
      document.head.append(link);
    }
  }

  function renderArticle(source) {
    const { frontMatter, body } = splitFrontMatter(source);
    const html = markdown.parse(body);
    // Sanitize to a string and re-parse it. Do not switch to RETURN_DOM_FRAGMENT: in a
    // Chromium content script the nodes DOMPurify hands back still fire inline event
    // handlers (for example <img onerror>) even though the attribute has been removed.
    const template = document.createElement('template');
    template.innerHTML = global.DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form'] });
    const fragment = template.content;

    const article = el('article', 'mdv-content');
    if (frontMatter !== null) {
      const details = el('details', 'mdv-frontmatter');
      details.append(el('summary', '', 'Front matter'), el('pre', '', frontMatter));
      article.append(details);
    }
    article.append(fragment);

    const used = new Set();
    for (const heading of article.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
      heading.id = slugify(heading.textContent, used);
    }

    for (const table of article.querySelectorAll('table')) {
      const wrap = el('div', 'mdv-table-wrap');
      table.replaceWith(wrap);
      wrap.append(table);
    }

    for (const code of article.querySelectorAll('pre > code.language-mermaid')) {
      const diagram = el('div', 'mdv-mermaid');
      diagramSources.set(diagram, code.textContent);
      diagram.append(el('pre', '', code.textContent));
      code.parentElement.replaceWith(diagram);
    }

    typesetMath(article);

    for (const code of article.querySelectorAll('pre > code[class*="language-"]')) {
      const lang = /language-([\w+#.-]+)/.exec(code.className);
      if (lang && global.hljs.getLanguage(lang[1])) global.hljs.highlightElement(code);
    }

    for (const item of article.querySelectorAll('li > input[type="checkbox"]')) {
      item.parentElement.classList.add('mdv-task');
    }

    return article;
  }

  // Mermaid runs in a hidden iframe that loads an extension page (mermaid-frame.html), not
  // in this script. That keeps its several megabytes out of pages without diagrams, and
  // it is required in Firefox, where Mermaid breaks inside a content script because the
  // page's window is only visible through a security wrapper.
  const FRAME_TIMEOUT_MS = 20000;
  let mermaidFrame = null;
  let mermaidReady = null;
  let requestCounter = 0;
  const pendingRenders = new Map();

  global.addEventListener('message', (event) => {
    if (!mermaidFrame || event.source !== mermaidFrame.contentWindow) return;
    const message = event.data;
    if (!message || message.type !== 'mdv-mermaid-result') return;
    const settle = pendingRenders.get(message.id);
    if (!settle) return;
    pendingRenders.delete(message.id);
    settle(message);
  });

  function loadMermaidFrame() {
    if (mermaidReady && mermaidFrame.isConnected) return mermaidReady;
    const frame = el('iframe', 'mdv-mermaid-frame');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    mermaidFrame = frame;
    mermaidReady = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        global.removeEventListener('message', onReady);
        reject(new Error('timed out'));
      }, FRAME_TIMEOUT_MS);
      function onReady(event) {
        if (event.source !== frame.contentWindow) return;
        if (!event.data || event.data.type !== 'mdv-mermaid-ready') return;
        clearTimeout(timer);
        global.removeEventListener('message', onReady);
        resolve(frame);
      }
      global.addEventListener('message', onReady);
    });
    frame.src = assetUrl('src/mermaid-frame.html');
    document.body.append(frame);
    return mermaidReady;
  }

  function renderInFrame(frame, source, config) {
    return new Promise((resolve) => {
      const id = ++requestCounter;
      pendingRenders.set(id, resolve);
      frame.contentWindow.postMessage({ type: 'mdv-mermaid-render', id, source, config }, '*');
    });
  }

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  let diagramRun = 0;
  async function renderDiagrams(article, dark) {
    const diagrams = [...article.querySelectorAll('.mdv-mermaid')];
    if (!diagrams.length) return;
    const run = ++diagramRun;

    let frame;
    try {
      frame = await loadMermaidFrame();
    } catch (err) {
      mermaidReady = null;
      for (const diagram of diagrams) {
        diagram.title = 'Mermaid could not be loaded: ' + errorText(err);
      }
      return;
    }

    // Derive the diagram colors from the active theme.
    const config = {
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      themeVariables: {
        darkMode: dark,
        background: cssVar('--mdv-bg'),
        primaryColor: cssVar('--mdv-soft'),
        primaryTextColor: cssVar('--mdv-fg'),
        primaryBorderColor: cssVar('--mdv-muted'),
        secondaryColor: cssVar('--mdv-bg'),
        tertiaryColor: cssVar('--mdv-bg'),
        lineColor: cssVar('--mdv-muted'),
        edgeLabelBackground: cssVar('--mdv-bg'),
        textColor: cssVar('--mdv-fg'),
        fontFamily: 'system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif',
      },
    };

    for (const diagram of diagrams) {
      // A newer run (theme switch) supersedes this one.
      if (run !== diagramRun) return;
      const source = diagramSources.get(diagram);
      const result = await renderInFrame(frame, source, config);
      if (run !== diagramRun) return;
      if (result.svg) {
        diagram.innerHTML = result.svg;
        diagram.classList.remove('mdv-mermaid-error');
      } else {
        diagram.replaceChildren(
          el('div', 'mdv-mermaid-message', 'Mermaid: ' + result.error),
          el('pre', '', source)
        );
        diagram.classList.add('mdv-mermaid-error');
      }
    }
  }

  function buildToc(article) {
    const nav = el('nav', 'mdv-toc');
    nav.append(el('div', 'mdv-toc-title', 'Contents'));
    const headings = [...article.querySelectorAll('h1, h2, h3, h4')];
    const links = new Map();
    for (const heading of headings) {
      const link = el('a', 'mdv-toc-l' + heading.tagName.slice(1), headingText(heading));
      link.href = '#' + heading.id;
      nav.append(link);
      links.set(heading, link);
    }

    if ('IntersectionObserver' in global && headings.length) {
      const visible = new Set();
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) visible.add(entry.target);
            else visible.delete(entry.target);
          }
          const current = headings.find((h) => visible.has(h));
          if (!current) return;
          for (const link of links.values()) link.classList.remove('mdv-toc-active');
          links.get(current).classList.add('mdv-toc-active');
        },
        { rootMargin: '0px 0px -70% 0px' }
      );
      for (const heading of headings) observer.observe(heading);
    }

    return { nav, count: headings.length };
  }

  function addHeadingAnchors(article) {
    for (const heading of article.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
      const anchor = el('a', 'mdv-anchor', '#');
      anchor.href = '#' + heading.id;
      anchor.setAttribute('aria-hidden', 'true');
      heading.append(anchor);
    }
  }

  const systemDark = global.matchMedia('(prefers-color-scheme: dark)');
  // Set by mount(); a single listener so that mounting again does not stack handlers.
  let onSystemThemeChange = null;
  systemDark.addEventListener('change', () => {
    if (onSystemThemeChange) onSystemThemeChange();
  });

  // Resolves a stored preference to the theme actually shown: [id, label, dark].
  function resolveTheme(pref) {
    const id = pref === 'auto' ? (systemDark.matches ? 'dark' : 'light') : pref;
    return THEMES.find((theme) => theme[0] === id) || THEMES[0];
  }

  function themeSelect(current) {
    const select = el('select', 'mdv-btn');
    select.title = 'Theme';
    select.setAttribute('aria-label', 'Theme');
    const option = (id, label) => {
      const node = el('option', '', label);
      node.value = id;
      return node;
    };
    select.append(option('auto', 'Theme: Auto'));
    for (const dark of [false, true]) {
      const group = el('optgroup');
      group.label = dark ? 'Dark' : 'Light';
      for (const theme of THEMES) if (theme[2] === dark) group.append(option(theme[0], theme[1]));
      select.append(group);
    }
    select.value = current;
    return select;
  }

  function button(label, title, onClick) {
    const node = el('button', 'mdv-btn', label);
    node.type = 'button';
    node.title = title;
    node.addEventListener('click', () => onClick(node));
    return node;
  }

  async function mount(source, options) {
    const opts = options || {};
    const root = document.documentElement;
    const prefs = await loadPrefs();
    if (!THEMES.some((theme) => theme[0] === prefs.mdvTheme)) prefs.mdvTheme = 'auto';

    const article = renderArticle(source);
    const firstHeading = article.querySelector('h1');
    const title = firstHeading ? headingText(firstHeading) : '';
    const { nav, count } = buildToc(article);
    addHeadingAnchors(article);
    const main = el('main', 'mdv-main');
    main.append(article);
    const raw = el('pre', 'mdv-raw', source);

    // Diagram colors are baked into the SVG, so a theme change redraws them.
    const applyTheme = () => {
      const [id, , dark] = resolveTheme(prefs.mdvTheme);
      if (root.dataset.mdvTheme === id) return;
      root.dataset.mdvTheme = id;
      renderDiagrams(article, dark);
    };

    const hasToc = count >= 2;
    const setToc = (open) => root.classList.toggle('mdv-toc-open', open && hasToc);
    const toolbar = el('div', 'mdv-toolbar');
    if (hasToc) {
      toolbar.append(
        button('Contents', 'Show or hide the table of contents', () => {
          const open = !root.classList.contains('mdv-toc-open');
          setToc(open);
          prefs.mdvToc = open;
          savePrefs({ mdvToc: open });
        })
      );
    }

    const themes = themeSelect(prefs.mdvTheme);
    themes.addEventListener('change', () => {
      prefs.mdvTheme = themes.value;
      savePrefs({ mdvTheme: prefs.mdvTheme });
      applyTheme();
    });

    toolbar.append(
      button('Raw', 'Switch between rendered and raw Markdown', (node) => {
        const rawMode = root.classList.toggle('mdv-rawmode');
        node.textContent = rawMode ? 'Rendered' : 'Raw';
      }),
      themes
    );

    // On narrow windows the table of contents is an overlay; close it after a jump.
    nav.addEventListener('click', (event) => {
      if (event.target.tagName === 'A' && global.innerWidth < NARROW_PX) setToc(false);
    });
    onSystemThemeChange = applyTheme;

    if (!document.querySelector('meta[name="viewport"]') && document.head) {
      const viewport = el('meta');
      viewport.name = 'viewport';
      viewport.content = 'width=device-width, initial-scale=1';
      document.head.append(viewport);
    }

    root.classList.add('mdv');
    root.classList.remove('mdv-rawmode');
    setToc(prefs.mdvToc && global.innerWidth >= NARROW_PX);
    document.body.replaceChildren(toolbar, nav, main, raw);
    // After the body swap: the first call also starts the diagrams, which need the body.
    delete root.dataset.mdvTheme;
    applyTheme();
    document.title = title || opts.title || 'Markdown';

    if (global.location.hash.length > 1) {
      let target = null;
      try {
        target = document.getElementById(decodeURIComponent(global.location.hash.slice(1)));
      } catch (err) {
        target = null;
      }
      if (target) target.scrollIntoView();
    }
  }

  // render() is the pure Markdown-to-DOM step, exposed for tests.
  global.MDV = { mount, render: renderArticle };
})(globalThis);
