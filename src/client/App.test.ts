import { describe, expect, it } from 'vitest';
import { roomCodeFromPath } from './App.js';
import { roomApiPath, setActiveRoom } from './api.js';
import { isRoomDeletedMessage } from './hooks/useServerView.js';

describe('roomCodeFromPath', () => {
  it('reads the room code from /r/<code> and normalizes it', () => {
    expect(roomCodeFromPath('/r/abc234')).toBe('ABC234');
    expect(roomCodeFromPath('/r/ABC234/')).toBe('ABC234');
  });

  it('returns null for the home page and unrelated paths', () => {
    expect(roomCodeFromPath('/')).toBeNull();
    expect(roomCodeFromPath('/r/')).toBeNull();
    expect(roomCodeFromPath('/r/ABC/extra')).toBeNull();
    expect(roomCodeFromPath('/api/rooms/ABC234')).toBeNull();
  });
});

describe('roomApiPath', () => {
  it('sends game and lobby calls to the active room and leaves room calls alone', () => {
    setActiveRoom('ABC234');
    expect(roomApiPath('/api/lobby/join')).toBe('/api/rooms/ABC234/lobby/join');
    expect(roomApiPath('/api/game/action')).toBe('/api/rooms/ABC234/game/action');
    expect(roomApiPath('/api/rooms')).toBe('/api/rooms');
    setActiveRoom(null);
  });

  it('refuses to guess a room when none is active', () => {
    setActiveRoom(null);
    expect(() => roomApiPath('/api/lobby/join')).toThrow();
  });
});

describe('isRoomDeletedMessage', () => {
  it('recognizes the deletion message and ignores views', () => {
    expect(isRoomDeletedMessage('{"roomDeleted":true}')).toBe(true);
    expect(isRoomDeletedMessage('{"phase":"lobby","viewer":{"isHost":false},"players":[]}')).toBe(false);
    expect(isRoomDeletedMessage('{broken')).toBe(false);
  });
});
