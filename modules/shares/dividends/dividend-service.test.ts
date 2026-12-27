import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getShareProduct, listShareProducts } from '../products/share-product-service';
import { dividendProducts } from './dividend-service';

vi.mock('../products/share-product-service', () => ({
  getShareProduct: vi.fn(),
  listShareProducts: vi.fn(),
}));

const LISTED = '5a000000-0000-4000-8000-000000000001';
const LEFT_OUT = '5a000000-0000-4000-8000-000000000002';

describe('dividendProducts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listShareProducts).mockResolvedValue({
      items: [{ id: LISTED, name: 'Ordinary shares' }],
      page: { totalItems: 101 },
    } as never);
    vi.mocked(getShareProduct).mockResolvedValue({ id: LEFT_OUT, name: 'Old shares' } as never);
  });

  it('keeps a product with a rate that the page leaves out, or saving would drop its rate', async () => {
    expect(await dividendProducts([LISTED, LEFT_OUT])).toEqual({
      products: [
        { id: LISTED, name: 'Ordinary shares' },
        { id: LEFT_OUT, name: 'Old shares' },
      ],
      more: true,
    });
    expect(getShareProduct).toHaveBeenCalledExactlyOnceWith(LEFT_OUT);
  });
});
