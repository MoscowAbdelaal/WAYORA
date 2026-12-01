import { paginationMetadata } from './pagination';

describe('paginationMetadata', () => {
  it('returns navigable metadata for a populated result', () => {
    expect(paginationMetadata(2, 10, 25)).toEqual({ page: 2, limit: 10, total: 25, totalPages: 3, hasNextPage: true, hasPreviousPage: true });
  });

  it('returns a valid empty response without phantom pages', () => {
    expect(paginationMetadata(1, 10, 0)).toEqual({ page: 1, limit: 10, total: 0, totalPages: 0, hasNextPage: false, hasPreviousPage: false });
  });
});
