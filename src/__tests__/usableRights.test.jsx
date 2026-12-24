import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { setLanguage } from '../i18n';
import Permissions from '../pages/Permissions';
import StaffPermissions from '../pages/StaffPermissions';
import { usableCatalog } from '../pages/permissions/usableRights';
import { getRolePermissions, updateRolePermissions } from '../services/permissionService';
import { getStaffPermissions, updateStaffPermissions } from '../services/staffService';

vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../services/permissionService', () => ({ getRolePermissions: vi.fn(), updateRolePermissions: vi.fn() }));
vi.mock('../services/staffService', () => ({
  getStaffPermissions: vi.fn(),
  updateStaffPermissions: vi.fn(),
  resetStaffPermissions: vi.fn(),
}));

/** The server's full list (backend permissionDefaults.js). */
const CATALOG = {
  sales: ['view', 'create', 'review', 'editPrice'],
  stock: ['view', 'addPurchase'],
  customers: ['view', 'create', 'edit', 'deactivate'],
  payments: ['record', 'viewLedger'],
  expenses: ['view', 'create', 'edit'],
  salary: ['view', 'record'],
  reports: ['dashboard', 'profitLoss', 'lowStock'],
  categories: ['view', 'create', 'edit', 'deactivate'],
  items: ['view', 'create', 'edit', 'deactivate'],
  branches: ['view', 'create', 'edit', 'deactivate'],
  transfers: ['view', 'send', 'receive'],
  adjustments: ['view', 'create', 'approve'],
  stockCounts: ['view', 'create', 'approve'],
  returns: ['create'],
  dayClose: ['view', 'close'],
  suppliers: ['view', 'create', 'edit', 'pay'],
};
const NOT_USED = { adjustments: ['approve'], stockCounts: ['approve'] };
const ok = (data) => Promise.resolve({ data: { success: true, data } });
/** Every right, with a mix of values so a lost one shows. */
const stored = Object.fromEntries(
  Object.entries(CATALOG).map(([m, actions]) => [m, Object.fromEntries(actions.map((a, i) => [a, i % 2 === 0]))])
);

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
});

describe('usableCatalog', () => {
  it.each(['manager', 'cashier'])('hides exactly the modules without a page for a %s (App.jsx routes)', (role) => {
    const app = readFileSync('src/App.jsx', 'utf8');
    const guards = [...app.matchAll(/allowedRoles=\{\[([^\]]*)\]\}\s*permission=\{\['(\w+)', '\w+'\]\}/g)];
    expect(guards.length).toBeGreaterThan(10);
    const withPage = new Set(guards.filter(([, roles]) => roles.includes(`'${role}'`)).map(([, , module]) => module));
    withPage.add('returns'); // a button on the Sales page, no page of its own
    const hidden = Object.keys(CATALOG).filter((m) => !(m in usableCatalog(CATALOG, role)));
    expect(hidden).toEqual(Object.keys(CATALOG).filter((m) => !withPage.has(m)));
  });

  it('leaves out notUsed actions, and a module with nothing left', () => {
    expect(usableCatalog(CATALOG, 'manager', NOT_USED).adjustments).toEqual(['view', 'create']);
    expect(usableCatalog({ returns: ['create'] }, 'manager', { returns: ['create'] })).toEqual({});
    expect(usableCatalog(undefined, 'manager', undefined)).toEqual({});
  });

  it('an older server (no notUsed) hides nothing from that list', () => {
    expect(usableCatalog(CATALOG, 'manager').adjustments).toContain('approve');
  });
});

describe('Role rights page', () => {
  it('shows each role its own boxes, and saving keeps the hidden values', async () => {
    getRolePermissions.mockImplementation(() => ok({ permissions: stored, catalog: CATALOG, notUsed: NOT_USED }));
    updateRolePermissions.mockImplementation((role, permissions) => ok({ permissions }));
    render(
      <MemoryRouter>
        <Permissions />
      </MemoryRouter>
    );
    const card = async (name) => within((await screen.findByRole('heading', { name })).closest('[class*="overflow-hidden"]'));
    const manager = await card('Branch manager');
    const cashier = await card('Cashier');
    expect(manager.queryByRole('button', { name: /^Branches/ })).not.toBeInTheDocument();
    expect(manager.getByRole('button', { name: /^Expenses/ })).toBeInTheDocument();
    for (const gone of [/^Branches/, /^Expenses/, /^Salary/]) {
      expect(cashier.queryByRole('button', { name: gone })).not.toBeInTheDocument();
    }
    fireEvent.click(cashier.getByRole('button', { name: /^Stock corrections/ }));
    expect(cashier.getAllByRole('checkbox')).toHaveLength(2);

    fireEvent.click(cashier.getAllByRole('checkbox')[1]); // adjustments.create
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(updateRolePermissions).toHaveBeenCalledWith('cashier', {
        ...stored,
        adjustments: { ...stored.adjustments, create: true },
      })
    );
    expect(updateRolePermissions).toHaveBeenCalledTimes(1);
  });
});

describe('Rights of one person', () => {
  it('hides the same boxes and keeps their stored overrides on save', async () => {
    const overrides = { adjustments: { approve: true }, expenses: { view: true } };
    getStaffPermissions.mockImplementation(() =>
      ok({ user: { firstName: 'Ali', role: 'cashier' }, roleDefault: stored, overrides, catalog: CATALOG, notUsed: NOT_USED })
    );
    updateStaffPermissions.mockImplementation((id, permissions) => ok({ overrides: permissions }));
    render(
      <MemoryRouter initialEntries={['/staff/s1/permissions']}>
        <Routes>
          <Route path="/staff/:id/permissions" element={<StaffPermissions />} />
        </Routes>
      </MemoryRouter>
    );
    fireEvent.click(await screen.findByRole('button', { name: /^Customer returns/ }));
    expect(screen.queryByRole('button', { name: /^Expenses/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Salary/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox')); // returns.create: on in the shop setting
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(updateStaffPermissions).toHaveBeenCalledWith('s1', { ...overrides, returns: { create: false } })
    );
  });
});
