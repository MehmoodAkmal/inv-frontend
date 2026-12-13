import { date, maxLen, money, required } from '../../forms';
import { todayKarachi } from '../../design-system/period';

/**
 * Rules for the expense forms. Same limits as the server
 * (backend/src/validation/expense.js), never stricter:
 * amount 0.01 or more, description up to 300, date not after today.
 */

/**
 * Today in Pakistan (Asia/Karachi), as the server checks it: the latest date
 * it accepts. Not UTC: between 00:00 and 05:00 Karachi, UTC is still yesterday.
 */
export const todayLocal = () => todayKarachi();

const amountRule = [required(), money({ min: 0.01, allowZero: false })];
const descriptionRule = [maxLen(300)];
const dateRule = (max) => [required(), date({ max })];

/** Record expense. The branch is only picked by the owner (staff use their own). */
export const expenseCreateSchema = (isAdmin, max = todayLocal()) => ({
  ...(isAdmin ? { branchId: [required()] } : {}),
  category: [required()],
  amount: amountRule,
  date: dateRule(max),
  description: descriptionRule,
});

export const expenseEditSchema = (max = todayLocal()) => ({
  category: [required()],
  amount: amountRule,
  date: dateRule(max),
  description: descriptionRule,
});

/** The request body, the same shape the page always sent. */
export const expenseBody = (values) => ({
  category: values.category,
  amount: Number(values.amount),
  description: String(values.description ?? '').trim() || null,
  date: values.date,
});
