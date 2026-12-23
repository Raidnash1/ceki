import { getCardDetails, isJokerCard, type CardId } from '../engine/cards.js';

// Urutan nilai Capsa (rendah ke tinggi). Jenis kartu (suit) tidak dipakai untuk membandingkan, hanya untuk Seri.
export const CAPSA_RANK_ORDER = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'] as const;
const TWO_RANK = CAPSA_RANK_ORDER.indexOf('2');

// Nilai angka untuk Seri: hanya 2 sampai 10 yang boleh berurutan.
const SERI_VALUE: Readonly<Record<string, number>> = {
  '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10,
};

export type CapsaKind = 'single' | 'pair' | 'triple' | 'quad' | 'seri' | 'fullhouse';

// Satu kombinasi. ranks: untuk Full House berisi nilai triple (menurun), untuk lainnya satu nilai.
export interface CapsaPlay {
  kind: CapsaKind;
  cards: CardId[];
  size: number;
  ranks: number[];
  bomb: boolean;
}

function standardDetails(card: CardId) {
  if (isJokerCard(card)) return null;
  return getCardDetails(card);
}

export function capsaRankIndex(card: CardId): number {
  const details = standardDetails(card);
  return details === null ? -1 : CAPSA_RANK_ORDER.indexOf(details.rank as (typeof CAPSA_RANK_ORDER)[number]);
}

// Kombinasi Full House untuk `groups` Full House sekaligus (banting melawan `groups` kartu 2).
// Mengembalikan nilai triple tiap Full House, menurun. Null jika kartu tidak bisa dibagi begitu.
export function fullHouseRanks(cards: readonly CardId[], groups: number): number[] | null {
  if (cards.length !== groups * 5) return null;
  const counts = new Map<number, number>();
  for (const card of cards) {
    const rank = capsaRankIndex(card);
    if (rank < 0) return null;
    counts.set(rank, (counts.get(rank) ?? 0) + 1);
  }
  const ranks = [...counts.keys()].sort((a, b) => a - b);

  function solve(index: number, triplesLeft: number, pairsLeft: number, triples: number[]): number[] | null {
    if (index === ranks.length) return triplesLeft === 0 && pairsLeft === 0 ? triples : null;
    const rank = ranks[index]!;
    const count = counts.get(rank)!;
    for (let triple = 0; triple <= Math.min(triplesLeft, Math.floor(count / 3)); triple += 1) {
      const rest = count - 3 * triple;
      if (rest % 2 !== 0) continue;
      const pair = rest / 2;
      if (pair > pairsLeft) continue;
      const found = solve(index + 1, triplesLeft - triple, pairsLeft - pair, [...triples, ...Array<number>(triple).fill(rank)]);
      if (found !== null) return found;
    }
    return null;
  }

  const found = solve(0, groups, groups, []);
  return found === null ? null : [...found].sort((a, b) => b - a);
}

// Mengenali kombinasi biasa. Null jika bukan kombinasi yang sah.
export function classifyCapsa(cards: readonly CardId[]): CapsaPlay | null {
  const n = cards.length;
  if (n === 0) return null;
  const details = cards.map(standardDetails);
  if (details.some((detail) => detail === null)) return null;
  const valid = details as NonNullable<(typeof details)[number]>[];
  const ranks = valid.map((detail) => CAPSA_RANK_ORDER.indexOf(detail.rank as (typeof CAPSA_RANK_ORDER)[number]));
  const sameRank = ranks.every((rank) => rank === ranks[0]);

  if (n === 1) return { kind: 'single', cards: [...cards], size: 1, ranks: [ranks[0]!], bomb: false };
  if (sameRank && n === 2) return { kind: 'pair', cards: [...cards], size: 2, ranks: [ranks[0]!], bomb: false };
  if (sameRank && n === 3) return { kind: 'triple', cards: [...cards], size: 3, ranks: [ranks[0]!], bomb: false };
  if (sameRank && n === 4) return { kind: 'quad', cards: [...cards], size: 4, ranks: [ranks[0]!], bomb: true };
  if (n === 5) {
    const groups = fullHouseRanks(cards, 1);
    if (groups !== null) return { kind: 'fullhouse', cards: [...cards], size: 5, ranks: groups, bomb: false };
  }

  // Seri: minimal 3 kartu, jenis sama, angka 2–10 berurutan tanpa celah dan tanpa pengulangan.
  const suit = valid[0]!.suit;
  if (n >= 3 && valid.every((detail) => detail.suit === suit)) {
    const values = valid.map((detail) => SERI_VALUE[detail.rank]);
    if (values.every((value): value is number => value !== undefined)) {
      const sorted = [...values].sort((a, b) => a - b);
      const consecutive = sorted.every((value, index) => index === 0 || value === sorted[index - 1]! + 1);
      if (consecutive) return { kind: 'seri', cards: [...cards], size: n, ranks: [sorted[n - 1]!], bomb: n >= 4 };
    }
  }
  return null;
}

// Kartu 2 di meja: tunggal, pasangan, atau tiga kartu 2 yang sama.
export function isTwoTable(play: CapsaPlay): boolean {
  return (play.kind === 'single' || play.kind === 'pair' || play.kind === 'triple') && play.ranks[0] === TWO_RANK;
}

// Bom: 4 kartu angka sama, atau Seri 4+ kartu dengan jenis sama. Hanya bisa melawan kartu 2.
export function isBomb(play: CapsaPlay): boolean {
  return play.bomb;
}

export function compareRanks(left: readonly number[], right: readonly number[]): number {
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] ?? -1) - (right[index] ?? -1);
    if (difference !== 0) return difference;
  }
  return 0;
}

// Kombinasi biasa yang bisa menimpa meja (jenis dan jumlah kartu sama, nilai lebih tinggi).
export function beatsNormally(table: CapsaPlay, play: CapsaPlay): boolean {
  return play.kind === table.kind && play.size === table.size && compareRanks(play.ranks, table.ranks) > 0;
}

// Banting: `groups` Full House sekaligus untuk melawan `groups` kartu 2 di meja.
export function bantingPlay(cards: readonly CardId[], groups: number): CapsaPlay | null {
  const ranks = fullHouseRanks(cards, groups);
  if (ranks === null) return null;
  return { kind: 'fullhouse', cards: [...cards], size: cards.length, ranks, bomb: false };
}
