import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useT, type StringKey, type TFn } from '../i18n/I18nProvider';
import { useGwFile, type GwFile } from '../lib/gwFile';
import type { RankedRow } from '../lib/league';
import { squadView, type SquadRow, type SquadView, type TransferRow } from '../lib/squad';
import { armband, autosubMark, hasBench, headerScore, pointsText, shownPoints } from '../lib/squadSheet';
import { clubFor, lookFor, type Supporters } from '../lib/supporters';
import { ClubShirt } from './ClubShirt';
import { PlayerAvatar } from './PlayerAvatar';
import { PlImage } from './PlImage';
import { PlayerPoints } from './PlayerPoints';
import { LineupPitch, type OnPick } from './LineupPitch';
import { PlayerDetailDialog } from './PlayerDetail';
import './squadSheet.css';
import { applySheetView, nextTabIndex, parseSheetView, type SheetView } from '../lib/sheetView';

interface Props {
  gw: number;
  row: RankedRow;
  supporters: Supporters;
  onClose: () => void;
}

const SWIPE_CLOSE_PX = 80;
const FOCUSABLE = 'a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])';

export function SquadSheet({ gw, row, supporters, onClose }: Props) {
  const t = useT();
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [attempt, setAttempt] = useState(0);
  const file = useGwFile(gw, attempt);
  const view: SquadView | null = file.state === 'ready' && file.file ? squadView(file.file, row.id) : null;
  const state = file.state === 'ready' && !view ? 'missing' : file.state;
  const club = clubFor(supporters, row.id);
  const score = headerScore(row, view);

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
          : document.querySelector<HTMLElement>(`[data-sq-row="${row.id}"]`);
      back?.focus();
    };
    // This effect must run once per mount (and again only for another manager): re-running it would redo the
    // focus move, the inert/scroll-lock setup and the opener capture (the opener would then be the close button).
    // onClose is read from the closure of that run; the parent passes a stable callback (closeSheet).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.id]);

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

  return createPortal(
    <div className="sq-root">
      <div className="sq-backdrop" onClick={onClose} aria-hidden="true" data-testid="sq-backdrop" />
      <div ref={sheetRef} className="sq-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div
          className="sq-grab"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onCancel}
          aria-hidden="true"
        >
          <span />
        </div>
        <header className="sq-head">
          {club ? <ClubShirt club={club} size={38} /> : <PlayerAvatar code={null} look={lookFor(supporters, row.id)} size={38} />}
          <div className="sq-who">
            <h2 id={titleId} className="sq-title">
              <span className="sq-team">{row.team_name}</span>
              {view?.chipLabel && (
                <abbr className="sq-chip" title={chipName(view.chip, t)} aria-label={chipName(view.chip, t)}>
                  {view.chipLabel}
                </abbr>
              )}
            </h2>
            <p className="sq-sub">
              {t('sq.sub', { player: row.player_name, gw })}
            </p>
          </div>
          <div className="sq-score num">
            <b aria-label={t('sq.net_aria', { net: score.net })}>{score.net}</b>
            <span>
              {t('common.raw')} {score.raw}
              {score.hit > 0 && <span className="sq-head-hit"> · {pointsText(-score.hit)}</span>}
            </span>
          </div>
          <button ref={closeRef} type="button" className="sq-close" onClick={onClose} aria-label={t('common.close')}>
            <X size={22} aria-hidden="true" />
          </button>
        </header>
        <div className="sq-body">
          {state === 'loading' && <SheetSkeleton />}
          {state === 'missing' && <p className="sq-note">{t('sq.missing')}</p>}
          {state === 'error' && (
            <div className="sq-note" role="alert">
              <p>{t('sq.error')}</p>
              <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>
                {t('common.retry')}
              </button>
            </div>
          )}
          {view && file.file && <SquadList view={view} file={file.file} supporters={supporters} />}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function chipName(chip: SquadView['chip'], t: TFn): string {
  switch (chip) {
    case 'bboost':
      return t('chip.bboost');
    case '3xc':
      return t('chip.3xc');
    case 'freehit':
      return t('chip.freehit');
    case 'wildcard':
      return t('chip.wildcard');
    case 'manager':
      return t('chip.manager');
    default:
      return '';
  }
}

