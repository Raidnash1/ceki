import { DEFAULT_RULES, type PointValues, type Rules } from '../shared/constants.js';
import type { GamePlayer, MatchScore, MatchState, SeatState } from '../shared/types.js';
import { getCardDetails, isJokerCard, type CardId, type CardRank } from './cards.js';
import { isSeriActive, jokerResolutions } from './combos.js';
import { groupHand } from './grouping.js';

const FACE_RANKS = new Set<CardRank>(['J', 'Q', 'K']);

function cardPoints(card: CardId, values: PointValues): number {
  const rank = getCardDetails(card)?.rank;
  if (rank === 'A') return values.ace;
  if (rank && FACE_RANKS.has(rank)) return values.face;
  return values.number;
}

function literalPoints(cards: readonly CardId[], values: PointValues): number {
  return cards.reduce((sum, card) => sum + cardPoints(card, values), 0);
}

// Joker di meja dihitung dari kartu penggantinya yang poinnya paling tinggi (lihat PRD mode sulit).
function groupPoints(group: readonly CardId[], values: PointValues): number {
  if (!group.some(isJokerCard)) return literalPoints(group, values);
  const resolutions = jokerResolutions(group);
  if (resolutions.length === 0) return literalPoints(group, values);
  return Math.max(...resolutions.map((resolved) => literalPoints(resolved, values)));
}

function tablePoints(groups: readonly (readonly CardId[])[], values: PointValues): number {
  return groups.reduce((sum, group) => sum + groupPoints(group, values), 0);
}

export function scoreMatch(
  match: MatchState,
  seats: readonly (GamePlayer | SeatState)[],
  rules: Readonly<Rules> = DEFAULT_RULES,
): MatchScore[] {
  if (match.status !== 'ended' || match.endReason === null || match.endSeat === null) return [];

  return seats.map(({ seat }) => {
    if (match.endReason === 'explosion' && !rules.explosionAccumulates) {
      const explosion = seat === match.endSeat ? rules.explosionPenalty : 0;
      return {
        seat,
        combo: 0,
        finisher: 0,
        unmatched: 0,
        joker: 0,
        trap: 0,
        explosion,
        total: explosion,
        groupedHand: [],
        unmatchedHand: [],
        trapCards: [],
      };
    }

    // Finisher udara: hanya Finisher yang mendapat poin. Pemain lain dan semua Trap bernilai 0.
    // Udara: Ceki tanpa pernah mengambil dari Buangan dalam match ini.
    const udara = match.endReason === 'ceki' && rules.udaraRule && match.pickedFromDiscard[match.endSeat!] !== true;
    if (udara && seat !== match.endSeat) {
      return {
        seat,
        combo: 0,
        finisher: 0,
        unmatched: 0,
        joker: 0,
        trap: 0,
        explosion: 0,
        total: 0,
        groupedHand: [],
        unmatchedHand: [],
        trapCards: [],
      };
    }

    // Explosion yang menambah: poin lain tetap dihitung, penalti Explosion ditambahkan ke pemain yang meledak.
    const explosion = match.endReason === 'explosion' && seat === match.endSeat ? rules.explosionPenalty : 0;
    const table = match.table[seat] ?? [];
    const hand = match.hands[seat] ?? [];
    const grouping = groupHand(hand, isSeriActive(table), rules);
    const combo = tablePoints(table, rules.comboPoints) + grouping.comboPoints;
    const finisher = match.endReason === 'ceki' && seat === match.endSeat && match.finisher !== null
      ? (isJokerCard(match.finisher) ? rules.jokerFinisherPoints : cardPoints(match.finisher, rules.finisherPoints))
      : 0;
    const trapCards = udara ? [] : match.traps.filter((trap) => trap.makerSeat === seat).map(({ card }) => card);
    const trap = trapCards.reduce((sum, card) => sum + cardPoints(card, rules.trapPoints), 0);
    const unmatched = grouping.unmatchedPoints;
    // Joker yang masih di Hand saat match berakhir, dan joker yang pernah dibuang, masing-masing kena penalti.
    const jokerCount = grouping.unmatchedJokers + (match.jokerDiscards[seat] ?? 0);
    const joker = jokerCount * rules.jokerPenalty;

    return {
      seat,
      combo,
      finisher,
      unmatched,
      joker,
      trap,
      explosion,
      total: combo + finisher + unmatched + joker + trap + explosion,
      groupedHand: grouping.groups.map(({ cards }) => cards),
      unmatchedHand: grouping.unmatched,
      trapCards,
    };
  });
}
