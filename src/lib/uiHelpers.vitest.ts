import { describe, it, expect } from 'vitest';
import { getNextTabIndex, paginateItems } from './uiHelpers';

describe('uiHelpers', () => {
  it('paginates safely across valid, out-of-range, empty, and NaN inputs', () => {
    const items = ['a', 'b', 'c', 'd', 'e'];
    const p1 = paginateItems(items, 1, 2);
    expect(p1.pageItems).toEqual(['a', 'b']);
    expect(p1.totalPages).toBe(3);

    const overflow = paginateItems(items, 99, 2);
    expect(overflow.safePage).toBe(3);
    expect(overflow.pageItems).toEqual(['e']);

    const negative = paginateItems(items, -3, 2);
    expect(negative.safePage).toBe(1);

    const badNums = paginateItems([], Number.NaN, 0);
    expect(badNums.safePage).toBe(1);
    expect(badNums.totalPages).toBe(1);
    expect(badNums.pageItems).toEqual([]);
  });

  it('computes ARIA tab indices with wrap-around, Home, End, and neutral keys', () => {
    expect(getNextTabIndex('ArrowRight', 0, 4)).toBe(1);
    expect(getNextTabIndex('ArrowRight', 3, 4)).toBe(0);
    expect(getNextTabIndex('ArrowLeft', 0, 4)).toBe(3);
    expect(getNextTabIndex('ArrowUp', 2, 4)).toBe(1);
    expect(getNextTabIndex('ArrowDown', 1, 4)).toBe(2);
    expect(getNextTabIndex('Home', 2, 4)).toBe(0);
    expect(getNextTabIndex('End', 1, 4)).toBe(3);
    expect(getNextTabIndex('Enter', 1, 4)).toBeNull();
    expect(getNextTabIndex('ArrowRight', 0, 0)).toBeNull();
  });
});
