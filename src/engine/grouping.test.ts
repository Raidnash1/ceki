import { describe, expect, it } from 'vitest';
import handsFixture from '../../fixtures/hands.json' with { type: 'json' };
import { DEFAULT_RULES } from '../shared/constants.js';
import { canPartitionHand, groupHand } from './grouping.js';
import { parseCard, type CardId } from './cards.js';

function parseCards(texts: readonly string[]): CardId[] {
  return texts.map((text) => {
    const result = parseCard(text);
    if (!result.ok) throw new Error(`Invalid test card: ${text}`);
    return result.card;
  });
}

describe('groupHand', () => {
  it.each(handsFixture.groupings)('$name', ({ hand, seriActive, expected }) => {
    const result = groupHand(parseCards(hand), seriActive);
    expect(result).toMatchObject({
      comboPoints: expected.comboPoints,
      unmatchedPoints: expected.unmatchedPoints,
      totalPoints: expected.totalPoints,
      unmatched: parseCards(expected.unmatched),
    });
    expect(result.groups).toHaveLength(expected.groupCount);
  });

  it('keeps hand order inside groups and always permits four Ace', () => {
    const seri = groupHand(parseCards(['6s', '4s', '5s']), false);
    const fourAce = groupHand(parseCards(['Ac', 'As', 'Ad', 'Ah']), false);

    expect(seri.groups[0]?.cards).toEqual(parseCards(['6s', '4s', '5s']));
    expect(fourAce.groups[0]).toEqual({
      cards: parseCards(['Ac', 'As', 'Ad', 'Ah']),
      kind: 'reel',
      fourAce: true,
      points: 12,
    });
  });

  it('checks whether a hand has a complete valid partition', () => {
    expect(canPartitionHand(parseCards(['7s', '7h', '7d']), false)).toBe(false);
    expect(canPartitionHand(parseCards(['7s', '7h', '7d']), true)).toBe(true);
    expect(canPartitionHand([], false)).toBe(true);
  });

  it('only groups cards that are next to each other in hand order', () => {
    const apart = groupHand(parseCards(['2h', '3h', '9d', '4h']), false);
    const together = groupHand(parseCards(['2h', '3h', '4h', '9d']), false);

    expect(apart.groups).toHaveLength(0);
    expect(together.groups.map(({ cards }) => cards)).toEqual([parseCards(['2h', '3h', '4h'])]);
  });

  it('uses the injected point rules', () => {
    const result = groupHand(parseCards(['4c', '5c', '6c', 'Ad']), false, {
      ...DEFAULT_RULES,
      comboPoints: { number: 2, face: 3, ace: 4 },
      unmatchedPoints: { number: -2, face: -3, ace: -4 },
    });

    expect(result).toMatchObject({ comboPoints: 6, unmatchedPoints: -4, totalPoints: 2 });
  });

  it('groups a nine-card hand in under 50 ms', () => {
    const hand = parseCards(['5s', '6s', '7s', '5h', '5d', '8s', '9s', '10s', '2c']);
    const startedAt = performance.now();

    const result = groupHand(hand, true);

    expect(result.comboPoints).toBe(6);
    expect(performance.now() - startedAt).toBeLessThan(50);
  });
});
