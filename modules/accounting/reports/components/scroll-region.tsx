'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import TableContainer from '@mui/material/TableContainer';

interface ScrollRegionProps {
  label: string;
  /** A `maxHeight`/`minHeight` for the region; plain values only (this is a client boundary). */
  maxHeight?: Record<string, string> | string;
  minHeight?: number;
  children: ReactNode;
}

/**
 * A report table's scroll container: a named region that is a keyboard stop only while its table
 * actually overflows (axe `scrollable-region-focusable`). A statement holds several section tables,
 * so an always-focusable region would add a tab stop per section on a screen wide enough to need
 * none. Where nothing can measure (the server render, jsdom) it stays focusable, the safe side.
 */
export function ScrollRegion({ label, maxHeight, minHeight, children }: ScrollRegionProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(true);

  useEffect(() => {
    const region = ref.current;
    if (!region || typeof ResizeObserver === 'undefined') return;
    const settle = () => {
      setScrollable(
        region.scrollWidth > region.clientWidth || region.scrollHeight > region.clientHeight,
      );
    };
    settle();
    const observer = new ResizeObserver(settle);
    observer.observe(region);
    if (region.firstElementChild) observer.observe(region.firstElementChild);
    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <TableContainer
      ref={ref}
      role="region"
      aria-label={label}
      tabIndex={scrollable ? 0 : undefined}
      sx={{ maxHeight, minHeight }}
    >
      {children}
    </TableContainer>
  );
}