function SheetSkeleton() {
  const t = useT();
  return (
    <div aria-busy="true" aria-live="polite" className="sq-skel">
      <span className="sr-only">{t('sq.loading')}</span>
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i} className="sk sq-sk-row" />
      ))}
    </div>
  );
}

function Photo({ code, fallbackKey, supporters }: { code: number | null; fallbackKey: number; supporters: Supporters }) {
  return (
    <PlImage
      kind="photo"
      code={code}
      width={32}
      height={32}
      className="sq-photo"
      fallback={<PlayerAvatar code={null} look={lookFor(supporters, fallbackKey)} size={32} />}
    />
  );
}

/** Remembered for the session so reopening another manager keeps the chosen view. */
let sessionView: SheetView | null = null;

const TABS: { id: SheetView; label: StringKey }[] = [
  { id: 'lineup', label: 'sq.tab_lineup' },
  { id: 'list', label: 'sq.tab_list' },
];

function SquadList({ view, file, supporters }: { view: SquadView; file: GwFile; supporters: Supporters }) {
  const t = useT();
  const baseId = useId();
  const [detail, setDetail] = useState<{ row: SquadRow; bench: boolean } | null>(null);
  const onPick: OnPick = (row, bench) => setDetail({ row, bench });
  const [sv, setSv] = useState<SheetView>(() =>
    window.location.search.includes('sv=') ? parseSheetView(window.location.search) : (sessionView ?? 'lineup'),
  );
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // Browser back/forward changes ?sv= while the sheet is open: follow the URL.
  useEffect(() => {
    const onPop = () => setSv(parseSheetView(window.location.search));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  // A list chosen earlier in the session must also show in the URL of a newly opened sheet. A layout effect, so it
  // cannot run late, after a close has already removed `m` and `sv`, and put `sv` back.
  useLayoutEffect(() => {
    if (sv === 'list' && parseSheetView(window.location.search) !== 'list') {
      const qs = applySheetView(window.location.search, 'list');
      window.history.replaceState(window.history.state, '', `${window.location.pathname}?${qs}${window.location.hash}`);
    }
    // Mount only: later changes go through choose().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const choose = (next: SheetView) => {
    sessionView = next;
    setSv(next);
    const qs = applySheetView(window.location.search, next);
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`);
  };
  const onKey = (e: ReactKeyboardEvent, i: number) => {
    const n = nextTabIndex(e.key, i, TABS.length);
    if (n === null) return;
    e.preventDefault();
    choose(TABS[n]!.id);
    tabRefs.current[n]?.focus();
  };
  const hasTransfers = view.transfersIn.length > 0 || view.transfersOut.length > 0;
  return (
    <>
      <div className="sv-tabs" role="tablist" aria-label={t('sq.tabs_label')}>
        {TABS.map((tab, i) => (
          <button
            key={tab.id}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${baseId}-tab-${tab.id}`}
            aria-selected={sv === tab.id}
            aria-controls={`${baseId}-panel`}
            tabIndex={sv === tab.id ? 0 : -1}
            className="sv-tab"
            onClick={() => choose(tab.id)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {t(tab.label)}
          </button>
        ))}
      </div>
      <div role="tabpanel" tabIndex={0} id={`${baseId}-panel`} aria-labelledby={`${baseId}-tab-${sv}`} className="sv-panel">
        {sv === 'lineup' ? (
          <LineupPitch view={view} supporters={supporters} onPick={onPick} />
        ) : (
          <ListView view={view} supporters={supporters} onPick={onPick} />
        )}
      </div>
      {hasTransfers && (
        <section className="sq-sec" aria-label={t('sq.transfers')}>
          <h3 className="sq-h">
            <span>{t('sq.transfers')}</span>
            {view.hitLabel && (
              <span className="sq-hit num" aria-label={t('sq.hit_aria', { hit: view.hit })}>
                {view.hitLabel}
              </span>
            )}
          </h3>
          <ul className="sq-list">
            {view.transfersIn.map((tr) => (
              <TransferItem key={`i${tr.el}`} tr={tr} dir="in" supporters={supporters} />
            ))}
            {view.transfersOut.map((tr) => (
              <TransferItem key={`o${tr.el}`} tr={tr} dir="out" supporters={supporters} />
            ))}
          </ul>
        </section>
      )}
      {detail && (
        <PlayerDetailDialog
          file={file}
          el={detail.row.el}
          pick={detail}
          supporters={supporters}
          onClose={() => setDetail(null)}
        />
      )}
    </>
  );
}

