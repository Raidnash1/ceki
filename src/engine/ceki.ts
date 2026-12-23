import { isJokerCard, type CardId } from './cards.js';
import { isSeriActive } from './combos.js';
import { canPartitionHand, canPartitionInOrder } from './grouping.js';

// Ceki: Hand dengan urutan sekarang. Membuang satu kartu literal (joker tidak pernah menjadi Finisher Ceki),
// lalu sisa Hand yang berurutan harus habis dibagi menjadi combo yang berdampingan.
export function canCekiByDiscard(hand: readonly CardId[], ownTable: readonly (readonly CardId[])[]): boolean {
  if (hand.length === 0) return false;
  const seriActive = isSeriActive(ownTable);
  return hand.some((card, index) =>
    !isJokerCard(card) && canPartitionInOrder(hand.filter((_, other) => other !== index), seriActive));
}

// Bisa Ceki dengan urutan apa pun. Dipakai untuk jebakan: pemain berikutnya bebas mengatur ulang Hand-nya di gilirannya.
export function canCekiAnyOrder(hand: readonly CardId[], ownTable: readonly (readonly CardId[])[]): boolean {
  if (hand.length === 0) return false;
  const seriActive = isSeriActive(ownTable);
  return hand.some((card, index) =>
    !isJokerCard(card) && canPartitionHand(hand.filter((_, other) => other !== index), seriActive));
}
