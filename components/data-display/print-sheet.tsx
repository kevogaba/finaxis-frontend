'use client';

import { useState, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';

/** The sheet alone on the paper, whatever else the page shows. */
const PRINT_RULES = `
@media screen { [data-print-sheet] { display: none; } }
@media print {
  body > :not([data-print-sheet]) { display: none !important; }
  @page { size: A4; margin: 18mm; }
}`;

/** "Print", and what it puts on an A4 sheet: `children`, which the page doesn't show. */
export function PrintSheet({ children }: { children: ReactNode }) {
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
        Print
      </Button>
      {printing &&
        createPortal(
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
        )}
    </>
  );
}
