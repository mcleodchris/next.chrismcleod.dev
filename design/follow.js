for (const button of document.querySelectorAll('[data-copy-rss]')) {
  const status = button.parentElement.querySelector('[role="status"]');
  const address = button.dataset.copyRss;
  let timer;
  button.hidden = false;
  button.addEventListener('click', async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(address);
      status.textContent = 'Copied';
      timer = setTimeout(() => {
        status.textContent = '';
      }, 2300);
    } catch {
      // Keep the canonical address available when clipboard access is blocked.
      const input = document.createElement('input');
      input.value = address;
      input.readOnly = true;
      input.setAttribute('aria-label', button.getAttribute('aria-label'));
      button.replaceWith(input);
      input.focus();
      input.select();
      status.textContent = 'Select and copy this address.';
    }
  });
}
