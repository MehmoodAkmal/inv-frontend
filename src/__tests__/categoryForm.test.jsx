import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import toast from 'react-hot-toast';
import { setLanguage } from '../i18n';
import { chooseRowAction } from '../test/rowActions';
import Categories from '../pages/Categories';
import CategoryForm from '../pages/categories/CategoryForm';
import { createCategories, deactivateCategory, getCategories, updateCategory } from '../services/categoryService';
import {
  categoryManySchema,
  categorySchema,
  splitCategoryNames,
} from '../pages/categories/categoryFormRules';
import { validateWith } from '../forms';
import { formatCategoryName } from '../utils/formatters';
import { statuses } from '../test/forms';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'admin' }, permissions: null }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../services/categoryService', () => ({
  getCategories: vi.fn(() =>
    Promise.resolve({ data: { success: true, data: [{ _id: 'c1', name: 'seeds', isActive: true, createdAt: '2026-01-01' }] } })
  ),
  createCategory: vi.fn((body) => Promise.resolve({ data: { success: true, data: { _id: 'c9', ...body } } })),
  createCategories: vi.fn((names) =>
    Promise.resolve({
      data: { success: true, data: { created: names.map((name, i) => ({ _id: `n${i}`, name })), skipped: [] } },
    })
  ),
  updateCategory: vi.fn((id, body) => Promise.resolve({ data: { success: true, data: { _id: id, ...body } } })),
  deactivateCategory: vi.fn(() => Promise.resolve({ data: { success: true } })),
}));

const duplicate = (reason = 'exists') =>
  Promise.reject(
    Object.assign(new Error('x'), {
      isAxiosError: true,
      response: {
        status: 409,
        data: {
          success: false,
          code: 'DUPLICATE',
          message:
            reason === 'exists'
              ? 'A category with this name already exists in your organization'
              : 'A category with this name already exists but is turned off. Tick "Show inactive" to find it.',
          errors: { name: 'A category with this name already exists' },
          reason,
        },
      },
    })
  );
