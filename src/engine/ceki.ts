import { CARD_RANKS, CARD_SUITS, buildDeck, getCardDetails, type CardId, type CardRank } from './cards.js';
import { isSeriActive, classifyCombo } from './combos.js';

const NUMBER_RANKS = new Set<CardRank>(['2', '3', '4', '5', '6', '7', '8', '9', '10']);
const FACE_RANKS = new Set<CardRank>(['J', 'Q', 'K']);

function rankGroup(rank: CardRank): 'number' | 'face' | null {
  if (NUMBER_RANKS.has(rank)) return 'number';
  if (FACE_RANKS.has(rank)) return 'face';
  return null;
}

function partitionableSubsets(hand: readonly CardId[], seriActive: boolean): boolean[] {
  const candidatesByCard: number[][] = Array.from({ length: hand.length }, () => []);
  const subsetCount = 1 << hand.length;

  for (let mask = 1; mask < subsetCount; mask += 1) {
    const cards = hand.filter((_, index) => (mask & (1 << index)) !== 0);
    const combo = classifyCombo(cards);
    if (!combo || (combo.kind === 'reel' && combo.fourAce !== true && !seriActive)) continue;
    for (let index = 0; index < hand.length; index += 1) {
      if ((mask & (1 << index)) !== 0) candidatesByCard[index]!.push(mask);
    }
  }

  const memo = new Map<number, boolean>([[0, true]]);
  function canPartition(remaining: number): boolean {
    const cached = memo.get(remaining);
    if (cached !== undefined) return cached;

    let firstIndex = 0;
    while ((remaining & (1 << firstIndex)) === 0) firstIndex += 1;
    const result = candidatesByCard[firstIndex]!.some((mask) =>
      (mask & remaining) === mask && canPartition(remaining ^ mask));
    memo.set(remaining, result);
    return result;
  }

  return Array.from({ length: subsetCount }, (_, subset) => canPartition(subset));
}

// Mode joker: kartu pelengkap dicoba satu per satu (termasuk joker di Deck) karena pola kartu literal tidak cukup.
function completingWithJokers(cards: readonly CardId[], candidates: readonly CardId[], seriActive: boolean): CardId[] {
  return candidates.filter((candidate) => {
    const combo = classifyCombo([...cards, candidate]);
    return combo !== null && (combo.kind !== 'reel' || combo.fourAce === true || seriActive);
  });
}

function completingCards(cards: readonly CardId[], seriActive: boolean): CardId[] {
  if (cards.length < 2) return [];
  const details = cards.map(getCardDetails);
  if (details.some((detail) => detail === null)) return [];
  const validDetails = details.filter((detail) => detail !== null);
  const first = validDetails[0];
  if (!first) return [];

  const results = new Set<CardId>();
  const group = rankGroup(first.rank);
  if (group !== null && validDetails.every((detail) => detail.suit === first.suit && rankGroup(detail.rank) === group)) {
    const ranks = validDetails.map((detail) => CARD_RANKS.indexOf(detail.rank)).sort((left, right) => left - right);
    const contiguous = ranks.every((rank, index) => index === 0 || rank === ranks[0]! + index);
    const minRank = group === 'number' ? CARD_RANKS.indexOf('2') : CARD_RANKS.indexOf('J');
    const maxRank = group === 'number' ? CARD_RANKS.indexOf('10') : CARD_RANKS.indexOf('K');
    if (contiguous && cards.length < maxRank - minRank + 1) {
      const low = ranks[0]!;
      const high = ranks[ranks.length - 1]!;
      if (low > minRank) results.add(`${CARD_RANKS[low - 1]}${first.suit}` as CardId);
      if (high < maxRank) results.add(`${CARD_RANKS[high + 1]}${first.suit}` as CardId);
    }
  }

  if (cards.length === 2 || cards.length === 3) {
    const sameRank = validDetails.every((detail) => detail.rank === first.rank);
    const uniqueSuits = new Set(validDetails.map((detail) => detail.suit)).size === cards.length;
    const fourAceAllowed = first.rank === 'A' && cards.length === 3;
    if (sameRank && uniqueSuits && (seriActive || fourAceAllowed)) {
      for (const suit of CARD_SUITS) {
        if (!validDetails.some((detail) => detail.suit === suit)) {
          results.add(`${first.rank}${suit}` as CardId);
        }
      }
    }
  }

  return [...results];
}

export function findCekiCards(
  hand: readonly CardId[],
  ownTable: readonly (readonly CardId[])[],
  allTableCards: readonly CardId[],
  jokers = false,
  jokerRank: CardRank = '8',
): CardId[] {
  if (hand.length === 0) return [];

  const unavailable = new Set<CardId>([...hand, ...allTableCards]);
  const seriActive = isSeriActive(ownTable);
  const deck = buildDeck(jokers, jokerRank);
  const candidates = deck.filter((card) => !unavailable.has(card));
  const candidateSet = new Set(candidates);
  const partitionable = partitionableSubsets(hand, seriActive);
  const allCardsMask = (1 << hand.length) - 1;
  const outs = new Set<CardId>();

  if (partitionable[allCardsMask]) {
    for (const candidate of candidates) outs.add(candidate);
  }

  for (let finisherIndex = 0; finisherIndex < hand.length; finisherIndex += 1) {
    const baseMask = allCardsMask ^ (1 << finisherIndex);
    for (let groupMask = 1; groupMask <= allCardsMask; groupMask += 1) {
      if ((groupMask & baseMask) !== groupMask || partitionable[baseMask ^ groupMask] !== true) continue;
      const groupCards = hand.filter((_, index) => (groupMask & (1 << index)) !== 0);
      const completing = jokers
        ? completingWithJokers(groupCards, candidates, seriActive)
        : completingCards(groupCards, seriActive);
      for (const candidate of completing) {
        if (candidateSet.has(candidate)) outs.add(candidate);
      }
    }
  }

  return deck.filter((candidate) => outs.has(candidate));
}
