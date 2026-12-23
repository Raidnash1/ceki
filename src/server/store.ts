import { randomUUID } from 'node:crypto';
import { access, mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { DEFAULT_RULES, ROOM_FILE_SCHEMA_VERSION, rulesForMode, type GameMode, type Rules } from '../shared/constants.js';
import type { GameKind, GameRecord, GameState } from '../shared/types.js';
import { applyCapsaEvent, createCapsaState } from '../capsa/engine.js';
import type { CapsaRecord, CapsaState } from '../capsa/types.js';
import { acceptableDecks, jokerRankOf, type CardId } from '../engine/cards.js';
import { reduceGame } from '../engine/reducer.js';
import { isRecord, parseCapsaRecord, parseGameRecord } from './validation.js';

// Room file: <dataDir>/rooms/<roomCode>.json. The game record is null when the room has no game.
export interface StoredRoom {
  schemaVersion: typeof ROOM_FILE_SCHEMA_VERSION;
  roomCode: string;
  hostKeyHash: string;
  createdAt: string;
  mode: GameMode;
  game: GameRecord | null;
  // Jenis game room (room dari sebelum jenis game ada dianggap Ceki). Capsa memakai field capsa.
  kind?: GameKind;
  capsa?: CapsaRecord | null;
}

export interface LoadedRoom {
  room: StoredRoom;
  state: GameState | null;
  capsaState: CapsaState | null;
}

interface StoreOptions {
  now?: () => number;
  warn?: (message: string) => void;
}

const ROOM_FILE_PATTERN = /^([A-Z2-9]{6}|LEGACY)\.json$/;

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

function hasValidCardLocations(state: GameState, jokers: boolean): boolean {
  const match = state.currentMatch;
  if (match === null) return false;
  const cards: CardId[] = [
    ...match.deck,
    ...match.discard,
    ...Object.values(match.hands).flat(),
    ...Object.values(match.table).flat(2),
    ...(match.pending?.groups.flat() ?? []),
  ];
  const unique = new Set(cards);
  return acceptableDecks(jokers, jokerRankOf(match.jokerLiterals)).some((canonical) => cards.length === canonical.length &&
    unique.size === cards.length &&
    canonical.every((card) => unique.has(card)));
}

// Returns the state a stored record replays to, or null when the record is invalid.
export function replayCapsaRecord(record: CapsaRecord): CapsaState | null {
  const initial = createCapsaState(record.players);
  if (!initial.ok) return null;
  let state = initial.value;
  for (const event of record.events) {
    const applied = applyCapsaEvent(state, event);
    if (!applied.ok) return null;
    state = applied.value;
  }
  return state;
}

export function replayGameRecord(record: GameRecord, rules: Readonly<Rules> = DEFAULT_RULES): GameState | null {
  const reduced = reduceGame(record, rules);
  if (!reduced.ok || !hasValidCardLocations(reduced.value, rules.jokers)) return null;
  return reduced.value;
}

function parseStoredRoom(value: unknown, fileCode: string): StoredRoom | null {
  if (!isRecord(value)) return null;
  if (value.schemaVersion !== ROOM_FILE_SCHEMA_VERSION) return null;
  if (value.roomCode !== fileCode) return null;
  if (typeof value.hostKeyHash !== 'string' || !/^[0-9a-f]{64}$/.test(value.hostKeyHash)) return null;
  if (typeof value.createdAt !== 'string') return null;
  // Room dari sebelum mode ada dianggap mode mudah.
  const mode = value.mode ?? 'easy';
  if (mode !== 'easy' && mode !== 'hard') return null;
  let game: GameRecord | null = null;
  if (value.game !== null) {
    const parsed = parseGameRecord(value.game);
    if (parsed === null) return null;
    game = parsed;
  }
  const kind = value.kind ?? 'ceki';
  if (kind !== 'ceki' && kind !== 'capsa') return null;
  let capsa: CapsaRecord | null = null;
  if (value.capsa !== undefined && value.capsa !== null) {
    const parsed = parseCapsaRecord(value.capsa);
    if (parsed === null) return null;
    capsa = parsed;
  }
  return {
    schemaVersion: ROOM_FILE_SCHEMA_VERSION,
    roomCode: fileCode,
    hostKeyHash: value.hostKeyHash,
    createdAt: value.createdAt,
    mode,
    game,
    kind,
    capsa,
  };
}

export class RoomStore {
  readonly roomsDir: string;
  readonly archiveDir: string;
  readonly legacyPath: string;
  private readonly now: () => number;
  private readonly warn: (message: string) => void;

  constructor(private readonly dataDir: string, options: StoreOptions = {}) {
    this.roomsDir = join(dataDir, 'rooms');
    this.archiveDir = join(dataDir, 'archive');
    this.legacyPath = join(dataDir, 'current.json');
    this.now = options.now ?? Date.now;
    this.warn = options.warn ?? ((message) => console.warn(message));
  }

  async loadRooms(): Promise<LoadedRoom[]> {
    let names: string[];
    try {
      names = await readdir(this.roomsDir);
    } catch (error) {
      if (isMissing(error)) return [];
      throw error;
    }

    const loaded: LoadedRoom[] = [];
    for (const name of names) {
      const match = ROOM_FILE_PATTERN.exec(name);
      if (match === null) continue;
      const path = join(this.roomsDir, name);
      const room = await this.readRoomFile(path, match[1]!);
      if (room === null) {
        const corruptPath = await this.quarantine(path, match[1]!);
        this.warn(`Invalid room file moved to ${corruptPath}.`);
        continue;
      }
      const state = room.game === null ? null : replayGameRecord(room.game, rulesForMode(room.mode));
      if (room.game !== null && state === null) {
        const corruptPath = await this.quarantine(path, match[1]!);
        this.warn(`Room game does not replay; moved to ${corruptPath}.`);
        continue;
      }
      const capsaState = room.capsa ? replayCapsaRecord(room.capsa) : null;
      if (room.capsa && capsaState === null) {
        const corruptPath = await this.quarantine(path, match[1]!);
        this.warn(`Room capsa game does not replay; moved to ${corruptPath}.`);
        continue;
      }
      loaded.push({ room, state, capsaState });
    }
    return loaded;
  }

  async writeRoom(room: StoredRoom): Promise<void> {
    await mkdir(this.roomsDir, { recursive: true });
    await this.writeAtomic(join(this.roomsDir, `${room.roomCode}.json`), JSON.stringify(room));
  }

  async removeRoom(roomCode: string): Promise<void> {
    try {
      await unlink(join(this.roomsDir, `${roomCode}.json`));
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
  }

  async archiveGame(record: GameRecord | CapsaRecord): Promise<void> {
    await mkdir(this.archiveDir, { recursive: true });
    const path = join(this.archiveDir, `${record.gameId}.json`);
    if (await this.exists(path)) return;
    await this.writeAtomic(path, JSON.stringify(record));
  }

  // Reads the single game file used before rooms existed, if it is still there.
  async readLegacyGame(): Promise<GameRecord | null> {
    let text: string;
    try {
      text = await readFile(this.legacyPath, 'utf8');
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
    let record: GameRecord | null = null;
    try {
      const parsed = parseGameRecord(JSON.parse(text) as unknown);
      if (parsed !== null && replayGameRecord(parsed) !== null) record = parsed;
    } catch {
      record = null;
    }
    if (record !== null) return record;
    const corruptPath = await this.quarantine(this.legacyPath, 'current');
    this.warn(`Invalid legacy game moved to ${corruptPath}.`);
    return null;
  }

  // Renames the old single-game file so it is migrated only once.
  async retireLegacyGame(): Promise<void> {
    const target = join(this.dataDir, 'current.migrated.json');
    await rename(this.legacyPath, target);
  }

  private async readRoomFile(path: string, fileCode: string): Promise<StoredRoom | null> {
    try {
      const text = await readFile(path, 'utf8');
      return parseStoredRoom(JSON.parse(text) as unknown, fileCode);
    } catch {
      return null;
    }
  }

  private async writeAtomic(path: string, content: string): Promise<void> {
    const temporaryPath = join(dirname(path), `.write-${randomUUID()}.tmp`);
    try {
      await writeFile(temporaryPath, content, { encoding: 'utf8', flag: 'wx' });
      await rename(temporaryPath, path);
    } finally {
      try {
        await unlink(temporaryPath);
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    }
  }

  private async quarantine(path: string, label: string): Promise<string> {
    const base = this.now();
    let epoch = base;
    let target = join(this.roomsDir, `${label}.corrupt-${epoch}.json`);
    if (path === this.legacyPath) target = join(this.dataDir, `current.corrupt-${epoch}.json`);
    while (await this.exists(target)) {
      epoch += 1;
      target = path === this.legacyPath
        ? join(this.dataDir, `current.corrupt-${epoch}.json`)
        : join(this.roomsDir, `${label}.corrupt-${epoch}.json`);
    }
    await rename(path, target);
    return target;
  }

  private async exists(path: string): Promise<boolean> {
    try {
      await access(path);
      return true;
    } catch (error) {
      if (isMissing(error)) return false;
      throw error;
    }
  }
}
