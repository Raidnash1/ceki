import type { GameMode } from './constants.js';
import type { CardId, JokerLiterals } from '../engine/cards.js';

export interface GamePlayer {
  seat: number;
  playerId: string;
  sessionId: string;
  name: string;
}

export interface SeatState extends GamePlayer {
  released: boolean;
}

export type JagoPair = readonly [CardId, CardId];

export interface TurnTake {
  target: CardId;
  pairs: JagoPair[];
}

export interface TurnState {
  number: number;
  seat: number;
  phase: 'draw' | 'arrange';
  take: TurnTake | null;
}

export interface Trap {
  makerSeat: number;
  card: CardId;
}

export interface PendingTrap extends Trap {
  cekiSeat: number;
}

export type MatchEndReason = 'ceki' | 'explosion' | 'deck_empty';

export interface MatchState {
  matchIndex: number;
  deck: CardId[];
  discard: CardId[];
  hands: Record<number, CardId[]>;
  table: Record<number, CardId[][]>;
  pending: { seat: number; groups: CardId[][] } | null;
  turn: TurnState;
  status: 'running' | 'ended';
  endReason: MatchEndReason | null;
  endSeat: number | null;
  finisher: CardId | null;
  traps: Trap[];
  ceki: Record<number, boolean>;
  pendingTrap: PendingTrap | null;
  // Batas pengambilan Buangan untuk match ini (mode sulit). Null = tanpa batas.
  pickupLimit: number | null;
  // Jumlah joker yang dibuang per seat (kena penalti).
  jokerDiscards: Record<number, number>;
  // Kartu biasa yang diwakili tiap joker pada match ini.
  jokerLiterals: JokerLiterals;
  // Seat yang sudah pernah mengambil dari Buangan di match ini (aturan joker pertama dan Finisher udara).
  pickedFromDiscard: Record<number, boolean>;
}

export interface MatchScore {
  seat: number;
  combo: number;
  finisher: number;
  unmatched: number;
  joker: number;
  trap: number;
  explosion: number;
  total: number;
  groupedHand: CardId[][];
  unmatchedHand: CardId[];
  trapCards: CardId[];
}

export interface MatchResult {
  matchIndex: number;
  endReason: MatchEndReason;
  endSeat: number;
  finisher: CardId | null;
  scores: MatchScore[];
  overtaken: number[];
}

export type GameStatus = 'active' | 'finished' | 'cancelled';

export interface GameState {
  status: GameStatus;
  seats: SeatState[];
  matches: MatchResult[];
  currentMatch: MatchState | null;
  totals: Record<number, number>;
  reachedAt: Record<number, number>;
  totalsPrev: Record<number, number>;
  overtaken: number[];
  winnerSeat: number | null;
}

export interface EventBase {
  at: string;
}

export type GameEvent =
  | (EventBase & { type: 'match_started'; matchIndex: number; starterSeat: number; deck: CardId[]; jokerLiterals?: JokerLiterals })
  | (EventBase & { type: 'drew_from_deck'; seat: number })
  | (EventBase & { type: 'drew_from_discard'; seat: number; target: CardId })
  | (EventBase & { type: 'table_set'; seat: number; groups: CardId[][] })
  | (EventBase & { type: 'hand_reordered'; seat: number; order: CardId[] })
  | (EventBase & { type: 'discarded'; seat: number; card: CardId })
  | (EventBase & { type: 'closed'; seat: number; finisher: CardId })
  | (EventBase & { type: 'turn_skipped'; seat: number })
  | (EventBase & { type: 'seat_released'; seat: number })
  | (EventBase & { type: 'seat_claimed'; seat: number; sessionId: string; playerId: string })
  | (EventBase & { type: 'game_cancelled' });

export interface GameRecord {
  schemaVersion: 1;
  gameId: string;
  createdAt: string;
  players: GamePlayer[];
  events: GameEvent[];
}

