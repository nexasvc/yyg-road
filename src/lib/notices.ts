export interface Notice {
  id: string;
  enabled: boolean;
  start_at: string;
  end_at: string;
  title: string;
  content: string;
  allow_hide_today: boolean;
  priority: number;
  link_url: string;
  link_text: string;
  content_type?: 'TEXT' | 'IMAGE';
  image_url?: string;
  image_alt?: string;
}

// Sheet wall-clock values always mean Asia/Seoul, regardless of browser timezone.
export function noticeTime(value: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!match) return NaN;
  const [, y, m, d, h, min, sec = '0'] = match;
  const wallClock = Date.UTC(+y, +m - 1, +d, +h, +min, +sec);
  const date = new Date(wallClock);
  if (date.getUTCFullYear() !== +y || date.getUTCMonth() !== +m - 1 || date.getUTCDate() !== +d || +h > 23 || +min > 59 || +sec > 59) return NaN;
  // A minute-precision end includes that entire minute.
  return wallClock - 9 * 3600000;
}

export function koreanDate(now: number): string {
  return new Date(now + 9 * 3600000).toISOString().slice(0, 10);
}

export function safeNoticeLink(value: string): string | null {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

export function activeNotice(notices: Notice[], now: number, hidden: (id: string) => boolean): Notice | undefined {
  return notices.filter(notice => {
    const start = noticeTime(notice.start_at);
    const end = noticeTime(notice.end_at) + (notice.end_at.length === 16 ? 59999 : 999);
    const hasContent = notice.content_type === 'IMAGE' ? !!noticeImageUrl(notice.image_url || '', '/') : !!notice.content;
    return notice.enabled === true && !!notice.id && !!notice.title && hasContent &&
      Number.isFinite(start) && Number.isFinite(end) && start <= end && now >= start && now <= end && !hidden(notice.id);
  }).sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0))[0];
}

export function noticeImageUrl(value: string, base: string): string | null {
  if (/^https?:\/\//i.test(value)) return safeNoticeLink(value);
  // Local images stay in the dedicated public folder, including when hosted under /yyg-road/.
  const filename = value.replace(/^\/?assets\/notices\//, '');
  if (!/^[^/\\?#%:]+\.(webp|png|jpe?g)$/i.test(filename) || filename === '..') return null;
  return `${base}assets/notices/${encodeURIComponent(filename)}`;
}
