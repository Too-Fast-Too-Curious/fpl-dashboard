import { clubFor, lookFor, type Supporters } from '../lib/supporters';
import { PlayerAvatar, PlayerFull } from './PlayerAvatar';

const files = import.meta.glob<string>('../assets/managers/*.webp', { eager: true, import: 'default', query: '?url' });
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

/** Large portrait for the "Top of the week" card. */
export function ManagerFull({ id, supporters }: Omit<Props, 'size'>) {
  const src = icon(`${id}-full`);
  if (!src) return <PlayerFull code={clubFor(supporters, id)?.code ?? null} look={lookFor(supporters, id)} />;
  return <img className="potw-fig mgr-full" src={src} alt="" decoding="async" />;
}
