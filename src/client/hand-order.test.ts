import { describe, expect, it } from 'vitest';
import {
  loadAutoSort,
  moveHandCard,
  reconcileHandOrder,
  saveAutoSort,
  sortHandAutomatically,
} from './hand-order.js';

function createMemoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
    clear: () => values.clear(),
    key: (index) => [...values.keys()][index] ?? null,
    get length() { return values.size; },
  };
}

describe('hand order', () => {
  it('keeps the saved order and appends new cards without restoring stale or duplicate cards', () => {
    expect(reconcileHandOrder(['Kd', '2c', 'Kd'], ['2c', '10h', 'Kd'])).toEqual(['Kd', '2c', '10h']);
  });

  it('moves a card before or after another card without mutating the hand', () => {
    const hand = ['2c', '3c', '4c', '5c'] as const;
    expect(moveHandCard(hand, '5c', '3c')).toEqual(['2c', '5c', '3c', '4c']);
    expect(moveHandCard(hand, '2c', '3c', 'after')).toEqual(['3c', '2c', '4c', '5c']);
    expect(hand).toEqual(['2c', '3c', '4c', '5c']);
  });
});

describe('automatic hand sort', () => {
  it('groups cards by suit in s, h, d, c order and then by rank', () => {
    expect(sortHandAutomatically(['Kc', '2h', 'As', '10s', '3h', 'Ad', 'Js'])).toEqual([
      'As', '10s', 'Js', '2h', '3h', 'Ad', 'Kc',
    ]);
  });

  it('does not change the input array', () => {
    const hand = ['Kc', 'As'] as const;
    sortHandAutomatically([...hand]);
    expect([...hand]).toEqual(['Kc', 'As']);
  });

  it('defaults to off and stores the on/off setting per browser', () => {
    const storage = createMemoryStorage();
    expect(loadAutoSort(storage)).toBe(false);

    saveAutoSort(storage, true);
    expect(loadAutoSort(storage)).toBe(true);

    saveAutoSort(storage, false);
    expect(loadAutoSort(storage)).toBe(false);
  });
});
