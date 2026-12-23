import type { CardId } from '../engine/cards.js';
import type { GamePlayer } from '../shared/types.js';
import type { CapsaPlay } from './combos.js';

export type CapsaEndReason = 'finished' | 'bomb';

export interface CapsaTable {
  seat: number;
  play: CapsaPlay;
  // Meja berisi Full House hasil banting (dilawan dengan Full House lebih tinggi).
  banting: boolean;
}

export type CapsaLogEntry =
  | { type: 'start'; seat: number }
  | { type: 'play'; seat: number; cards: CardId[] }
  | { type: 'pass'; seat: number; auto?: boolean }
  | { type: 'banting'; seat: number; target: number; cards: CardId[] }
  | { type: 'counter'; seat: number; cards: CardId[] }
  | { type: 'skip'; seat: number }
  | { type: 'bomb'; seat: number; target: number; cards: CardId[] }
  | { type: 'reset'; seat: number }
  | { type: 'finish'; seat: number }
  // Pemain hanya punya kartu 2 yang tidak boleh diturunkan terakhir, dan sedang giliran membuka meja: ia keluar dari urutan.
  | { type: 'stuck'; seat: number };

export interface CapsaMatch {
  index: number;
  starter: number;
  hands: Record<number, CardId[]>;
  turn: number;
  table: CapsaTable | null;
  // Seat yang sudah pass sejak meja terakhir berubah.
  passed: number[];
  // Seat yang giliran berikutnya dilewati.
  skip: number[];
  // Setelah banting: pemain yang dibanting boleh membalas dengan Full House lebih tinggi.
  counter: { victim: number; bomber: number } | null;
  // Seat yang sudah habis kartunya, urutan habis.
  finished: number[];
  status: 'running' | 'ended';
  endReason: CapsaEndReason | null;
  bomb: { bomber: number; victim: number } | null;
  log: CapsaLogEntry[];
}

export interface CapsaMatchResult {
  index: number;
  endReason: CapsaEndReason;
  order: number[];
  points: Record<number, number>;
}

export interface CapsaState {
  status: 'active' | 'cancelled';
  seats: GamePlayer[];
  match: CapsaMatch | null;
  matches: CapsaMatchResult[];
  totals: Record<number, number>;
  nextStarter: number | null;
}

interface CapsaEventBase {
  at: string;
}

export type CapsaEvent =
  | (CapsaEventBase & { type: 'match_started'; matchIndex: number; deck: CardId[] })
  | (CapsaEventBase & { type: 'played'; seat: number; cards: CardId[] })
  | (CapsaEventBase & { type: 'passed'; seat: number })
  | (CapsaEventBase & { type: 'game_cancelled' });

export interface CapsaRecord {
  schemaVersion: 1;
  gameId: string;
  createdAt: string;
  players: GamePlayer[];
  events: CapsaEvent[];
}

export type CapsaAction = { type: 'play'; cards: CardId[] } | { type: 'pass' };
