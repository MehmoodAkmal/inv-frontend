/**
 * Pure helpers for the Checks page (owner, read only). Amounts are rupees.
 * Nothing here fetches. `period` and `sources` take the chosen scope; a section
 * that still answers "skipped / not_available_yet" shows "Coming soon".
 */
import { toApiType } from '../reports/reportState';
import { round2 } from './ledgerRules';

/** The sections, run one after another (each is its own request). */
export const SECTIONS = ['books', 'drawer', 'period', 'sources'];

/** Plain groups for the cards. A check not listed here goes to `other`. */
export const GROUPS = [
  { key: 'balance', checks: ['balanced', 'hoAccount', 'partitions', 'sheet', 'branchSum'] },
  { key: 'records', checks: ['ar', 'ap', 'inventory', 'transit'] },
  { key: 'drawer', checks: ['drawer'] },
  { key: 'profit', checks: ['salesDocs', 'plRecon', 'plOld'] },
  { key: 'entries', checks: ['missingEntries', 'drift', 'orphanEntries', 'ruleErrors'] },
];

/** Only these sections take the scope (period, date, startDate, endDate). */
export const SCOPED_SECTIONS = ['period', 'sources'];

/** The named total of each sources check. */
export const TOTAL_FIELD = { missingEntries: 'missing', drift: 'drift', orphanEntries: 'orphans', ruleErrors: 'ruleErrors' };
export const totalOf = (check) => Number(check?.[TOTAL_FIELD[check?.key]] ?? 0);

/** The checks whose rows carry a component code instead of a branch name. */
const COMPONENT_CHECKS = ['plRecon'];

const iso = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

/** Picker period -> the query keys for the `period` and `sources` sections. */
export function scopeParams(period) {
  if (!period) return {};
  const params = { period: toApiType(period.type) };
  if (period.type === 'custom') {
    params.startDate = iso(period.start);
    params.endDate = iso(period.end);
  } else {
    params.date = iso(period.start);
  }
  return params;
}

/** The query of one section: the scope goes to `period` and `sources` only. */
export const sectionParams = (section, scope) => ({ section, ...(SCOPED_SECTIONS.includes(section) ? scope : {}) });

/** The eight bridge codes in the order the server sends them; `unexplained` is always last. */
export const BRIDGE_CODES = ['salaryBasis', 'stockDifferences', 'cashShortOver', 'cogsRounding', 'frozenMonths', 'manualJournal', 'badDebts', 'unexplained'];

/** The bridge in a fixed order (unknown codes kept, before `unexplained`). */
export function bridgeParts(check) {
  const list = Array.isArray(check?.bridge) ? check.bridge : [];
  return [...list.filter((p) => p.code !== 'unexplained'), ...list.filter((p) => p.code === 'unexplained')];
}

/** The sum of the bridge parts (rupees, 2 decimals): equals the difference. */
export const bridgeSum = (check) => round2(bridgeParts(check).reduce((a, p) => a + (Number(p.amount) || 0), 0));

/** "+Rs 5" / "−Rs 5" / "Rs 0" and the tone of a signed amount. */
export function signedText(v, fmt) {
  const n = round2(Number(v) || 0);
  if (n > 0) return `+${fmt(n)}`;
  if (n < 0) return `−${fmt(Math.abs(n))}`;
  return fmt(0);
}
export const signTone = (v) => (round2(Number(v) || 0) > 0 ? 'text-success' : round2(Number(v) || 0) < 0 ? 'text-danger' : 'text-muted');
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
  if (check.status === 'skipped') return { key: 'skipped', variant: 'neutral' };
  if (check.severity === 'info') return { key: 'info', variant: 'info' };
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
  const failed = checks.filter((c) => c.status === 'fail' && c.severity !== 'warn' && c.severity !== 'info').length;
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

