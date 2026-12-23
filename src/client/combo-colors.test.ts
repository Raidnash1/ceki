import { describe, expect, it } from 'vitest';
import type { CardId } from '../engine/cards.js';
import { comboColorIndexes } from './combo-colors.js';

const cards = (...texts: string[]): CardId[] => texts as CardId[];

describe('warna combo di tangan', () => {
  it('kartu yang belum jadi combo tidak punya warna', () => {
    expect(comboColorIndexes(cards('2s', '3s', '4s', 'Ac'), []).has('Ac' as CardId)).toBe(false);
  });

  it('warna mengikuti posisi kartu di tangan: combo paling depan mendapat nomor 0', () => {
    const first = comboColorIndexes(cards('2s', '3s', '4s', '5h', '6h', '7h'), []);
    expect(first.get('2s' as CardId)).toBe(0);
    expect(first.get('5h' as CardId)).toBe(1);
  });

  it('mengubah urutan tangan mengubah warna combo', () => {
    const moved = comboColorIndexes(cards('5h', '6h', '7h', '2s', '3s', '4s'), []);
    expect(moved.get('5h' as CardId)).toBe(0);
    expect(moved.get('2s' as CardId)).toBe(1);
  });

  it('kartu yang dipindah jauh dari seri-nya tidak lagi satu combo', () => {
    const apart = comboColorIndexes(cards('2h', '3h', '9d', '4h'), []);
    expect(apart.has('2h' as CardId)).toBe(false);
    expect(apart.has('4h' as CardId)).toBe(false);
  });
});
