export function formatEventDate(date: string | null, time: string | null): string {
  if (!date) return '';
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  const s = new Intl.DateTimeFormat('es-CL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
  const cap = s.charAt(0).toUpperCase() + s.slice(1);
  return time ? `${cap}, ${time} hrs` : cap;
}

export function formatDateTime(d: Date | null): string {
  if (!d) return '';
  return new Intl.DateTimeFormat('es-CL', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: process.env.TZ || 'America/Santiago',
  }).format(d);
}

/** "hace un momento", "hace 5 min", "hace 2 h", "ayer", "hace 3 días" o la fecha. */
export function formatRelative(d: Date | null, now: number = Date.now()): string {
  if (!d) return '';
  const min = Math.floor((now - d.getTime()) / 60000);
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const days = Math.floor(h / 24);
  if (days === 1) return 'ayer';
  if (days < 7) return `hace ${days} días`;
  return `el ${formatDateTime(d)}`;
}
