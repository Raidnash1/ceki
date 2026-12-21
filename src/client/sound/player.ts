import type { SoundCue } from './cues.js';

// Browsers only allow audio after the user has interacted with the page.
// Until then, cues are skipped silently.
let context: AudioContext | null = null;
let output: AudioNode | null = null;
let unlocked = false;

interface Note {
  frequency: number;
  start: number;
  length: number;
}

// Giliran: dua nada naik yang cepat dan terang. Ceki: empat nada naik yang lebih panjang, supaya terdengar berbeda.
const NOTES: Readonly<Record<SoundCue, readonly Note[]>> = {
  your_turn: [
    { frequency: 784, start: 0, length: 0.18 },
    { frequency: 1047, start: 0.16, length: 0.32 },
  ],
  // Tiga ketukan pendek: "tempek tempek tempek".
  idle: [
    { frequency: 220, start: 0, length: 0.07 },
    { frequency: 220, start: 0.14, length: 0.07 },
    { frequency: 220, start: 0.28, length: 0.07 },
  ],
  ceki: [
    { frequency: 523, start: 0, length: 0.2 },
    { frequency: 659, start: 0.18, length: 0.2 },
    { frequency: 784, start: 0.36, length: 0.2 },
    { frequency: 1047, start: 0.54, length: 0.5 },
  ],
};

// Gelombang segitiga lebih terdengar di speaker HP dibanding sine. Puncak dibatasi kompresor agar tidak pecah.
const PEAK_GAIN = 0.6;
const FLOOR_GAIN = 0.0001;
const ATTACK_SECONDS = 0.01;

function ensureOutput(audio: AudioContext): AudioNode {
  if (output !== null) return output;
  const compressor = audio.createDynamicsCompressor();
  compressor.threshold.value = -12;
  compressor.knee.value = 6;
  compressor.ratio.value = 6;
  compressor.connect(audio.destination);
  output = compressor;
  return compressor;
}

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
  if (!unlocked || context === null || context.state !== 'running') return;
  try {
    const audio = context;
    const destination = ensureOutput(audio);
    const now = audio.currentTime;
    for (const note of NOTES[cue]) {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      const start = now + note.start;
      const end = start + note.length;
      oscillator.type = 'triangle';
      oscillator.frequency.value = note.frequency;
      gain.gain.setValueAtTime(FLOOR_GAIN, start);
      gain.gain.exponentialRampToValueAtTime(PEAK_GAIN, start + ATTACK_SECONDS);
      gain.gain.exponentialRampToValueAtTime(FLOOR_GAIN, end);
      oscillator.connect(gain).connect(destination);
      oscillator.start(start);
      oscillator.stop(end);
    }
  } catch {
    // Audio is optional; a failed cue must not break the table.
  }
}
