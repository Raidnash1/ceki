import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { GameEvent, GamePlayer, GameRecord } from '../shared/types.js';
import { buildDeck } from '../engine/cards.js';
import { RoomStore, type StoredRoom } from './store.js';

const TIME = '2026-11-30T00:00:00.000Z';
const GAME_ID = '123e4567-e89b-42d3-a456-426614174000';
const ROOM_CODE = 'ABCDEF';
const HASH = '0'.repeat(64);
const directories: string[] = [];

async function createTempDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'ceki-store-'));
  directories.push(directory);
  return directory;
}

function gameRecord(): GameRecord {
  const players: GamePlayer[] = Array.from({ length: 3 }, (_, seat) => ({
    seat,
    playerId: `0000000${seat}`,
    sessionId: `${seat}`.padStart(32, '0'),
    name: `Pemain ${seat}`,
  }));
  const event: GameEvent = { type: 'match_started', matchIndex: 1, starterSeat: 0, deck: buildDeck(), at: TIME };
  return { schemaVersion: 1, gameId: GAME_ID, createdAt: TIME, players, events: [event] };
}

function roomFile(game: GameRecord | null): StoredRoom {
  return { schemaVersion: 2, roomCode: ROOM_CODE, hostKeyHash: HASH, createdAt: TIME, mode: 'easy', game };
}

