import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { isIPv4 } from 'node:net';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { APP_NAME, BODY_LIMIT_BYTES, DEFAULT_PORT, MAX_PLAYERS, MIN_PLAYERS, SESSION_COOKIE, SESSION_MAX_AGE_DAYS } from '../shared/constants.js';
import { parseCapsaAction, parseCreateRoomBody } from './validation.js';
import { CAPSA_MAX_PLAYERS, CAPSA_MIN_PLAYERS, applyCapsaEvent, buildCapsaDeck, capsaPackCount, createCapsaEvent, createCapsaState } from '../capsa/engine.js';
import type { CapsaEvent, CapsaRecord } from '../capsa/types.js';
import type { Rules } from '../shared/constants.js';
import type { GameEvent, GamePlayer } from '../shared/types.js';
import { buildDeck, jokerRankOf, randomJokerLiterals, type CardId, type CardRank, type JokerLiterals } from '../engine/cards.js';
import { createInitialGameState, nextStarterSeat } from '../engine/game.js';
import { applyGameEvent, createPlayerEvent } from '../engine/match.js';
import { createHostKey } from './host.js';
import { engineErrorCode, Room } from './room.js';
import { RoomRegistry, type RegistryOptions } from './rooms.js';
import { RoomStore } from './store.js';
import { isRecord, normalizePlayerName, parsePlayerAction } from './validation.js';

export const LOOPBACK_HOST = '127.0.0.1';
const CLIENT_DIRECTORY = resolve(process.cwd(), 'dist/client');
const FALLBACK_PAGE = `<!doctype html>
<html lang="id">
  <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${APP_NAME}</title></head>
  <body><main><h1>${APP_NAME}</h1><p>Server aktif; antarmuka belum tersedia.</p></main></body>
</html>`;
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};
const DEFAULT_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";
const DEVELOPMENT_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' ws:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

export interface AppOptions {
  dataDir?: string;
  // Test hooks: fixed room codes and host keys, in the order rooms are created.
  roomCode?: () => string;
  hostKey?: string | (() => string);
  // Called once with the host key of a room migrated from the single-game file.
  onLegacyHostKey?: (key: string) => void;
  now?: () => Date;
  gameId?: () => string;
  playerId?: () => string;
  deckFactory?: (jokers: boolean, jokerRank: CardRank) => CardId[];
  rules?: Readonly<Rules>;
  development?: boolean;
}

type RoomParams = { Params: { code: string } };

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

async function readClientFile(filePath: string): Promise<Buffer | null> {
  try {
    return await readFile(filePath);
  } catch (error) {
    if (isMissingFile(error)) return null;
    throw error;
  }
}

function shuffleCards(deck: CardId[]): CardId[] {
  for (let index = deck.length - 1; index > 0; index -= 1) {
    const target = randomInt(index + 1);
    [deck[index], deck[target]] = [deck[target]!, deck[index]!];
  }
  return deck;
}

function shuffledDeck(jokers: boolean, jokerRank: CardRank = '8'): CardId[] {
  return shuffleCards(buildDeck(jokers, jokerRank));
}

function shuffledCapsaDeck(playerCount: number): CardId[] {
  return shuffleCards(buildCapsaDeck(capsaPackCount(playerCount)));
}

function sessionFromCookie(cookieHeader: string | string[] | undefined): string | null {
  const header = Array.isArray(cookieHeader) ? cookieHeader.join(';') : cookieHeader ?? '';
  for (const part of header.split(';')) {
    const [name, value] = part.trim().split('=', 2);
    if (name === SESSION_COOKIE && value !== undefined && /^[0-9a-f]{32}$/i.test(value)) return value;
  }
  return null;
}

