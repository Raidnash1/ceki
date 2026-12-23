import { randomInt } from 'node:crypto';
import { LEGACY_ROOM_CODE, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '../shared/constants.js';
import type { GameMode, Rules } from '../shared/constants.js';
import type { GameKind } from '../shared/types.js';
import { createHostKey, hashHostKey } from './host.js';
import { Room, type CapsaRoomGame, type RoomDeps } from './room.js';
import { replayGameRecord, type RoomStore } from './store.js';

export interface RegistryOptions {
  store: RoomStore;
  now: () => Date;
  rules?: Readonly<Rules>;
  playerId?: () => string;
  roomCode?: () => string;
  hostKey?: () => string;
}

function isFinal(status: string): boolean {
  return status === 'finished' || status === 'cancelled';
}

export function randomRoomCode(): string {
  let code = '';
  for (let index = 0; index < ROOM_CODE_LENGTH; index += 1) {
    code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

// Holds every room in memory. Rooms are created by anyone and kept until their host deletes them.
export class RoomRegistry {
  private readonly rooms = new Map<string, Room>();
  private readonly deps: RoomDeps;
  private readonly store: RoomStore;

  constructor(private readonly options: RegistryOptions) {
    this.store = options.store;
    this.deps = {
      store: options.store,
      now: options.now,
      ...(options.rules === undefined ? {} : { rules: options.rules }),
      ...(options.playerId === undefined ? {} : { playerId: options.playerId }),
    };
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  get size(): number {
    return this.rooms.size;
  }

  // Restores rooms from disk. A game that already ended is archived and the room keeps no game.
  async load(): Promise<void> {
    for (const { room, state, capsaState } of await this.store.loadRooms()) {
      let game = room.game !== null && state !== null ? { record: room.game, state } : null;
      if (game !== null && isFinal(game.state.status)) {
        await this.store.archiveGame(game.record);
        await this.store.writeRoom({ ...room, game: null });
        game = null;
      }
      let capsa: CapsaRoomGame | null = room.capsa && capsaState !== null ? { record: room.capsa, state: capsaState } : null;
      if (capsa !== null && capsa.state.status !== 'active') {
        await this.store.archiveGame(capsa.record);
        await this.store.writeRoom({ ...room, capsa: null });
        capsa = null;
      }
      this.rooms.set(room.roomCode, new Room(
        room.roomCode,
        room.hostKeyHash,
        room.createdAt,
        room.mode,
        this.deps,
        game,
        room.kind ?? 'ceki',
        capsa,
      ));
    }
  }

  // Turns the single-game file from before rooms existed into a room named LEGACY.
  // It gets a new host key, which is handed to onHostKey once so the owner can keep the host URL.
  async migrateLegacy(onHostKey: (key: string) => void): Promise<void> {
    if (this.rooms.has(LEGACY_ROOM_CODE)) return;
    const record = await this.store.readLegacyGame();
    if (record === null) return;
    const state = replayGameRecord(record);
    if (state === null) return;
    const key = (this.options.hostKey ?? createHostKey)();
    const hostKeyHash = hashHostKey(key);
    const game = isFinal(state.status) ? null : { record, state };
    if (game === null) await this.store.archiveGame(record);
    const room = new Room(LEGACY_ROOM_CODE, hostKeyHash, record.createdAt, 'easy', this.deps, game);
    await this.store.writeRoom(room.snapshot());
    await this.store.retireLegacyGame();
    this.rooms.set(LEGACY_ROOM_CODE, room);
    onHostKey(key);
  }

  async create(mode: GameMode = 'easy', kind: GameKind = 'ceki'): Promise<{ roomCode: string; hostKey: string; room: Room }> {
    const nextCode = this.options.roomCode ?? randomRoomCode;
    let code = nextCode();
    while (this.rooms.has(code) || code === LEGACY_ROOM_CODE) code = nextCode();
    const hostKey = (this.options.hostKey ?? createHostKey)();
    const room = new Room(code, hashHostKey(hostKey), this.deps.now().toISOString(), mode, this.deps, null, kind);
    await this.store.writeRoom(room.snapshot());
    this.rooms.set(code, room);
    return { roomCode: code, hostKey, room };
  }

  async delete(code: string): Promise<boolean> {
    const room = this.rooms.get(code);
    if (room === undefined) return false;
    this.rooms.delete(code);
    room.destroy();
    await this.store.removeRoom(code);
    return true;
  }

  close(): void {
    for (const room of this.rooms.values()) {
      room.lobby.close();
      room.hub.close();
    }
  }
}
