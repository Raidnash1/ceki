import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { completeDeck } from '../src/engine/test-helpers.js';
import { DEFAULT_RULES, MIN_PLAYERS, SSE_HEARTBEAT_MS } from '../src/shared/constants.js';
import type { GameView, ServerView } from '../src/shared/types.js';
import { createApp } from '../src/server/app.js';

const HOST_KEY = 'a'.repeat(32);
const SMOKE_DECK = completeDeck([
  '2c', '2d', '2h', '3c', '3d', '3h', '4c', '4d', '4h',
  '5c', '5d', '5h', '6c', '6d', '6h', '7c', '7d', '7h',
  '8c', '8d', '8h', '9c', '9d', '9h', '10c', '10d', '10h',
]);
const clients: BrowserSession[] = [];

function isGameView(view: ServerView): view is GameView {
  return view.phase === 'in_game';
}

class BrowserSession {
  private readonly controller = new AbortController();
  private readonly decoder = new TextDecoder();
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private buffer = '';

  private constructor(readonly cookie: string, private readonly baseUrl: string, private readonly roomCode: string) {}

  static async open(baseUrl: string, roomCode: string, host = false): Promise<BrowserSession> {
    const query = host ? `?host=${HOST_KEY}` : '';
    const page = await fetch(`${baseUrl}/r/${roomCode}${query}`, { redirect: 'manual' });
    const cookie = page.headers.get('set-cookie')?.split(';', 1)[0];
    if (cookie === undefined || !cookie.startsWith('ceki_sid=')) {
      throw new Error('Browser session did not receive its own cookie.');
    }
    if (host) {
      assert.equal(page.status, 303, 'host URL is claimed and redirected without its key');
      assert.equal(page.headers.get('location'), `/r/${roomCode}`);
      const redirected = await fetch(`${baseUrl}/r/${roomCode}`, { headers: { cookie } });
      assert.equal(redirected.status, 200);
    } else {
      assert.equal(page.status, 200);
    }

    const session = new BrowserSession(cookie, baseUrl, roomCode);
    const response = await fetch(`${baseUrl}/api/rooms/${roomCode}/events`, {
      headers: { cookie },
      signal: AbortSignal.any([session.controller.signal, AbortSignal.timeout(SSE_HEARTBEAT_MS * 2)]),
    });
    assert.equal(response.status, 200, 'browser opens its SSE stream');
    assert.ok(response.body, 'SSE response has a readable stream');
    session.reader = response.body.getReader();
    await session.nextView();
    return session;
  }

