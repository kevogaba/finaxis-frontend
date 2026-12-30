'use client';

import { useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import {
  UNDO_ACT_LABELS,
  UndoDialogs,
  type UndoDialogsProps,
} from '../../undoing/components/undo-dialogs';
import type { UndoAct } from '../../undoing/undo-rules';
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

/** Printing a receipt, undoing it, and the next member for a teller who just took it. */
export function ReceiptActions({
  receiptNumber,
  slip,
  timeZone,
  justTaken,
  undo,
}: {
  receiptNumber: string;
  /** `null` where it couldn't be read. */
  slip: NamedSlip | null;
  timeZone: string;
  justTaken: boolean;
  undo: Omit<UndoDialogsProps, 'open' | 'onClose'> & { acts: readonly UndoAct[] };
}) {
  const [act, setAct] = useState<UndoAct | null>(null);
  const [paper, setPaper] = useState<Paper | null>(null);
  const print = (wanted: Paper) => () => {
    // On the page before the browser takes its picture of it.
    flushSync(() => {
      setPaper(wanted);
    });
    window.print();
  };
  const { acts, ...dialogs } = undo;
  const undoing = acts.map((id): HeaderAction => ({
    id,
    label: UNDO_ACT_LABELS[id],
    danger: id !== 'approve',
    onSelect: () => {
      setAct(id);
    },
  }));
  const approve = undoing.find(({ id }) => id === 'approve');
  const next: HeaderAction | null = justTaken
    ? { id: 'next', label: 'Next member', href: TAKE_CASH_PATH }
    : null;
  // A decision that waits comes before printing; asking for one never does.
  const [secondary, ...more] = [
    ...undoing.filter(({ id }) => id === 'reject' || id === 'withdraw'),
    ...(slip
      ? [
          { id: 'slip', label: 'Print slip', onSelect: print('SLIP') },
          { id: 'a4', label: 'Print on A4', onSelect: print('A4') },
        ]
      : []),
    ...undoing.filter(({ id }) => id === 'ask'),
  ];
  return (
    <>
      <HeaderActions
        subject={`receipt ${receiptNumber}`}
        primary={approve ?? next}
        secondary={secondary}
        more={more}
      />
      <UndoDialogs
        {...dialogs}
        open={act}
        onClose={() => {
          setAct(null);
        }}
      />
      {paper !== null &&
        slip !== null &&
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
