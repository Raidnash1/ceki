export const CARD_RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export const CARD_SUITS = ['s', 'h', 'd', 'c'] as const;

export type CardRank = (typeof CARD_RANKS)[number];
export type CardSuit = (typeof CARD_SUITS)[number];
// Joker hanya ada di mode sulit: keempat 8 menjadi joker. Tiap match, joker mewakili kartu acak (lihat JokerLiterals).
export const JOKER_IDS = ['J1', 'J2', 'J3', 'J4'] as const;
export type JokerId = (typeof JOKER_IDS)[number];

// Kartu dari pack kedua (Capsa Banting dengan 5 pemain atau lebih). Kartunya sama dengan pack pertama, ID-nya dibedakan dengan akhiran ~2.
export type SecondPackCardId = `${CardRank}${CardSuit}~2`;

export type CardId = `${CardRank}${CardSuit}` | SecondPackCardId | JokerId;

// Kartu biasa yang diwakili tiap joker pada satu match.
export type JokerLiterals = Readonly<Record<JokerId, CardId>>;

// Kartu 8 yang digantikan joker di deck. Dipakai untuk match yang tidak punya pemetaan acak (riwayat lama).
export const DEFAULT_JOKER_LITERALS: JokerLiterals = { J1: '8s', J2: '8h', J3: '8d', J4: '8c' };

// Tiap match dipilih satu angka secara acak; empat kartu angka itu (♠ ♥ ♦ ♣) menjadi joker J1–J4.
// randomIndex(size) harus mengembalikan 0..size-1.
export function randomJokerLiterals(randomIndex: (size: number) => number): JokerLiterals {
  const rank = CARD_RANKS[randomIndex(CARD_RANKS.length)]!;
  const picked = {} as Record<JokerId, CardId>;
  JOKER_IDS.forEach((joker, index) => {
    picked[joker] = `${rank}${CARD_SUITS[index]!}` as CardId;
  });
  return picked;
}

export function isValidJokerLiterals(value: unknown): value is JokerLiterals {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).length !== JOKER_IDS.length) return false;
  const seen = new Set<string>();
  for (const joker of JOKER_IDS) {
    const card = record[joker];
    if (typeof card !== 'string' || isJokerCard(card) || getCardDetails(card) === null) return false;
    if (seen.has(card)) return false;
    seen.add(card);
  }
  return true;
}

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
  CARD_SUITS.flatMap((suit) => CARD_RANKS.flatMap((rank) => [
    [`${rank}${suit}`, { rank, suit }] as const,
    [`${rank}${suit}~2`, { rank, suit }] as const,
  ])),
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

// Deck 52 kartu. Mode sulit: empat kartu berangka jokerRank (default 8) diganti joker J1–J4 (urutan lambang ♠ ♥ ♦ ♣).
export function buildDeck(withJokers = false, jokerRank: CardRank = '8'): CardId[] {
  return CARD_SUITS.flatMap((suit) => CARD_RANKS.map((rank) => {
    if (withJokers && rank === jokerRank) return JOKER_IDS[CARD_SUITS.indexOf(suit)]!;
    return `${rank}${suit}` as CardId;
  }));
}

// Deck yang sah untuk match. Riwayat deploy sebelumnya membuat deck dengan 8 sebagai joker, jadi bentuk itu tetap diterima.
export function acceptableDecks(withJokers: boolean, jokerRank: CardRank): CardId[][] {
  if (!withJokers || jokerRank === '8') return [buildDeck(withJokers, jokerRank)];
  return [buildDeck(true, jokerRank), buildDeck(true, '8')];
}

// Angka yang dipilih untuk joker pada match ini: kartu J1 menentukan angkanya.
export function jokerRankOf(literals: JokerLiterals | undefined): CardRank {
  const card = getCardDetails(literals?.J1 ?? DEFAULT_JOKER_LITERALS.J1);
  return card?.rank ?? '8';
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
