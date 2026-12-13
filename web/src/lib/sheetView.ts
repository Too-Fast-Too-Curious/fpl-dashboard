export type SheetView = 'lineup' | 'list';

/** `?sv=list` selects the list; anything else (or no param) is the default lineup. */
export function parseSheetView(search: string): SheetView {
  return new URLSearchParams(search).get('sv') === 'list' ? 'list' : 'lineup';
}

/** Query string (no "?") with sv set for the list and removed for the default lineup. Other params are kept. */
export function applySheetView(search: string, view: SheetView): string {
  const p = new URLSearchParams(search);
  if (view === 'list') p.set('sv', 'list');
  else p.delete('sv');
  return p.toString();
}

/** Roving-tabindex keyboard: the tab to move to for a key, or null when the key is not handled. */
export function nextTabIndex(key: string, current: number, count: number): number | null {
  if (key === 'ArrowRight') return (current + 1) % count;
  if (key === 'ArrowLeft') return (current - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}
