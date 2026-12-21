import { describe, it, expect } from 'vitest';
import expenses from '../pages/Expenses.jsx?raw';
import itemsCatalog from '../pages/ItemsCatalog.jsx?raw';
import categories from '../pages/Categories.jsx?raw';
import salaryPayroll from '../pages/SalaryPayroll.jsx?raw';
import appUsersStaff from '../pages/AppUsersStaff.jsx?raw';
import appUsers from '../pages/AppUsers.jsx?raw';
import myTeam from '../pages/MyTeam.jsx?raw';
import customers from '../pages/Customers.jsx?raw';
import branchCard from '../pages/branches/BranchCard.jsx?raw';
import moneyAccounts from '../pages/accounts/MoneyAccountsPage.jsx?raw';
import writeOffs from '../pages/customers/WriteOffsPage.jsx?raw';

const FILES = {
  'Expenses.jsx': expenses,
  'ItemsCatalog.jsx': itemsCatalog,
  'Categories.jsx': categories,
  'SalaryPayroll.jsx': salaryPayroll,
  'AppUsersStaff.jsx': appUsersStaff,
  'AppUsers.jsx': appUsers,
  'MyTeam.jsx': myTeam,
  'Customers.jsx': customers,
  'branches/BranchCard.jsx': branchCard,
  'accounts/MoneyAccountsPage.jsx': moneyAccounts,
  'customers/WriteOffsPage.jsx': writeOffs,
};

// A <button ...> whose title or aria-label starts with a row verb (Edit…, Delete…, …).
// `=>` inside onClick handlers is allowed while scanning the tag.
const ICON_ROW_BUTTON =
  /<button\b(?:[^>]|=>)*?\b(?:title|aria-label)=\{?\s*["'`](?:Edit|Delete|Archive|Deactivate|Reactivate)\b/;
// Old text buttons in rows: <button ...>Edit</button>, Deactivate, Ledger
const TEXT_ROW_BUTTON = /<button\b(?:[^>]|=>)*>\s*(?:Edit|Deactivate|Delete|Archive)\s*<\/button>/;

// Generic menu keys removed in favour of rowActions.<thing>.<action>
const GENERIC_LABEL_KEY = /['"`](?:rowActions\.[a-z]+|branches\.card\.(?:edit|close))['"`]/;

describe('Row actions live in the ⋮ menu (source guard)', () => {
  it.each(Object.entries(FILES))('%s has no icon-only or text row-action buttons', (_name, src) => {
    expect(src).not.toMatch(ICON_ROW_BUTTON);
    expect(src).not.toMatch(TEXT_ROW_BUTTON);
    expect(src).toMatch(/<RowActions\b/);
  });

  it.each(Object.entries(FILES))('%s uses explicit ⋮ labels, not the old generic keys', (_name, src) => {
    // e.g. rowActions.category.edit, never rowActions.edit or branches.card.edit
    expect(src).not.toMatch(GENERIC_LABEL_KEY);
    expect(src).toMatch(/t\('rowActions\.[a-zA-Z]+\.[a-z]+'\)/);
  });

  it('SalaryPayroll no longer shows "Admin only" in place of actions', () => {
    expect(salaryPayroll).not.toMatch(/>\s*Admin only\s*</);
  });

  it('BranchCard keeps one visible main button (Open) and nothing else in the footer', () => {
    expect(branchCard).not.toMatch(/onClick=\{\(\) => on(?:Edit|Close)\(branch\)\}/);
    expect(branchCard).toMatch(/branches\.card\.open/);
  });

  it('the guard itself catches the old patterns', () => {
    expect("label: t('rowActions.edit')").toMatch(GENERIC_LABEL_KEY);
    expect("label: t('branches.card.close')").toMatch(GENERIC_LABEL_KEY);
    expect("label: t('rowActions.category.edit')").not.toMatch(GENERIC_LABEL_KEY);
    expect(
      '<button\n type="button"\n onClick={(e) => openEditModal(row, e)}\n title="Edit expense"\n>'
    ).toMatch(ICON_ROW_BUTTON);
    expect('<button className="btn-danger" onClick={() => go()}>\n  Deactivate\n</button>').toMatch(
      TEXT_ROW_BUTTON
    );
  });
});
