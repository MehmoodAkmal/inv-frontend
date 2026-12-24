/**
 * A saved day close as short lines to print on a slip or send on WhatsApp.
 * Pure functions: the caller passes t, money and the labels.
 */
import { whatsAppNumber } from '../../utils/phone';
import {
  moneyOutLines,
  closeStatus,
  differenceOf,
  openingDifferenceOf,
  formatDay,
  includesMoneyOut,
  lateChangeAmount,
  lateChangeLabel,
  lateChangeMove,
  lateChangesOf,
  lateNotInDrawer,
  movesOf,
  signedMoney,
} from './dayCloseUtils';

/** Left-to-right isolate: keeps "Rs. 1,500" in one piece inside Urdu text. */
const LRI = '⁦';
const PDI = '⁩';
export const isolate = (s) => `${LRI}${s}${PDI}`;

const personOf = (p) => (typeof p === 'object' && p ? (p.name ?? '') : '');

/** "3 Dec, 9:15 pm" in Pakistan time, whatever the phone's time zone. */
export function karachiTime(iso, lang) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(lang === 'ur' ? 'ur-PK' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Karachi',
  }).format(d);
}

const STATUS_KEY = {
  pending: 'dayClose.status.pending',
  approved: 'dayClose.status.approved',
  rejected: 'dayClose.status.sentBack',
};

/**
 * The lines of a close, in order:
 *   { key, kind: 'title' | 'line' | 'total' | 'text' | 'divider', label?, value? }
 * Business, branch, day, status (handedToName: the account the cash was handed to, when set); the cash lines (opening only on newer
 * closes, money paid out only when the close has it); expected, counted,
 * difference, left in drawer, handed over; note, who closed it and when
 * (Pakistan time), the owner's decision, late sales and the changes made
 * after the close (with the owner's reason). Fields an old close
 * does not have are left out. In Urdu every amount is wrapped in a
 * left-to-right isolate so the numbers read the right way round.
 */
