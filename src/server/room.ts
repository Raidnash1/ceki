import { rulesForMode, type GameMode, type Rules } from '../shared/constants.js';
import type { GameEvent, GameKind, GamePlayer, GameRecord, GameState, ServerView } from '../shared/types.js';
import { applyCapsaEvent } from '../capsa/engine.js';
import { buildCapsaView } from '../capsa/views.js';
import type { CapsaEvent, CapsaRecord, CapsaState } from '../capsa/types.js';
import { applyGameEvent } from '../engine/match.js';
import { buildView } from '../engine/views.js';
import { HostAuthority } from './host.js';
import { RoomChat } from './social.js';
import { LobbyManager } from './lobby.js';
import type { RoomStore, StoredRoom } from './store.js';
import { SseHub } from './sse.js';

const ENGINE_ERRORS = new Set([
  'invalid_card', 'invalid_combo', 'card_not_available', 'not_your_turn', 'wrong_phase', 'deck_empty',
  'too_early', 'unknown_target', 'no_jago', 'reel_needs_seri', 'lock_violated', 'card_not_in_hand',
  'no_card_to_discard', 'hand_not_grouped', 'too_deep', 'not_ceki', 'skip_wrong_phase', 'seat_not_released', 'already_seated',
  'game_not_active', 'invalid_deck', 'two_cannot_finish', 'bad_match_index', 'bad_player_count', 'invalid_event',
]);

export function engineErrorCode(error: string): string {
  return ENGINE_ERRORS.has(error) ? error : 'bad_request';
}

export interface RoomDeps {
  store: RoomStore;
  rules?: Readonly<Rules>;
  now: () => Date;
  playerId?: () => string;
}

export interface RoomGame {
  record: GameRecord;
  state: GameState;
}

export interface CapsaRoomGame {
  record: CapsaRecord;
  state: CapsaState;
}

