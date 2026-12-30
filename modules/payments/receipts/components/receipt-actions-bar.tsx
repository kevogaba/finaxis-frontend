'use client';

import { useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { TAKE_CASH_PATH } from '../receipt-rules';
import { ReceiptSlip, type NamedSlip, type Paper } from './receipt-slip';

/** The slip alone on the paper, whatever else the page shows. A roll printer cuts by its own
 * settings, so only A4 names its size. */
const printRules = (paper: Paper) => `
@media screen { [data-print-slip] { display: none; } }
@media print {
  body > :not([data-print-slip]) { display: none !important; }
  @page { margin: ${paper === 'SLIP' ? '3mm' : '20mm'}; ${paper === 'A4' ? 'size: A4;' : ''} }
}`;

/** Printing a receipt, and the next member for a teller who just took it. */
export function ReceiptActions({
  slip,
  timeZone,
  justTaken,
}: {
  slip: NamedSlip;
  timeZone: string;
  justTaken: boolean;
}) {
  const [paper, setPaper] = useState<Paper | null>(null);
  const print = (wanted: Paper) => () => {
    // On the page before the browser takes its picture of it.
    flushSync(() => {
      setPaper(wanted);
    });
    window.print();
  };
  const printSlip: HeaderAction = { id: 'slip', label: 'Print slip', onSelect: print('SLIP') };
  const more: HeaderAction[] = [{ id: 'a4', label: 'Print on A4', onSelect: print('A4') }];
  return (
    <>
      <HeaderActions
        subject={`receipt ${slip.number}`}
        primary={justTaken ? { id: 'next', label: 'Next member', href: TAKE_CASH_PATH } : null}
        secondary={printSlip}
        more={more}
      />
      {paper !== null &&
        createPortal(
          <div data-print-slip="">
            <style>{printRules(paper)}</style>
            <ReceiptSlip slip={slip} paper={paper} timeZone={timeZone} />
          </div>,
          document.body,
        )}
    </>
  );
}
