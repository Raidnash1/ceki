import { DEFAULT_RULES, type PointValues, type Rules } from '../shared/constants.js';
import { CARD_RANKS, CARD_SUITS, getCardDetails, isJokerCard, type CardId, type CardRank } from './cards.js';
import { bestResolution, classifyCombo, type ComboClassification } from './combos.js';

export interface HandGroup {
  cards: CardId[];
  kind: ComboClassification['kind'];
  fourAce?: true;
  points: number;
}

export interface HandGrouping {
  groups: HandGroup[];
  unmatched: CardId[];
  comboPoints: number;
  unmatchedPoints: number;
  // Joker yang tidak dipakai di kombinasi. Kena penalti joker, bukan poin kartu.
  unmatchedJokers: number;
  totalPoints: number;
}

interface ComboCandidate {
  mask: number;
  cards: CardId[];
  combo: ComboClassification;
}

interface Candidate extends ComboCandidate {
  points: number;
}

interface Plan {
  points: number;
  groups: Candidate[];
}

const FACE_RANKS = new Set<CardRank>(['J', 'Q', 'K']);

function cardPoints(card: CardId, values: PointValues): number {
  const rank = getCardDetails(card)?.rank;
  if (rank === 'A') return values.ace;
  if (rank && FACE_RANKS.has(rank)) return values.face;
  return values.number;
}

// Poin kombinasi: joker dihitung dari kartu pengganti yang poinnya paling tinggi.
function comboPoints(cards: readonly CardId[], rules: Readonly<Rules>): number {
  const resolved = cards.some(isJokerCard)
    ? bestResolution(cards, (card) => cardPoints(card, rules.comboPoints)) ?? cards
    : cards;
  return resolved.reduce((sum, card) => sum + cardPoints(card, rules.comboPoints), 0);
}

function sortComboCards(cards: readonly CardId[], combo: ComboClassification): CardId[] {
  return [...cards].sort((left, right) => {
    const leftDetails = getCardDetails(left);
    const rightDetails = getCardDetails(right);
    if (!leftDetails || !rightDetails) return 0;

    if (combo.kind === 'seri') {
      return CARD_RANKS.indexOf(leftDetails.rank) - CARD_RANKS.indexOf(rightDetails.rank);
    }
    return CARD_SUITS.indexOf(leftDetails.suit) - CARD_SUITS.indexOf(rightDetails.suit);
  });
}

function findComboCandidates(hand: readonly CardId[], seriActive: boolean): ComboCandidate[] {
  const candidates: ComboCandidate[] = [];
  const combinationCount = 1 << hand.length;
  for (let mask = 1; mask < combinationCount; mask += 1) {
    const cards: CardId[] = [];
    for (let index = 0; index < hand.length; index += 1) {
      if ((mask & (1 << index)) !== 0) cards.push(hand[index]!);
    }

    const combo = classifyCombo(cards);
    if (!combo || (combo.kind === 'reel' && !seriActive && combo.fourAce !== true)) continue;
    candidates.push({ mask, cards: sortComboCards(cards, combo), combo });
  }
  return candidates;
}

export function canPartitionHand(hand: readonly CardId[], seriActive: boolean): boolean {
  const candidatesByCard: number[][] = Array.from({ length: hand.length }, () => []);
  for (const candidate of findComboCandidates(hand, seriActive)) {
    for (let index = 0; index < hand.length; index += 1) {
      if ((candidate.mask & (1 << index)) !== 0) candidatesByCard[index]!.push(candidate.mask);
    }
  }

  const memo = new Map<number, boolean>();
  function canPartition(remaining: number): boolean {
    if (remaining === 0) return true;
    const cached = memo.get(remaining);
    if (cached !== undefined) return cached;

    let firstIndex = 0;
    while ((remaining & (1 << firstIndex)) === 0) firstIndex += 1;
    const canComplete = candidatesByCard[firstIndex]!.some((mask) =>
      (mask & remaining) === mask && canPartition(remaining ^ mask));
    memo.set(remaining, canComplete);
    return canComplete;
  }

  return canPartition((1 << hand.length) - 1);
}

export function groupHand(
  hand: readonly CardId[],
  seriActive: boolean,
  rules: Readonly<Rules> = DEFAULT_RULES,
): HandGrouping {
  if (hand.length === 0) {
    return { groups: [], unmatched: [], comboPoints: 0, unmatchedPoints: 0, unmatchedJokers: 0, totalPoints: 0 };
  }

  const candidatesByCard: Candidate[][] = Array.from({ length: hand.length }, () => []);
  for (const comboCandidate of findComboCandidates(hand, seriActive)) {
    const candidate: Candidate = {
      ...comboCandidate,
      points: comboPoints(comboCandidate.cards, rules),
    };
    for (let index = 0; index < hand.length; index += 1) {
      if ((candidate.mask & (1 << index)) !== 0) candidatesByCard[index]!.push(candidate);
    }
  }

  const memo = new Map<number, Plan>();
  function solve(remaining: number): Plan {
    if (remaining === 0) return { points: 0, groups: [] };
    const cached = memo.get(remaining);
    if (cached) return cached;

    let firstIndex = 0;
    while ((remaining & (1 << firstIndex)) === 0) firstIndex += 1;

    const firstBit = 1 << firstIndex;
    // Joker yang tidak dipakai dihitung sebagai penalti, sehingga pembagian dipilih dengan memperhitungkannya.
    const skipped = isJokerCard(hand[firstIndex]!) ? rules.jokerPenalty : 0;
    const restSkipped = solve(remaining & ~firstBit);
    let best: Plan = { points: restSkipped.points + skipped, groups: restSkipped.groups };
    for (const candidate of candidatesByCard[firstIndex]!) {
      if ((candidate.mask & remaining) !== candidate.mask) continue;

      const rest = solve(remaining ^ candidate.mask);
      const points = candidate.points + rest.points;
      if (points > best.points) best = { points, groups: [candidate, ...rest.groups] };
    }

    memo.set(remaining, best);
    return best;
  }

  const best = solve((1 << hand.length) - 1);
  const usedMask = best.groups.reduce((mask, candidate) => mask | candidate.mask, 0);
  const groups = best.groups.map(({ cards, combo, points }) => ({
    cards,
    kind: combo.kind,
    ...(combo.kind === 'reel' && combo.fourAce === true ? { fourAce: true as const } : {}),
    points,
  }));
  const unmatched = hand.filter((_, index) => (usedMask & (1 << index)) === 0);
  const groupPoints = best.groups.reduce((sum, candidate) => sum + candidate.points, 0);
  const unmatchedLiteral = unmatched.filter((card) => !isJokerCard(card));
  const unmatchedPoints = unmatchedLiteral.reduce((sum, card) => sum + cardPoints(card, rules.unmatchedPoints), 0);
  const unmatchedJokers = unmatched.length - unmatchedLiteral.length;

  return {
    groups,
    unmatched,
    comboPoints: groupPoints,
    unmatchedPoints,
    unmatchedJokers,
    totalPoints: groupPoints + unmatchedPoints,
  };
}