async function writeRoomText(directory: string, text: string): Promise<void> {
  await mkdir(join(directory, 'rooms'), { recursive: true });
  await writeFile(join(directory, 'rooms', `${ROOM_CODE}.json`), text, 'utf8');
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe('RoomStore', () => {
  it('loads a room that holds Fixture D with three matches and an unfinished pending table', async () => {
    const directory = await createTempDirectory();
    const fixture = JSON.parse(await readFile(new URL('../../fixtures/games/01-recovery-in-progress.json', import.meta.url), 'utf8')) as GameRecord;
    await new RoomStore(directory).writeRoom(roomFile(fixture));
    const [loaded] = await new RoomStore(directory).loadRooms();

    expect(loaded?.state?.matches).toHaveLength(2);
    expect(loaded?.state?.currentMatch?.matchIndex).toBe(3);
    expect(loaded?.state?.currentMatch?.pending?.groups).toEqual([['2s', '3s', '4s']]);
    expect(loaded?.state?.seats[3]?.sessionId).toBe('ffffffffffffffffffffffffffffffff');
    expect(loaded?.room.game?.events.some(({ type }) => type === 'turn_skipped')).toBe(true);
  });

  it('loads a finished game fixture', async () => {
    const directory = await createTempDirectory();
    const fixture = JSON.parse(await readFile(new URL('../../fixtures/games/02-game-finished.json', import.meta.url), 'utf8')) as GameRecord;
    await new RoomStore(directory).writeRoom(roomFile(fixture));
    const [loaded] = await new RoomStore(directory).loadRooms();

    expect(loaded?.state?.status).toBe('finished');
    expect(loaded?.state?.winnerSeat).not.toBeNull();
  });

  it('quarantines each malformed Fixture D file as a room file without deleting its contents', async () => {
    const names = [
      '03-corrupt-truncated.json',
      '04-corrupt-unknown-event.json',
      '05-corrupt-duplicate-cards.json',
      '06-corrupt-wrong-turn.json',
      '07-corrupt-schema-version.json',
    ];
    for (const name of names) {
      const directory = await createTempDirectory();
      const fixture = await readFile(new URL(`../../fixtures/games/${name}`, import.meta.url), 'utf8');
      await writeRoomText(directory, fixture);
      const store = new RoomStore(directory, { now: () => 1234, warn: () => undefined });

      expect(await store.loadRooms()).toEqual([]);
      const quarantined = (await readdir(join(directory, 'rooms'))).find((file) => file.includes('.corrupt-'));
      expect(quarantined).toBe(`${ROOM_CODE}.corrupt-1234.json`);
      expect(await readFile(join(directory, 'rooms', quarantined!), 'utf8')).toBe(fixture);
    }
  });

  it('replays 10,000 events in under one second', async () => {
    const directory = await createTempDirectory();
    const record = gameRecord();
    for (let index = 0; index < 10_000; index += 1) {
      record.events.push({ type: 'turn_skipped', seat: index % 3, at: TIME });
    }
    const store = new RoomStore(directory);
    await store.writeRoom(roomFile(record));
    const startedAt = performance.now();

    const [loaded] = await store.loadRooms();

    expect(loaded?.room.game?.events).toHaveLength(10_001);
    expect(performance.now() - startedAt).toBeLessThan(1_000);
  });

  it('atomically writes a room and replays the same game record', async () => {
    const directory = await createTempDirectory();
    const store = new RoomStore(directory);
    const record = gameRecord();

    await store.writeRoom(roomFile(record));
    const [loaded] = await store.loadRooms();

    expect(loaded?.room.game).toEqual(record);
    expect(loaded?.state?.currentMatch?.deck).toEqual(buildDeck().slice(27));
    expect(await readdir(join(directory, 'rooms'))).toEqual([`${ROOM_CODE}.json`]);
  });

  it('keeps a room without a game', async () => {
    const directory = await createTempDirectory();
    const store = new RoomStore(directory);
    await store.writeRoom(roomFile(null));
    const loaded = await store.loadRooms();

    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.room.game).toBeNull();
    expect(loaded[0]?.state).toBeNull();
  });

  it('quarantines a structurally valid log whose event fails replay validation', async () => {
    const directory = await createTempDirectory();
    const store = new RoomStore(directory, { now: () => 1234, warn: () => undefined });
    const invalid = gameRecord();
    const event = invalid.events[0];
    if (event?.type !== 'match_started') throw new Error('Expected a match start event.');
    invalid.events[0] = { ...event, deck: [...event.deck.slice(0, -1), event.deck[0]!] };
    await store.writeRoom(roomFile(invalid));

    expect(await store.loadRooms()).toEqual([]);
    expect(await readdir(join(directory, 'rooms'))).toEqual([`${ROOM_CODE}.corrupt-1234.json`]);
  });

  it('removes a room file on delete and ignores files that are not room files', async () => {
    const directory = await createTempDirectory();
    const store = new RoomStore(directory);
    await store.writeRoom(roomFile(null));
    await writeFile(join(directory, 'rooms', 'notes.txt'), 'bukan room', 'utf8');

    expect(await store.loadRooms()).toHaveLength(1);
    await store.removeRoom(ROOM_CODE);
    expect(await store.loadRooms()).toEqual([]);
    expect(await readdir(join(directory, 'rooms'))).toEqual(['notes.txt']);
  });

  it('archives a game by id and keeps the first copy', async () => {
    const directory = await createTempDirectory();
    const store = new RoomStore(directory);
    await store.archiveGame(gameRecord());
    await store.archiveGame(gameRecord());

    expect(await readFile(join(directory, 'archive', `${GAME_ID}.json`), 'utf8')).toContain(GAME_ID);
    expect(await readdir(join(directory, 'archive'))).toEqual([`${GAME_ID}.json`]);
  });

  it('reads the old single-game file and quarantines it when it is invalid', async () => {
    const directory = await createTempDirectory();
    const warning: string[] = [];
    const store = new RoomStore(directory, { now: () => 1_800_000_000_000, warn: (message) => warning.push(message) });
    await writeFile(join(directory, 'current.json'), '{"schemaVersion":', 'utf8');

    expect(await store.readLegacyGame()).toBeNull();
    expect(await readdir(directory)).toEqual(['current.corrupt-1800000000000.json']);
    expect(warning).toHaveLength(1);
  });

  it('reads a valid old single-game file and can retire it', async () => {
    const directory = await createTempDirectory();
    const store = new RoomStore(directory);
    await writeFile(join(directory, 'current.json'), JSON.stringify(gameRecord()), 'utf8');

    expect((await store.readLegacyGame())?.gameId).toBe(GAME_ID);
    await store.retireLegacyGame();
    expect(await readdir(directory)).toEqual(['current.migrated.json']);
  });
});
