import { CARD_RANKS, CARD_SUITS, isCardId, isJokerCard, type CardId } from '../engine/cards.js';

type HandOrderStorage = Pick<Storage, 'getItem' | 'setItem'>;
type ActiveGameStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const ACTIVE_GAME_STORAGE_KEY = 'ceki:active-game-key';
const AUTO_SORT_STORAGE_KEY = 'ceki:auto-sort';

export function getOrCreateActiveGameKey(storage: ActiveGameStorage, createKey: () => string): string {
  const saved = storage.getItem(ACTIVE_GAME_STORAGE_KEY);
  if (saved !== null && saved.length > 0) return saved;

  const key = createKey();
  storage.setItem(ACTIVE_GAME_STORAGE_KEY, key);
  return key;
}

export function clearActiveGameKey(storage: Pick<Storage, 'removeItem'>): void {
  storage.removeItem(ACTIVE_GAME_STORAGE_KEY);
}

export function handOrderStorageKey(gameKey: string): string {
  return `ceki:hand-order:${encodeURIComponent(gameKey)}`;
}

export function saveHandOrder(storage: HandOrderStorage, gameKey: string, cards: readonly CardId[]): void {
  storage.setItem(handOrderStorageKey(gameKey), JSON.stringify(cards));
}

export function loadHandOrder(storage: HandOrderStorage, gameKey: string): CardId[] {
  const saved = storage.getItem(handOrderStorageKey(gameKey));
  if (saved === null) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(saved);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((card): card is CardId => typeof card === 'string' && isCardId(card));
}

export function reconcileHandOrder(saved: readonly CardId[], hand: readonly CardId[]): CardId[] {
  const available = new Set(hand);
  const seen = new Set<CardId>();
  const order: CardId[] = [];

  for (const card of saved) {
    if (available.has(card) && !seen.has(card)) {
      order.push(card);
      seen.add(card);
    }
  }
  for (const card of hand) {
    if (!seen.has(card)) {
      order.push(card);
      seen.add(card);
    }
  }
  return order;
}

export function moveHandCard(
  hand: readonly CardId[],
  card: CardId,
  target: CardId,
  placement: 'before' | 'after' = 'before',
): CardId[] {
  if (card === target || !hand.includes(card) || !hand.includes(target)) return [...hand];

  const next = hand.filter((candidate) => candidate !== card);
  const targetIndex = next.indexOf(target);
  next.splice(targetIndex + (placement === 'after' ? 1 : 0), 0, card);
  return next;
}

// Urutan otomatis: kartu dikelompokkan per jenis (sekop, hati, wajik, keriting), lalu per nomor.
export function sortHandAutomatically(hand: readonly CardId[]): CardId[] {
  return [...hand].sort((a, b) => {
    // Joker (mode sulit) selalu di akhir.
    if (isJokerCard(a) || isJokerCard(b)) return Number(isJokerCard(a)) - Number(isJokerCard(b));
    const suitDifference = CARD_SUITS.indexOf(suitOf(a)) - CARD_SUITS.indexOf(suitOf(b));
    if (suitDifference !== 0) return suitDifference;
    return CARD_RANKS.indexOf(rankOf(a)) - CARD_RANKS.indexOf(rankOf(b));
  });
}

function suitOf(card: CardId): string {
  return card.slice(-1);
}

function rankOf(card: CardId): string {
  return card.slice(0, -1);
}

// Status on/off disimpan per browser. Default mati, supaya urutan manual tetap seperti semula.
export function loadAutoSort(storage: Pick<Storage, 'getItem'>): boolean {
  return storage.getItem(AUTO_SORT_STORAGE_KEY) === 'on';
}

export function saveAutoSort(storage: Pick<Storage, 'setItem'>, enabled: boolean): void {
  storage.setItem(AUTO_SORT_STORAGE_KEY, enabled ? 'on' : 'off');
}
