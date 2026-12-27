// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ConfirmDialog from '../components/ConfirmDialog';
import type { Ledger, LedgerStatement, LedgerStatementEntry } from '../types/api';
import { buildCancelPaymentMessage } from './cancelPaymentMessage';
import LedgerViewPage from './LedgerViewPage';

const apiGetMock = vi.fn();
const apiDeleteMock = vi.fn();

vi.mock('../api/client', () => ({
  default: {
    get: (...args: unknown[]) => apiGetMock(...args),
    delete: (...args: unknown[]) => apiDeleteMock(...args),
  },
  getApiErrorMessage: (_err: unknown, fallback: string) => fallback,
}));

const { stableFY } = vi.hoisted(() => ({
  stableFY: { id: 1, label: '2026-27', start_date: '2026-04-01', end_date: '2027-03-31', is_active: true, is_locked: false },
}));

vi.mock('../context/FYContext', () => ({
  useFY: () => ({ activeFY: stableFY }),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ companyRole: 'admin', userRole: 'admin', profileLoaded: true }),
}));

vi.mock('../features/invoices/api', () => ({
  fetchOutstandingInvoices: vi.fn().mockResolvedValue([]),
  fetchLedgerAddresses: vi.fn().mockResolvedValue([]),
  createLedgerAddress: vi.fn(),
  updateLedgerAddress: vi.fn(),
  deleteLedgerAddress: vi.fn(),
}));

const raviLedger: Ledger = {
  id: 1,
  name: 'Ravi Stores',
  address: '',
  gst: '',
  pan: null,
  party_type: 'customer',
  opening_balance: 0,
  phone_number: '',
  email: null,
  website: null,
  bank_name: null,
  branch_name: null,
  account_name: null,
  account_number: null,
  ifsc_code: null,
};

const receiptOne: LedgerStatementEntry = {
  entry_id: 101,
  entry_type: 'payment',
  date: '2026-12-20',
  voucher_type: 'Receipt',
  reference_number: 'PAY-2026-001',
  particulars: 'Receipt (cash)',
  debit: 0,
  credit: 5000,
  balance: -5000,
  invoice_allocations: [],
};

const receiptTwo: LedgerStatementEntry = {
  entry_id: 102,
  entry_type: 'payment',
  date: '2026-12-24',
  voucher_type: 'Receipt',
  reference_number: 'PAY-2026-002',
  particulars: 'Receipt (bank)',
  debit: 0,
  credit: 3200,
  balance: -8200,
  invoice_allocations: [{ invoice_id: 7, invoice_number: 'INV-007', allocated_amount: 3200 }],
};

describe('cancel payment confirmation details', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    apiDeleteMock.mockReset().mockResolvedValue({});
    const statement: LedgerStatement = {
      ledger: raviLedger,
      from_date: '2026-04-01',
      to_date: '2027-03-31',
      opening_balance: 0,
      period_debit: 0,
      period_credit: 8200,
      closing_balance: -8200,
      entries: [receiptOne, receiptTwo],
      fy_label: '2026-27',
      financial_year_id: 1,
    };
    apiGetMock.mockReset().mockImplementation((url: string) => {
      if (url === '/ledgers/1') return Promise.resolve({ data: raviLedger });
      if (url === '/ledgers/1/statement') return Promise.resolve({ data: statement });
      if (url === '/company/') return Promise.resolve({ data: { currency_code: 'INR' } });
      if (url === '/company-accounts/') return Promise.resolve({ data: [] });
      if (url === '/products/') return Promise.resolve({ data: { items: [] } });
      return Promise.resolve({ data: {} });
    });
  });

  afterEach(() => {
    if (root) {
      act(() => root!.unmount());
      root = undefined;
    }
    host?.remove();
    host = undefined;
    vi.unstubAllGlobals();
  });

  it('opens the cancel dialog for the second of two receipts showing that receipt details', async () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);

    await act(async () => {
      root!.render(
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter initialEntries={['/ledgers/1']}>
            <Routes>
              <Route path="/ledgers/:id" element={<LedgerViewPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const cancelButtons = host.querySelectorAll<HTMLButtonElement>('button[aria-label="Cancel payment"]');
    expect(cancelButtons.length).toBeGreaterThanOrEqual(2);

    await act(async () => {
      cancelButtons[cancelButtons.length - 1].click();
    });

    const dialog = host.querySelector('[role="dialog"]');
    expect(dialog).toBeTruthy();
    expect(dialog!.querySelector('#confirm-dialog-title')?.textContent).toBe('Cancel payment?');
    const messageEl = dialog!.querySelector('#confirm-dialog-message')!;
    expect(messageEl.textContent).toContain('₹3,200.00 from Ravi Stores on 24-12-2026');
    expect(messageEl.textContent).toContain('Receipt PAY-2026-002');
    expect(messageEl.textContent).toContain('The bills it paid will show as unpaid again.');
    expect(messageEl.textContent).not.toContain('PAY-2026-001');
    expect(messageEl.textContent).not.toContain('5,000.00');
    const dateSpan = messageEl.querySelector('strong span');
    expect(dateSpan?.textContent).toBe('24-12-2026');
    expect((dateSpan as HTMLElement | null)?.style.whiteSpace).toBe('nowrap');
  });

  it('formats payment vouchers with to, omits missing reference line, and hides bill sentence when unallocated', () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);

    const paymentVoucher: LedgerStatementEntry = {
      entry_id: 103,
      entry_type: 'payment',
      date: '2026-12-24',
      voucher_type: 'Payment',
      reference_number: 'PAY-2026-009',
      particulars: 'Payment (bank)',
      debit: 3200,
      credit: 0,
      balance: 3200,
      invoice_allocations: [],
    };

    act(() => {
      root!.render(
        <ConfirmDialog
          title="Cancel payment?"
          message={buildCancelPaymentMessage(paymentVoucher, 'Ravi Stores', 'INR')}
          confirmText="Cancel Payment"
          cancelText="Keep"
          danger
          onConfirm={() => undefined}
          onCancel={() => undefined}
        />,
      );
    });

    const messageEl = host.querySelector('#confirm-dialog-message')!;
    expect(messageEl.textContent).toContain('₹3,200.00 to Ravi Stores on 24-12-2026');
    expect(messageEl.querySelector('.table-subtext')?.textContent).toBe('Payment PAY-2026-009');
    expect(messageEl.textContent).not.toContain('The bills it paid will show as unpaid again.');

    const noRefPayment: LedgerStatementEntry = { ...paymentVoucher, reference_number: null };
    act(() => {
      root!.render(
        <ConfirmDialog
          title="Cancel payment?"
          message={buildCancelPaymentMessage(noRefPayment, 'Ravi Stores', 'INR')}
          confirmText="Cancel Payment"
          cancelText="Keep"
          danger
          onConfirm={() => undefined}
          onCancel={() => undefined}
        />,
      );
    });

    expect(host.querySelector('#confirm-dialog-message .table-subtext')).toBeNull();
  });
});
