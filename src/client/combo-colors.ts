import { isSeriActive } from '../engine/combos.js';
import type { CardId } from '../engine/cards.js';
import { groupHand } from '../engine/grouping.js';
import { DEFAULT_RULES } from '../shared/constants.js';

// Warna border untuk tiap combo di tangan. Urutannya mengikuti posisi kartu di tangan.
export const COMBO_COLORS = ['#2563eb', '#16a34a', '#f59e0b', '#db2777', '#7c3aed', '#0891b2'] as const;

// Setiap kartu yang sudah jadi combo mendapat nomor combo. Nomor 0 untuk combo yang kartunya paling depan di tangan.
// Kartu yang belum jadi combo tidak ada di peta. Joker dihitung dari kartu pengganti.
export function comboColorIndexes(
  hand: readonly CardId[],
  table: readonly (readonly CardId[])[],
): Map<CardId, number> {
  const grouping = groupHand(hand, isSeriActive(table), DEFAULT_RULES);
  const groups = grouping.groups
    .map((group) => ({ cards: group.cards, first: Math.min(...group.cards.map((card) => hand.indexOf(card))) }))
    .sort((left, right) => left.first - right.first);

  const indexes = new Map<CardId, number>();
  groups.forEach((group, index) => {
    for (const card of group.cards) indexes.set(card, index);
  });
  return indexes;
}