export type EngineError =
  | 'invalid_game'
  | 'bad_player_count'
  | 'invalid_deck'
  | 'two_cannot_finish'
  | 'bad_match_index'
  | 'bad_starter'
  | 'match_not_ended'
  | 'game_not_active'
  | 'invalid_event'
  | 'invalid_card'
  | 'invalid_combo'
  | 'card_not_available'
  | 'not_your_turn'
  | 'wrong_phase'
  | 'deck_empty'
  | 'too_early'
  | 'unknown_target'
  | 'no_jago'
  | 'reel_needs_seri'
  | 'lock_violated'
  | 'card_not_in_hand'
  | 'no_card_to_discard'
  | 'hand_not_grouped'
  | 'too_deep'
  | 'not_ceki'
  | 'skip_wrong_phase'
  | 'seat_not_released'
  | 'already_seated';

export type EngineResult<T> = { ok: true; value: T } | { ok: false; error: EngineError };

export interface PublicSeatView {
  seat: number;
  playerId: string;
  name: string;
  released: boolean;
  connected: boolean;
  handCount: number;
  hand?: CardId[];
  table: CardId[][];
  pending: CardId[][];
  ceki: boolean;
  closeFinishers?: CardId[];
}

export interface PublicTurnState {
  number: number;
  seat: number;
  phase: 'draw' | 'arrange';
}

export interface GameView {
  phase: 'in_game';
  viewer: { seat: number | null; playerId: string | null; isHost: boolean };
  status: GameStatus;
  players: PublicSeatView[];
  match: null | {
    matchIndex: number;
    status: 'running' | 'ended';
    endReason: MatchEndReason | null;
    endSeat: number | null;
    finisher: CardId | null;
    deckCount: number;
    discard: CardId[];
    // Kartu yang diwakili tiap joker pada match ini (hanya mode sulit).
    jokerLiterals?: JokerLiterals;
    turn: PublicTurnState;
    scores: MatchScore[] | null;
  };
  totals: Record<number, number>;
  reachedAt: Record<number, number>;
  totalsPrev: Record<number, number>;
  overtaken: number[];
  winnerSeat: number | null;
}

export interface LobbyPlayerState {
  playerId: string;
  sessionId: string;
  name: string;
  ready: boolean;
  connected: boolean;
  disconnectedAt: number | null;
}

export interface PublicLobbyPlayerView {
  playerId: string;
  name: string;
  ready: boolean;
  connected: boolean;
}

export interface LobbyView {
  phase: 'lobby';
  viewer: { seat: null; playerId: string | null; isHost: boolean };
  players: PublicLobbyPlayerView[];
  notice: 'kicked' | null;
}

export interface ChatMessage {
  id: number;
  name: string;
  text: string;
}

export interface EmojiReaction {
  id: number;
  emoji: string;
  name: string;
}

// Chat dan reaksi milik room, bukan bagian dari permainan (F18).
export interface BoardSound {
  id: number;
  clip: string;
  name: string;
}

export interface RoomSocial {
  chat: ChatMessage[];
  reactions: EmojiReaction[];
  sounds: BoardSound[];
}

// Jenis game yang dipilih saat room dibuat. Ceki memakai GameView, Capsa Banting memakai CapsaView.
export type GameKind = 'ceki' | 'capsa';

export interface CapsaPublicPlayer {
  seat: number;
  playerId: string;
  name: string;
  connected: boolean;
  handCount: number;
  finishedRank: number | null;
  total: number;
  skipNext: boolean;
  isTurn: boolean;
}

export interface CapsaTableView {
  seat: number;
  cards: CardId[];
  kind: 'single' | 'pair' | 'triple' | 'quad' | 'seri' | 'fullhouse';
  banting: boolean;
}

export type CapsaLogView = import('../capsa/types.js').CapsaLogEntry;

export interface CapsaView {
  phase: 'in_game';
  variant: 'capsa';
  viewer: { seat: number | null; playerId: string | null; isHost: boolean };
  status: 'active' | 'cancelled';
  players: CapsaPublicPlayer[];
  hand: CardId[];
  match: null | {
    index: number;
    status: 'running' | 'ended';
    endReason: 'finished' | 'bomb' | null;
    bomb: { bomber: number; victim: number } | null;
    starter: number;
    turn: number;
    table: CapsaTableView | null;
    counter: { victim: number; bomber: number } | null;
    log: CapsaLogView[];
  };
  matches: import('../capsa/types.js').CapsaMatchResult[];
}

export type ServerView = (GameView | LobbyView | CapsaView) & { social: RoomSocial; mode: GameMode; gameKind: GameKind };
