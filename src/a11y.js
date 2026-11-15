'use strict';

/* Small shared helpers for accessible dialogs and user-provided text. */
window.MFUI = window.MFUI || {};
window.MFUI.escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[ch]));

let activeDialogCleanup = null;
window.MFUI.bindDialog = (container, dialog, onClose, options) => {
  const opts = options || {};
  if (activeDialogCleanup) activeDialogCleanup(false);
  const returnFocus = document.activeElement;
  const isModal = opts.modal !== false;
  let active = true;

  const cleanup = restoreFocus => {
    if (!active) return;
    active = false;
    document.removeEventListener('keydown', onKeyDown);
    if (activeDialogCleanup === cleanup) activeDialogCleanup = null;
    if (restoreFocus && returnFocus && returnFocus.isConnected && typeof returnFocus.focus === 'function') returnFocus.focus();
  };
  const close = () => {
    if (!active) return;
    cleanup(false);
    if (typeof onClose === 'function') onClose();
    if (returnFocus && returnFocus.isConnected && typeof returnFocus.focus === 'function') returnFocus.focus();
  };
  const focusable = () => Array.from(dialog.querySelectorAll(
    'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
  )).filter(el => !el.hidden && el.getAttribute('aria-hidden') !== 'true' && el.getClientRects().length > 0);
  const onKeyDown = event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab' || !isModal) return;
    const items = focusable();
    if (!items.length) {
      event.preventDefault();
      dialog.tabIndex = -1;
      dialog.focus();
      return;
    }
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
      event.preventDefault(); first.focus();
    }
  };

  activeDialogCleanup = cleanup;
  document.addEventListener('keydown', onKeyDown);
  const preferred = opts.initialFocus ? dialog.querySelector(opts.initialFocus) : null;
  (preferred || focusable()[0] || dialog).focus();
  return { close, dispose: () => cleanup(false) };
};

window.MFUI.focusHeading = root => {
  const heading = (root || document.getElementById('app'))?.querySelector('h1, h2');
  if (!heading) return;
  if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
  heading.focus();
};
