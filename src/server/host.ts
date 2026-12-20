import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export function createHostKey(): string {
  return randomBytes(16).toString('hex');
}

// The room file stores only this hash, never the key itself.
export function hashHostKey(key: string): string {
  return createHash('sha256').update(Buffer.from(key, 'hex')).digest('hex');
}

export class HostAuthority {
  private hostSessionId: string | null = null;

  constructor(private readonly keyHash: string) {
    if (!/^[0-9a-f]{64}$/i.test(keyHash)) throw new RangeError('Host key hash must be a SHA-256 hex digest.');
  }

  claim(sessionId: string, candidate: unknown): boolean {
    if (typeof candidate !== 'string' || !/^[0-9a-f]{32}$/i.test(candidate)) return false;
    const supplied = Buffer.from(hashHostKey(candidate), 'hex');
    const expected = Buffer.from(this.keyHash, 'hex');
    if (!timingSafeEqual(supplied, expected)) return false;
    this.hostSessionId = sessionId;
    return true;
  }

  // The session that creates a room becomes its host without presenting the key.
  assign(sessionId: string): void {
    this.hostSessionId = sessionId;
  }

  isHost(sessionId: string): boolean {
    return this.hostSessionId === sessionId;
  }

  get sessionId(): string | null {
    return this.hostSessionId;
  }
}
