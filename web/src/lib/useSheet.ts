import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';

const SWIPE_CLOSE_PX = 80;
const FOCUSABLE = 'a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])';

/**
 * Behaviour shared by the bottom sheets (squad, profile). `returnTo` selects the element that gets the focus back
 * when the sheet was opened by a deep link. `onClose` must be stable.
 */
export function useSheet(onClose: () => void, returnTo: string) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Modal behaviour: inert background, scroll lock, focus in and back out, Escape, Tab trap.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const bg = [...document.querySelectorAll<HTMLElement>('.app-header, main')];
    bg.forEach((el) => (el.inert = true));
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = [...(sheetRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (!sheetRef.current?.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      bg.forEach((el) => (el.inert = false));
      document.body.style.overflow = prevOverflow;
      const back =
        opener && opener !== document.body && opener.isConnected
          ? opener
          : document.querySelector<HTMLElement>(returnTo);
      back?.focus();
    };
    // This effect must run once per mount: re-running it would redo the
    // focus move, the inert/scroll-lock setup and the opener capture (the opener would then be the close button).
    // onClose is read from the closure of that run; the parent passes a stable callback (closeSheet).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swipe down on the handle: drag with the finger, close past the threshold.
  const drag = useRef<{ y: number; id: number } | null>(null);
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    drag.current = { y: e.clientY, id: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (sheetRef.current) sheetRef.current.style.transition = 'none';
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !sheetRef.current) return;
    sheetRef.current.style.transform = `translateY(${Math.max(0, e.clientY - d.y)}px)`;
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const el = sheetRef.current;
    if (e.clientY - d.y > SWIPE_CLOSE_PX) {
      onClose();
      return;
    }
    if (el) {
      el.style.transition = '';
      el.style.transform = '';
    }
  };
  const onCancel = () => {
    drag.current = null;
    const el = sheetRef.current;
    if (el) {
      el.style.transition = '';
      el.style.transform = '';
    }
  };

  return {
    sheetRef,
    closeRef,
    grab: { onPointerDown: onDown, onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onCancel },
  };
}
