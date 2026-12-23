import { useEffect, useState } from 'react';
import { Share2 } from 'lucide-react';
import { useT } from '../i18n/I18nProvider';

/** Link that opens a manager's profile on the latest GW, in the reader's own language. */
export const profileUrl = (id: number) => `${window.location.origin}${window.location.pathname}?p=${id}`;

/** Share the profile link through the system share sheet, or copy it where that is missing. */
export function ProfileShare({ id, team }: { id: number; team: string }) {
  const t = useT();
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(''), 2500);
    return () => clearTimeout(timer);
  }, [note]);

  async function onShare() {
    const url = profileUrl(id);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: team, url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return; // the user closed the share sheet
        console.error('Sharing the profile failed, copying the link instead', err);
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setNote(t('profile.copied'));
    } catch (err) {
      console.error('Could not copy the profile link', err);
      setNote(t('profile.copy_failed'));
    }
  }

  return (
    <>
      <button type="button" className="pf-round" onClick={onShare} aria-label={t('profile.share', { team })}>
        <Share2 size={20} aria-hidden="true" />
      </button>
      <span className="pf-toast" role="status">
        {note}
      </span>
    </>
  );
}
