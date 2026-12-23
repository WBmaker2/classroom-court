let presenting = false;

export function isPresenting(): boolean {
  return presenting;
}

export function setPresenting(next: boolean): void {
  if (presenting === next) return;
  presenting = next;
  const root = document.documentElement;
  if (next) root.dataset.presenting = 'true';
  else delete root.dataset.presenting;

  const exitButton = document.getElementById('presentation-exit');
  if (exitButton instanceof HTMLElement) {
    exitButton.hidden = !next;
    if (next) exitButton.focus({ preventScroll: true });
  }
  if (!next) {
    const trigger = document.querySelector<HTMLElement>('.app-bar button[aria-label="발표 모드"]');
    trigger?.focus({ preventScroll: true });
  }

  window.dispatchEvent(new CustomEvent('cc:presentation-changed', { detail: { presenting: next } }));
}

export function togglePresenting(): void {
  setPresenting(!presenting);
}
