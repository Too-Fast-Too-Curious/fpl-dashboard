import { useT } from '../i18n/I18nProvider';

/** Text shown instead of points for a player whose team has not started a match in the GW. */
export const NOT_PLAYED = '-';

/** A player's GW points, or a "-" with a spoken name when the player has not played yet. */
export function PlayerPoints({ text, played }: { text: string | number; played: boolean }) {
  const t = useT();
  if (played) return <>{text}</>;
  return (
    <>
      <span aria-hidden="true">{NOT_PLAYED}</span>
      <span className="sr-only">{t('common.not_played')}</span>
    </>
  );
}
