import { CARD_RANKS, getCardDetails, isJokerCard, type CardId, type CardRank } from './cards.js';
import { classifyCombo, isSeriActive } from './combos.js';

export type DiscardTargetError = 'too_early' | 'unknown_target' | 'no_jago' | 'reel_needs_seri' | 'too_deep';

export type DiscardTargetResult =
  | { ok: true; cards: CardId[] }
  | { ok: false; code: DiscardTargetError };

export interface JagoCompletion {
  pair: readonly [CardId, CardId];
  kind: 'seri' | 'reel';
  // Reel empat As (dengan joker) tidak membutuhkan Seri.
  fourAce?: true;
}

export interface DiscardTargetInput {
  initialHand: readonly CardId[];
  finalTable: readonly (readonly CardId[])[];
  discard: readonly CardId[];
  target: CardId;
  turnNumber: number;
  playerCount: number;
  // Batas kartu teratas Buangan yang boleh diambil. Null = tanpa batas.
  pickupLimit?: number | null;
  // Pengambilan pertama dari Buangan dalam match: hanya Seri murni.
  firstPickup?: boolean;
}

const NUMBER_RANKS = new Set<CardRank>(['2', '3', '4', '5', '6', '7', '8', '9', '10']);
const FACE_RANKS = new Set<CardRank>(['J', 'Q', 'K']);

function rankGroup(rank: CardRank): 'number' | 'face' | null {
  if (NUMBER_RANKS.has(rank)) return 'number';
  if (FACE_RANKS.has(rank)) return 'face';
  return null;
}

// pureSeriOnly: pengambilan pertama dari Buangan dalam satu match. Tanpa joker (Seri atau Reel murni).
export function findJagoPairs(hand: readonly CardId[], target: CardId, pureSeriOnly = false): JagoCompletion[] {
  const targetDetails = getCardDetails(target);
  if (!targetDetails) return [];

  const completions: JagoCompletion[] = [];
  for (let firstIndex = 0; firstIndex < hand.length; firstIndex += 1) {
    const firstCard = hand[firstIndex]!;
    const first = getCardDetails(firstCard);
    for (let secondIndex = firstIndex + 1; secondIndex < hand.length; secondIndex += 1) {
      const secondCard = hand[secondIndex]!;
      // Joker menggantikan kartu apa pun: pasangan diuji langsung sebagai kombinasi dengan Target.
      if (isJokerCard(firstCard) || isJokerCard(secondCard)) {
        if (pureSeriOnly) continue;
        const combo = classifyCombo([firstCard, secondCard, target]);
        if (combo !== null) {
          completions.push({
            pair: [firstCard, secondCard],
            kind: combo.kind,
            ...(combo.kind === 'reel' && combo.fourAce === true ? { fourAce: true as const } : {}),
          });
        }
        continue;
      }
      const second = getCardDetails(secondCard);
      if (!first || !second) continue;

      if (
        first.rank === second.rank &&
        first.rank === targetDetails.rank &&
        first.suit !== second.suit &&
        targetDetails.suit !== first.suit &&
        targetDetails.suit !== second.suit
      ) {
        completions.push({ pair: [firstCard, secondCard], kind: 'reel' });
      }

      const group = rankGroup(first.rank);
      if (
        first.suit !== second.suit ||
        first.suit !== targetDetails.suit ||
        group === null ||
        rankGroup(second.rank) !== group ||
        rankGroup(targetDetails.rank) !== group
      ) {
        continue;
      }

      const firstRank = CARD_RANKS.indexOf(first.rank);
      const secondRank = CARD_RANKS.indexOf(second.rank);
      if (Math.abs(firstRank - secondRank) !== 1) continue;

      const targetRank = CARD_RANKS.indexOf(targetDetails.rank);
      if (targetRank === Math.min(firstRank, secondRank) - 1 || targetRank === Math.max(firstRank, secondRank) + 1) {
        completions.push({ pair: [firstCard, secondCard], kind: 'seri' });
      }
    }
  }

  return completions;
}

function isFourthAce(hand: readonly CardId[], target: CardId): boolean {
  return getCardDetails(target)?.rank === 'A' && hand.filter((card) => getCardDetails(card)?.rank === 'A').length === 3;
}

export function validateDiscardTarget(input: DiscardTargetInput): DiscardTargetResult {
  if (input.turnNumber <= input.playerCount) return { ok: false, code: 'too_early' };

  const targetIndex = input.discard.indexOf(input.target);
  if (targetIndex === -1) return { ok: false, code: 'unknown_target' };

  if (input.pickupLimit !== undefined && input.pickupLimit !== null &&
    input.discard.length - targetIndex > input.pickupLimit) {
    return { ok: false, code: 'too_deep' };
  }

  const completions = findJagoPairs(input.initialHand, input.target, input.firstPickup === true);
  const hasSeri = completions.some(({ kind, fourAce }) => kind === 'seri' || fourAce === true);
  const hasReel = completions.some(({ kind }) => kind === 'reel');
  if (!hasSeri && !hasReel) return { ok: false, code: 'no_jago' };

  if (
    hasReel &&
    !hasSeri &&
    !isFourthAce(input.initialHand, input.target) &&
    !isSeriActive(input.finalTable)
  ) {
    return { ok: false, code: 'reel_needs_seri' };
  }

  return { ok: true, cards: input.discard.slice(targetIndex) };
}
