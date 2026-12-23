import { MAX_PLAYERS, MIN_PLAYERS, NAME_MAX, type GameMode } from '../shared/constants.js';
import type { GameEvent, GameKind, GamePlayer, GameRecord } from '../shared/types.js';
import type { CapsaAction, CapsaEvent, CapsaRecord } from '../capsa/types.js';
import { isJokerCard, isValidJokerLiterals, parseCard, type CardId } from '../engine/cards.js';
import type { PlayerAction } from '../engine/match.js';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

export interface CreateRoomOptions {
  mode: GameMode;
  game: GameKind;
}

// Body pembuatan room: { mode, game } opsional. Tanpa body berarti Ceki mode mudah.
export function parseCreateRoomBody(value: unknown): CreateRoomOptions | null {
  if (value === undefined || value === null) return { mode: 'easy', game: 'ceki' };
  if (!isRecord(value) || !Object.keys(value).every((key) => key === 'mode' || key === 'game')) return null;
  const mode = value.mode ?? 'easy';
  if (mode !== 'easy' && mode !== 'hard') return null;
  const game = value.game ?? 'ceki';
  if (game !== 'ceki' && game !== 'capsa') return null;
  return { mode, game };
}

export function normalizePlayerName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  if (name.length === 0 || [...name].length > NAME_MAX || /[\u0000-\u001f\u007f-\u009f]/u.test(name)) return null;
  return name;
}

function parseCardValue(value: unknown): CardId | null {
  // Joker (mode sulit) hanya dikenali lewat id-nya, bukan lewat teks kartu.
  if (typeof value === 'string' && isJokerCard(value)) return value;
  if (typeof value !== 'string') return null;
  const parsed = parseCard(value);
  return parsed.ok ? parsed.card : null;
}

export function parsePlayerAction(value: unknown): PlayerAction | null {
  if (!isRecord(value) || typeof value.type !== 'string') return null;

  switch (value.type) {
    case 'draw_deck':
      return hasOnlyKeys(value, ['type']) ? { type: 'draw_deck' } : null;
    case 'draw_discard': {
      if (!hasOnlyKeys(value, ['type', 'target'])) return null;
      const target = parseCardValue(value.target);
      return target === null ? null : { type: 'draw_discard', target };
    }
    case 'discard': {
      if (!hasOnlyKeys(value, ['type', 'card'])) return null;
      const card = parseCardValue(value.card);
      return card === null ? null : { type: 'discard', card };
    }
    case 'close': {
      if (!hasOnlyKeys(value, ['type', 'finisher'])) return null;
      const finisher = parseCardValue(value.finisher);
      return finisher === null ? null : { type: 'close', finisher };
    }
    case 'reorder_hand': {
      if (!hasOnlyKeys(value, ['type', 'order']) || !Array.isArray(value.order)) return null;
      const order = value.order.map(parseCardValue);
      if (order.some((card) => card === null)) return null;
      return { type: 'reorder_hand', order: order as CardId[] };
    }
    case 'table_set': {
      if (!hasOnlyKeys(value, ['type', 'groups']) || !Array.isArray(value.groups)) return null;
      const groups: CardId[][] = [];
      for (const group of value.groups) {
        if (!Array.isArray(group)) return null;
        const parsed = group.map(parseCardValue);
        if (parsed.some((card) => card === null)) return null;
        groups.push(parsed as CardId[]);
      }
      return { type: 'table_set', groups };
    }
    default:
      return null;
  }
}

function isCardArray(value: unknown): value is CardId[] {
  return Array.isArray(value) && value.every((card) => typeof card === 'string' && parseCardValue(card) === card);
}

function isSeat(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < MAX_PLAYERS;
}

function isGameEvent(value: unknown): value is GameEvent {
  if (!isRecord(value) || typeof value.type !== 'string' || typeof value.at !== 'string' || !Number.isFinite(Date.parse(value.at))) {
    return false;
  }

  switch (value.type) {
    case 'match_started':
      return hasOnlyKeys(value, ['type', 'at', 'matchIndex', 'starterSeat', 'deck', 'jokerLiterals']) &&
        typeof value.matchIndex === 'number' && Number.isSafeInteger(value.matchIndex) && value.matchIndex > 0 &&
        isSeat(value.starterSeat) && isCardArray(value.deck) &&
        (value.jokerLiterals === undefined || isValidJokerLiterals(value.jokerLiterals));
    case 'drew_from_deck':
    case 'turn_skipped':
    case 'seat_released':
      return hasOnlyKeys(value, ['type', 'at', 'seat']) && isSeat(value.seat);
    case 'drew_from_discard':
      return hasOnlyKeys(value, ['type', 'at', 'seat', 'target']) &&
        isSeat(value.seat) && parseCardValue(value.target) === value.target;
    case 'table_set':
      return hasOnlyKeys(value, ['type', 'at', 'seat', 'groups']) && isSeat(value.seat) &&
        Array.isArray(value.groups) && value.groups.every(isCardArray);
    case 'hand_reordered':
      return hasOnlyKeys(value, ['type', 'at', 'seat', 'order']) && isSeat(value.seat) && isCardArray(value.order);
    case 'closed':
      return hasOnlyKeys(value, ['type', 'at', 'seat', 'finisher']) && isSeat(value.seat) &&
        parseCardValue(value.finisher) === value.finisher;
    case 'discarded':
      return hasOnlyKeys(value, ['type', 'at', 'seat', 'card']) &&
        isSeat(value.seat) && parseCardValue(value.card) === value.card;
    case 'seat_claimed':
      return hasOnlyKeys(value, ['type', 'at', 'seat', 'sessionId', 'playerId']) && isSeat(value.seat) &&
        typeof value.sessionId === 'string' && /^[0-9a-f]{32}$/i.test(value.sessionId) &&
        typeof value.playerId === 'string' && /^[0-9a-f]{8}$/i.test(value.playerId);
    case 'game_cancelled':
      return hasOnlyKeys(value, ['type', 'at']);
    default:
      return false;
  }
}

