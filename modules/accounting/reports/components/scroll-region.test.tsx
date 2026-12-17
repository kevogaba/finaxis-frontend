import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { ScrollRegion } from './scroll-region';

interface FakeObserver {
  callback: () => void;
  targets: Element[];
}

/** jsdom has no ResizeObserver: a fake keeps each instance so a test can report a resize. */
function stubResizeObserver(): FakeObserver[] {
  const instances: FakeObserver[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      record: FakeObserver;
      constructor(callback: () => void) {
        this.record = { callback, targets: [] };
        instances.push(this.record);
      }
      observe(target: Element) {
        this.record.targets.push(target);
      }
      disconnect() {
        this.record.targets = [];
      }
    },
  );
  return instances;
}

function measure(region: HTMLElement, scrollWidth: number, clientWidth: number) {
  Object.defineProperty(region, 'scrollWidth', { configurable: true, value: scrollWidth });
  Object.defineProperty(region, 'clientWidth', { configurable: true, value: clientWidth });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ScrollRegion', () => {
  it('names a region and keeps it a keyboard stop where the browser cannot measure it', () => {
    renderWithProviders(
      <ScrollRegion label="Assets table">
        <table />
      </ScrollRegion>,
    );

    const region = screen.getByRole('region', { name: 'Assets table' });
    expect(region).toHaveAttribute('tabindex', '0');
  });

  it('is a keyboard stop only while its content overflows', () => {
    const instances = stubResizeObserver();
    renderWithProviders(
      <ScrollRegion label="Assets table">
        <table />
      </ScrollRegion>,
    );
    const region = screen.getByRole('region', { name: 'Assets table' });
    const observer = instances.find((instance) => instance.targets.includes(region));
    if (!observer) throw new Error('the region is not observed');

    measure(region, 360, 800);
    act(() => {
      observer.callback();
    });
    expect(region).not.toHaveAttribute('tabindex');

    measure(region, 960, 343);
    act(() => {
      observer.callback();
    });
    expect(region).toHaveAttribute('tabindex', '0');
  });
});