const bulkAnswer = (created, skipped, status = 201) =>
  Promise.resolve({ status, data: { success: true, message: 'ok', data: { created, skipped } } });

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
  it('Add takes several names separated by commas, shows a preview and closes when all were added', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /Add category/ }));
    const name = screen.getByLabelText(/Category name/);
    expect(name).toHaveAttribute('placeholder', 'e.g. Seeds');
    expect(name).toHaveAttribute('maxLength', '1000');
    expect(screen.getByText(/separate them with commas/)).toBeInTheDocument();
    fireEvent.change(name, { target: { value: 'seeds,  cooking   oil ، Seeds, ' } });
    expect(screen.getByText('Will add: Seeds · Cooking Oil')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Create category' }));
    await waitFor(() => expect(createCategories).toHaveBeenCalledWith(['seeds', 'cooking oil']));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('2 categories added'));
    await waitFor(() => expect(screen.queryByLabelText(/Category name/)).not.toBeInTheDocument());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('lists the skipped names inside the dialog (no error toast) and keeps it open', async () => {
    createCategories.mockImplementationOnce(() =>
      bulkAnswer(
        [{ _id: 'n1', name: 'Tools' }],
        [
          { name: 'seeds', existingName: 'Seeds', reason: 'exists' },
          { name: 'Sprays', existingName: 'Sprays', reason: 'exists_inactive' },
          { name: 'tools', reason: 'duplicate_in_input' },
        ]
      )
    );
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /Add category/ }));
    fireEvent.change(screen.getByLabelText(/Category name/), { target: { value: 'Tools, seeds, Sprays' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create category' }));

    await waitFor(() => expect(statuses()).toHaveLength(1));
    const [box] = statuses();
    expect(box).toHaveTextContent('These were not added:');
    expect(box).toHaveTextContent('seeds: already there as "Seeds"');
    expect(box).toHaveTextContent('Sprays: already there as "Sprays", but turned off. Tick "Show inactive" to find it.');
    expect(box).toHaveTextContent('tools: typed more than once');
    expect(toast.success).toHaveBeenCalledWith('1 category added');
    expect(toast.error).not.toHaveBeenCalled();
    // Still open, the box is cleared for the next names, and Cancel now reads Close
    expect(screen.getByLabelText(/Category name/)).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(statuses()).toEqual([]));
  });

  it('all skipped: nothing added, no toast at all, the typed names stay', async () => {
    createCategories.mockImplementationOnce(() =>
      bulkAnswer([], [{ name: 'seeds', existingName: 'Seeds', reason: 'exists' }], 200)
    );
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /Add category/ }));
    fireEvent.change(screen.getByLabelText(/Category name/), { target: { value: 'seeds' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create category' }));
    await waitFor(() => expect(statuses()).toHaveLength(1));
    expect(statuses()[0]).toHaveTextContent('seeds: already there as "Seeds"');
    expect(screen.getByLabelText(/Category name/)).toHaveValue('seeds');
    expect(toast.success).not.toHaveBeenCalled();
    // Typing again clears the old list
    fireEvent.change(screen.getByLabelText(/Category name/), { target: { value: 'seedsx' } });
    expect(statuses()).toEqual([]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('checks the list before sending: too many names, a short part, and a server list error under the box', async () => {
    createCategories.mockImplementationOnce(() =>
      Promise.reject(
        Object.assign(new Error('x'), {
          isAxiosError: true,
          response: {
            status: 400,
            data: { success: false, code: 'VALIDATION_ERROR', message: 'bad', errors: { 'names.1': 'Name is too long' } },
          },
        })
      )
    );
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /Add category/ }));
    const name = screen.getByLabelText(/Category name/);
    fireEvent.change(name, { target: { value: Array.from({ length: 21 }, (_, i) => `Cat ${i}`).join(', ') } });
    fireEvent.click(screen.getByRole('button', { name: 'Create category' }));
    expect(await screen.findByText('You can add up to 20 categories at once (you typed 21)')).toBeInTheDocument();
    fireEvent.change(name, { target: { value: 'Seeds, A' } });
    expect(await screen.findByText('"A" is too short. Use at least 2 letters.')).toBeInTheDocument();
    expect(createCategories).not.toHaveBeenCalled();

    fireEvent.change(name, { target: { value: 'Seeds, Tools' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create category' }));
    expect(await screen.findByText('Name is too long')).toBeInTheDocument();
    expect(name).toHaveAttribute('aria-invalid', 'true');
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

  it('edit: a comma is refused, a plain duplicate uses the usual text, a turned-off one its own message', async () => {
    renderPage();
    await chooseRowAction(await screen.findByRole('button', { name: /more actions for seeds/i }), 'Edit category');
    const name = screen.getByLabelText(/Category name/);
    expect(name).toHaveAttribute('maxLength', '100');
    expect(screen.queryByText(/separate them with commas/)).not.toBeInTheDocument();
    fireEvent.change(name, { target: { value: 'Seeds, Tools' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText("A category name can't contain a comma")).toBeInTheDocument();
    expect(updateCategory).not.toHaveBeenCalled();

    updateCategory.mockImplementationOnce(() => duplicate('exists'));
    fireEvent.change(name, { target: { value: 'Tools' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('This name is already used. Choose a different name.')).toBeInTheDocument();

    updateCategory.mockImplementationOnce(() => duplicate('exists_inactive'));
    fireEvent.change(name, { target: { value: 'Sprays' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByText(
        'This category already exists but is turned off. On Categories, tick "Show inactive" to find it and turn it on.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText('This name is already used. Choose a different name.')).not.toBeInTheDocument();
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveFocus();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('row ⋮: Reactivate shows only for a turned-off category, and turns it on', async () => {
    getCategories.mockImplementation(() =>
      Promise.resolve({
        data: {
          success: true,
          data: [
            { _id: 'c1', name: 'Seeds', isActive: true, createdAt: '2026-01-01' },
            { _id: 'c2', name: "farmer's choice", isActive: false, createdAt: '2026-01-01' },
          ],
        },
      })
    );
    try {
      renderPage();
      // The name cell is title-cased in code, not with CSS capitalize
      const cell = await screen.findByText("Farmer's Choice");
      expect(cell.className).not.toMatch(/capitalize/);

      const active = screen.getByRole('button', { name: /more actions for seeds/i });
      fireEvent.keyDown(active, { key: 'Enter' });
      await screen.findByRole('menu');
      expect(screen.getAllByRole('menuitem').map((el) => el.textContent)).not.toContain('Reactivate category');
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());

      await chooseRowAction(
        screen.getByRole('button', { name: /more actions for farmer's choice/i }),
        'Reactivate category'
      );
      await waitFor(() => expect(updateCategory).toHaveBeenCalledWith('c2', { isActive: true }));
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Category Farmer's Choice turned on"));
      await waitFor(() => expect(getCategories).toHaveBeenCalledTimes(2));
      await screen.findByText("Farmer's Choice");
      expect(toast.error).not.toHaveBeenCalled();
    } finally {
      getCategories.mockReset();
      getCategories.mockImplementation(() =>
        Promise.resolve({
          data: { success: true, data: [{ _id: 'c1', name: 'seeds', isActive: true, createdAt: '2026-01-01' }] },
        })
      );
    }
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

describe('Category name rules', () => {
  it('splits on "," and "،", trims, collapses spaces and drops empty parts and repeats', () => {
    expect(splitCategoryNames(' Seeds ,fertilizer،  Seeds , ,  cooking   oil ')).toEqual([
      'Seeds',
      'fertilizer',
      'cooking oil',
    ]);
    expect(splitCategoryNames('SEEDS, seeds')).toEqual(['SEEDS']);
    expect(splitCategoryNames(' , ،')).toEqual([]);
  });

  it('checks one name (no comma) and a list (count, short and long parts)', () => {
    const one = validateWith(categorySchema);
    expect(one({ name: 'Seeds' })).toEqual({});
    expect(one({ name: 'Seeds, Tools' }).name).toBe('categoryForm.noComma');
    expect(one({ name: 'Seeds، Tools' }).name).toBe('categoryForm.noComma');

    const many = validateWith(categoryManySchema);
    expect(many({ name: 'Seeds, Tools' })).toEqual({});
    expect(many({ name: '' }).name).toBe('validation.required');
    expect(many({ name: ' , ' }).name).toBe('validation.required');
    expect(many({ name: Array.from({ length: 20 }, (_, i) => `C${i}`).join(',') })).toEqual({});
    expect(many({ name: Array.from({ length: 21 }, (_, i) => `C${i}`).join(',') }).name).toEqual({
      key: 'categoryForm.tooMany',
      values: { max: 20, count: 21 },
    });
    expect(many({ name: 'Seeds, x' }).name).toEqual({ key: 'categoryForm.partTooShort', values: { name: 'x', min: 2 } });
    expect(many({ name: `Seeds, ${'a'.repeat(101)}` }).name.key).toBe('categoryForm.partTooLong');
  });

  it('title-cases like the server ("farmer\'s" stays, DAP stays)', () => {
    expect(formatCategoryName("farmer's  choice")).toBe("Farmer's Choice");
    expect(formatCategoryName('DAP')).toBe('DAP');
    expect(formatCategoryName('seeds (local)/hybrid-mix')).toBe('Seeds (Local)/Hybrid-Mix');
  });

  it('shows the "add several" hint and placeholder in Urdu', async () => {
    await act(() => setLanguage('ur'));
    render(<CategoryForm allowMany onSaveMany={vi.fn()} onCancel={() => {}} />);
    expect(screen.getByPlaceholderText('مثلاً بیج')).toBeInTheDocument();
    expect(screen.getByText(/کوما سے الگ کریں/)).toBeInTheDocument();
  });
});
