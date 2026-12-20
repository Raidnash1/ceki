import { describe, expect, it } from 'vitest';
import { createHostKey, HostAuthority, hashHostKey } from './host.js';

describe('HostAuthority', () => {
  it('uses a 128-bit key and lets the latest valid claimant replace the host', () => {
    const key = createHostKey();
    const host = new HostAuthority(hashHostKey(key));

    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(host.claim('session-a', 'wrong-key')).toBe(false);
    expect(host.isHost('session-a')).toBe(false);
    expect(host.claim('session-a', key)).toBe(true);
    expect(host.isHost('session-a')).toBe(true);
    expect(host.claim('session-b', key)).toBe(true);
    expect(host.isHost('session-a')).toBe(false);
    expect(host.isHost('session-b')).toBe(true);
  });

  it('rejects the key of another room', () => {
    const keyA = createHostKey();
    const keyB = createHostKey();
    const host = new HostAuthority(hashHostKey(keyA));

    expect(host.claim('session-a', keyB)).toBe(false);
    expect(host.claim('session-a', keyA)).toBe(true);
  });

  it('assigns the creating session without a key', () => {
    const host = new HostAuthority(hashHostKey(createHostKey()));
    host.assign('creator');
    expect(host.isHost('creator')).toBe(true);
  });
});
