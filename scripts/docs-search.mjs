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
      <button type="button" class="paysum-search-close" aria-label="Close search">×</button>
    </div>
    <div role="status" class="paysum-search-status"></div>
    <div id="paysum-search-results" role="listbox" aria-label="Search results"></div>
    <footer><span><kbd>↑</kbd> <kbd>↓</kbd> Select</span><span><kbd>Enter</kbd> Open</span><span><kbd>Esc</kbd> Close</span></footer>`;
  const input = dialog.querySelector('input');
  const status = dialog.querySelector('[role=status]');
  const list = dialog.querySelector('[role=listbox]');

  function loadIndex() {
    const language = document.documentElement.lang;
    if (language !== indexLanguage) {
      indexLanguage = language;
      indexPromise = undefined;
    }
    const label = window.paysumDocsLabel || (text => text);
    return indexPromise ??= fetch('/llms-full.txt').then(async response => {
      if (!response.ok) throw new Error('Documentation index unavailable');
      const markdown = await response.text();
      const headings = [...markdown.matchAll(/^# (.+)\r?\nSource: (https?:\/\/\S+)\r?$/gm)];
      const pages = headings.flatMap((heading, i) => {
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
        return [{ id: i, href, title: label(heading[1]), original: heading[1], body }];
      });
      if (!pages.length) throw new Error('Documentation index is empty');
      const index = new MiniSearch({
        fields: ['title', 'original', 'body'],
        storeFields: ['title', 'body', 'href'],
      });
      await index.addAllAsync(pages, { chunkSize: 20 });
      return index;
    }).catch(error => {
      indexPromise = undefined;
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
    if (window.mintlify?.navigate) window.mintlify.navigate(href);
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
        const start = offset ? body.lastIndexOf(' ', offset) + 1 : 0;
        const limit = start + 185;
        const end = limit < body.length ? Math.max(start + 1, body.lastIndexOf(' ', limit)) : body.length;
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
    dialog.style.setProperty('--search-right', `${Math.max(12, innerWidth - rect.right)}px`);
    dialog.style.setProperty('--search-width', `${Math.max(420, rect.width)}px`);
    dialog.showModal();
    input.focus();
    input.select();
    void search();
  }

  dialog.querySelector('.paysum-search-close').addEventListener('click', () => dialog.close());
  input.addEventListener('input', search);
  input.addEventListener('keydown', event => {
    if (!results.length || event.isComposing) return;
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
        stroke-width="1.75" stroke-linecap="round" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>
      </svg><span>Search full documentation…</span>`;
    button.addEventListener('click', () => openSearch(button));
    return button;
  }

  function mountSearch() {
    const desktop = document.getElementById('navbar-transition-maple');
    if (desktop && !desktop.querySelector('.paysum-search-trigger')) {
      desktop.append(createSearchButton());
    }
    const mobile = document.getElementById('search-bar-entry-mobile');
    if (mobile && !mobile.parentElement.querySelector('.paysum-search-trigger')) {
      mobile.before(createSearchButton());
    }
  }

  mountSearch();
  window.addEventListener('mintlify:navigate', mountSearch);
})();
