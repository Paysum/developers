import MiniSearch from 'minisearch';

(() => {
  let indexPromise;
  let trigger;
  let results = [];
  let active = -1;
  let revision = 0;

  const dialog = document.createElement('dialog');
  // Leave the built-in docs navigation in place when the optional panel cannot open.
  if (typeof dialog.showModal !== 'function' || typeof dialog.close !== 'function') return;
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
        return [{ id: i, href, title: heading[1], body }];
      });
      if (!pages.length) throw new Error('Documentation index is empty');
      const index = new MiniSearch({
        fields: ['title', 'body'],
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
      if (index === 0) dialog.scrollTop = list.scrollTop = 0;
      else revealOption(option);
    } else input.removeAttribute('aria-activedescendant');
  }

  function navigate(href) {
    dialog.close();
    if (typeof window.mintlify?.navigate === 'function') window.mintlify.navigate(href);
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
      results = index.search(query, { boost: { title: 3 }, prefix: true, fuzzy: term => term.length >= 4 ? 0.2 : false, combineWith: 'AND' }).slice(0, 8);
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
      dialog.style.setProperty('--search-right', `${Math.max(12, document.documentElement.clientWidth - rect.right)}px`);
      dialog.style.setProperty('--search-width', `${Math.max(420, rect.width)}px`);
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
    if (dialog.open) return;
    trigger = button;
    if (!dialog.isConnected) document.body.append(dialog);
    try { dialog.showModal(); } catch { /* Leave the native docs search available. */ }
    if (!dialog.open) {
      document.querySelectorAll('.paysum-search-trigger').forEach(element => element.remove());
      window.removeEventListener('mintlify:navigate', mountSearch);
      dialog.remove();
      return;
    }
    positionSearch();
    window.addEventListener('resize', positionSearch);
    window.visualViewport?.addEventListener?.('resize', positionSearch);
    window.visualViewport?.addEventListener?.('scroll', positionSearch);
    dialog.scrollTop = 0;
    input.focus({ preventScroll: true });
    input.select();
    void search();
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
    if (document.activeElement === document.body || !trigger?.getClientRects().length && document.activeElement === trigger)
      visibleTrigger()?.focus({ preventScroll: true });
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