function isGamePlayer(value: unknown, expectedSeat: number): value is GamePlayer {
  return isRecord(value) && hasOnlyKeys(value, ['seat', 'playerId', 'sessionId', 'name']) &&
    value.seat === expectedSeat && typeof value.playerId === 'string' && /^[0-9a-f]{8}$/i.test(value.playerId) &&
    typeof value.sessionId === 'string' && /^[0-9a-f]{32}$/i.test(value.sessionId) &&
    typeof value.name === 'string' && normalizePlayerName(value.name) === value.name;
}

export function parseGameRecord(value: unknown): GameRecord | null {
  if (!isRecord(value) || !hasOnlyKeys(value, ['schemaVersion', 'gameId', 'createdAt', 'players', 'events'])) return null;
  if (value.schemaVersion !== 1 || typeof value.gameId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.gameId) ||
    typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt)) ||
    !Array.isArray(value.players) || value.players.length < MIN_PLAYERS || value.players.length > MAX_PLAYERS ||
    !value.players.every((player, index) => isGamePlayer(player, index)) ||
    !Array.isArray(value.events) || !value.events.every(isGameEvent)) {
    return null;
  }

  const players = value.players as GamePlayer[];
  if (new Set(players.map(({ playerId }) => playerId)).size !== players.length ||
    new Set(players.map(({ sessionId }) => sessionId)).size !== players.length) return null;

  return {
    schemaVersion: 1,
    gameId: value.gameId,
    createdAt: value.createdAt,
    players,
    events: value.events,
  };
}

export function parseCapsaAction(value: unknown): CapsaAction | null {
  if (!isRecord(value) || typeof value.type !== 'string') return null;
  if (value.type === 'pass') return hasOnlyKeys(value, ['type']) ? { type: 'pass' } : null;
  if (value.type !== 'play' || !hasOnlyKeys(value, ['type', 'cards']) || !Array.isArray(value.cards)) return null;
  const cards = value.cards.map(parseCardValue);
  if (cards.some((card) => card === null)) return null;
  return { type: 'play', cards: cards as CardId[] };
}

function hasValidAt(value: Record<string, unknown>): boolean {
  return typeof value.at === 'string' && Number.isFinite(Date.parse(value.at));
}

function isCapsaEvent(value: unknown): value is CapsaEvent {
  if (!isRecord(value) || typeof value.type !== 'string' || !hasValidAt(value)) return false;
  switch (value.type) {
    case 'match_started':
      return hasOnlyKeys(value, ['type', 'at', 'matchIndex', 'deck']) &&
        typeof value.matchIndex === 'number' && Number.isSafeInteger(value.matchIndex) && value.matchIndex > 0 &&
        isCardArray(value.deck);
    case 'played':
      return hasOnlyKeys(value, ['type', 'at', 'seat', 'cards']) && isSeat(value.seat) && isCardArray(value.cards);
    case 'passed':
      return hasOnlyKeys(value, ['type', 'at', 'seat']) && isSeat(value.seat);
    case 'game_cancelled':
      return hasOnlyKeys(value, ['type', 'at']);
    default:
      return false;
  }
}

export function parseCapsaRecord(value: unknown): CapsaRecord | null {
  if (!isRecord(value) || !hasOnlyKeys(value, ['schemaVersion', 'gameId', 'createdAt', 'players', 'events'])) return null;
  if (value.schemaVersion !== 1 || typeof value.gameId !== 'string' || typeof value.createdAt !== 'string') return null;
  if (!Array.isArray(value.players) || !Array.isArray(value.events)) return null;
  if (!value.players.every((player, index) => isGamePlayer(player, index))) return null;
  if (!value.events.every(isCapsaEvent)) return null;
  return value as unknown as CapsaRecord;
}
