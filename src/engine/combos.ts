import { CARD_RANKS, CARD_SUITS, getCardDetails, isCardId, isJokerCard, type CardId, type CardRank } from './cards.js';

export type ComboClassification = { kind: 'seri' } | { kind: 'reel'; fourAce?: true };

const NUMBER_RANKS = new Set<CardRank>(['2', '3', '4', '5', '6', '7', '8', '9', '10']);
const FACE_RANKS = new Set<CardRank>(['J', 'Q', 'K']);

function rankGroup(rank: CardRank): 'number' | 'face' | null {
  if (NUMBER_RANKS.has(rank)) return 'number';
  if (FACE_RANKS.has(rank)) return 'face';
  return null;
}

export function classifyCombo(cards: readonly CardId[]): ComboClassification | null {
  if (cards.length < 3 || cards.length > 9 || !cards.every(isCardId) || new Set(cards).size !== cards.length) {
    return null;
  }
  if (cards.some(isJokerCard)) return classifyWithJokers(cards);
  return classifyPlain(cards);
}

// Kombinasi dengan joker: dicoba semua kartu pengganti, pilih kombinasi yang paling tidak membutuhkan Seri.
function classifyWithJokers(cards: readonly CardId[]): ComboClassification | null {
  let best: ComboClassification | null = null;
  for (const resolved of jokerResolutions(cards)) {
    const combo = classifyPlain(resolved);
    if (combo === null) continue;
    if (best === null || comboRank(combo) < comboRank(best)) best = combo;
  }
  return best;
}

function comboRank(combo: ComboClassification): number {
  if (combo.kind === 'seri') return 0;
  return combo.fourAce === true ? 2 : 1;
}

// Semua cara menggantikan joker dengan kartu biasa sehingga seluruh kelompok menjadi combo sah.
// Pengganti hanya diambil dari kartu yang sama pangkat atau sama jenis dengan kartu biasa di kelompok.
export function jokerResolutions(cards: readonly CardId[]): CardId[][] {
  const key = cards.join(',');
  const cached = resolutionCache.get(key);
  if (cached !== undefined) return cached;

  const fixed: CardId[] = cards.filter((card) => !isJokerCard(card));
  const jokerCount = cards.length - fixed.length;
  const results: CardId[][] = [];
  if (fixed.length > 0) {
    const first = getCardDetails(fixed[0]!);
    if (first !== null && fixed.every((card) => getCardDetails(card) !== null)) {
      const sameRank = fixed.every((card) => getCardDetails(card)!.rank === first.rank);
      const sameSuit = fixed.every((card) => getCardDetails(card)!.suit === first.suit);
      const pool = CARD_SUITS.flatMap((suit) => CARD_RANKS.map((rank) => `${rank}${suit}` as CardId))
        .filter((card) => {
          if (fixed.includes(card)) return false;
          const details = getCardDetails(card)!;
          return (sameRank && details.rank === first.rank) || (sameSuit && details.suit === first.suit);
        });

      const picked: CardId[] = [];
      const walk = (index: number): void => {
        if (index === jokerCount) {
          let next = 0;
          const resolved = cards.map((card) => (isJokerCard(card) ? picked[next++]! : card));
          if (classifyPlain(resolved) !== null) results.push(resolved);
          return;
        }
        for (const option of pool) {
          if (picked.includes(option)) continue;
          picked.push(option);
          walk(index + 1);
          picked.pop();
        }
      };
      walk(0);
    }
  }
  resolutionCache.set(key, results);
  return results;
}

// Kartu yang dipakai untuk menghitung poin kelompok: joker mengambil kartu pengganti yang poinnya tertinggi.
export function bestResolution(cards: readonly CardId[], pointOf: (card: CardId) => number): CardId[] | null {
  if (!cards.some(isJokerCard)) return classifyPlain(cards) === null ? null : [...cards];
  let best: CardId[] | null = null;
  let bestPoints = -Infinity;
  for (const resolved of jokerResolutions(cards)) {
    const points = resolved.reduce((sum, card) => sum + pointOf(card), 0);
    if (points > bestPoints) {
      best = resolved;
      bestPoints = points;
    }
  }
  return best;
}

const resolutionCache = new Map<string, CardId[][]>();

function classifyPlain(cards: readonly CardId[]): ComboClassification | null {
  if (cards.length < 3 || cards.length > 9 || !cards.every(isCardId) || new Set(cards).size !== cards.length) {
    return null;
  }

  const details = cards.map(getCardDetails);
  if (details.some((card) => card === null)) return null;
  const validDetails = details.filter((card) => card !== null);
  const first = validDetails[0];
  if (!first) return null;

  if (
    (cards.length === 3 || cards.length === 4) &&
    validDetails.every((card) => card.rank === first.rank) &&
    new Set(validDetails.map((card) => card.suit)).size === cards.length
  ) {
    if (cards.length === 4 && first.rank === 'A') return { kind: 'reel', fourAce: true };
    return { kind: 'reel' };
  }

  const group = rankGroup(first.rank);
  if (group === null || validDetails.some((card) => card.suit !== first.suit || rankGroup(card.rank) !== group)) {
    return null;
  }

  const ranks = validDetails.map((card) => CARD_RANKS.indexOf(card.rank)).sort((left, right) => left - right);
  if (ranks.some((rank, index) => rank !== ranks[0]! + index)) return null;
  return { kind: 'seri' };
}

export function isSeriActive(table: readonly (readonly CardId[])[]): boolean {
  return table.some((cards) => {
    const combo = classifyCombo(cards);
    return combo?.kind === 'seri' || (combo?.kind === 'reel' && combo.fourAce === true);
  });
}
