import {
  CHAT_HISTORY_LIMIT,
  CHAT_MAX_LENGTH,
  EMOJI_REACTIONS,
  REACTION_HISTORY_LIMIT,
  REACTION_TTL_MS,
  SOCIAL_COOLDOWN_MS,
} from '../shared/constants.js';
import type { ChatMessage, EmojiReaction, RoomSocial } from '../shared/types.js';

const AUDIENCE_NAME = 'Penonton';

// Chat dan reaksi emoji untuk satu room (F18). Hanya di memori; tidak pernah ditulis ke file.
export class RoomChat {
  private chat: ChatMessage[] = [];
  private reactions: (EmojiReaction & { at: number })[] = [];
  private nextId = 1;
  private lastSentAt = new Map<string, number>();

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

  snapshot(): RoomSocial {
    this.pruneReactions();
    return {
      chat: this.chat.map((message) => ({ ...message })),
      reactions: this.reactions.map(({ id, emoji, name }) => ({ id, emoji, name })),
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