  async post(path: string, payload?: object): Promise<void> {
    const response = await fetch(`${this.baseUrl}/api/rooms/${this.roomCode}${path.slice('/api'.length)}`, {
      method: 'POST',
      headers: {
        cookie: this.cookie,
        ...(payload === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    });
    assert.equal(response.status, 200, `${path} succeeds for a browser session`);
  }

  async waitFor(predicate: (view: ServerView) => boolean): Promise<ServerView> {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const view = await this.nextView();
      if (predicate(view)) return view;
    }
    throw new Error('SSE view did not reach the expected state.');
  }

  async close(): Promise<void> {
    this.controller.abort();
    await this.reader?.cancel().catch(() => undefined);
  }

  private async nextView(): Promise<ServerView> {
    while (true) {
      const boundary = this.buffer.indexOf('\n\n');
      if (boundary >= 0) {
        const message = this.buffer.slice(0, boundary);
        this.buffer = this.buffer.slice(boundary + 2);
        const line = message.split('\n').find((part) => part.startsWith('data: '));
        if (line !== undefined) {
          const value: unknown = JSON.parse(line.slice(6));
          assert.ok(typeof value === 'object' && value !== null && 'phase' in value);
          return value as ServerView;
        }
      }
      if (this.reader === null) throw new Error('SSE reader is not open.');
      const chunk = await this.reader.read();
      if (chunk.done) throw new Error('SSE connection closed before the next view.');
      this.buffer += this.decoder.decode(chunk.value, { stream: true });
    }
  }
}

// Creates a room the way a visitor does: the creator's own session is not used by the browsers below.
async function createRoom(baseUrl: string): Promise<string> {
  const response = await fetch(`${baseUrl}/api/rooms`, { method: 'POST' });
  assert.equal(response.status, 200, 'a visitor can create a room');
  const body = await response.json() as { roomCode?: unknown };
  assert.equal(typeof body.roomCode, 'string');
  return body.roomCode as string;
}

async function runLobbySmoke(): Promise<void> {
  const dataDir = await mkdtemp(join(tmpdir(), 'ceki-m4-smoke-'));
  const app = createApp({ dataDir, hostKey: HOST_KEY });
  try {
    const baseUrl = await app.listen({ host: '127.0.0.1', port: 0 });
    const roomCode = await createRoom(baseUrl);

    const host = await BrowserSession.open(baseUrl, roomCode, true);
    clients.push(host);

    const firstPlayer = await BrowserSession.open(baseUrl, roomCode);
    clients.push(firstPlayer);
    const secondPlayer = await BrowserSession.open(baseUrl, roomCode);
    clients.push(secondPlayer);
    const thirdPlayer = await BrowserSession.open(baseUrl, roomCode);
    clients.push(thirdPlayer);

    const players = [firstPlayer, secondPlayer, thirdPlayer];
    const browsers = [host, ...players];

    const names = ['<b>x</b>', 'Ayu', 'Budi'];
    for (const [index, session] of players.entries()) {
      await session.post('/api/lobby/join', { name: names[index] });
      const expectedCount = index + 1;
      for (const browser of browsers) {
        const view = await browser.waitFor((current) => current.phase === 'lobby' && current.players.length >= expectedCount);
        assert.equal(view.phase, 'lobby');
        assert.equal(view.players.length, expectedCount);
      }
    }

    for (const session of players) await session.post('/api/lobby/ready', { ready: true });
    for (const browser of browsers) {
      const view = await browser.waitFor((current) => current.phase === 'lobby' && current.players.every((player) => player.ready));
      assert.equal(view.phase, 'lobby');
      assert.equal(view.players.find((player) => player.name === '<b>x</b>')?.name, '<b>x</b>');
      if (browser === host) {
        assert.equal(view.viewer.isHost, true);
        assert.equal(view.viewer.playerId, null);
      }
    }

    await host.post('/api/game/start');
    for (const browser of browsers) {
      const view = await browser.waitFor((current) => current.phase === 'in_game');
      assert.equal(view.phase, 'in_game');
    }
    console.log('M4 lobby smoke passed: a host without a seat and three independent players joined, readied, and started a game.');
  } finally {
    await Promise.all(clients.splice(0).map((client) => client.close()));
    await app.close();
    await rm(dataDir, { recursive: true, force: true });
  }
}

async function runCompleteGameSmoke(): Promise<void> {
  const dataDir = await mkdtemp(join(tmpdir(), 'ceki-m7-smoke-'));
  const app = createApp({
    dataDir,
    hostKey: HOST_KEY,
    deckFactory: () => [...SMOKE_DECK],
  });
  try {
    const baseUrl = await app.listen({ host: '127.0.0.1', port: 0 });
    const roomCode = await createRoom(baseUrl);
    const host = await BrowserSession.open(baseUrl, roomCode, true);
    clients.push(host);
    const players = [host];
    for (let seat = 1; seat < MIN_PLAYERS; seat += 1) {
      const player = await BrowserSession.open(baseUrl, roomCode);
      players.push(player);
      clients.push(player);
    }

    const names = ['Ayu', 'Budi', 'Citra'] as const;
    for (const [seat, player] of players.entries()) {
      const name = names[seat];
      assert.ok(name);
      await player.post('/api/lobby/join', { name });
    }
    for (const player of players) await player.post('/api/lobby/ready', { ready: true });
    for (const [seat, player] of players.entries()) {
      const view = await player.waitFor((current) => current.phase === 'lobby' &&
        current.players.length === players.length && current.players.every((entry) => entry.ready));
      assert.equal(view.phase, 'lobby');
      assert.equal(view.viewer.isHost, seat === 0);
      assert.equal(view.players[seat]?.ready, true);
    }

    await host.post('/api/game/start');
    const handLimit = DEFAULT_RULES.handLimit[MIN_PLAYERS];
    const pointsPerMatch = handLimit * DEFAULT_RULES.comboPoints.number + DEFAULT_RULES.finisherPoints.number;
    const maxMatches = Math.ceil(DEFAULT_RULES.targetScore / pointsPerMatch);
    let finalViews: GameView[] = [];

    for (let matchIndex = 1; matchIndex <= maxMatches; matchIndex += 1) {
      const active = await players[0]!.waitFor((view) =>
        isGameView(view) && view.status === 'active' && view.match?.status === 'running' && view.match.matchIndex === matchIndex);
      assert.ok(isGameView(active));
      assert.ok(active.match?.status === 'running');
      const seat = active.match.turn.seat;
      const player = players[seat];
      assert.ok(player, `No browser session for seat ${seat}.`);
      const beforeDraw = active.viewer.seat === seat
        ? active
        : await player.waitFor((view) =>
          isGameView(view) && view.viewer.seat === seat && view.match?.status === 'running' &&
          view.match.matchIndex === matchIndex && view.match.turn.phase === 'draw');
      assert.ok(isGameView(beforeDraw));
      const initialHand = beforeDraw.players.find((entry) => entry.seat === seat)?.hand;
      assert.ok(initialHand);
      assert.equal(initialHand.length, handLimit);

      await player.post('/api/game/action', { type: 'draw_deck' });
      const afterDraw = await player.waitFor((view) =>
        isGameView(view) && view.viewer.seat === seat && view.match?.status === 'running' &&
        view.match.matchIndex === matchIndex && view.match.turn.phase === 'arrange');
      assert.ok(isGameView(afterDraw));
      const handAfterDraw = afterDraw.players.find((entry) => entry.seat === seat)?.hand;
      assert.ok(handAfterDraw);
      assert.equal(handAfterDraw.length, handLimit + 1);
      const initialCards = new Set(initialHand);
      assert.deepEqual(handAfterDraw.filter((card) => initialCards.has(card)), initialHand);
      const finisher = handAfterDraw.find((card) => !initialCards.has(card));
      assert.ok(finisher);

      const groups = [
        initialHand.slice(0, 3),
        initialHand.slice(3, 6),
        initialHand.slice(6, 9),
      ];
      await player.post('/api/game/action', { type: 'table_set', groups });
      await player.post('/api/game/action', { type: 'discard', card: finisher });

      finalViews = await Promise.all(players.map((session) => session.waitFor((view) =>
        isGameView(view) && view.match?.matchIndex === matchIndex && view.match.status === 'ended')));
      for (const view of finalViews) {
        assert.ok(isGameView(view) && view.match?.status === 'ended');
        assert.equal(view.match.endReason, 'ceki');
        assert.ok(view.match.scores?.some((score) => score.seat === seat && score.total > 0));
      }

      const firstResult = finalViews[0];
      assert.ok(firstResult && isGameView(firstResult));
      if (firstResult.status === 'finished') break;
      assert.ok(matchIndex < maxMatches, 'Game did not reach its winner within the deterministic match bound.');
      await host.post('/api/game/next-match');
    }

    assert.equal(finalViews.length, players.length);
    for (const view of finalViews) {
      assert.ok(isGameView(view));
      assert.equal(view.status, 'finished');
      assert.ok(view.winnerSeat !== null);
    }
    const finalView = finalViews[0];
    assert.ok(finalView && isGameView(finalView));
    console.log(`M7 end-to-end smoke passed: three browser sessions reached a winner in ${finalView.match?.matchIndex ?? 0} matches.`);
  } finally {
    await Promise.all(clients.splice(0).map((client) => client.close()));
    await app.close();
    await rm(dataDir, { recursive: true, force: true });
  }
}

await runLobbySmoke();
await runCompleteGameSmoke();