/** `cogs`, `expense:rent`, ... -> the translated account name; an unknown category shows its own name. */
export function componentLabel(code, t) {
  const c = String(code ?? '');
  if (c === 'cogs') return t('ledger.accounts.cogs');
  if (c === 'bad_debts') return t('ledger.accounts.bad_debts');
  const m = /^expense:(.+)$/.exec(c);
  if (m) {
    const key = `ledger.accounts.expense_${m[1].replace(/[^a-z0-9_]/gi, '_')}`;
    const own = t(key, { defaultValue: '' });
    return own && own !== key ? own : m[1].replace(/_/g, ' ');
  }
  return c;
}

/** The label of a row: Head office for null, a translated label for the branchSum rows, else the name. */
export function rowLabel(check, row, t) {
  if (COMPONENT_CHECKS.includes(check.key)) return componentLabel(row.branchName, t);
  if (check.key === 'branchSum') {
    const k = BRANCH_SUM_LABELS[String(row.branchName ?? '').toLowerCase()];
    return k ? t(`ledger.checks.branchSum.${k}`) : row.branchName ?? '';
  }
  return row.branchName == null || row.branchName === '' ? t('ledger.branch.head') : row.branchName;
}

/** Which words explain a check: 'tooSlow' | 'wait' | 'support' | 'none'. */
export function hintOf(check) {
  if (check.status === 'too_slow') return 'tooSlow';
  if (check.status === 'skipped') return 'none';
  if (check.severity === 'info') return check.hint === 'support' ? 'support' : 'none';
  if (check.status === 'ok' || check.ok) return 'none';
  return ['wait', 'repost', 'period'].includes(check.hint) ? check.hint : 'support';
}

const num = (v) => (v == null ? '-' : String(v));
const flat = (v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v));
const TOTAL_KEYS = ['missing', 'drift', 'orphans', 'ruleErrors', 'checked', 'capped', 'counts', 'reports'];

/**
 * The plain text for support. English on purpose (support reads it), no
 * tokens or secrets: only the shop name, times, scope, results, the bridge and
 * the raw `problems` and `items` (with posting keys and messages).
 */
export function buildReport({ shop, now = new Date(), sections, scope = null }) {
  const lines = ['Smart Counter POS - ledger checks report'];
  if (shop) lines.push(`Shop: ${shop}`);
  lines.push(`Created: ${now.toISOString()}`);
  if (scope && Object.keys(scope).length) lines.push(`Scope: ${Object.entries(scope).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  lines.push('');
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
    if (d.window) {
      lines.push(`  window: ${d.window.from} to ${d.window.to}${d.window.clamped ? ' clamped' : ''}${d.window.narrowed ? ' narrowed' : ''}${d.startDate ? `, books start ${d.startDate}` : ''}`);
    }
    for (const c of d.checks ?? []) {
      lines.push(`- ${c.key}: ${c.status} (${c.severity}) books=${num(c.books)} documents=${num(c.documents)} difference=${num(c.difference)}${c.reason ? ` reason=${c.reason}` : ''}`);
      const totals = TOTAL_KEYS.filter((k) => c[k] !== undefined).map((k) => `${k}=${flat(c[k])}`);
      if (totals.length) lines.push(`    ${totals.join(' ')}`);
      if (Array.isArray(c.bridge)) {
        for (const p of c.bridge) lines.push(`    bridge ${p.code}=${num(p.amount)}`);
      }
      if (c.status !== 'ok') {
        for (const row of c.rows ?? []) {
          lines.push(`    row ${row.branchName ?? 'Head office'}${row.branchId ? ` [${row.branchId}]` : ''}: books=${num(row.books)} documents=${num(row.documents)} difference=${num(row.difference)}`);
        }
        for (const p of c.problems ?? []) lines.push(`    problem: ${p}`);
      }
      for (const item of c.items ?? []) {
        lines.push(`    item ${Object.entries(item).map(([k, v]) => `${k}=${flat(v)}`).join(' ')}`);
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

/** Journal size line (books section only). Null unless the count is a real number. */
export const JOURNAL_WATCH_AT = 64000;
export function journalInfo(sections) {
  const j = sections?.books?.data?.journal;
  if (!j || typeof j.entries !== 'number' || !Number.isFinite(j.entries)) return null;
  return { entries: j.entries, watch: j.level === 'watch' };
}
