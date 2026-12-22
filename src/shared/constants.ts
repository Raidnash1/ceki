export const APP_NAME = 'Ceki';

export const TARGET_SCORE = 100;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 4;
export type PlayerCount = 3 | 4;

export const HAND_LIMIT: Readonly<Record<PlayerCount, number>> = {
  3: 9,
  4: 7,
};

export interface PointValues {
  number: number;
  face: number;
  ace: number;
}

export const COMBO_POINTS: Readonly<PointValues> = {
  number: 1,
  face: 2,
  ace: 3,
};

export const FINISHER_POINTS: Readonly<PointValues> = {
  number: 5,
  face: 10,
  ace: 15,
};

export const UNMATCHED_POINTS: Readonly<PointValues> = {
  number: -1,
  face: -2,
  ace: -3,
};

export const TRAP_POINTS: Readonly<PointValues> = {
  number: -5,
  face: -10,
  ace: -15,
};

export const EXPLOSION_PENALTY = -25;
// Mode permainan dipilih saat room dibuat dan berlaku untuk seluruh permainan di room itu.
export type GameMode = 'easy' | 'hard';
export const GAME_MODES: readonly GameMode[] = ['easy', 'hard'];
export const JOKER_PENALTY = -25;
export const JOKER_FINISHER_POINTS = 25;
export const HARD_DISCARD_PICKUP_LIMIT: Readonly<Record<PlayerCount, number>> = {
  3: 9,
  4: 7,
};
export const NAME_MAX = 20;
export const LOBBY_DISCONNECT_MS = 30_000;
export const SSE_HEARTBEAT_MS = 15_000;
export const MAX_SSE_CONNECTIONS = 8;
export const SESSION_COOKIE = 'ceki_sid';
export const SESSION_MAX_AGE_DAYS = 30;
export const DEFAULT_PORT = 8787;
export const BODY_LIMIT_BYTES = 16_384;
export const CHAT_MAX_LENGTH = 200;
export const CHAT_HISTORY_LIMIT = 50;
export const REACTION_HISTORY_LIMIT = 20;
export const REACTION_TTL_MS = 3_000;
export const SOCIAL_COOLDOWN_MS = 1_000;
export const EMOJI_REACTIONS = ['👍', '😂', '😮', '😡', '👏', '🔥'] as const;
// Papan suara: berkas di public/sfx/board/<id>.mp3. Hanya id ini yang boleh dikirim.
export const SOUND_BOARD_CLIPS = ['1', '2', '3'] as const;
export const SOUND_COOLDOWN_MS = 4_000;
export const SOUND_HISTORY_LIMIT = 5;
// Tombol Ceki: memutar suara Ceki di semua pemain. Bukan berkas papan suara.
export const TAUNT_CLIP = 'ceki';
export const ROOM_CODE_LENGTH = 6;
// Tanpa 0, O, 1, I, L agar kode mudah dibaca dan tidak tertukar.
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const LEGACY_ROOM_CODE = 'LEGACY';
export const ROOM_FILE_SCHEMA_VERSION = 2;

export interface Rules {
  targetScore: number;
  minPlayers: number;
  maxPlayers: number;
  handLimit: Readonly<Record<PlayerCount, number>>;
  comboPoints: Readonly<PointValues>;
  finisherPoints: Readonly<PointValues>;
  unmatchedPoints: Readonly<PointValues>;
  trapPoints: Readonly<PointValues>;
  explosionPenalty: number;
  // Mode sulit: keempat 8 menjadi joker.
  jokers: boolean;
  // Batas jumlah kartu yang boleh diambil dari Buangan (dihitung dari kartu teratas). Null = tanpa batas.
  discardPickupLimit: Readonly<Record<PlayerCount, number>> | null;
  jokerPenalty: number;
  jokerFinisherPoints: number;
  // Finisher udara: Ceki dari kartu Deck. Hanya Finisher yang mendapat poin.
  udaraRule: boolean;
  // Explosion hanya menambah penalti; poin match lain tetap dihitung. Mati = Explosion menggantikan semua poin.
  explosionAccumulates: boolean;
}

export const DEFAULT_RULES: Readonly<Rules> = {
  targetScore: TARGET_SCORE,
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  handLimit: HAND_LIMIT,
  comboPoints: COMBO_POINTS,
  finisherPoints: FINISHER_POINTS,
  unmatchedPoints: UNMATCHED_POINTS,
  trapPoints: TRAP_POINTS,
  explosionPenalty: EXPLOSION_PENALTY,
  jokers: false,
  discardPickupLimit: null,
  jokerPenalty: JOKER_PENALTY,
  jokerFinisherPoints: JOKER_FINISHER_POINTS,
  udaraRule: false,
  explosionAccumulates: false,
};

export const EASY_RULES: Readonly<Rules> = DEFAULT_RULES;

export const HARD_RULES: Readonly<Rules> = {
  ...DEFAULT_RULES,
  jokers: true,
  discardPickupLimit: HARD_DISCARD_PICKUP_LIMIT,
  udaraRule: true,
  explosionAccumulates: true,
};

export function rulesForMode(mode: GameMode): Readonly<Rules> {
  return mode === 'hard' ? HARD_RULES : EASY_RULES;
}
