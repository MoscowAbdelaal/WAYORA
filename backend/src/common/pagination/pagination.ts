export interface PaginationMetadata {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export function createPaginationMetadata(
  page: number,
  limit: number,
  total: number,
): PaginationMetadata {
  const safePage = Math.max(1, Math.trunc(page));
  const safeLimit = Math.max(1, Math.trunc(limit));
  const safeTotal = Math.max(0, Math.trunc(total));
  const totalPages = Math.ceil(safeTotal / safeLimit);

  return {
    page: safePage,
    limit: safeLimit,
    total: safeTotal,
    totalPages,
    hasNextPage: safePage < totalPages,
    hasPreviousPage: safePage > 1 && totalPages > 0,
  };
}

export function createPaginatedResponse<T, K extends string>(
  collectionName: K,
  items: T[],
  page: number,
  limit: number,
  total: number,
): Record<K, T[]> & { pagination: PaginationMetadata } {
  return {
    [collectionName]: items,
    pagination: createPaginationMetadata(page, limit, total),
  } as Record<K, T[]> & { pagination: PaginationMetadata };
}
