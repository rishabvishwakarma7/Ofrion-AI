export interface PaginationSlice<T> {
  pageItems: T[];
  safePage: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  totalItems: number;
}

/**
 * Pure pagination helper guarding against negative, NaN, zero, or out-of-range page numbers.
 */
export function paginateItems<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize: number
): PaginationSlice<T> {
  const safeSize = Number.isFinite(pageSize) && pageSize >= 1 ? Math.floor(pageSize) : 1;
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const rawPage = Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1;
  const safePage = Math.min(totalPages, Math.max(1, rawPage));
  const startIndex = (safePage - 1) * safeSize;
  const endIndex = Math.min(totalItems, startIndex + safeSize);

  return {
    pageItems: items.slice(startIndex, endIndex),
    safePage,
    totalPages,
    startIndex,
    endIndex,
    totalItems,
  };
}

/**
 * Computes the next active tab index for ARIA tablists supporting ArrowLeft, ArrowRight, Home, and End.
 * Returns null for keys that do not change tab selection.
 */
export function getNextTabIndex(
  key: string,
  currentIndex: number,
  count: number
): number | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  const normalizedCurrent =
    Number.isFinite(currentIndex) && currentIndex >= 0
      ? Math.floor(currentIndex) % count
      : 0;

  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (normalizedCurrent + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (normalizedCurrent - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}
