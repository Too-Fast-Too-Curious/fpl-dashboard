import { useT } from '../i18n/I18nProvider';

interface Props {
  id: number;
  team: string;
  onProfile: (managerId: number) => void;
}

/**
 * Transparent button laid over a manager's picture (placed in CSS). A sibling of the row button, because buttons
 * cannot be nested.
 */
export function ProfileButton({ id, team, onProfile }: Props) {
  const t = useT();
  return (
    <button
      type="button"
      className="pf-open"
      data-pf-row={id}
      aria-haspopup="dialog"
      aria-label={t('profile.open', { team })}
      onClick={() => onProfile(id)}
    />
  );
}
