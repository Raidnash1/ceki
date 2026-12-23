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

interface Segment {
  start: number;
  end: number;
  combo: ComboClassification;
  points: number;
}

interface Plan {
  score: number;
  groups: Segment[];
}

// Dua keadaan per posisi: sudah ada Seri (di meja atau di awalan Hand) atau belum.
// Reel hanya sah jika keadaan Seri sudah aktif saat kombinasi itu dibentuk.
interface Slot {
  seri: Plan | null;
  plain: Plan | null;
}

// Kartu di Hand dibagi menjadi kombinasi yang berdampingan sesuai urutan tangan.
// Pembagian dipilih untuk memaksimalkan total poin: kartu yang masuk kombinasi menambah poin,
// kartu yang tidak masuk kena penalti (lihat UNMATCHED_POINTS dan JOKER_PENALTY).
export function groupHand(
  hand: readonly CardId[],
  seriActive: boolean,
  rules: Readonly<Rules> = DEFAULT_RULES,
): HandGrouping {
  const empty: Plan = { score: 0, groups: [] };
  const slots: Slot[] = Array.from({ length: hand.length + 1 }, () => ({ seri: null, plain: null }));
  slots[0] = seriActive ? { seri: empty, plain: null } : { seri: null, plain: empty };

  for (let end = 1; end <= hand.length; end += 1) {
    const card = hand[end - 1]!;
    const current: Slot = { seri: null, plain: null };
    const skipScore = isJokerCard(card) ? rules.jokerPenalty : cardPoints(card, rules.unmatchedPoints);
    for (const key of ['seri', 'plain'] as const) {
      const prev = slots[end - 1]![key];
      if (prev && (current[key] === null || prev.score + skipScore > current[key]!.score)) {
        current[key] = { score: prev.score + skipScore, groups: prev.groups };
      }
    }

    for (let start = 0; start <= end - 3; start += 1) {
      const segment = hand.slice(start, end);
      const combo = classifyCombo(segment);
      if (combo === null) continue;
      const isReel = combo.kind === 'reel' && combo.fourAce !== true;
      const points = comboPoints(segment, rules);
      for (const key of ['seri', 'plain'] as const) {
        const prev = slots[start]![key];
        if (!prev) continue;
        if (isReel && key === 'plain') continue;
        const next = key === 'seri' || combo.kind === 'seri' ? 'seri' : 'plain';
        const score = prev.score + points;
        if (current[next] === null || score > current[next]!.score) {
          current[next] = { score, groups: [...prev.groups, { start, end, combo, points }] };
        }
      }
    }
    slots[end] = current;
  }

  const finalSlot = slots[hand.length]!;
  const candidates = [finalSlot.seri, finalSlot.plain].filter((plan): plan is Plan => plan !== null);
  const best = candidates.reduce((top, plan) => (plan.score > top.score ? plan : top));

  const covered = new Array<boolean>(hand.length).fill(false);
  for (const group of best.groups) {
    for (let index = group.start; index < group.end; index += 1) covered[index] = true;
  }
  const groups: HandGroup[] = best.groups.map(({ start, end, combo, points }) => ({
    cards: hand.slice(start, end) as CardId[],
    kind: combo.kind,
    ...(combo.kind === 'reel' && combo.fourAce === true ? { fourAce: true as const } : {}),
    points,
  }));
  const unmatched = hand.filter((_, index) => !covered[index]);
  const groupPoints = groups.reduce((sum, group) => sum + group.points, 0);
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

type SeriKey = 'seri' | 'plain';
interface Step {
  start: number;
  from: SeriKey;
}

// Hand yang berurutan habis dibagi menjadi combo yang berdampingan (tanpa sisa), dalam urutan hand.
// Null jika tidak bisa. Dipakai untuk Ceki dan Tutup.
export function partitionInOrder(hand: readonly CardId[], seriActive: boolean): CardId[][] | null {
  const origin: SeriKey = seriActive ? 'seri' : 'plain';
  const steps: Array<Partial<Record<SeriKey, Step>>> = Array.from({ length: hand.length + 1 }, () => ({}));
  const reached = (index: number, key: SeriKey): boolean => (index === 0 ? key === origin : steps[index]![key] !== undefined);

  for (let end = 1; end <= hand.length; end += 1) {
    for (let start = 0; start <= end - 3; start += 1) {
      const combo = classifyCombo(hand.slice(start, end));
      if (combo === null) continue;
      const isReel = combo.kind === 'reel' && combo.fourAce !== true;
      for (const key of ['seri', 'plain'] as const) {
        if (!reached(start, key)) continue;
        if (isReel && key === 'plain') continue;
        const next: SeriKey = key === 'seri' || combo.kind === 'seri' ? 'seri' : 'plain';
        if (steps[end]![next] === undefined) steps[end]![next] = { start, from: key };
      }
    }
  }

  if (hand.length === 0) return [];
  const finalKey: SeriKey | null = steps[hand.length]!.seri !== undefined
    ? 'seri'
    : steps[hand.length]!.plain !== undefined ? 'plain' : null;
  if (finalKey === null) return null;

  const groups: CardId[][] = [];
  let end = hand.length;
  let key: SeriKey = finalKey;
  while (end > 0) {
    const step = steps[end]![key]!;
    groups.unshift(hand.slice(step.start, end));
    end = step.start;
    key = step.from;
  }
  return groups;
}

export function canPartitionInOrder(hand: readonly CardId[], seriActive: boolean): boolean {
  return partitionInOrder(hand, seriActive) !== null;
}
