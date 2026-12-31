import MiniSearch from 'minisearch';

(() => {
  let indexPromise;
  let indexLanguage;
  let trigger;
  let results = [];
  let active = -1;
  let revision = 0;

  const dialog = document.createElement('dialog');
  // Leave the built-in docs navigation in place when the optional panel cannot open.
  if (typeof dialog.showModal !== 'function' || typeof dialog.close !== 'function') return;
  let disabled = false;
  dialog.className = 'paysum-search';
  dialog.setAttribute('aria-label', 'Search documentation');
  dialog.innerHTML = `
    <div class="paysum-search-field">
      <input type="search" placeholder="Search in the docs…" aria-label="Full-text search"
        role="combobox" aria-controls="paysum-search-results" aria-expanded="false" autocomplete="off">
      <button type="button" class="paysum-search-close" aria-label="Close search">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M6 18 18 6"/></svg>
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
      if (index === 0) dialog.scrollTop = list.scrollTop = 0;
      else revealOption(option);
    } else input.removeAttribute('aria-activedescendant');
  }

  function navigate(href) {
    dialog.close();
    if ((!window.paysumLanguage || window.paysumLanguage.code === 'en') && typeof window.mintlify?.navigate === 'function') {
      window.mintlify.navigate(href);
    } else location.assign(href);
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

  function visibleTrigger() {
    // Switching between the mobile and desktop headers can hide the opener.
    const visible = button => button?.getClientRects().length && getComputedStyle(button).visibility === 'visible';
    if (visible(trigger)) return trigger;
    return Array.from(document.querySelectorAll('.paysum-search-trigger')).find(visible);
  }

  function revealOption(option) {
    if (!option) return;
    // Keep the entire match visible when it fits above the keyboard.
    const room = dialog.hasAttribute('data-short')
      ? dialog.clientHeight - input.parentElement.offsetHeight
      : list.clientHeight;
    const target = option.offsetHeight > room ? option.querySelector('strong') : option;
    target?.scrollIntoView({ block: 'nearest' });
  }

  let lastHeight = 0;
  function positionSearch() {
    if (!dialog.open) return;
    const rect = visibleTrigger()?.getBoundingClientRect();
    const viewport = window.visualViewport;
    const visible = viewport && viewport.height > 0 && Math.abs((viewport.scale ?? 1) - 1) < 0.01;
    // CSS adds the visible viewport offset to this gap once.
    const top = visible ? Math.max(0, viewport.offsetTop || 0) : 0;
    if (rect) {
      dialog.style.setProperty('--search-top', `${rect.bottom + 8 - top}px`);
      const pageWidth = document.documentElement.clientWidth;
      const width = Math.min(520, pageWidth - 24);
      const left = Math.max(12, Math.min(rect.left, pageWidth - width - 12));
      dialog.style.setProperty('--search-right', `${pageWidth - left - width}px`);
      dialog.style.setProperty('--search-width', `${width}px`);
    }
    const wasShort = dialog.hasAttribute('data-short');
    const height = visible ? viewport.height : innerHeight;
    const short = height < 260;
    const shrank = height < lastHeight;
    lastHeight = height;
    dialog.toggleAttribute('data-short', short);
    if (visible) {
      dialog.style.setProperty('--visible-height', `${viewport.height}px`);
      dialog.style.setProperty('--visible-top', `${top}px`);
    } else {
      dialog.style.removeProperty('--visible-height');
      dialog.style.removeProperty('--visible-top');
    }
    if (wasShort !== short) {
      // The scrolling element changes when the keyboard leaves little room.
      dialog.scrollTop = 0;
      list.scrollTop = 0;
    }
    if ((wasShort !== short || shrank) && active > 0) revealOption(list.children[active]);
  }

  function openSearch(button) {
    if (disabled || dialog.open) return false;
    trigger = button;
    if (!dialog.isConnected) document.body.append(dialog);
    try { dialog.showModal(); } catch { /* Leave the native docs search available. */ }
    if (!dialog.open) {
      document.querySelectorAll('.paysum-search-trigger').forEach(element => element.remove());
      disabled = true;
      dialog.remove();
      return false;
    }
    positionSearch();
    window.addEventListener('resize', positionSearch);
    window.visualViewport?.addEventListener?.('resize', positionSearch);
    window.visualViewport?.addEventListener?.('scroll', positionSearch);
    dialog.scrollTop = 0;
    input.focus({ preventScroll: true });
    input.select();
    void search();
    return true;
  }

  dialog.querySelector('.paysum-search-close').addEventListener('click', () => dialog.close());
  input.addEventListener('input', () => {
    dialog.scrollTop = 0;
    list.scrollTop = 0;
    void search();
  });
  input.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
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
    } else if (event.key === 'Enter' && !event.repeat) {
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
    if (dialog.open) return;
    lastHeight = 0;
    window.removeEventListener('resize', positionSearch);
    window.visualViewport?.removeEventListener?.('resize', positionSearch);
    window.visualViewport?.removeEventListener?.('scroll', positionSearch);
    revision++;
    // When the opener is hidden on resize, focus can stay inside the closed
    // dialog until after this event. Restore it without stealing external focus.
    if (document.activeElement === document.body || dialog.contains(document.activeElement) ||
        (document.activeElement === trigger && !trigger?.getClientRects().length)) {
      visibleTrigger()?.focus({ preventScroll: true });
    }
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
      </svg><span>Search...</span>`;
    const shortcut = document.createElement('kbd');
    shortcut.textContent = /Mac|iPad|iPhone/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
    shortcut.setAttribute('aria-hidden', 'true');
    button.append(shortcut);
    button.addEventListener('click', () => openSearch(button));
    return button;
  }

  function mountSearch() {
    if (disabled) return;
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
    if (disabled || event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.repeat ||
      event.altKey || event.shiftKey || !(event.metaKey || event.ctrlKey) ||
      event.key.toLowerCase() !== 'k' || document.querySelector('dialog[open]')) return;
    const button = visibleTrigger();
    if (!button || !openSearch(button)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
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
