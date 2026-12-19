import { useEffect, useState } from 'react';
import type { ServerView } from '../../shared/types.js';

export type ServerConnection = 'connecting' | 'connected' | 'reconnecting';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function parseServerView(data: string): ServerView | null {
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    return null;
  }
  if (!isRecord(value) || !Array.isArray(value.players) || !isRecord(value.viewer)) return null;
  if (value.phase === 'lobby' && typeof value.viewer.isHost === 'boolean') return value as unknown as ServerView;
  if (value.phase === 'in_game' && typeof value.viewer.isHost === 'boolean') return value as unknown as ServerView;
  return null;
}

// The server sends { roomDeleted: true } as the last message when the host deletes the room.
export function isRoomDeletedMessage(data: string): boolean {
  try {
    const value: unknown = JSON.parse(data);
    return isRecord(value) && value.roomDeleted === true;
  } catch {
    return false;
  }
}

export function useServerView(roomCode: string): {
  view: ServerView | null;
  connection: ServerConnection;
  deleted: boolean;
} {
  const [view, setView] = useState<ServerView | null>(null);
  const [connection, setConnection] = useState<ServerConnection>('connecting');
  const [deleted, setDeleted] = useState(false);

  useEffect(() => {
    const events = new EventSource(`/api/rooms/${encodeURIComponent(roomCode)}/events`, { withCredentials: true });
    events.onopen = () => setConnection('connected');
    events.onmessage = (event) => {
      if (isRoomDeletedMessage(event.data)) {
        setDeleted(true);
        events.close();
        return;
      }
      const nextView = parseServerView(event.data);
      if (nextView !== null) setView(nextView);
    };
    events.onerror = () => setConnection('reconnecting');
    return () => events.close();
  }, [roomCode]);

  return { view, connection, deleted };
}
