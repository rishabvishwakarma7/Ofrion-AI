import test from 'node:test';
import assert from 'node:assert/strict';
import { getNextTabIndex, paginateItems } from './uiHelpers';

test('paginateItems handles empty lists, normal ranges, and out-of-range page numbers safely', () => {
  const empty = paginateItems([], 3, 10);
  assert.deepEqual(empty, {
    pageItems: [],
    safePage: 1,
    totalPages: 1,
    startIndex: 0,
    endIndex: 0,
    totalItems: 0,
  });

  const items = [1, 2, 3, 4, 5, 6, 7];
  const p2 = paginateItems(items, 2, 3);
  assert.deepEqual(p2.pageItems, [4, 5, 6]);
  assert.equal(p2.safePage, 2);
  assert.equal(p2.totalPages, 3);
  assert.equal(p2.startIndex, 3);
  assert.equal(p2.endIndex, 6);

  const clampedHigh = paginateItems(items, 99, 3);
  assert.equal(clampedHigh.safePage, 3);
  assert.deepEqual(clampedHigh.pageItems, [7]);
});

test('paginateItems guards against NaN, negative, fractional, and invalid pageSize values', () => {
  const items = ['a', 'b', 'c', 'd'];

  const nanPage = paginateItems(items, Number.NaN, 2);
  assert.equal(nanPage.safePage, 1);
  assert.deepEqual(nanPage.pageItems, ['a', 'b']);

  const negPage = paginateItems(items, -5, 2);
  assert.equal(negPage.safePage, 1);
  assert.deepEqual(negPage.pageItems, ['a', 'b']);

  const fracPage = paginateItems(items, 2.9, 2);
  assert.equal(fracPage.safePage, 2);
  assert.deepEqual(fracPage.pageItems, ['c', 'd']);

  const invalidSize = paginateItems(items, 2, 0);
  assert.equal(invalidSize.totalPages, 4);
  assert.deepEqual(invalidSize.pageItems, ['b']);
});

test('getNextTabIndex navigates ARIA tablists with wrap-around, Home, End, and bounds safety', () => {
  assert.equal(getNextTabIndex('ArrowRight', 0, 4), 1);
  assert.equal(getNextTabIndex('ArrowRight', 3, 4), 0);
  assert.equal(getNextTabIndex('ArrowDown', 1, 4), 2);
  assert.equal(getNextTabIndex('ArrowLeft', 0, 4), 3);
  assert.equal(getNextTabIndex('ArrowUp', 2, 4), 1);
  assert.equal(getNextTabIndex('Home', 2, 4), 0);
  assert.equal(getNextTabIndex('End', 0, 4), 3);
  assert.equal(getNextTabIndex('Enter', 1, 4), null);
  assert.equal(getNextTabIndex('ArrowRight', 0, 0), null);
});
