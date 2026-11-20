import { createPaginatedResponse, createPaginationMetadata } from './pagination';

describe('pagination helpers', () => {
  it('returns zero pages and an empty collection for no matches', () => {
    expect(createPaginatedResponse('results', [], 1, 20, 0)).toEqual({
      results: [],
      pagination: {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
  });

  it('preserves page metadata when a requested page has no records', () => {
    expect(createPaginationMetadata(3, 10, 12)).toEqual({
      page: 3,
      limit: 10,
      total: 12,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true,
    });
  });

  it('does not report a previous page when the collection is empty', () => {
    expect(createPaginationMetadata(2, 10, 0).hasPreviousPage).toBe(false);
  });
});
