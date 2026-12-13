import type { Zone } from '../lib/league';

export const ZONES: Record<Zone, { label: string; sub: string }> = {
  win: { label: 'กินฟรี', sub: 'TOP 3' },
  even: { label: 'เสมอตัว', sub: 'MID TABLE' },
  lose: { label: 'จ่าย', sub: 'RELEGATION' },
};

export const ZONE_ORDER: Zone[] = ['win', 'even', 'lose'];
