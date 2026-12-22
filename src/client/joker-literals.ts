import { createContext } from 'react';
import { DEFAULT_JOKER_LITERALS, type JokerLiterals } from '../engine/cards.js';

// Kartu yang diwakili tiap joker pada match yang sedang dimainkan. Dipasang oleh GameTable.
export const JokerLiteralsContext = createContext<JokerLiterals>(DEFAULT_JOKER_LITERALS);
