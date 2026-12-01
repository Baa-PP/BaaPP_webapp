const DATE_FORMATTER_ES = new Intl.DateTimeFormat('es-MX', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const DATE_TIME_FORMATTER_ES = new Intl.DateTimeFormat('es-MX', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function parseDateInput(value?: string | null): { date: Date | null; raw: string } {
  if (!value) return { date: null, raw: '' };
  const trimmed = value.trim();
  if (!trimmed) return { date: null, raw: '' };
  // Append local midnight for bare ISO dates so es-MX formatting never shifts back a day.
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T00:00:00`
    : trimmed;
  const parsed = new Date(normalized);
  return {
    date: Number.isNaN(parsed.getTime()) ? null : parsed,
    raw: trimmed,
  };
}

export function parseDateMs(value?: string | null): number {
  const { date } = parseDateInput(value);
  return date ? date.getTime() : NaN;
}

export function formatDateEs(
  value?: string | null,
  emptyFallback = '—'
): string {
  const { date, raw } = parseDateInput(value);
  if (!raw) return emptyFallback;
  return date ? DATE_FORMATTER_ES.format(date) : raw;
}

export function formatDateTimeEs(
  value?: string | null,
  emptyFallback = '—'
): string {
  const { date, raw } = parseDateInput(value);
  if (!raw) return emptyFallback;
  return date ? DATE_TIME_FORMATTER_ES.format(date) : raw;
}

export function formatPct(value: number | null | undefined): string {
  return value !== null && value !== undefined && Number.isFinite(value)
    ? `${value.toFixed(1)}%`
    : '—';
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