function getSessionId(request: FastifyRequest, reply: FastifyReply): string {
  const existing = sessionFromCookie(request.headers.cookie);
  if (existing !== null) return existing;
  const sessionId = randomBytes(16).toString('hex');
  const maxAge = SESSION_MAX_AGE_DAYS * 24 * 60 * 60;
  const cookie = `${SESSION_COOKIE}=${sessionId}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
  reply.header('Set-Cookie', cookie);
  reply.raw.setHeader('Set-Cookie', cookie);
  return sessionId;
}

function sendError(reply: FastifyReply, code: string, status = 400): FastifyReply {
  return reply.code(status).send({ error: { code } });
}

function sendSuccess(reply: FastifyReply): FastifyReply {
  return reply.code(200).send({ ok: true });
}

function isBody(value: unknown): value is Record<string, unknown> {
  return isRecord(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function validSeat(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < MAX_PLAYERS;
}

export function createApp(options: AppOptions = {}) {
  const app = Fastify({ bodyLimit: BODY_LIMIT_BYTES });
  const dataDir = options.dataDir ?? process.env.TCEKI_DATA_DIR ?? resolve(process.cwd(), 'data');
  const clock = options.now ?? (() => new Date());
  const store = new RoomStore(dataDir, { now: () => clock().getTime() });
  const hostKeyFactory = typeof options.hostKey === 'function'
    ? options.hostKey
    : options.hostKey === undefined ? createHostKey : () => options.hostKey as string;
  const registryOptions: RegistryOptions = {
    store,
    now: clock,
    // Tanpa opsi rules, setiap room memakai aturan sesuai mode yang dipilih saat dibuat.
    ...(options.rules === undefined ? {} : { rules: options.rules }),
    hostKey: hostKeyFactory,
    ...(options.roomCode === undefined ? {} : { roomCode: options.roomCode }),
    ...(options.playerId === undefined ? {} : { playerId: options.playerId }),
  };
  const registry = new RoomRegistry(registryOptions);
  const gameId = options.gameId ?? randomUUID;
  const deckFactory = options.deckFactory ?? shuffledDeck;
  // Satu match: deck dan, di mode sulit, pemetaan joker (satu angka acak) dibuat bersamaan.
  const dealMatch = (jokers: boolean): { deck: CardId[]; jokerLiterals?: JokerLiterals } => {
    const jokerLiterals = jokers ? randomJokerLiterals(randomInt) : undefined;
    const deck = deckFactory(jokers, jokerRankOf(jokerLiterals));
    return jokerLiterals ? { deck, jokerLiterals } : { deck };
  };

  function makeEventTime(): string {
    return clock().toISOString();
  }

  function makePlayerId(existing: readonly string[]): string {
    let playerId = randomBytes(4).toString('hex');
    while (existing.includes(playerId)) playerId = randomBytes(4).toString('hex');
    return playerId;
  }

  // Looks up the room named in the URL, then runs the handler with the caller's session.
  function inRoom(
    request: FastifyRequest<RoomParams>,
    reply: FastifyReply,
    handler: (room: Room, sessionId: string) => Promise<FastifyReply>,
  ): Promise<FastifyReply> | FastifyReply {
    const room = registry.get(request.params.code);
    if (room === undefined) return sendError(reply, 'room_not_found', 404);
    const sessionId = getSessionId(request, reply);
    return room.enqueue(() => handler(room, sessionId));
  }

  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Content-Security-Policy', options.development ? DEVELOPMENT_CSP : DEFAULT_CSP);
  });

  app.addHook('onReady', async () => {
    await registry.load();
    await registry.migrateLegacy((key) => options.onLegacyHostKey?.(key));
  });

  app.addHook('onClose', async () => {
    registry.close();
  });

  app.setErrorHandler((error, request, reply) => {
    if (request.url.startsWith('/api/')) {
      const statusCode = error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number'
        ? error.statusCode
        : 500;
      const status = statusCode >= 400 && statusCode < 500 ? statusCode : 500;
      return sendError(reply, 'bad_request', status);
    }
    return reply.code(500).send();
  });

  app.setNotFoundHandler((request, reply) => request.url.startsWith('/api/')
    ? sendError(reply, 'bad_request', 404)
    : reply.code(404).send());

  // The client app is one page; the room is read from the URL on the client.
  async function sendPage(reply: FastifyReply): Promise<FastifyReply> {
    const page = await readClientFile(resolve(CLIENT_DIRECTORY, 'index.html'));
    return reply.type('text/html; charset=utf-8').send(page ?? FALLBACK_PAGE);
  }

  app.get('/', async (request, reply) => {
    getSessionId(request, reply);
    return sendPage(reply);
  });

  // /r/<code>?host=<key> claims host for that room, then redirects so the key leaves the address bar.
  app.get<RoomParams>('/r/:code', async (request, reply) => {
    const sessionId = getSessionId(request, reply);
    const room = registry.get(request.params.code);
    const url = new URL(request.raw.url ?? '/', `http://${LOOPBACK_HOST}`);
    if (url.searchParams.has('host')) {
      if (room === undefined) return sendError(reply, 'room_not_found', 404);
      if (!room.host.claim(sessionId, url.searchParams.get('host'))) return sendError(reply, 'bad_host_key');
      room.publish();
      return reply.code(303).header('Location', `/r/${room.code}`).send();
    }
    return sendPage(reply);
  });

  app.post('/api/rooms', async (request, reply) => {
    const sessionId = getSessionId(request, reply);
    const options = parseCreateRoomBody(request.body);
    if (options === null) return sendError(reply, 'bad_request');
    const created = await registry.create(options.mode, options.game);
    created.room.host.assign(sessionId);
    created.room.publish();
    return reply.code(200).send({ roomCode: created.roomCode, hostKey: created.hostKey });
  });

  app.get<RoomParams>('/api/rooms/:code', async (request, reply) => {
    getSessionId(request, reply);
    const room = registry.get(request.params.code);
    if (room === undefined) return sendError(reply, 'room_not_found', 404);
    return reply.code(200).send({ ok: true, roomCode: room.code });
  });

  app.delete<RoomParams>('/api/rooms/:code', async (request, reply) => {
    const sessionId = getSessionId(request, reply);
    const room = registry.get(request.params.code);
    if (room === undefined) return sendError(reply, 'room_not_found', 404);
    if (!room.host.isHost(sessionId)) return sendError(reply, 'not_host');
    await registry.delete(room.code);
    return sendSuccess(reply);
  });

  app.get<RoomParams>('/api/rooms/:code/events', (request, reply) => {
    const room = registry.get(request.params.code);
    if (room === undefined) return sendError(reply, 'room_not_found', 404);
    const sessionId = getSessionId(request, reply);
    if (!room.hub.canOpen) return sendError(reply, 'bad_request', 429);
    reply.hijack();
    room.hub.open(sessionId, reply.raw);
    return reply;
  });

  app.post<RoomParams>('/api/rooms/:code/host/claim', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    const body = request.body;
    if (!isBody(body) || !hasOnlyKeys(body, ['key']) || typeof body.key !== 'string') return sendError(reply, 'bad_request');
    if (!room.host.claim(sessionId, body.key)) return sendError(reply, 'bad_host_key');
    room.publish();
    return sendSuccess(reply);
  }));

  // Chat dan reaksi (F18): semua sesi di room boleh mengirim, termasuk penonton.
  app.post<RoomParams>('/api/rooms/:code/chat', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    const body = request.body;
    if (!isBody(body) || !hasOnlyKeys(body, ['text'])) return sendError(reply, 'bad_request');
    const error = room.chat.sendChat(sessionId, room.displayNameFor(sessionId), body.text);
    if (error !== null) return sendError(reply, error);
    room.publish();
    return sendSuccess(reply);
  }));

  app.post<RoomParams>('/api/rooms/:code/reaction', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    const body = request.body;
    if (!isBody(body) || !hasOnlyKeys(body, ['emoji'])) return sendError(reply, 'bad_request');
    const error = room.chat.sendReaction(sessionId, room.displayNameFor(sessionId), body.emoji);
    if (error !== null) return sendError(reply, error);
    room.publish();
    return sendSuccess(reply);
  }));

  app.post<RoomParams>('/api/rooms/:code/game/ceki', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    const state = room.currentState;
    const seat = state?.seats.find((candidate) => candidate.sessionId === sessionId && !candidate.released);
    const match = state?.currentMatch ?? null;
    if (seat === undefined || match === null || match.status !== 'running' || match.ceki[seat.seat] !== true) {
      return sendError(reply, 'not_ceki');
    }
    const error = room.chat.sendTaunt(sessionId, room.displayNameFor(sessionId));
    if (error !== null) return sendError(reply, error);
    room.publish();
    return sendSuccess(reply);
  }));

  app.post<RoomParams>('/api/rooms/:code/sound', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    const body = request.body;
    if (!isBody(body) || !hasOnlyKeys(body, ['clip'])) return sendError(reply, 'bad_request');
    const error = room.chat.sendSound(sessionId, room.displayNameFor(sessionId), body.clip);
    if (error !== null) return sendError(reply, error);
    room.publish();
    return sendSuccess(reply);
  }));

  app.post<RoomParams>('/api/rooms/:code/lobby/join', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    const body = request.body;
    if (!isBody(body) || !hasOnlyKeys(body, ['name'])) return sendError(reply, 'bad_request');
    const normalized = normalizePlayerName(body.name);
    if (normalized === null && room.lobby.findBySession(sessionId) === undefined) return sendError(reply, 'invalid_name');
    const result = room.lobby.join(sessionId, normalized);
    if (!result.ok) return sendError(reply, result.error);
    if (room.hub.connectedSessionIds().has(sessionId)) room.lobby.setConnected(sessionId, true);
    room.kickNotices.delete(sessionId);
    room.publish();
    return sendSuccess(reply);
  }));

  app.post<RoomParams>('/api/rooms/:code/lobby/leave', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    const result = room.lobby.leave(sessionId);
    return result.ok ? sendSuccess(reply) : sendError(reply, result.error);
  }));

  app.post<RoomParams>('/api/rooms/:code/lobby/ready', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    const body = request.body;
    if (!isBody(body) || !hasOnlyKeys(body, ['ready']) || typeof body.ready !== 'boolean') {
      return sendError(reply, 'bad_request');
    }
    const result = room.lobby.setReady(sessionId, body.ready);
    return result.ok ? sendSuccess(reply) : sendError(reply, result.error);
  }));

  app.post<RoomParams>('/api/rooms/:code/lobby/kick', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    if (!room.host.isHost(sessionId)) return sendError(reply, 'not_host');
    const body = request.body;
    if (!isBody(body) || !hasOnlyKeys(body, ['playerId']) || typeof body.playerId !== 'string') {
      return sendError(reply, 'bad_request');
    }
    const result = room.lobby.kick(body.playerId);
    if (!result.ok) return sendError(reply, result.error);
    room.kickNotices.add(result.value);
    room.publish();
    return sendSuccess(reply);
  }));

  app.post<RoomParams>('/api/rooms/:code/game/start', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    if (!room.host.isHost(sessionId)) return sendError(reply, 'not_host');
    if (room.lobby.currentPhase !== 'lobby') return sendError(reply, 'game_in_progress');
    const lobbyPlayers = room.lobby.getPlayers();
    if (lobbyPlayers.length < MIN_PLAYERS || lobbyPlayers.length > MAX_PLAYERS) return sendError(reply, 'bad_player_count');
    if (!room.lobby.allReady()) return sendError(reply, 'not_all_ready');

    const players: GamePlayer[] = lobbyPlayers.map(({ playerId, sessionId: playerSessionId, name }, seat) => ({
      seat,
      playerId,
      sessionId: playerSessionId,
      name,
    }));
    if (room.kind === 'capsa') {
      if (players.length < CAPSA_MIN_PLAYERS || players.length > CAPSA_MAX_PLAYERS) return sendError(reply, 'bad_player_count');
      const capsaInitial = createCapsaState(players);
      if (!capsaInitial.ok) return sendError(reply, engineErrorCode(capsaInitial.error));
      const capsaEvent: CapsaEvent = { type: 'match_started', matchIndex: 1, deck: shuffledCapsaDeck(players.length), at: makeEventTime() };
      const capsaApplied = applyCapsaEvent(capsaInitial.value, capsaEvent);
      if (!capsaApplied.ok) return sendError(reply, engineErrorCode(capsaApplied.error));
      const record: CapsaRecord = { schemaVersion: 1, gameId: gameId(), createdAt: makeEventTime(), players, events: [capsaEvent] };
      await room.startCapsa(record, capsaApplied.value);
      return sendSuccess(reply);
    }
    const initial = createInitialGameState(players, room.rules);
    if (!initial.ok) return sendError(reply, engineErrorCode(initial.error));
    const event: GameEvent = {
      type: 'match_started',
      matchIndex: 1,
      starterSeat: 0,
      ...dealMatch(room.rules.jokers),
      at: makeEventTime(),
    };
    const applied = applyGameEvent(initial.value, event, room.rules);
    if (!applied.ok) return sendError(reply, engineErrorCode(applied.error));
    await room.startGame({
      schemaVersion: 1,
      gameId: gameId(),
      createdAt: makeEventTime(),
      players,
      events: [event],
    }, applied.value);
    return sendSuccess(reply);
  }));

  app.post<RoomParams>('/api/rooms/:code/game/action', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    if (room.kind === 'capsa') {
      const capsaState = room.currentCapsaState;
      if (capsaState === null) return sendError(reply, 'no_game');
      const capsaSeat = capsaState.seats.find((candidate) => candidate.sessionId === sessionId);
      if (capsaSeat === undefined) return sendError(reply, 'not_in_lobby');
      const capsaAction = parseCapsaAction(request.body);
      if (capsaAction === null) return sendError(reply, 'bad_request');
      const capsaEvent = createCapsaEvent(capsaState, capsaSeat.seat, capsaAction, makeEventTime());
      if (!capsaEvent.ok) return sendError(reply, engineErrorCode(capsaEvent.error));
      const capsaError = await room.commitCapsa(capsaEvent.value);
      return capsaError === null ? sendSuccess(reply) : sendError(reply, capsaError);
    }
    const state = room.currentState;
    if (state === null) return sendError(reply, 'no_game');
    const seat = state.seats.find((candidate) => candidate.sessionId === sessionId && !candidate.released);
    if (seat === undefined) return sendError(reply, 'not_in_lobby');
    const action = parsePlayerAction(request.body);
    if (action === null) return sendError(reply, 'bad_request');
    const event = createPlayerEvent(state, seat.seat, action, makeEventTime());
    if (!event.ok) return sendError(reply, engineErrorCode(event.error));
    const error = await room.commit(event.value);
    return error === null ? sendSuccess(reply) : sendError(reply, error);
  }));

  app.post<RoomParams>('/api/rooms/:code/game/next-match', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    if (!room.host.isHost(sessionId)) return sendError(reply, 'not_host');
    if (room.kind === 'capsa') {
      const capsaState = room.currentCapsaState;
      const capsaMatch = capsaState?.match ?? null;
      if (capsaState === null || capsaState.status !== 'active' || capsaMatch === null || capsaMatch.status !== 'ended') {
        return sendError(reply, 'bad_request');
      }
      const next: CapsaEvent = { type: 'match_started', matchIndex: capsaMatch.index + 1, deck: shuffledCapsaDeck(capsaState.seats.length), at: makeEventTime() };
      const nextError = await room.commitCapsa(next);
      return nextError === null ? sendSuccess(reply) : sendError(reply, nextError);
    }
    const state = room.currentState;
    if (state === null || state.status !== 'active') return sendError(reply, 'no_game');
    const match = state.currentMatch;
    if (match === null || match.status !== 'ended') return sendError(reply, 'bad_request');
    const event: GameEvent = {
      type: 'match_started',
      matchIndex: match.matchIndex + 1,
      starterSeat: nextStarterSeat(state),
      ...dealMatch(room.rules.jokers),
      at: makeEventTime(),
    };
    const error = await room.commit(event);
    return error === null ? sendSuccess(reply) : sendError(reply, error);
  }));

  app.post<RoomParams>('/api/rooms/:code/host/skip', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    if (room.kind === 'capsa') return sendError(reply, 'bad_request');
    if (!room.host.isHost(sessionId)) return sendError(reply, 'not_host');
    const state = room.currentState;
    if (state === null || state.status !== 'active' || state.currentMatch === null) return sendError(reply, 'no_game');
    const currentSeat = state.currentMatch.turn.seat;
    const hostSeat = state.seats.find((seat) => seat.sessionId === sessionId && !seat.released);
    if (hostSeat?.seat === currentSeat) return sendError(reply, 'not_your_turn');
    const error = await room.commit({ type: 'turn_skipped', seat: currentSeat, at: makeEventTime() });
    return error === null ? sendSuccess(reply) : sendError(reply, error);
  }));

  app.post<RoomParams>('/api/rooms/:code/host/release-seat', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    if (room.kind === 'capsa') return sendError(reply, 'bad_request');
    if (!room.host.isHost(sessionId)) return sendError(reply, 'not_host');
    const body = request.body;
    if (!isBody(body) || !hasOnlyKeys(body, ['seat']) || !validSeat(body.seat)) return sendError(reply, 'bad_request');
    const state = room.currentState;
    if (state === null || state.status !== 'active') return sendError(reply, 'no_game');
    const seat = state.seats.find((candidate) => candidate.seat === body.seat);
    if (seat === undefined) return sendError(reply, 'bad_request');
    if (room.hub.connectedSessionIds().has(seat.sessionId)) return sendError(reply, 'seat_connected');
    const error = await room.commit({ type: 'seat_released', seat: body.seat, at: makeEventTime() });
    return error === null ? sendSuccess(reply) : sendError(reply, error);
  }));

  app.post<RoomParams>('/api/rooms/:code/game/claim-seat', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    if (room.kind === 'capsa') return sendError(reply, 'bad_request');
    const body = request.body;
    if (!isBody(body) || !hasOnlyKeys(body, ['seat']) || !validSeat(body.seat)) return sendError(reply, 'bad_request');
    const state = room.currentState;
    if (state === null || state.status !== 'active') return sendError(reply, 'no_game');
    if (state.seats.some((seat) => seat.sessionId === sessionId && !seat.released)) return sendError(reply, 'already_seated');
    const seat = state.seats.find((candidate) => candidate.seat === body.seat);
    if (seat === undefined || !seat.released) return sendError(reply, 'seat_not_released');
    const playerId = makePlayerId(state.seats.map((candidate) => candidate.playerId));
    const error = await room.commit({ type: 'seat_claimed', seat: body.seat, sessionId, playerId, at: makeEventTime() });
    return error === null ? sendSuccess(reply) : sendError(reply, error);
  }));

  app.post<RoomParams>('/api/rooms/:code/host/cancel', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    if (!room.host.isHost(sessionId)) return sendError(reply, 'not_host');
    if (room.kind === 'capsa') {
      if (room.currentCapsaState?.status !== 'active') return sendError(reply, 'no_game');
      const capsaCancelError = await room.commitCapsa({ type: 'game_cancelled', at: makeEventTime() });
      return capsaCancelError === null ? sendSuccess(reply) : sendError(reply, capsaCancelError);
    }
    const state = room.currentState;
    if (state === null || state.status !== 'active') return sendError(reply, 'no_game');
    const error = await room.commit({ type: 'game_cancelled', at: makeEventTime() });
    return error === null ? sendSuccess(reply) : sendError(reply, error);
  }));

  app.post<RoomParams>('/api/rooms/:code/game/back-to-lobby', async (request, reply) => inRoom(request, reply, async (room, sessionId) => {
    if (!room.host.isHost(sessionId)) return sendError(reply, 'not_host');
    if (room.kind === 'capsa') {
      const capsaState = room.currentCapsaState;
      if (capsaState === null) return sendError(reply, 'no_game');
      const matchEnded = capsaState.match?.status === 'ended';
      if (capsaState.status === 'active' && !matchEnded) return sendError(reply, 'bad_request');
      await room.returnToLobby(capsaState.seats.map(({ seat, playerId, sessionId: playerSessionId, name }) => ({
        seat,
        playerId,
        sessionId: playerSessionId,
        name,
      })));
      return sendSuccess(reply);
    }
    const state = room.currentState;
    if (state === null) return sendError(reply, 'no_game');
    if (state.status === 'active') return sendError(reply, 'bad_request');
    const players = state.seats.map(({ seat, playerId, sessionId: playerSessionId, name }) => ({
      seat,
      playerId,
      sessionId: playerSessionId,
      name,
    }));
    await room.returnToLobby(players);
    return sendSuccess(reply);
  }));

  app.get<{ Params: { '*': string } }>('/*', async (request, reply) => {
    const filePath = resolve(CLIENT_DIRECTORY, request.params['*']);
    if (!filePath.startsWith(`${CLIENT_DIRECTORY}${sep}`)) return reply.code(404).send();
    const file = await readClientFile(filePath);
    if (file === null) return reply.code(404).send();
    const contentType = CONTENT_TYPES[extname(filePath)] ?? 'application/octet-stream';
    return reply.type(contentType).send(file);
  });

  return app;
}

export function parsePort(value: string | undefined): number {
  if (value === undefined) return DEFAULT_PORT;
  const port = Number(value);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) throw new RangeError('PORT must be an integer from 1 to 65535.');
  return port;
}

export function parseBindHost(value: string | undefined): string {
  if (value === undefined) return LOOPBACK_HOST;
  const host = value.trim();
  if (!isIPv4(host) || host === '0.0.0.0') {
    throw new RangeError('CEKI_BIND_HOST must be a specific IPv4 address, not a wildcard.');
  }
  return host;
}
