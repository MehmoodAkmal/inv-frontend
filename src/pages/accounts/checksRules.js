/**
 * Pure helpers for the Checks page (owner, read only). Amounts are rupees.
 * Nothing here fetches. Step 3d adds checks to `period` and `sources`: they
 * already sit in SECTIONS and answer "skipped / not_available_yet" until then.
 */

/** The sections, run one after another (each is its own request). */
export const SECTIONS = ['books', 'drawer', 'period', 'sources'];

/** Plain groups for the cards. A check not listed here goes to `other`. */
export const GROUPS = [
  { key: 'balance', checks: ['balanced', 'hoAccount', 'partitions', 'sheet', 'branchSum'] },
  { key: 'records', checks: ['ar', 'ap', 'inventory', 'transit'] },
  { key: 'drawer', checks: ['drawer'] },
];
const OTHER_GROUP = 'other';

/** `branchSum` rows carry a label instead of a branch name. */
const BRANCH_SUM_LABELS = { 'net assets': 'netAssets', equity: 'equity', profit: 'profit' };

/** Rows shown on screen per card; the copied report always has them all. */
export const MAX_ROWS = 20;

export const emptySections = () => Object.fromEntries(SECTIONS.map((s) => [s, { status: 'idle' }]));

/** The section's answer: not started / opening pending / skipped / ready. */
export function sectionKind(data) {
  if (!data) return 'none';
  if (data.started === false) return data.openingPending ? 'pending' : 'notStarted';
  if (data.status === 'skipped') return data.reason === 'not_available_yet' ? 'comingSoon' : 'skipped';
  return 'ready';
}

/** The first "not started" or "opening pending" answer decides the page state; null when started. */
export function startState(sections) {
  for (const s of SECTIONS) {
    const k = sectionKind(sections[s]?.data);
    if (k === 'pending' || k === 'notStarted') return k;
  }
  return null;
}

/** The badge of one check: { key, variant }. */
export function checkBadge(check) {
  if (check.status === 'too_slow') return { key: 'tooSlow', variant: 'warning' };
  if (check.status === 'ok' || check.ok) return { key: 'ok', variant: 'success' };
  return check.severity === 'warn' ? { key: 'needsLook', variant: 'warning' } : { key: 'failed', variant: 'danger' };
}

/** Every check of every finished section, with its section key. */
export function allChecks(sections) {
  return SECTIONS.flatMap((s) => (sections[s]?.data?.checks ?? []).map((check) => ({ ...check, section: s })));
}

/**
 * The banner: 'fail' when an error-severity check failed (books and records
 * disagree); 'look' with a count when something needs a look (a warning, a check
 * that took too long, or a section that could not be asked); otherwise 'ok'.
 */
export function summarize(sections) {
  const checks = allChecks(sections);
  const failed = checks.filter((c) => c.status === 'fail' && c.severity !== 'warn').length;
  const look =
    checks.filter((c) => c.status === 'too_slow' || (c.status === 'fail' && c.severity === 'warn')).length +
    SECTIONS.filter((s) => sections[s]?.status === 'error').length;
  if (failed) return { level: 'fail', failed, look };
  if (look) return { level: 'look', failed, look };
  return { level: 'ok', failed, look };
}

/** Which group a check belongs to, and the checks per group in the groups' order. */
export function groupChecks(checks) {
  const groups = GROUPS.map((g) => ({ key: g.key, checks: g.checks.map((k) => checks.find((c) => c.key === k)).filter(Boolean) }));
  const known = new Set(GROUPS.flatMap((g) => g.checks));
  const rest = checks.filter((c) => !known.has(c.key));
  if (rest.length) groups.push({ key: OTHER_GROUP, checks: rest });
  return groups.filter((g) => g.checks.length);
}

/** The label of a row: Head office for null, a translated label for the branchSum rows, else the name. */
export function rowLabel(check, row, t) {
  if (check.key === 'branchSum') {
    const k = BRANCH_SUM_LABELS[String(row.branchName ?? '').toLowerCase()];
    return k ? t(`ledger.checks.branchSum.${k}`) : row.branchName ?? '';
  }
  return row.branchName == null || row.branchName === '' ? t('ledger.branch.head') : row.branchName;
}

/** Which words explain a check: 'tooSlow' | 'wait' | 'support' | 'none'. */
export function hintOf(check) {
  if (check.status === 'too_slow') return 'tooSlow';
  if (check.status === 'ok' || check.ok) return 'none';
  return check.hint === 'wait' ? 'wait' : 'support';
}

const num = (v) => (v == null ? '-' : String(v));

/**
 * The plain text for support. English on purpose (support reads it), no
 * tokens or secrets: only the shop name, times, results and raw `problems`.
 */
export function buildReport({ shop, now = new Date(), sections }) {
  const lines = ['Dukaan Plus - ledger checks report'];
  if (shop) lines.push(`Shop: ${shop}`);
  lines.push(`Created: ${now.toISOString()}`, '');
  for (const s of SECTIONS) {
    const r = sections[s];
    if (!r || r.status === 'idle') continue;
    if (r.status === 'error') {
      lines.push(`Section ${s}: request failed (${r.error?.response?.status ?? 'network'})`, '');
      continue;
    }
    const d = r.data ?? {};
    if (d.started === false) {
      lines.push(`Section ${s}: ledger ${d.openingPending ? 'opening pending' : 'not started'}`, '');
      continue;
    }
    lines.push(`Section ${s}: ${d.status}${d.reason ? ` (${d.reason})` : ''}, ${d.durationMs ?? 0} ms, ran at ${d.ranAt ?? '-'}`);
    for (const c of d.checks ?? []) {
      lines.push(`- ${c.key}: ${c.status} (${c.severity}) books=${num(c.books)} documents=${num(c.documents)} difference=${num(c.difference)}`);
      if (c.status !== 'ok') {
        for (const row of c.rows ?? []) {
          lines.push(`    row ${row.branchName ?? 'Head office'}${row.branchId ? ` [${row.branchId}]` : ''}: books=${num(row.books)} documents=${num(row.documents)} difference=${num(row.difference)}`);
        }
        for (const p of c.problems ?? []) lines.push(`    problem: ${p}`);
      }
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}

/** The latest `ranAt` of all finished sections (ISO text) or null. */
export function checkedAt(sections) {
  const times = SECTIONS.map((s) => sections[s]?.data?.ranAt).filter(Boolean).sort();
  return times.length ? times[times.length - 1] : null;
}
