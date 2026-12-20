// The host URL (with the key) is shown once to the creator, in this browser tab only.
function storageKey(roomCode: string): string {
  return `ceki:host-url:${roomCode}`;
}

export function saveHostUrl(roomCode: string, url: string): void {
  try {
    window.sessionStorage.setItem(storageKey(roomCode), url);
  } catch {
    // Storage may be unavailable in a restricted browser context.
  }
}

export function readHostUrl(roomCode: string): string | null {
  try {
    return window.sessionStorage.getItem(storageKey(roomCode));
  } catch {
    return null;
  }
}

export function clearHostUrl(roomCode: string): void {
  try {
    window.sessionStorage.removeItem(storageKey(roomCode));
  } catch {
    // Storage may be unavailable in a restricted browser context.
  }
}
