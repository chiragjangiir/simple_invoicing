import type { ReactNode } from 'react';
import type { LedgerStatementEntry } from '../types/api';
import formatCurrency, { formatDate } from '../utils/formatting';

export function buildCancelPaymentMessage(
  entry: LedgerStatementEntry,
  ledgerName: string,
  currencyCode: string,
): ReactNode {
  const isReceipt = entry.credit > 0 || entry.voucher_type.toLowerCase().includes('receipt');
  const amount = entry.credit > 0 ? entry.credit : entry.debit;
  const reference = entry.reference_number?.trim() || '';
  const hasAllocations = (entry.invoice_allocations?.length ?? 0) > 0;

  return (
    <>
      <strong style={{ display: 'block', marginBottom: reference ? '2px' : '4px' }}>
        {formatCurrency(amount, currencyCode)} {isReceipt ? 'from' : 'to'} {ledgerName} on{' '}
        <span style={{ whiteSpace: 'nowrap' }}>{formatDate(entry.date)}</span>
      </strong>
      {reference ? (
        <span className="table-subtext" style={{ display: 'block', marginBottom: '4px' }}>
          {isReceipt ? 'Receipt' : 'Payment'} {reference}
        </span>
      ) : null}
      This will mark the payment as cancelled and remove it from the ledger balance.
      {hasAllocations ? ' The bills it paid will show as unpaid again.' : ''} This cannot be undone.
    </>
  );
}
