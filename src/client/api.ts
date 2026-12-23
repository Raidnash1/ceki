import type { GameKind } from '../shared/types.js';
import type { GameMode } from '../shared/constants.js';
export class ApiError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = 'ApiError';
    this.code = code;
  }
}

// The room this page is showing. Game and lobby paths are sent to /api/rooms/<code>/...
let activeRoom: string | null = null;

export function setActiveRoom(code: string | null): void {
  activeRoom = code;
}

export function roomApiPath(path: string): string {
  if (!path.startsWith('/api/') || path.startsWith('/api/rooms')) return path;
  if (activeRoom === null) throw new ApiError('room_not_found');
  return `/api/rooms/${activeRoom}${path.slice('/api'.length)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function responseErrorCode(value: unknown): string | null {
  if (!isRecord(value) || !isRecord(value.error) || typeof value.error.code !== 'string') return null;
  return value.error.code;
}

async function errorFrom(response: Response): Promise<ApiError> {
  let code: string | null = null;
  try {
    const body: unknown = await response.json();
    code = responseErrorCode(body);
  } catch {
    code = null;
  }
  return new ApiError(code ?? 'unknown');
}

export async function post(path: string, payload?: object): Promise<void> {
  const response = await fetch(roomApiPath(path), {
    method: 'POST',
    credentials: 'same-origin',
    ...(payload === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  });
  if (!response.ok) throw await errorFrom(response);
}

export interface CreatedRoom {
  roomCode: string;
  hostKey: string;
}

export async function createRoom(mode: GameMode, game: GameKind = 'ceki'): Promise<CreatedRoom> {
  const response = await fetch('/api/rooms', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mode, game }),
  });
  if (!response.ok) throw await errorFrom(response);
  const body: unknown = await response.json();
  if (!isRecord(body) || typeof body.roomCode !== 'string' || typeof body.hostKey !== 'string') {
    throw new ApiError('unknown');
  }
  return { roomCode: body.roomCode, hostKey: body.hostKey };
}

export async function roomExists(code: string): Promise<boolean> {
  const response = await fetch(`/api/rooms/${encodeURIComponent(code)}`, { credentials: 'same-origin' });
  if (response.status === 404) return false;
  if (!response.ok) throw await errorFrom(response);
  return true;
}

export async function deleteActiveRoom(): Promise<void> {
  if (activeRoom === null) throw new ApiError('room_not_found');
  const response = await fetch(`/api/rooms/${activeRoom}`, { method: 'DELETE', credentials: 'same-origin' });
  if (!response.ok) throw await errorFrom(response);
}
