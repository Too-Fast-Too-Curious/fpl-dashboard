/**
 * Generic kit colors for the cartoon players. Not official kits: flat club colors only.
 * Unknown club codes (or no club) use the neutral grey kit.
 * `collar` also colours the cuffs, sock bands and shorts hem. `stripes` (optional) draws vertical
 * shirt stripes in that colour; absent means a plain shirt.
 */
export interface Kit {
  kit: string;
  sleeve: string;
  collar: string;
  shorts: string;
  socks: string;
  stripes?: string;
}

const KITS: Record<string, Kit> = {
  LIV: { kit: '#C8102E', sleeve: '#C8102E', collar: '#FFFFFF', shorts: '#C8102E', socks: '#C8102E' },
  MUN: { kit: '#DA291C', sleeve: '#DA291C', collar: '#111111', shorts: '#FFFFFF', socks: '#111111' },
  ARS: { kit: '#EF0107', sleeve: '#FFFFFF', collar: '#FFFFFF', shorts: '#FFFFFF', socks: '#FFFFFF' },
};

export const NEUTRAL_KIT: Kit = { kit: '#6B7280', sleeve: '#6B7280', collar: '#D1D5DB', shorts: '#4B5563', socks: '#4B5563' };

export function kitFor(code: string | null | undefined): Kit {
  return code && Object.hasOwn(KITS, code) ? KITS[code]! : NEUTRAL_KIT;
}
