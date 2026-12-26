import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { NomineePartsSection } from './nominee-parts-section';

describe('NomineePartsSection', () => {
  it("never says that the member died where that couldn't be read", () => {
    renderWithProviders(
      <NomineePartsSection
        nominees={{
          kind: 'failed',
          problem: {
            title: "This couldn't be loaded",
            description: 'Try again.',
            code: 'service_unavailable',
          } as never,
        }}
        transferHref={null}
      />,
    );
    expect(screen.getByText("This couldn't be loaded")).toBeInTheDocument();
    expect(screen.getByText(/We couldn't check whether that applies here/)).toBeInTheDocument();
    expect(screen.queryByText(/^The member has died/)).toBeNull();
  });
});
