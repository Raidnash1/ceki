// Daftar room yang pernah dibuat atau dimasuki di browser ini. Disimpan di localStorage.
export type RecentRoomRole = 'host' | 'player';

export interface RecentRoom {
  code: string;
  role: RecentRoomRole;
  openedAt: number;
}

type RecentRoomStorage = Pick<Storage, 'getItem' | 'setItem'>;

const RECENT_ROOMS_KEY = 'ceki:recent-rooms';
const MAX_RECENT_ROOMS = 20;

function isRecentRoom(value: unknown): value is RecentRoom {
  if (typeof value !== 'object' || value === null) return false;
  const room = value as Record<string, unknown>;
  return typeof room.code === 'string' && /^[A-Z0-9]{1,12}$/.test(room.code) &&
    (room.role === 'host' || room.role === 'player') &&
    typeof room.openedAt === 'number' && Number.isFinite(room.openedAt);
}

// Urutan: room yang paling baru dibuka di atas.
export function loadRecentRooms(storage: Pick<Storage, 'getItem'>): RecentRoom[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(storage.getItem(RECENT_ROOMS_KEY) ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isRecentRoom).sort((left, right) => right.openedAt - left.openedAt);
}

function saveRecentRooms(storage: Pick<Storage, 'setItem'>, rooms: readonly RecentRoom[]): void {
  storage.setItem(RECENT_ROOMS_KEY, JSON.stringify(rooms.slice(0, MAX_RECENT_ROOMS)));
}

// Mencatat room dibuka. Peran memakai yang terakhir diketahui (host atau pemain).
export function rememberRoom(
  storage: RecentRoomStorage,
  code: string,
  role: RecentRoomRole,
  now: number = Date.now(),
): void {
  const others = loadRecentRooms(storage).filter((room) => room.code !== code);
  saveRecentRooms(storage, [{ code, role, openedAt: now }, ...others]);
}

export function forgetRoom(storage: RecentRoomStorage & Pick<Storage, 'getItem'>, code: string): void {
  saveRecentRooms(storage, loadRecentRooms(storage).filter((room) => room.code !== code));
}