function ListView({ view, supporters, onPick }: { view: SquadView; supporters: Supporters; onPick: OnPick }) {
  const t = useT();
  return (
    <>
      <section className="sq-sec" aria-label={t('sq.xi')}>
        <h3 className="sq-h">
          <span>{hasBench(view) ? t('sq.xi') : t('sq.xi_bench_boost')}</span>
        </h3>
        {view.xi.map(
          (g) =>
            g.rows.length > 0 && (
              <div key={g.pos}>
                <h4 className="sq-pos" lang="en">
                  {g.label}
                </h4>
                <ul className="sq-list">
                  {g.rows.map((r) => (
                    <PlayerItem key={r.el} r={r} bench={false} supporters={supporters} onPick={onPick} />
                  ))}
                </ul>
              </div>
            ),
        )}
      </section>
      {hasBench(view) && (
        <section className="sq-sec sq-bench" aria-label={t('sq.bench')}>
          <h3 className="sq-h">
            <span>{t('sq.bench')}</span>
          </h3>
          <ul className="sq-list">
            {view.bench.map((r) => (
              <PlayerItem key={r.el} r={r} bench supporters={supporters} onPick={onPick} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function TransferItem({ tr, dir, supporters }: { tr: TransferRow; dir: 'in' | 'out'; supporters: Supporters }) {
  const t = useT();
  const posLabel = ['', 'GK', 'DEF', 'MID', 'FWD'][tr.pos] ?? '';
  return (
    <li className={`sq-p sq-t-${dir}`}>
      <span className="sq-sign" aria-hidden="true">
        {dir === 'in' ? '+' : '−'}
      </span>
      <Photo code={tr.code} fallbackKey={tr.el} supporters={supporters} />
      <span className="sq-name">
        <span className="sq-nm">
          <span className="sr-only">{t(dir === 'in' ? 'sq.transfer_in' : 'sq.transfer_out')} </span>
          {tr.name}
        </span>
        <span className="sq-meta" lang="en">
          {posLabel}
        </span>
      </span>
      <span className="sq-pts num">
        <PlayerPoints text={pointsText(tr.pts)} played={tr.played} />
      </span>
    </li>
  );
}

function PlayerItem({
  r,
  bench,
  supporters,
  onPick,
}: {
  r: SquadRow;
  bench: boolean;
  supporters: Supporters;
  onPick: OnPick;
}) {
  const t = useT();
  const band = armband(r);
  const mark = autosubMark(r.autosub, t);
  const cls = ['sq-p'];
  if (r.autosub === 'out') cls.push('sq-out');
  if (bench && r.autosub !== 'in') cls.push('sq-dim');
  return (
    <li className="sq-li">
      <button type="button" className={cls.join(' ')} data-pd-el={r.el} onClick={() => onPick(r, bench)}>
        <Photo code={r.code} fallbackKey={r.el} supporters={supporters} />
        <span className="sq-name">
          <span className="sq-nm">{r.name}</span>
          <span className="sq-meta">
            <span lang="en">{r.teamShort ?? ''}</span>
            {mark && (
              <span className={`sq-sub-mark sq-sub-${r.autosub}`}>
                <span aria-hidden="true">{mark.glyph}</span>
                <span className="sr-only">{mark.label}</span>
              </span>
            )}
          </span>
        </span>
        {band.badge && (
          <span className="sq-arm">
            <span className={`sq-badge sq-badge-${band.badge}`} aria-label={band.badge === 'C' ? t('sq.captain') : t('sq.vice')}>
              {band.badge}
            </span>
            {band.mult && <span className="sq-mult num">{band.mult}</span>}
          </span>
        )}
        <span className="sq-pts num">
          <PlayerPoints text={pointsText(shownPoints(r, bench))} played={r.played} />
        </span>
      </button>
    </li>
  );
}
