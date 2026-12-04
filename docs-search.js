(() => {
  const searchPath = '/full-text-search';

  function openSearch(event) {
    event.preventDefault();
    event.stopImmediatePropagation();

    const input = document.getElementById('paysum-docs-query');
    if (input) {
      input.focus();
    } else if (window.mintlify?.navigate) {
      window.mintlify.navigate(searchPath);
    } else {
      window.location.assign(searchPath);
    }
  }

  window.addEventListener('click', event => {
    if (event.target instanceof Element &&
        event.target.closest('#search-bar-entry, #search-bar-entry-mobile')) {
      openSearch(event);
    }
  }, true);

  window.addEventListener('keydown', event => {
    if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey) &&
        !event.altKey && !event.shiftKey && !event.isComposing && !event.repeat) {
      openSearch(event);
    }
  }, true);
})();
