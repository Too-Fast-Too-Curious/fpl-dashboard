import { useState, type ReactNode } from 'react';
import { badgeUrl, photoUrl, PL_ASSETS } from '../lib/plAssets';

interface Props {
  kind: 'photo' | 'badge';
  /** Player code for photos, team code for badges. */
  code: number | null | undefined;
  /** Shown when PL_ASSETS is off, the code is missing, or the image fails to load. */
  fallback: ReactNode;
  width?: number;
  height?: number;
  className?: string;
  /** Leave empty when the name is shown next to the image. */
  alt?: string;
}

export function PlImage({ kind, code, fallback, width, height, className, alt = '' }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!PL_ASSETS || code == null) return <>{fallback}</>;
  const src = kind === 'photo' ? photoUrl(code) : badgeUrl(code);
  if (failed === src) return <>{fallback}</>;
  const w = width ?? (kind === 'photo' ? 40 : 24);
  const h = height ?? w;
  return (
    <img
      className={className}
      src={src}
      alt={alt}
      width={w}
      height={h}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(src)}
    />
  );
}
