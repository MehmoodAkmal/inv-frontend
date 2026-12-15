import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import toast from 'react-hot-toast';
import { setLanguage } from '../i18n';
import { chooseRowAction } from '../test/rowActions';
import Categories from '../pages/Categories';
import CategoryForm from '../pages/categories/CategoryForm';
import { createCategory, deactivateCategory, getCategories, updateCategory } from '../services/categoryService';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'admin' }, permissions: null }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../services/categoryService', () => ({
  getCategories: vi.fn(() =>
    Promise.resolve({ data: { success: true, data: [{ _id: 'c1', name: 'seeds', isActive: true, createdAt: '2026-01-01' }] } })
  ),
  createCategory: vi.fn((body) => Promise.resolve({ data: { success: true, data: { _id: 'c9', ...body } } })),
  updateCategory: vi.fn((id, body) => Promise.resolve({ data: { success: true, data: { _id: id, ...body } } })),
  deactivateCategory: vi.fn(() => Promise.resolve({ data: { success: true } })),
}));

const duplicate = () =>
  Promise.reject(
    Object.assign(new Error('x'), {
      isAxiosError: true,
      response: {
        status: 409,
        data: {
          success: false,
          code: 'DUPLICATE',
          message: 'A category with this name already exists in your organization',
          errors: { name: 'A category with this name already exists in your organization' },
        },
      },
    })
  );

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <Categories />
    </MemoryRouter>
  );

describe('Category form', () => {
  it('shows a duplicate name under the name field, not as a toast', async () => {
    createCategory.mockImplementationOnce(duplicate);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /Add category/ }));
    const name = screen.getByLabelText(/Category name/);
    fireEvent.change(name, { target: { value: 'Seeds' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create category' }));

    expect(await screen.findByText('This name is already used. Choose a different name.')).toBeInTheDocument();
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveFocus();
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Category name/)).toBeInTheDocument(); // modal still open

    // A new name saves and closes with a success toast
    fireEvent.change(name, { target: { value: 'tools' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create category' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Category created'));
    expect(createCategory).toHaveBeenLastCalledWith({ name: 'Tools' });
  });

  it('checks the name before sending and edits an existing category', async () => {
    renderPage();
    await chooseRowAction(await screen.findByRole('button', { name: /more actions for seeds/i }), 'Edit category');
    const name = screen.getByLabelText(/Category name/);
    expect(name).toHaveValue('seeds');
    fireEvent.change(name, { target: { value: 'a' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Use at least 2 letters')).toBeInTheDocument();
    expect(updateCategory).not.toHaveBeenCalled();
    fireEvent.change(name, { target: { value: 'seed bags' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(updateCategory).toHaveBeenCalledWith('c1', { name: 'Seed Bags' }));
  });

  it('row ⋮: Deactivate opens the confirm dialog with focus inside, then deactivates', async () => {
    renderPage();
    await chooseRowAction(await screen.findByRole('button', { name: /more actions for seeds/i }), 'Deactivate category');
    const box = screen.getByRole('dialog');
    expect(box).toHaveTextContent('Deactivate category');
    await waitFor(() => expect(box.contains(document.activeElement)).toBe(true));
    expect(deactivateCategory).not.toHaveBeenCalled();
    fireEvent.click(within(box).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(deactivateCategory).toHaveBeenCalledWith('c1'));
  });

  it('shows a load failure in place of the table with Try again', async () => {
    getCategories.mockImplementationOnce(() => Promise.reject(new Error('offline')));
    renderPage();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load the categories.');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Seeds')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('treats an answer with success: false as a refusal, shown in the form', async () => {
    const onSaved = vi.fn();
    render(
      <CategoryForm
        onSave={() => Promise.resolve({ data: { success: false, message: 'Category limit reached' } })}
        onSaved={onSaved}
        onCancel={() => {}}
      />
    );
    fireEvent.change(screen.getByLabelText(/Category name/), { target: { value: 'Tools' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create category' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Category limit reached');
    expect(onSaved).not.toHaveBeenCalled();
  });
});
