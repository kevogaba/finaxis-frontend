'use client';

import { useState, useTransition, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';

/** The sheet alone on the paper, whatever else the page shows. */
const PRINT_RULES = `
@media screen { [data-print-sheet] { display: none; } }
@media print {
  body > :not([data-print-sheet]) { display: none !important; }
  @page { size: A4; margin: 18mm; }
}`;

/** An A4 sheet, on the page for the browser's picture of it and never on the screen. */
function Sheet({ children }: { children: ReactNode }) {
  return createPortal(
    <div data-print-sheet="">
      <style>{PRINT_RULES}</style>
      <Box
        sx={{
          fontSize: '10pt',
          lineHeight: 1.45,
          color: 'common.black',
          bgcolor: 'common.white',
          '& dl': { display: 'grid', gridTemplateColumns: '45mm 1fr', m: 0, my: '5mm' },
          '& dd': { m: 0 },
          '& table': { width: '100%', borderCollapse: 'collapse', my: '5mm' },
          '& th, & td': { p: '1.5mm 2mm', textAlign: 'left', borderBottom: '1px solid' },
          '& .amount': { textAlign: 'right', fontVariantNumeric: 'tabular-nums' },
          '& tr': { breakInside: 'avoid' },
        }}
      >
        {children}
      </Box>
    </div>,
    document.body,
  );
}

/** "Print", and what it puts on an A4 sheet: `children`, which the page doesn't show. */
export function PrintSheet({ label = 'Print', children }: { label?: string; children: ReactNode }) {
  const [printing, setPrinting] = useState(false);
  const print = () => {
    // On the page before the browser takes its picture of it.
    flushSync(() => {
      setPrinting(true);
    });
    // `print()` may return before the paper is made, as in Safari, so the sheet stays until then.
    window.addEventListener(
      'afterprint',
      () => {
        setPrinting(false);
      },
      { once: true },
    );
    window.print();
  };
  return (
    <>
      <Button variant="outlined" onClick={print}>
        {label}
      </Button>
      {printing && <Sheet>{children}</Sheet>}
    </>
  );
}

const PROBLEMS = {
  'too-long': 'These dates have more than 1,000 movements. Choose fewer days and print each part.',
  unavailable: 'The statement couldn’t be read, so nothing was printed. Try again.',
} as const;

/** A whole statement for paper, or why there is none. */
export type StatementRead<Statement> =
  { kind: 'ready'; statement: Statement } | { kind: keyof typeof PROBLEMS };

interface PrintStatementSheetProps<Statement> {
  /** Reads every movement, not only the page on the screen. */
  read: () => Promise<StatementRead<Statement>>;
  children: (statement: Statement) => ReactNode;
}

/** "Print" for a statement, which is read whole first. */
export function PrintStatementSheet<Statement>({
  read,
  children,
}: PrintStatementSheetProps<Statement>) {
  // In an object, so that any statement tells itself from none.
  const [paper, setPaper] = useState<{ statement: Statement } | null>(null);
  const [problem, setProblem] = useState<keyof typeof PROBLEMS | null>(null);
  const [reading, startReading] = useTransition();
  const print = () => {
    setProblem(null);
    startReading(async () => {
      const answer = await read().catch(() => ({ kind: 'unavailable' }) as const);
      if (answer.kind !== 'ready') {
        setProblem(answer.kind);
        return;
      }
      flushSync(() => {
        setPaper({ statement: answer.statement });
      });
      window.print();
    });
  };
  return (
    <Box sx={{ display: 'grid', gap: 2, justifyItems: 'end' }}>
      <Button variant="outlined" onClick={print} loading={reading}>
        Print
      </Button>
      {problem !== null && <Alert severity="warning">{PROBLEMS[problem]}</Alert>}
      {paper !== null && <Sheet>{children(paper.statement)}</Sheet>}
    </Box>
  );
}
