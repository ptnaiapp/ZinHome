export function formatDateDDMMYY(value: unknown, fallback = '—'): string {
  if (value === null || value === undefined || value === '') return fallback;

  // Firestore Timestamp ({ toDate(): Date })
  if (typeof value === 'object' && value !== null) {
    const maybeTs = value as { toDate?: unknown; seconds?: unknown };
    if (typeof maybeTs.toDate === 'function') {
      try {
        const dt = maybeTs.toDate() as Date;
        if (dt instanceof Date && !Number.isNaN(dt.getTime())) {
          return formatDateObjectDDMMYY(dt);
        }
      } catch {
        return fallback;
      }
    }
    if (typeof maybeTs.seconds === 'number' && Number.isFinite(maybeTs.seconds)) {
      const dt = new Date(maybeTs.seconds * 1000);
      if (!Number.isNaN(dt.getTime())) {
        return formatDateObjectDDMMYY(dt);
      }
    }
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? fallback : formatDateObjectDDMMYY(value);
    }
    return fallback;
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return fallback;
    const dt = new Date(value);
    return Number.isNaN(dt.getTime()) ? fallback : formatDateObjectDDMMYY(dt);
  }

  if (typeof value !== 'string') return fallback;

  const trimmed = value.trim();
  if (!trimmed) return fallback;

  // Date-only ISO: YYYY-MM-DD (avoid timezone shift)
  const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoDateOnly) {
    const year2 = isoDateOnly[1].slice(-2);
    return `${isoDateOnly[3]}/${isoDateOnly[2]}/${year2}`;
  }

  // Full ISO datetime: YYYY-MM-DDTHH:mm...
  if (/^\d{4}-\d{2}-\d{2}[T\s]/.test(trimmed)) {
    const ts = Date.parse(trimmed);
    if (!Number.isNaN(ts)) {
      return formatDateObjectDDMMYY(new Date(ts));
    }
    const isoPrefix = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
    if (isoPrefix) {
      return `${isoPrefix[3]}/${isoPrefix[2]}/${isoPrefix[1].slice(-2)}`;
    }
  }

  // DD/MM/YYYY or D/M/YYYY
  const dmy4 = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (dmy4) {
    return `${dmy4[1].padStart(2, '0')}/${dmy4[2].padStart(2, '0')}/${dmy4[3].slice(-2)}`;
  }

  // DD/MM/YY or D/M/YY
  const dmy2 = /^(\d{1,2})\/(\d{1,2})\/(\d{2})$/.exec(trimmed);
  if (dmy2) {
    return `${dmy2[1].padStart(2, '0')}/${dmy2[2].padStart(2, '0')}/${dmy2[3]}`;
  }

  // DD-MM-YYYY
  const dmyDash = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(trimmed);
  if (dmyDash) {
    return `${dmyDash[1].padStart(2, '0')}/${dmyDash[2].padStart(2, '0')}/${dmyDash[3].slice(-2)}`;
  }

  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    return formatDateObjectDDMMYY(new Date(parsed));
  }

  return fallback;
}

function formatDateObjectDDMMYY(dt: Date): string {
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yy = String(dt.getFullYear()).slice(-2);
  return `${dd}/${mm}/${yy}`;
}

export function formatDateTimeDDMMYY(value: unknown, fallback = '—'): string {
  if (value === null || value === undefined || value === '') return fallback;

  let dt: Date | null = null;
  if (value instanceof Date) {
    dt = Number.isNaN(value.getTime()) ? null : value;
  } else if (typeof value === 'object' && value !== null) {
    const maybeTs = value as { toDate?: unknown; seconds?: unknown };
    if (typeof maybeTs.toDate === 'function') {
      try {
        const candidate = maybeTs.toDate() as Date;
        if (candidate instanceof Date && !Number.isNaN(candidate.getTime())) {
          dt = candidate;
        }
      } catch {
        dt = null;
      }
    } else if (typeof maybeTs.seconds === 'number' && Number.isFinite(maybeTs.seconds)) {
      const candidate = new Date(maybeTs.seconds * 1000);
      if (!Number.isNaN(candidate.getTime())) dt = candidate;
    }
  } else if (typeof value === 'number' && Number.isFinite(value)) {
    const candidate = new Date(value);
    if (!Number.isNaN(candidate.getTime())) dt = candidate;
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return fallback;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return formatDateDDMMYY(trimmed, fallback);
    }
    const ts = Date.parse(trimmed);
    if (!Number.isNaN(ts)) {
      dt = new Date(ts);
    }
  }

  if (!dt) return fallback;
  const hh = String(dt.getHours()).padStart(2, '0');
  const mi = String(dt.getMinutes()).padStart(2, '0');
  return `${hh}:${mi} ${formatDateObjectDDMMYY(dt)}`;
}

export function formatDatesInTextDDMMYY(text?: string | null): string {
  if (!text) return '';
  return text
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_m, y: string, mo: string, d: string) => {
      return `${d}/${mo}/${y.slice(-2)}`;
    })
    .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (_m, d: string, mo: string, y: string) => {
      return `${d.padStart(2, '0')}/${mo.padStart(2, '0')}/${y.slice(-2)}`;
    });
}
