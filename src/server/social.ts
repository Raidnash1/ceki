import {
  CHAT_HISTORY_LIMIT,
  CHAT_MAX_LENGTH,
  EMOJI_REACTIONS,
  REACTION_HISTORY_LIMIT,
  REACTION_TTL_MS,
  SOCIAL_COOLDOWN_MS,
  SOUND_BOARD_CLIPS,
  SOUND_COOLDOWN_MS,
  SOUND_HISTORY_LIMIT,
  TAUNT_CLIP,
} from '../shared/constants.js';
import type { BoardSound, ChatMessage, EmojiReaction, RoomSocial } from '../shared/types.js';

const AUDIENCE_NAME = 'Penonton';

// Chat dan reaksi emoji untuk satu room (F18). Hanya di memori; tidak pernah ditulis ke file.
export class RoomChat {
  private chat: ChatMessage[] = [];
  private reactions: (EmojiReaction & { at: number })[] = [];
  private nextId = 1;
  private sounds: BoardSound[] = [];
  private lastSentAt = new Map<string, number>();
  private lastSoundAt = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  // Mengembalikan kode error, atau null jika pesan diterima.
  sendChat(sessionId: string, name: string | null, text: unknown): string | null {
    if (typeof text !== 'string') return 'bad_request';
    const trimmed = text.trim();
    if (trimmed.length === 0) return 'chat_empty';
    if ([...trimmed].length > CHAT_MAX_LENGTH) return 'chat_too_long';
    if (this.cooldownActive(sessionId)) return 'too_fast';

    this.chat.push({ id: this.nextId++, name: name ?? AUDIENCE_NAME, text: trimmed });
    if (this.chat.length > CHAT_HISTORY_LIMIT) this.chat.splice(0, this.chat.length - CHAT_HISTORY_LIMIT);
    this.lastSentAt.set(sessionId, this.now());
    return null;
  }

  sendReaction(sessionId: string, name: string | null, emoji: unknown): string | null {
    if (typeof emoji !== 'string' || !(EMOJI_REACTIONS as readonly string[]).includes(emoji)) return 'invalid_emoji';
    if (this.cooldownActive(sessionId)) return 'too_fast';

    this.reactions.push({ id: this.nextId++, emoji, name: name ?? AUDIENCE_NAME, at: this.now() });
    this.pruneReactions();
    this.lastSentAt.set(sessionId, this.now());
    return null;
  }

  // Papan suara: suara terdengar di semua pemain room. Hanya id berkas yang dikenal yang diterima.
  sendSound(sessionId: string, name: string | null, clip: unknown): string | null {
    if (typeof clip !== 'string' || !(SOUND_BOARD_CLIPS as readonly string[]).includes(clip)) return 'invalid_sound';
    return this.pushSound(sessionId, name, clip);
  }

  // Tombol Ceki. Server yang memastikan pengirim memang berstatus Ceki (lihat route).
  sendTaunt(sessionId: string, name: string | null): string | null {
    return this.pushSound(sessionId, name, TAUNT_CLIP);
  }

  private pushSound(sessionId: string, name: string | null, clip: string): string | null {
    const last = this.lastSoundAt.get(sessionId);
    if (last !== undefined && this.now() - last < SOUND_COOLDOWN_MS) return 'too_fast';

    this.sounds.push({ id: this.nextId++, clip, name: name ?? AUDIENCE_NAME });
    if (this.sounds.length > SOUND_HISTORY_LIMIT) this.sounds.splice(0, this.sounds.length - SOUND_HISTORY_LIMIT);
    this.lastSoundAt.set(sessionId, this.now());
    return null;
  }

  snapshot(): RoomSocial {
    this.pruneReactions();
    return {
      chat: this.chat.map((message) => ({ ...message })),
      reactions: this.reactions.map(({ id, emoji, name }) => ({ id, emoji, name })),
      sounds: this.sounds.map((sound) => ({ ...sound })),
    };
  }

  private cooldownActive(sessionId: string): boolean {
    const last = this.lastSentAt.get(sessionId);
    return last !== undefined && this.now() - last < SOCIAL_COOLDOWN_MS;
  }

  private pruneReactions(): void {
    const cutoff = this.now() - REACTION_TTL_MS;
    this.reactions = this.reactions.filter((reaction) => reaction.at >= cutoff).slice(-REACTION_HISTORY_LIMIT);
  }
}
