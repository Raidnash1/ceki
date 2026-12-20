import { describe, expect, it } from 'vitest';
import {
  clearActiveGameKey,
  getOrCreateActiveGameKey,
  handOrderStorageKey,
  loadAutoSort,
  loadHandOrder,
  moveHandCard,
  reconcileHandOrder,
  saveAutoSort,
  saveHandOrder,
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

describe('active game key', () => {
  it('reuses the tab key until a lobby transition clears it', () => {
    const storage = createMemoryStorage();
    expect(getOrCreateActiveGameKey(storage, () => 'first')).toBe('first');
    expect(getOrCreateActiveGameKey(storage, () => 'second')).toBe('first');
    clearActiveGameKey(storage);
    expect(getOrCreateActiveGameKey(storage, () => 'second')).toBe('second');
  });
});

describe('hand order storage', () => {
  it('round-trips canonical card order separately for each game', () => {
    const storage = createMemoryStorage();
    const order = ['Kd', '10h', '2c'] as const;

    saveHandOrder(storage, 'game/one', order);

    expect(loadHandOrder(storage, 'game/one')).toEqual(order);
    expect(loadHandOrder(storage, 'game/two')).toEqual([]);
    expect(handOrderStorageKey('game/one')).not.toBe(handOrderStorageKey('game/two'));
  });

  it('keeps the saved order and appends new cards without restoring stale or duplicate cards', () => {
    expect(reconcileHandOrder(['Kd', '2c', 'Kd'], ['2c', '10h', 'Kd'])).toEqual(['Kd', '2c', '10h']);
  });

  it('moves a card before or after another card without mutating the hand', () => {
    const hand = ['2c', '3c', '4c', '5c'] as const;
    expect(moveHandCard(hand, '5c', '3c')).toEqual(['2c', '5c', '3c', '4c']);
    expect(moveHandCard(hand, '2c', '3c', 'after')).toEqual(['3c', '2c', '4c', '5c']);
    expect(hand).toEqual(['2c', '3c', '4c', '5c']);
  });

  it('ignores malformed data and non-canonical card ids', () => {
    const storage = createMemoryStorage();
    storage.setItem(handOrderStorageKey('game'), '{broken');
    expect(loadHandOrder(storage, 'game')).toEqual([]);

    storage.setItem(handOrderStorageKey('game'), JSON.stringify(['Kd', 'wrong', 2]));
    expect(loadHandOrder(storage, 'game')).toEqual(['Kd']);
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