export function closeSummaryRows(close, { t, money, dayLabel = '', branchName = '', business = '', lang = 'en', handedToName = '' }) {
  if (!close) return [];
  const m = (v) => (lang === 'ur' ? isolate(money(v)) : money(v));
  const b = close.breakdown ?? {};
  const rows = [];
  const add = (key, kind, label, value) => rows.push({ key, kind, label, value: value == null ? '' : String(value) });
  const divider = (key) => rows.push({ key, kind: 'divider' });

  if (business) add('business', 'title', '', business);
  add('heading', 'title', '', t('dayClose.share.heading'));
  const branch = branchName || close.branchName || close.branchId?.name || '';
  if (branch) add('branch', 'line', t('dayClose.share.lines.branch'), branch);
  if (dayLabel) add('day', 'line', t('dayClose.share.lines.day'), dayLabel);
  const status = closeStatus(close);
  add('status', 'line', t('dayClose.share.lines.status'), t(STATUS_KEY[status] ?? 'dayClose.record.closed'));

  divider('d1');
  if (close.openingCash != null) add('opening', 'line', t('dayClose.opening.label'), m(close.openingCash));
  // Only when the day started with another amount than the last close left
  const started = openingDifferenceOf(close);
  if (started && started.kind !== 'exact') {
    add('openingSuggested', 'line', t('dayClose.openingDiff.left'), m(close.openingSuggested));
    const kind = started.kind === 'short' ? 'less' : 'more';
    add('openingDifference', 'text', '', t(`dayClose.openingDiff.${kind}`, { amount: m(started.amount) }));
  }
  if (b.cashSales != null) add('cashSales', 'line', t('dayClose.expected.cashSales'), m(b.cashSales));
  if (b.cashRefunds != null) add('cashRefunds', 'line', t('dayClose.expected.cashRefunds'), m(b.cashRefunds));
  if (b.customerPaymentsCash != null) {
    add('customerPayments', 'line', t('dayClose.expected.customerPayments'), m(b.customerPaymentsCash));
  }
  if (includesMoneyOut(close)) {
    for (const o of moneyOutLines(close)) {
      if (b[o.key] != null) add(o.key, 'line', t(`dayClose.expected.${o.label}`), m(b[o.key]));
    }
  }
  const moves = movesOf(close);
  if (moves.movesIn > 0) add('movesIn', 'line', t('dayClose.expected.movesIn'), m(moves.movesIn));
  if (moves.movesOut > 0) add('movesOut', 'line', t('dayClose.expected.movesOut'), m(moves.movesOut));

  divider('d2');
  add('expected', 'total', t('dayClose.record.expected'), m(close.expectedCash));
  add('counted', 'total', t('dayClose.record.counted'), m(close.countedCash));
  const diff = differenceOf(close);
  add(
    'difference',
    'total',
    t('dayClose.record.difference'),
    diff.kind === 'exact' ? t('dayClose.diff.exact') : t(`dayClose.diff.${diff.kind}`, { amount: m(diff.amount) })
  );
  if (close.leftInDrawer != null) add('leftInDrawer', 'line', t('dayClose.record.leftInDrawer'), m(close.leftInDrawer));
  if (close.handedOver != null) add('handedOver', 'line', t('dayClose.record.handedOver'), m(close.handedOver));
  // Only when the owner chose somewhere other than "Cash with owner"
  if (close.handedToAccountId && handedToName) add('handedTo', 'line', t('dayClose.handedTo.record'), handedToName);

  divider('d3');
  if (close.note) add('note', 'line', t('dayClose.record.note'), close.note);
  const by = personOf(close.closedBy);
  const time = karachiTime(close.closedAt, lang);
  if (by || time) {
    add(
      'closedBy',
      'text',
      '',
      by ? t('dayClose.record.closedByAt', { name: by, time }) : t('dayClose.record.closedAt', { time })
    );
  }
  const decider = personOf(close.decidedBy);
  const decidedAt = karachiTime(close.decidedAt, lang);
  if (status === 'approved' && decider) {
    add('decidedBy', 'text', '', t('dayClose.status.approvedByAt', { name: decider, time: decidedAt }));
  }
  if (status === 'rejected') {
    add(
      'decidedBy',
      'text',
      '',
      decider ? t('dayClose.share.lines.sentBackBy', { name: decider, time: decidedAt }) : t('dayClose.status.sentBack')
    );
  }
  if (close.decisionNote && (status === 'approved' || status === 'rejected')) {
    add(
      'decisionNote',
      'line',
      status === 'rejected' ? t('dayClose.share.lines.reason') : t('dayClose.status.ownerNote'),
      close.decisionNote
    );
  }
  const late = Number(close.lateSales?.count) || 0;
  if (late > 0) add('lateSales', 'text', '', t('dayClose.late.title', { count: late, amount: m(close.lateSales.cash) }));
  const lateOther = late > 0 ? lateNotInDrawer(close) : 0;
  if (lateOther > 0) add('lateSalesNotInDrawer', 'text', '', t('dayClose.late.notInDrawer', { amount: m(lateOther) }));

  // Changes after the close: a title with the cash effect, then one line each
  const changes = lateChangesOf(close);
  if (changes) {
    const signed = signedMoney(changes.cashEffect, money);
    add(
      'lateChanges',
      'text',
      '',
      t('dayClose.lateChanges.title', { count: changes.count, amount: lang === 'ur' ? isolate(signed) : signed })
    );
    changes.items.forEach((item, i) => {
      const by = personOf(item.by);
      const time = karachiTime(item.at, lang);
      const amount = lateChangeAmount(item, m);
      const move = lateChangeMove(item);
      const parts = [amount];
      if (move) {
        parts.push(t('dayClose.lateChanges.moved', { from: formatDay(move.from, lang), to: formatDay(move.to, lang) }));
      }
      if (by || time) parts.push(by ? t('dayClose.lateChanges.byAt', { name: by, time }) : time);
      add(`lateChange${i}`, 'line', lateChangeLabel(t, item), parts.join(' · '));
      if (item.reason) add(`lateChangeReason${i}`, 'text', '', t('dayClose.lateChanges.reason', { reason: item.reason }));
    });
    if (changes.more > 0) add('lateChangesMore', 'text', '', t('dayClose.lateChanges.more', { count: changes.more }));
  }

  // No divider at the end, or two in a row
  return rows.filter((r, i, all) => r.kind !== 'divider' || (i < all.length - 1 && all[i + 1].kind !== 'divider'));
}

/** Right-to-left mark: makes WhatsApp lay out an Urdu line right to left even when it starts with a name in English. */
const RLM = '\u200F';

/**
 * The rows as plain text for WhatsApp: titles in *bold*, "Label: value" lines.
 * Urdu lines (not the bold titles, to keep the bold working) start with a
 * right-to-left mark.
 */
export function closeSummaryText(rows = [], { lang = 'en' } = {}) {
  const rtl = (line) => (lang === 'ur' ? `${RLM}${line}` : line);
  return rows
    .map((r) => {
      if (r.kind === 'divider') return '----------';
      if (r.kind === 'title') return `*${r.value}*`;
      if (r.kind === 'text' || !r.label) return rtl(r.value);
      return rtl(`${r.label}: ${r.value}`);
    })
    .join('\n');
}

/**
 * A WhatsApp link with the text filled in: the chat of `phone` when it is a
 * mobile number, otherwise the chat picker.
 */
export const whatsAppLink = (text, phone) =>
  `https://wa.me/${whatsAppNumber(phone)}?text=${encodeURIComponent(text ?? '')}`;
