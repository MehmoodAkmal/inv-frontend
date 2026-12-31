import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '../i18n';
import SupplierForm from '../pages/suppliers/SupplierForm';
import * as svc from '../services/supplierService';
import { submitWhileOff } from '../test/forms';

vi.mock('../services/supplierService', () => ({
  createSupplier: vi.fn(),
  updateSupplier: vi.fn(),
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

function renderForm(props = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onDone = vi.fn();
  render(
    <QueryClientProvider client={qc}>
      <SupplierForm onDone={onDone} {...props} />
    </QueryClientProvider>
  );
  return onDone;
}

const field = (label) => screen.getByLabelText(new RegExp(`^${label}\\*?$`));

beforeEach(() => vi.clearAllMocks());

describe('Supplier form', () => {
  it('asks for a name before saving, under the field', () => {
    renderForm();
    submitWhileOff(screen.getByRole('button', { name: 'Add supplier' }), 'Name');
    expect(field('Name')).toHaveAttribute('aria-invalid', 'true');
    expect(field('Name')).toHaveFocus();
    expect(svc.createSupplier).not.toHaveBeenCalled();
  });

  it('adds a supplier with the opening balance and says so', async () => {
    svc.createSupplier.mockResolvedValueOnce({ data: { data: { _id: 's1', name: 'Punjab Seeds' } } });
    const onDone = renderForm();
    fireEvent.change(field('Name'), { target: { value: ' Punjab Seeds ' } });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '0300 1234567' } });
    fireEvent.change(screen.getByLabelText(/old amount to pay/i), { target: { value: '2500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add supplier' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ _id: 's1', name: 'Punjab Seeds' }));
    expect(svc.createSupplier).toHaveBeenCalledWith({
      name: 'Punjab Seeds',
      phone: '0300 1234567',
      address: '',
      openingBalance: 2500,
    });
    expect(toast.success).toHaveBeenCalled();
  });

  it('shows server problems inside the form, not in a toast', async () => {
    svc.createSupplier.mockRejectedValueOnce({
      response: {
        status: 400,
        data: { code: 'VALIDATION_ERROR', message: '"phone" too long', errors: { phone: '"phone" too long' } },
      },
    });
    renderForm();
    fireEvent.change(field('Name'), { target: { value: 'Punjab Seeds' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add supplier' }));
    expect(await screen.findByText('"phone" too long')).toBeInTheDocument();
    expect(screen.getByLabelText('Phone')).toHaveAttribute('aria-invalid', 'true');

    svc.createSupplier.mockRejectedValueOnce({ response: { status: 503, data: {} } });
    fireEvent.click(screen.getByRole('button', { name: 'Add supplier' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(toast.error).not.toHaveBeenCalled();
  });
});
