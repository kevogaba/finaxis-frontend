// @vitest-environment node
import { renderToString } from 'react-dom/server';
import { expect, it } from 'vitest';
import { HeaderActions } from './header-actions';

it('renders on the server, where there is no document', () => {
  const html = renderToString(
    <HeaderActions
      subject="June 2026"
      more={[
        { id: 'a', label: 'Trial balance', href: '/a' },
        { id: 'b', label: 'Income statement', href: '/b' },
      ]}
    />,
  );
  expect(html).toContain('More actions for June 2026');
});
