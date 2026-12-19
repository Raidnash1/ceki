import type { SoundCue } from './cues.js';

// Browsers only allow audio after the user has interacted with the page.
// Until then, cues are skipped silently.
let context: AudioContext | null = null;
let unlocked = false;

const NOTES: Readonly<Record<SoundCue, readonly { frequency: number; start: number }[]>> = {
  your_turn: [
    { frequency: 660, start: 0 },
    { frequency: 880, start: 0.12 },
  ],
  ceki: [
    { frequency: 523, start: 0 },
    { frequency: 659, start: 0.12 },
    { frequency: 784, start: 0.24 },
  ],
};

const NOTE_LENGTH = 0.12;
const GAIN = 0.12;

export function installAudioUnlock(target: Document = document): () => void {
  const unlock = (): void => {
    try {
      const AudioContextClass = window.AudioContext
        ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioContextClass === undefined) return;
      context ??= new AudioContextClass();
      void context.resume();
      unlocked = true;
    } catch {
      unlocked = false;
    }
    remove();
  };
  const events = ['pointerdown', 'keydown', 'touchstart'] as const;
  const remove = (): void => {
    for (const event of events) target.removeEventListener(event, unlock);
  };
  for (const event of events) target.addEventListener(event, unlock, { passive: true });
  return remove;
}

export function playCue(cue: SoundCue): void {
  if (!unlocked || context === null) return;
  try {
    const now = context.currentTime;
    for (const note of NOTES[cue]) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = note.frequency;
      gain.gain.setValueAtTime(0, now + note.start);
      gain.gain.linearRampToValueAtTime(GAIN, now + note.start + 0.01);
      gain.gain.linearRampToValueAtTime(0, now + note.start + NOTE_LENGTH);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(now + note.start);
      oscillator.stop(now + note.start + NOTE_LENGTH);
    }
  } catch {
    // Audio is optional; a failed cue must not break the table.
  }
}