// One room: its lobby, its game (if any), its host and its SSE connections.
// Everything here lives in memory except the game record, which is persisted in the room file.
export class Room {
  readonly lobby: LobbyManager;
  readonly hub: SseHub;
  readonly chat = new RoomChat();
  readonly host: HostAuthority;
  readonly kickNotices = new Set<string>();
  readonly rules: Readonly<Rules>;
  private record: GameRecord | null;
  private state: GameState | null;
  private capsaRecord: CapsaRecord | null;
  private capsaState: CapsaState | null;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    readonly code: string,
    readonly hostKeyHash: string,
    readonly createdAt: string,
    readonly mode: GameMode,
    private readonly deps: RoomDeps,
    game: RoomGame | null,
    readonly kind: GameKind = 'ceki',
    capsa: CapsaRoomGame | null = null,
  ) {
    this.rules = deps.rules ?? rulesForMode(mode);
    this.record = game?.record ?? null;
    this.state = game?.state ?? null;
    this.capsaRecord = capsa?.record ?? null;
    this.capsaState = capsa?.state ?? null;
    this.host = new HostAuthority(hostKeyHash);
    this.lobby = new LobbyManager({
      now: () => deps.now().getTime(),
      onChange: () => this.publish(),
      ...(deps.playerId === undefined ? {} : { createPlayerId: deps.playerId }),
    });
    this.hub = new SseHub({
      getView: (sessionId) => this.viewFor(sessionId),
      onConnectionChange: (sessionId, connected) => this.lobby.setConnected(sessionId, connected),
    });
    if (this.state !== null || this.capsaState !== null) this.lobby.startGame();
  }

  get currentRecord(): GameRecord | null {
    return this.record;
  }

  get currentState(): GameState | null {
    return this.state;
  }

  get currentCapsaState(): CapsaState | null {
    return this.capsaState;
  }

  snapshot(): StoredRoom {
    return {
      schemaVersion: 2,
      roomCode: this.code,
      hostKeyHash: this.hostKeyHash,
      createdAt: this.createdAt,
      mode: this.mode,
      game: this.record,
      kind: this.kind,
      capsa: this.capsaRecord,
    };
  }

  publish(): void {
    this.hub.broadcast();
  }

  viewFor(sessionId: string): ServerView {
    const social = this.chat.snapshot();
    const gameKind = this.kind;
    if (this.capsaState !== null) {
      return {
        ...buildCapsaView({
          state: this.capsaState,
          sessionId,
          hostSessionId: this.host.sessionId,
          connectedSessionIds: this.hub.connectedSessionIds(),
        }),
        social,
        mode: this.mode,
        gameKind,
      };
    }
    if (this.state !== null) {
      return {
        ...buildView({
          state: this.state,
          sessionId,
          hostSessionId: this.host.sessionId,
          connectedSessionIds: this.hub.connectedSessionIds(),
        }),
        social,
        mode: this.mode,
        gameKind,
      };
    }
    return {
      ...buildView({
        lobbyPlayers: this.lobby.getPlayers(),
        sessionId,
        hostSessionId: this.host.sessionId,
        notice: this.kickNotices.has(sessionId) ? 'kicked' : null,
      }),
      social,
      mode: this.mode,
      gameKind,
    };
  }

  // Nama yang tampil di chat: nama pemain di ruang tunggu atau di kursi. Null untuk penonton.
  displayNameFor(sessionId: string): string | null {
    const lobbyPlayer = this.lobby.findBySession(sessionId);
    if (lobbyPlayer !== undefined) return lobbyPlayer.name;
    const capsaSeat = this.capsaState?.seats.find((seat) => seat.sessionId === sessionId);
    return this.state?.seats.find((seat) => seat.sessionId === sessionId)?.name ?? capsaSeat?.name ?? null;
  }

  enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work, work);
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }

  // Applies one player or host event. Returns an error code, or null on success.
  // The room file is written before memory changes, so a failed write leaves the room as it was.
  async commit(event: GameEvent): Promise<string | null> {
    if (this.record === null || this.state === null) return 'no_game';
    const applied = applyGameEvent(this.state, event, this.rules);
    if (!applied.ok) return engineErrorCode(applied.error);
    const nextRecord: GameRecord = { ...this.record, events: [...this.record.events, event] };
    const nextRoom: StoredRoom = { ...this.snapshot(), game: nextRecord };
    await this.deps.store.writeRoom(nextRoom);
    this.record = nextRecord;
    this.state = applied.value;
    if (this.state.status === 'finished' || this.state.status === 'cancelled') {
      await this.deps.store.archiveGame(nextRecord);
    }
    this.publish();
    return null;
  }

  // Capsa: event dicatat ke file room dulu, baru memori berubah (sama seperti Ceki).
  async commitCapsa(event: CapsaEvent): Promise<string | null> {
    if (this.capsaRecord === null || this.capsaState === null) return 'no_game';
    const applied = applyCapsaEvent(this.capsaState, event);
    if (!applied.ok) return engineErrorCode(applied.error);
    const nextRecord: CapsaRecord = { ...this.capsaRecord, events: [...this.capsaRecord.events, event] };
    await this.deps.store.writeRoom({ ...this.snapshot(), capsa: nextRecord });
    this.capsaRecord = nextRecord;
    this.capsaState = applied.value;
    if (this.capsaState.status === 'cancelled') await this.deps.store.archiveGame(nextRecord);
    this.publish();
    return null;
  }

  async startCapsa(record: CapsaRecord, state: CapsaState): Promise<void> {
    await this.deps.store.writeRoom({ ...this.snapshot(), capsa: record });
    this.capsaRecord = record;
    this.capsaState = state;
    this.lobby.startGame();
    this.publish();
  }

  async startGame(record: GameRecord, state: GameState): Promise<void> {
    await this.deps.store.writeRoom({ ...this.snapshot(), game: record });
    this.record = record;
    this.state = state;
    this.lobby.startGame();
    this.publish();
  }

  async returnToLobby(players: readonly GamePlayer[]): Promise<void> {
    if (this.record !== null) await this.deps.store.archiveGame(this.record);
    if (this.capsaRecord !== null) await this.deps.store.archiveGame(this.capsaRecord);
    await this.deps.store.writeRoom({ ...this.snapshot(), game: null, capsa: null });
    this.record = null;
    this.state = null;
    this.capsaRecord = null;
    this.capsaState = null;
    this.kickNotices.clear();
    this.lobby.returnToLobby(players, this.hub.connectedSessionIds());
    this.publish();
  }

  destroy(): void {
    this.hub.closeWith({ roomDeleted: true });
    this.lobby.close();
  }
}
