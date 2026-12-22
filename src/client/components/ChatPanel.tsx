import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CHAT_MAX_LENGTH, EMOJI_REACTIONS, REACTION_TTL_MS } from '../../shared/constants.js';
import type { RoomSocial } from '../../shared/types.js';
import { ApiError, post } from '../api.js';
import { id, messageForErrorCode } from '../i18n/id.js';
import { SoundBoard } from './SoundBoard.js';

interface ChatPanelProps {
  social: RoomSocial;
}

function errorText(error: unknown): string {
  return error instanceof ApiError ? messageForErrorCode(error.code) : id.errors.unknown;
}

// Reaksi tampil selama REACTION_TTL_MS sejak diterima di browser ini (tidak bergantung pada jam server).
export function ChatPanel({ social, onClose }: ChatPanelProps & { onClose?: () => void }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const receivedAt = useRef(new Map<number, number>());
  const logRef = useRef<HTMLOListElement | null>(null);

  const now = Date.now();
  for (const reaction of social.reactions) {
    if (!receivedAt.current.has(reaction.id)) receivedAt.current.set(reaction.id, now);
  }
  const visibleReactions = social.reactions.filter(
    (reaction) => (receivedAt.current.get(reaction.id) ?? now) > now - REACTION_TTL_MS,
  );

  useEffect(() => {
    const timer = window.setTimeout(() => setTick((tick) => tick + 1), REACTION_TTL_MS + 50);
    return () => window.clearTimeout(timer);
  }, [social.reactions]);

  useEffect(() => {
    const log = logRef.current;
    if (log !== null) log.scrollTop = log.scrollHeight;
  }, [social.chat.length]);

  async function sendMessage(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmed = text.trim();
    if (trimmed.length === 0 || sending) return;
    setSending(true);
    setError(null);
    try {
      await post('/api/chat', { text: trimmed });
      setText('');
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setSending(false);
    }
  }

  async function sendReaction(emoji: string): Promise<void> {
    setError(null);
    try {
      await post('/api/reaction', { emoji });
    } catch (failure) {
      setError(errorText(failure));
    }
  }

  return (
    <>
      <section className="panel chat-panel" aria-labelledby="chat-title">
        <header className="game-panel-heading">
          <div>
            <p className="section-kicker">{id.chat.eyebrow}</p>
            <h2 id="chat-title">{id.chat.title}</h2>
          </div>
          {onClose !== undefined && (
            <button className="chat-close" type="button" aria-label={id.chat.closeLabel} onClick={onClose}>✕</button>
          )}
        </header>
        <ol className="chat-log" ref={logRef} aria-live="polite" aria-label={id.chat.title}>
          {social.chat.length === 0 && <li className="chat-empty">{id.chat.empty}</li>}
          {social.chat.map((message) => (
            <li key={message.id} className="chat-message">
              <strong>{message.name}</strong>
              <span>{message.text}</span>
            </li>
          ))}
        </ol>
        <form className="chat-form" onSubmit={sendMessage}>
          <label className="visually-hidden" htmlFor="chat-input">{id.chat.inputLabel}</label>
          <input
            id="chat-input"
            type="text"
            value={text}
            maxLength={CHAT_MAX_LENGTH}
            placeholder={id.chat.placeholder}
            onChange={(event) => setText(event.target.value)}
          />
          <button className="button button-primary" type="submit" disabled={sending || text.trim().length === 0}>
            {id.chat.send}
          </button>
        </form>
        <div className="reaction-row" role="group" aria-label={id.chat.reactionsLabel}>
          {EMOJI_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              className="reaction-button"
              type="button"
              aria-label={`${id.chat.reactionsLabel} ${emoji}`}
              onClick={() => void sendReaction(emoji)}
            >
              {emoji}
            </button>
          ))}
        </div>
        <SoundBoard sounds={social.sounds} />
        <p className="field-help" role="status">{error ?? id.chat.help}</p>
      </section>
      <div className="reaction-layer" aria-hidden="true">
        {visibleReactions.map((reaction) => (
          <span
            key={reaction.id}
            className="reaction-bubble"
            style={{ left: `${10 + ((reaction.id * 17) % 80)}%` }}
          >
            <span className="reaction-emoji">{reaction.emoji}</span>
            <span className="reaction-name">{reaction.name}</span>
          </span>
        ))}
      </div>
    </>
  );
}
