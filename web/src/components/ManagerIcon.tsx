import { clubFor, lookFor, type Supporters } from '../lib/supporters';
import { useMediaQuery } from '../lib/useMediaQuery';
import { PlayerAvatar, PlayerFull } from './PlayerAvatar';

const files = import.meta.glob<string>('../assets/managers/*.webp', { eager: true, import: 'default', query: '?url' });
const videos = import.meta.glob<string>('../assets/managers/*.mp4', { eager: true, import: 'default', query: '?url' });
const icon = (name: string) => files[`../assets/managers/${name}.webp`];

interface Props {
  id: number;
  supporters: Supporters;
  size?: number;
}

/** 3D portrait of a league manager; managers without one keep the cartoon. Never used for footballers. */
export function ManagerIcon({ id, supporters, size = 42 }: Props) {
  const src = icon(String(id));
  if (!src) return <PlayerAvatar code={clubFor(supporters, id)?.code ?? null} look={lookFor(supporters, id)} size={size} />;
  return <img className="avatar mgr-icon" src={src} alt="" width={size} height={size} decoding="async" />;
}

/**
 * Large portrait for the "Top of the week" card: a silent coffee-drinking loop. The still portrait (its
 * first frame) shows while it loads, if it cannot play, and under prefers-reduced-motion.
 */
export function ManagerFull({ id, supporters }: Omit<Props, 'size'>) {
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const src = icon(`${id}-full`);
  const video = videos[`../assets/managers/${id}.mp4`];
  if (!src) return <PlayerFull code={clubFor(supporters, id)?.code ?? null} look={lookFor(supporters, id)} />;
  if (video && !reduced) {
    return (
      <video className="potw-fig mgr-full" src={video} poster={src} autoPlay muted loop playsInline disablePictureInPicture aria-hidden="true" tabIndex={-1} />
    );
  }
  return <img className="potw-fig mgr-full" src={src} alt="" decoding="async" />;
}
