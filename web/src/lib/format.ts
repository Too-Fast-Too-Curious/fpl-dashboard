const timeFmt = new Intl.DateTimeFormat('th-TH', {
  timeZone: 'Asia/Bangkok',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function formatUpdated(d: Date): string {
  return timeFmt.format(d);
}

export function formatSigned(n: number): string {
  return `${n > 0 ? '+' : ''}${n}`;
}

export function formatBalance(n: number): string {
  return `${formatSigned(n)} แก้ว`;
}
