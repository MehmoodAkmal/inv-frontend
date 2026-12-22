/**
 * Text <-> value for date fields. Values are "YYYY-MM-DD" (or "YYYY-MM" for
 * months); people see and type dd/mm/yyyy (mm/yyyy).
 */
const pad = (n) => String(n).padStart(2, '0');

export const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

function build(year, month, day) {
  if (year < 1900 || month < 1 || month > 12) return null;
  if (day === undefined) return `${year}-${pad(month)}`;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** '' for an empty box, the value for a complete real date, null otherwise. */
export function parseDateText(text, type = 'date') {
  const s = String(text ?? '').trim();
  if (!s) return '';
  let m;
  if (type === 'month') {
    if ((m = /^(\d{4})-(\d{1,2})$/.exec(s))) return build(+m[1], +m[2]);
    m = /^(\d{1,2})[/.-](\d{4})$/.exec(s) || /^(\d{2})(\d{4})$/.exec(s);
    return m ? build(+m[2], +m[1]) : null;
  }
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) return build(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s) || /^(\d{2})(\d{2})(\d{4})$/.exec(s);
  return m ? build(+m[3], +m[2], +m[1]) : null;
}

/** "2026-12-05" -> "05/12/2026", "2026-12" -> "12/2026"; anything else -> ''. */
export function formatDateText(value) {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(String(value ?? ''));
  if (!m) return '';
  return m[3] ? `${m[3]}/${m[2]}/${m[1]}` : `${m[2]}/${m[1]}`;
}
