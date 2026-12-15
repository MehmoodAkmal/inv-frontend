import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { setLanguage } from '../i18n';
import { chooseRowAction } from '../test/rowActions';
import ItemsCatalog from '../pages/ItemsCatalog';
import { deactivateItem } from '../services/itemService';
import { createCategory } from '../services/categoryService';

let mockAuth;
vi.mock('../context/AuthContext', () => ({ useAuth: () => mockAuth }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));
vi.mock('../pages/stock/products/ProductFormDialog', () => ({
  default: ({ open, item }) => (open ? <div role="dialog">Editing {item?.name}</div> : null),
}));

const rice = {
  _id: 'i1',
  name: 'Basmati rice',
  sku: 'R-1',
  unit: 'kg',
  costPrice: 200,
  sellingPrice: 250,
  reorderLevel: 5,
  categoryId: { _id: 'c1', name: 'grocery' },
  isActive: true,
};

vi.mock('../services/itemService', () => ({
  getItems: vi.fn(() => Promise.resolve({ data: { success: true, data: [rice], pagination: null } })),
  deactivateItem: vi.fn(() => Promise.resolve({ data: { success: true } })),
}));
vi.mock('../services/categoryService', () => ({
  getCategories: vi.fn(() => Promise.resolve({ data: { success: true, data: [{ _id: 'c1', name: 'grocery' }] } })),
  createCategory: vi.fn(),
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <ItemsCatalog />
    </MemoryRouter>
  );

beforeEach(async () => {
  vi.clearAllMocks();
  mockAuth = { user: { id: 'u1', role: 'admin' }, permissions: null };
  await act(() => setLanguage('en'));
});

describe('Products: row ⋮ menu', () => {
  it('card: Archive opens the confirm dialog with focus inside, then archives', async () => {
    renderPage();
    const trigger = await screen.findByRole('button', { name: 'More actions for Basmati rice' });
    await chooseRowAction(trigger, 'Archive product');
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Archive Catalog Item');
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    expect(deactivateItem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(deactivateItem).toHaveBeenCalledWith('i1'));
  });

  it('table: Edit opens the product dialog', async () => {
    renderPage();
    await screen.findByRole('button', { name: 'More actions for Basmati rice' });
    fireEvent.click(screen.getByRole('button', { name: 'Table' }));
    await chooseRowAction(await screen.findByRole('button', { name: 'More actions for Basmati rice' }), 'Edit product');
    expect(await screen.findByRole('dialog')).toHaveTextContent('Editing Basmati rice');
  });

  it('hides Archive without the permission, and the whole menu with no rights', async () => {
    mockAuth = { user: { id: 'u2', role: 'manager' }, permissions: { items: { edit: true } } };
    const { unmount } = renderPage();
    const trigger = await screen.findByRole('button', { name: 'More actions for Basmati rice' });
    fireEvent.keyDown(trigger, { key: 'Enter' });
    await screen.findByRole('menu');
    expect(screen.getAllByRole('menuitem').map((el) => el.textContent)).toEqual(['Edit product']);
    unmount();

    mockAuth = { user: { id: 'u3', role: 'cashier' }, permissions: {} };
    renderPage();
    await screen.findByText('Basmati rice');
    expect(screen.queryByRole('button', { name: /more actions/i })).not.toBeInTheDocument();
  });

  it('quick Add category still sends one name and refuses a comma', async () => {
    createCategory.mockImplementation((body) => Promise.resolve({ data: { success: true, data: { _id: 'c2', ...body } } }));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /Add Category/ }));
    const name = screen.getByLabelText(/Category name/);
    expect(name).toHaveAttribute('maxLength', '100');
    fireEvent.change(name, { target: { value: 'Seeds, Tools' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create category' }));
    expect(await screen.findByText("A category name can't contain a comma")).toBeInTheDocument();
    expect(createCategory).not.toHaveBeenCalled();
    fireEvent.change(name, { target: { value: 'Seeds' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create category' }));
    await waitFor(() => expect(createCategory).toHaveBeenCalledWith({ name: 'Seeds' }));
  });
});
