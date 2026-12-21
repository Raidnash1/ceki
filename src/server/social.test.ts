import { describe, expect, it } from 'vitest';
import {
  CHAT_HISTORY_LIMIT,
  CHAT_MAX_LENGTH,
  REACTION_TTL_MS,
  SOCIAL_COOLDOWN_MS,
  SOUND_COOLDOWN_MS,
  SOUND_HISTORY_LIMIT,
} from '../shared/constants.js';
import { RoomChat } from './social.js';

function clock(start = 1_000) {
  let now = start;
  return {
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe('RoomChat', () => {
  it('stores trimmed chat text with the sender name', () => {
    const time = clock();
    const chat = new RoomChat(time.now);
    expect(chat.sendChat('s1', 'Ayu', '  halo semua  ')).toBeNull();
    expect(chat.snapshot().chat).toEqual([{ id: 1, name: 'Ayu', text: 'halo semua' }]);
  });

  it('labels spectators as Penonton', () => {
    const chat = new RoomChat(clock().now);
    chat.sendChat('s1', null, 'hai');
    expect(chat.snapshot().chat[0]?.name).toBe('Penonton');
  });

  it('rejects empty, too long, and non-text chat', () => {
    const time = clock();
    const chat = new RoomChat(time.now);
    expect(chat.sendChat('s1', 'Ayu', '   ')).toBe('chat_empty');
    expect(chat.sendChat('s1', 'Ayu', 'x'.repeat(CHAT_MAX_LENGTH + 1))).toBe('chat_too_long');
    expect(chat.sendChat('s1', 'Ayu', 42)).toBe('bad_request');
    expect(chat.snapshot().chat).toEqual([]);
  });

  it('accepts exactly the maximum length', () => {
    const chat = new RoomChat(clock().now);
    expect(chat.sendChat('s1', 'Ayu', 'x'.repeat(CHAT_MAX_LENGTH))).toBeNull();
  });

  it('limits each session to one message or reaction per cooldown', () => {
    const time = clock();
    const chat = new RoomChat(time.now);
    expect(chat.sendChat('s1', 'Ayu', 'satu')).toBeNull();
    expect(chat.sendChat('s1', 'Ayu', 'dua')).toBe('too_fast');
    expect(chat.sendReaction('s1', 'Ayu', '👍')).toBe('too_fast');
    expect(chat.sendChat('s2', 'Budi', 'lain sesi')).toBeNull();
    time.advance(SOCIAL_COOLDOWN_MS);
    expect(chat.sendChat('s1', 'Ayu', 'tiga')).toBeNull();
  });

  it('keeps only the latest chat messages', () => {
    const time = clock();
    const chat = new RoomChat(time.now);
    for (let index = 0; index < CHAT_HISTORY_LIMIT + 5; index += 1) {
      chat.sendChat(`s${index}`, 'Ayu', `pesan ${index}`);
    }
    const messages = chat.snapshot().chat;
    expect(messages).toHaveLength(CHAT_HISTORY_LIMIT);
    expect(messages[0]?.text).toBe('pesan 5');
  });

  it('accepts only the fixed emoji set', () => {
    const chat = new RoomChat(clock().now);
    expect(chat.sendReaction('s1', 'Ayu', '👍')).toBeNull();
    expect(chat.sendReaction('s2', 'Budi', '🤖')).toBe('invalid_emoji');
    expect(chat.sendReaction('s3', 'Citra', 42)).toBe('invalid_emoji');
  });

  it('drops reactions after their time to live', () => {
    const time = clock();
    const chat = new RoomChat(time.now);
    chat.sendReaction('s1', 'Ayu', '🔥');
    expect(chat.snapshot().reactions).toHaveLength(1);
    time.advance(REACTION_TTL_MS + 1);
    expect(chat.snapshot().reactions).toEqual([]);
  });
});

describe('RoomChat sound board', () => {
  it('menerima hanya klip yang dikenal dan membatasi kirim per pengirim', () => {
    const time = clock();
    const chat = new RoomChat(time.now);

    expect(chat.sendSound('s1', 'Ayu', '99')).toBe('invalid_sound');
    expect(chat.sendSound('s1', 'Ayu', 1)).toBe('invalid_sound');
    expect(chat.sendSound('s1', 'Ayu', '2')).toBeNull();
    expect(chat.sendSound('s1', 'Ayu', '3')).toBe('too_fast');
    time.advance(SOUND_COOLDOWN_MS);
    expect(chat.sendSound('s1', 'Ayu', '3')).toBeNull();

    expect(chat.snapshot().sounds.map(({ clip, name }) => ({ clip, name }))).toEqual([
      { clip: '2', name: 'Ayu' },
      { clip: '3', name: 'Ayu' },
    ]);
  });

  it('menyimpan hanya beberapa suara terakhir', () => {
    const time = clock();
    const chat = new RoomChat(time.now);
    for (let index = 0; index < SOUND_HISTORY_LIMIT + 3; index += 1) {
      expect(chat.sendSound(`s${index}`, 'Budi', '1')).toBeNull();
    }
    expect(chat.snapshot().sounds).toHaveLength(SOUND_HISTORY_LIMIT);
  });
});

describe('RoomChat taunt', () => {
  it('menyiarkan suara Ceki dan berbagi cooldown dengan papan suara', () => {
    const time = clock();
    const chat = new RoomChat(time.now);
    expect(chat.sendTaunt('s1', 'Ayu')).toBeNull();
    expect(chat.sendSound('s1', 'Ayu', '1')).toBe('too_fast');
    expect(chat.snapshot().sounds).toEqual([{ id: expect.any(Number), clip: 'ceki', name: 'Ayu' }]);
  });
});
