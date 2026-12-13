import { useState } from 'react';
import { Share2 } from 'lucide-react';
import { useT } from '../i18n/I18nProvider';
import type { RankedRow } from '../lib/league';
import { shareCard, shareFileName, type DrawOp, type ShareCard, type ShareFont } from '../lib/shareCard';
import { clubFor, type Supporters } from '../lib/supporters';
import { kitFor } from './kits';
import './shareButton.css';

interface Props {
  gw: number;
  rows: readonly RankedRow[];
  live: boolean;
  leagueName: string;
  supporters: Supporters;
}

/** Used when the CSS variables cannot be read; same stacks as styles.css. */
const FALLBACK_FONTS: Record<ShareFont, string> = {
  main: "'Kanit', system-ui, -apple-system, 'Segoe UI', sans-serif",
  cond: "'Barlow Condensed', 'Kanit', 'Arial Narrow', sans-serif",
};

/** The app's font stacks (they differ for Japanese), read from the root element. */
function fontStacks(): Record<ShareFont, string> {
  const css = getComputedStyle(document.documentElement);
  return {
    main: css.getPropertyValue('--font').trim() || FALLBACK_FONTS.main,
    cond: css.getPropertyValue('--font-cond').trim() || FALLBACK_FONTS.cond,
  };
}

/** Wait for every weight the card uses, so the first paint is not in a fallback font. */
async function loadFonts(card: ShareCard): Promise<void> {
  if (!document.fonts?.load) return;
  // One request per font and weight, with all the text drawn in it, so the browser fetches every
  // subset (Thai, Latin) those characters need.
  const samples = new Map<string, string>();
  for (const op of card.ops) {
    if (op.kind !== 'text') continue;
    const spec = `${op.weight} 40px '${op.font === 'main' ? 'Kanit' : 'Barlow Condensed'}'`;
    samples.set(spec, (samples.get(spec) ?? '') + op.text);
  }
  // A font that fails to load is not fatal: the stack's fallback font is used.
  await Promise.all([...samples].map(([spec, text]) => document.fonts.load(spec, text).catch(() => [])));
}

function paintOp(ctx: CanvasRenderingContext2D, op: DrawOp, fonts: Record<ShareFont, string>): void {
  ctx.fillStyle = op.color;
  if (op.kind === 'rect') {
    ctx.beginPath();
    if (op.radius > 0 && typeof ctx.roundRect === 'function') ctx.roundRect(op.x, op.y, op.w, op.h, op.radius);
    else ctx.rect(op.x, op.y, op.w, op.h);
    ctx.fill();
    return;
  }
  ctx.font = `${op.weight} ${op.size}px ${fonts[op.font]}`;
  ctx.textAlign = op.align;
  ctx.textBaseline = 'middle';
  ctx.fillText(op.text, op.x, op.y, op.maxW);
}

async function renderPng(card: ShareCard): Promise<Blob> {
  await loadFonts(card);
  const canvas = document.createElement('canvas');
  canvas.width = card.width;
  canvas.height = card.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  const fonts = fontStacks();
  for (const op of card.ops) paintOp(ctx, op, fonts);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('canvas.toBlob gave no image'))), 'image/png');
  });
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke after the click has been handled.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

const isAbort = (err: unknown) => err instanceof DOMException && err.name === 'AbortError';

/** Share the GW result card as a PNG through the system share sheet, or download it where that is missing. */
export function ShareButton({ gw, rows, live, leagueName, supporters }: Props) {
  const t = useT();
  const [busy, setBusy] = useState(false);

  async function onShare() {
    if (busy) return;
    setBusy(true);
    try {
      const card = shareCard({
        rows,
        gw,
        live,
        leagueName,
        t,
        kitOf: (id) => {
          const club = clubFor(supporters, id);
          return club ? kitFor(club.code).kit : null;
        },
      });
      const blob = await renderPng(card);
      const file = new File([blob], shareFileName(gw), { type: 'image/png' });
      if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: t('share.title', { league: leagueName, gw }) });
          return;
        } catch (err) {
          if (isAbort(err)) return; // the user closed the share sheet
          console.error('Sharing the GW image failed, downloading it instead', err);
        }
      }
      download(blob, file.name);
    } catch (err) {
      console.error('Could not make the GW image', err);
    } finally {
      setBusy(false);
    }
  }

  if (rows.length === 0) return null;
  return (
    <button
      type="button"
      className="icon-btn share-btn"
      onClick={onShare}
      disabled={busy}
      aria-busy={busy}
      aria-label={t('share.aria', { gw })}
      title={t('share.aria', { gw })}
    >
      <Share2 size={18} aria-hidden="true" />
      <span>{t('share.button')}</span>
    </button>
  );
}
