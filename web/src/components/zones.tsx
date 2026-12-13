import type { TFn } from '../i18n/I18nProvider';
import type { Zone } from '../lib/league';

export const ZONE_ORDER: Zone[] = ['win', 'even', 'lose'];

/** Zone name and its small English tag, in the language of `t`. */
export function zoneText(zone: Zone, t: TFn): { label: string; sub: string } {
  switch (zone) {
    case 'win':
      return { label: t('zone.win'), sub: t('zone.win_sub') };
    case 'even':
      return { label: t('zone.even'), sub: t('zone.even_sub') };
    case 'lose':
      return { label: t('zone.lose'), sub: t('zone.lose_sub') };
  }
}
