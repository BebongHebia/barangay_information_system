/**
 * Triggers window.print() while isolating an active `.print-modal-overlay` so only
 * the printable certificate, summon, verdict, or ID card is rendered onto paper.
 */
export function triggerModalPrint(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  document.body.classList.add('print-modal-active');

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.body.classList.remove('print-modal-active');
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup);

  // Allow CSS layout to apply before opening the print dialog
  window.setTimeout(() => {
    try {
      window.print();
    } finally {
      // Fallback cleanup in case an embedded browser does not fire afterprint
      window.setTimeout(cleanup, 1200);
    }
  }, 60);
}
