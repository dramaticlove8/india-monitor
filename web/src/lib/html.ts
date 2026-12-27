import type { Lang } from '../data/types';

/** Escape text before putting it into HTML. Use for every value from data. */
export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Only allow http(s) links from data. Anything else becomes "#". */
export function safeUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '#';
  } catch {
    return '#';
  }
}

const LOCALE: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN' };

/** "27 Dec, 9:15 am IST" — always India time. */
export function formatTime(iso: string, lang: Lang): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  const time = d.toLocaleTimeString(LOCALE[lang], { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  return `${day}, ${time} IST`;
}

/** "1 Feb 2027" */
export function formatDate(isoDate: string, lang: Lang): string {
  const d = new Date(`${isoDate}T12:00:00+05:30`);
  return d.toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}
