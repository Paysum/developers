import MiniSearch from 'minisearch';

(() => {
  let indexPromise;
  let indexLanguage;
  let trigger;
  let results = [];
  let active = -1;
  let revision = 0;

  const dialog = document.createElement('dialog');
  dialog.className = 'paysum-search';
  dialog.setAttribute('aria-label', 'Search documentation');
  dialog.innerHTML = `
    <div class="paysum-search-field">
      <input type="search" placeholder="Search in the docs…" aria-label="Full-text search"
        role="combobox" aria-controls="paysum-search-results" aria-expanded="false" autocomplete="off">
      <button type="button" class="paysum-search-close" aria-label="Close search">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6L18 18"/> <path d="M18 6L6 18"/></svg>
      </button>
    </div>
    <div role="status" class="paysum-search-status"></div>
    <div id="paysum-search-results" role="listbox" aria-label="Search results"></div>
    <footer><span><kbd>↑</kbd> <kbd>↓</kbd> Select</span><span><kbd>Enter</kbd> Open</span><span><kbd>Esc</kbd> Close</span></footer>`;
  const input = dialog.querySelector('input');
  const status = dialog.querySelector('[role=status]');
  const list = dialog.querySelector('[role=listbox]');

  async function englishArticles(response) {
    const markdown = await response.text();
    const headings = [...markdown.matchAll(/^# (.+)\r?\nSource: (https?:\/\/\S+)\r?$/gm)];
    return headings.flatMap((heading, i) => {
      const url = new URL(heading[2]);
      if (url.origin !== location.origin && url.origin !== 'https://docs.paysum.io') return [];
      if (url.pathname.startsWith('//')) return [];
      const href = url.pathname + url.hash;
      const body = markdown.slice(heading.index + heading[0].length, headings[i + 1]?.index)
        .replace(/!?\[([^\]]*)\]\([^)]+\)/g, '$1')
        .replace(/^\s*```[^\n]*$/gm, '')
        .replace(/(\*\*|__)(.+?)\1/g, '$2')
        .replace(/`([^`\n]+)`/g, '$1')
        .replace(/^\s*(?:#{1,6}|>|[-*])\s+/gm, '')
        .replace(/\s+/g, ' ').trim();
      return [{ id: i, href, title: heading[1], original: heading[1], body }];
    });
  }

  async function localizedArticles(response, label, language) {
    const articles = await response.json();
    return articles.map(([href, original, sections], id) => {
      if (!/^\/(?!\/)/.test(href) || href.includes('\\')) throw new Error('Invalid article URL');
      const body = sections.map(label).join(' ').replace(/\s+([,;.!?])/gu, '$1');
      return { id, href: '/' + language.toLowerCase() + href, title: label(original), original, body };
    });
  }

  function loadIndex() {
    const language = window.paysumLanguage?.code || 'en';
    if (language !== indexLanguage) {
      indexLanguage = language;
      indexPromise = undefined;
    }
    const label = window.paysumDocsLabel || (text => text);
    const localized = language !== 'en';
    const url = localized ? '/en/_paysum/articles.json' : '/llms-full.txt';
    return indexPromise ??= fetch(url).then(async response => {
      if (!response.ok) throw new Error('Documentation index unavailable');
      const pages = await (localized ? localizedArticles(response, label, language) : englishArticles(response));
      const segmenter = /^(ja|zh-|th)/.test(language) && typeof Intl.Segmenter === 'function'
        ? new Intl.Segmenter(language, { granularity: 'word' }) : null;
      if (!pages.length) throw new Error('Documentation index is empty');
      const index = new MiniSearch({
        fields: ['title', 'original', 'body'],
        ...(segmenter ? { tokenize: text => Array.from(segmenter.segment(text))
          .filter(part => part.isWordLike).map(part => part.segment) } : {}),
        storeFields: ['title', 'body', 'href'],
      });
      await index.addAllAsync(pages, { chunkSize: 20 });
      return index;
    }).catch(error => {
      if (language === indexLanguage) indexPromise = undefined;
      throw error;
    });
  }

  function highlighted(node, text, terms) {
    if (!terms.length) {
      node.textContent = text;
      return;
    }
    const pattern = terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    text.split(new RegExp('(' + pattern + ')', 'gi')).forEach((part, i) => {
      if (!(i % 2)) node.append(part);
      else {
        const mark = document.createElement('mark');
        mark.textContent = part;
        node.append(mark);
      }
    });
  }

  function select(index) {
    active = index;
    [...list.children].forEach((option, i) => option.setAttribute('aria-selected', String(i === index)));
    const option = list.children[index];
    if (option) {
      input.setAttribute('aria-activedescendant', option.id);
      option.scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  }

  function navigate(href) {
    dialog.close();
    if ((!window.paysumLanguage || window.paysumLanguage.code === 'en') && window.mintlify?.navigate) window.mintlify.navigate(href);
    else location.assign(href);
  }

  async function search() {
    const current = ++revision;
    const query = input.value.trim().slice(0, 150);
    list.replaceChildren();
    results = [];
    select(-1);
    input.setAttribute('aria-expanded', 'false');
    status.textContent = query ? 'Searching…' : 'Search by keyword or phrase.';
    if (!query) return;

    try {
      const index = await loadIndex();
      if (current !== revision || !dialog.open) return;
      results = index.search(query, { boost: { title: 3, original: 2 }, prefix: true, fuzzy: term => term.length >= 4 ? 0.2 : false, combineWith: 'AND' }).slice(0, 8);
      status.textContent = results.length ? '' : 'No matching documentation.';
      results.forEach(({ title, href, body, terms }, i) => {
        const option = document.createElement('div');
        option.id = 'paysum-search-result-' + i;
        option.setAttribute('role', 'option');
        option.addEventListener('click', () => navigate(href));
        const heading = document.createElement('strong');
        const snippet = document.createElement('span');
        const positions = terms.map(term => body.toLowerCase().indexOf(term)).filter(position => position >= 0);
        const offset = positions.length ? Math.max(0, Math.min(...positions) - 48) : 0;
        const word = body.lastIndexOf(' ', offset) + 1;
        const start = offset && offset - word < 48 ? word : offset;
        const limit = start + 185;
        const boundary = body.lastIndexOf(' ', limit);
        const end = limit < body.length ? (boundary > start + 125 ? boundary : limit) : body.length;
        highlighted(heading, title, terms);
        highlighted(snippet, (start ? '…' : '') + body.slice(start, end) + (end < body.length ? '…' : ''), terms);
        option.append(heading, snippet);
        list.append(option);
      });
      input.setAttribute('aria-expanded', String(Boolean(results.length)));
      if (results.length) select(0);
    } catch {
      if (current === revision) status.textContent = 'Search is unavailable. Edit your query to retry.';
    }
  }

  function openSearch(button) {
    if (dialog.open) return;
    trigger = button;
    if (!dialog.isConnected) document.body.append(dialog);
    const rect = button.getBoundingClientRect();
    dialog.style.setProperty('--search-top', `${rect.bottom + 8}px`);
    const width = Math.min(520, innerWidth - 24);
    const left = Math.max(12, Math.min(rect.left, innerWidth - width - 12));
    dialog.style.setProperty('--search-right', `${innerWidth - left - width}px`);
    dialog.style.setProperty('--search-width', `${width}px`);
    dialog.showModal();
    input.focus();
    input.select();
    void search();
  }

  dialog.querySelector('.paysum-search-close').addEventListener('click', () => dialog.close());
  input.addEventListener('input', search);
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
      return;
    }
    if (!results.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      select(active === -1
        ? (event.key === 'ArrowDown' ? 0 : results.length - 1)
        : (active + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      navigate(results[Math.max(0, active)].href);
    }
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) {
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right ||
          event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    }
  });
  dialog.addEventListener('close', () => {
    revision++;
    trigger?.focus();
  });
  function createSearchButton() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'paysum-search-trigger';
    button.setAttribute('aria-label', 'Full-text search');
    button.setAttribute('aria-haspopup', 'dialog');
    button.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/> <path d="M8.1 10.22A3 3 0 0 1 10.22 8.1"/> <path d="M16 16L20 20"/></svg><span>Search...</span>`;
    const shortcut = document.createElement('kbd');
    shortcut.textContent = /Mac|iPad|iPhone/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
    shortcut.setAttribute('aria-hidden', 'true');
    button.append(shortcut);
    button.addEventListener('click', () => openSearch(button));
    return button;
  }

  function mountSearch() {
    for (const id of ['search-bar-entry', 'search-bar-entry-mobile']) {
      const native = document.getElementById(id);
      if (native && !native.parentElement.querySelector('.paysum-search-trigger')) {
        const button = createSearchButton();
        if (id === 'search-bar-entry-mobile') button.classList.add('paysum-search-mobile');
        const anchor = native.parentElement.querySelector('[data-docs-language]') ?? native;
        anchor.before(button);
      }
    }
  }

  window.addEventListener('keydown', event => {
    if (event.isComposing || event.altKey || event.shiftKey || !(event.metaKey || event.ctrlKey) ||
      event.key.toLowerCase() !== 'k' || document.querySelector('dialog[open]')) return;
    const button = Array.from(document.querySelectorAll('.paysum-search-trigger'))
      .find(element => element.getClientRects().length);
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openSearch(button);
  }, true);

  mountSearch();
  window.addEventListener('load', mountSearch, { once: true });
  window.addEventListener('mintlify:navigate', mountSearch);
  window.addEventListener('paysum:locale-changed', () => {
    mountSearch();
    revision++;
    if (dialog.open) void search();
  });
})();
