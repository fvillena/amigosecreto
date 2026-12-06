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
    timeZone: process.env.TZ || 'America/Santiago',
  }).format(d);
}
