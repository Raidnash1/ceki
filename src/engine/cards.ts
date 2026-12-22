export const CARD_RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export const CARD_SUITS = ['s', 'h', 'd', 'c'] as const;

export type CardRank = (typeof CARD_RANKS)[number];
export type CardSuit = (typeof CARD_SUITS)[number];
// Joker hanya ada di mode sulit: keempat 8 menjadi joker. Setelah dibuang, joker menjadi 8 biasa.
export const JOKER_IDS = ['J1', 'J2', 'J3', 'J4'] as const;
export type JokerId = (typeof JOKER_IDS)[number];
const JOKER_LITERAL: Readonly<Record<JokerId, `8${CardSuit}`>> = { J1: '8s', J2: '8h', J3: '8d', J4: '8c' };

export type CardId = `${CardRank}${CardSuit}` | JokerId;

export interface CardDetails {
  rank: CardRank;
  suit: CardSuit;
}

export type ParseCardResult =
  | { ok: true; card: CardId }
  | { ok: false; code: 'invalid_card' };

const SUIT_BY_INPUT: ReadonlyMap<string, CardSuit> = new Map([
  ['S', 's'], ['H', 'h'], ['D', 'd'], ['C', 'c'],
  ['♠', 's'], ['♥', 'h'], ['♦', 'd'], ['♣', 'c'],
]);

const SUIT_SYMBOL: Readonly<Record<CardSuit, string>> = {
  s: '♠',
  h: '♥',
  d: '♦',
  c: '♣',
};

const CARD_DETAILS = new Map<string, CardDetails>(
  CARD_SUITS.flatMap((suit) => CARD_RANKS.map((rank) => [`${rank}${suit}`, { rank, suit }] as const)),
);

export function parseCard(text: string): ParseCardResult {
  const match = /^(10|[A2-9JQK])([SHDC♠♥♦♣])$/i.exec(text.trim());
  if (!match) return { ok: false, code: 'invalid_card' };

  const rank = CARD_RANKS.find((candidate) => candidate === match[1].toUpperCase());
  const suit = SUIT_BY_INPUT.get(match[2].toUpperCase());
  if (!rank || !suit) return { ok: false, code: 'invalid_card' };

  return { ok: true, card: `${rank}${suit}` as CardId };
}

export function isJokerCard(card: string): card is JokerId {
  return (JOKER_IDS as readonly string[]).includes(card);
}

// Kartu biasa yang digantikan joker ketika joker dibuang.
export function jokerLiteral(card: JokerId): CardId {
  return JOKER_LITERAL[card];
}

export function buildDeck(withJokers = false): CardId[] {
  return CARD_SUITS.flatMap((suit) => CARD_RANKS.map((rank) => {
    if (withJokers && rank === '8') return jokerPlaceholder(suit);
    return `${rank}${suit}` as CardId;
  }));
}

function jokerPlaceholder(suit: CardSuit): CardId {
  return (Object.keys(JOKER_LITERAL) as JokerId[]).find((joker) => JOKER_LITERAL[joker] === `8${suit}`)!;
}

export function formatCard(card: CardId): string {
  if (isJokerCard(card)) return 'Joker';
  const details = getCardDetails(card);
  if (!details) throw new TypeError('Card id must be canonical.');
  return `${details.rank}${SUIT_SYMBOL[details.suit]}`;
}

export function getCardDetails(card: string): CardDetails | null {
  return CARD_DETAILS.get(card) ?? null;
}

export function isCardId(card: string): card is CardId {
  return CARD_DETAILS.has(card) || isJokerCard(card);
}
