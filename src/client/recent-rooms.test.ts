import { describe, expect, it } from 'vitest';
import { forgetRoom, loadRecentRooms, rememberRoom } from './recent-rooms.js';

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

describe('daftar room terakhir', () => {
  it('menyimpan room terbaru di atas dan tidak menyimpan kode yang sama dua kali', () => {
    const storage = createMemoryStorage();
    rememberRoom(storage, 'ABC234', 'host', 1000);
    rememberRoom(storage, 'XYZ789', 'player', 2000);
    rememberRoom(storage, 'ABC234', 'player', 3000);

    expect(loadRecentRooms(storage)).toEqual([
      { code: 'ABC234', role: 'player', openedAt: 3000 },
      { code: 'XYZ789', role: 'player', openedAt: 2000 },
    ]);
  });

  it('membuang data rusak dan room yang sudah dilupakan', () => {
    const storage = createMemoryStorage();
    storage.setItem('ceki:recent-rooms', JSON.stringify([
      { code: 'ABC234', role: 'host', openedAt: 1 },
      { code: 'bad code', role: 'host', openedAt: 2 },
      { code: 'QWE111', role: 'king', openedAt: 3 },
    ]));
    expect(loadRecentRooms(storage)).toEqual([{ code: 'ABC234', role: 'host', openedAt: 1 }]);

    forgetRoom(storage, 'ABC234');
    expect(loadRecentRooms(storage)).toEqual([]);
  });

  it('data yang bukan JSON dianggap kosong', () => {
    const storage = createMemoryStorage();
    storage.setItem('ceki:recent-rooms', '{broken');
    expect(loadRecentRooms(storage)).toEqual([]);
  });
});
