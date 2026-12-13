import { CloudOff } from 'lucide-react';
import { useT } from '../i18n/I18nProvider';

export function Skeleton() {
  const t = useT();
  return (
    <div className="skeleton" aria-busy="true" aria-live="polite">
      <span className="sr-only">{t('states.loading')}</span>
      <div className="sk sk-title" />
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="sk sk-row" />
      ))}
    </div>
  );
}

export function ErrorState({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <div className="card error" role="alert">
      <CloudOff size={32} aria-hidden="true" />
      <h2>{t('states.error_title')}</h2>
      <p>{t('states.error_body')}</p>
      <button type="button" className="btn" onClick={onRetry}>
        {t('common.retry')}
      </button>
    </div>
  );
}
