import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { GameView, MatchScore, PublicSeatView } from '../../shared/types.js';
import { id } from '../i18n/id.js';
import { GameResults } from './GameResults.js';

const players: PublicSeatView[] = [
  {
    seat: 0,
    playerId: 'player-0',
    name: 'Ayu',
    released: false,
    connected: true,
    handCount: 2,
    hand: ['2s', '10c'],
    table: [],
    pending: [],
    ceki: false,
  },
  {
    seat: 1,
    playerId: 'player-1',
    name: 'Budi',
    released: false,
    connected: true,
    handCount: 1,
    hand: ['7s'],
    table: [],
    pending: [],
    ceki: false,
  },
  {
    seat: 2,
    playerId: 'player-2',
    name: 'Citra',
    released: false,
    connected: false,
    handCount: 0,
    hand: [],
    table: [],
    pending: [],
    ceki: false,
  },
];

const scores: MatchScore[] = [
  {
    seat: 0,
    combo: 5,
    finisher: 5,
    unmatched: -1,
    joker: 0,
    trap: 0,
    explosion: 0,
    total: 9,
    groupedHand: [['2s', '3s', '4s']],
    unmatchedHand: ['10c'],
    trapCards: [],
  },
  {
    seat: 1,
    combo: 0,
    finisher: 0,
    unmatched: -1,
    joker: 0,
    trap: -5,
    explosion: 0,
    total: -6,
    groupedHand: [],
    unmatchedHand: ['7s'],
    trapCards: ['7s'],
  },
  {
    seat: 2,
    combo: 0,
    finisher: 0,
    unmatched: 0,
    joker: 0,
    trap: 0,
    explosion: 0,
    total: 0,
    groupedHand: [],
    unmatchedHand: [],
    trapCards: [],
  },
];

function makeView(status: 'active' | 'finished' = 'active', isHost = true): GameView {
  return {
    phase: 'in_game',
    viewer: { seat: 0, playerId: 'player-0', isHost },
    status,
    players,
    match: {
      matchIndex: 2,
      status: 'ended',
      endReason: 'ceki',
      endSeat: 0,
      finisher: '9c',
      deckCount: 0,
      discard: ['9c'],
      turn: { number: 10, seat: 0, phase: 'draw' },
      scores,
    },
    totals: { 0: 12, 1: 8, 2: -1 },
    reachedAt: { 0: 1, 1: 2, 2: 1 },
    totalsPrev: { 0: 4, 1: 4, 2: 0 },
    overtaken: [1],
    winnerSeat: status === 'finished' ? 0 : null,
  };
}

function renderResults(view: GameView): string {
  if (view.match === null) throw new TypeError('Test view requires a match.');
  return renderToStaticMarkup(createElement(GameResults, { view, match: view.match }));
}

describe('GameResults', () => {
  it('shows the reason, final Hands, score detail, ranks, and Overtaken status', () => {
    const markup = renderResults(makeView());
    expect(markup).toContain(id.game.matchResultsTitle);
    expect(markup).toContain(id.game.endReasonCeki('Ayu'));
    expect(markup).toContain(id.game.finisherCard);
    expect(markup).toContain(id.game.finalHand);
    expect(markup).toContain('Kartu 2 sekop');
    expect(markup).toContain(id.game.groupedHand);
    expect(markup).toContain(id.game.scoreCombo);
    expect(markup).toContain(id.game.scoreFinisher);
    expect(markup).toContain(id.game.scoreUnmatched);
    expect(markup).toContain(id.game.scoreTrap);
    expect(markup).toContain(id.game.scoreExplosion);
    expect(markup).toContain(id.game.scoreMatchTotal);
    expect(markup).toContain(id.game.scoreGameTotal);
    expect(markup).toContain(id.game.matchRankTitle);
    expect(markup).toContain(id.game.rankLabel(1));
    expect(markup).toContain(id.game.overtakenLabel);
    expect(markup).toContain(id.game.nextMatchButton);
    expect(markup.indexOf('Ayu')).toBeLessThan(markup.indexOf('Budi'));
    expect(markup.indexOf('Budi')).toBeLessThan(markup.indexOf('Citra'));
  });

  it('shows the winner and final rank, with return-to-lobby reserved for the host', () => {
    const hostMarkup = renderResults(makeView('finished'));
    expect(hostMarkup).toContain(id.game.finalGameTitle);
    expect(hostMarkup).toContain(id.game.winnerAnnouncement('Ayu'));
    expect(hostMarkup).toContain(id.game.finalRankTitle);
    expect(hostMarkup).toContain(id.game.backToLobbyButton);
    expect(hostMarkup).not.toContain(id.game.nextMatchButton);

    const guestMarkup = renderResults(makeView('finished', false));
    expect(guestMarkup).not.toContain(id.game.backToLobbyButton);
    expect(guestMarkup).toContain(id.game.waitingAfterGame);
  });

  it('names an Explosion and its affected player without hiding any final Hand', () => {
    const view = makeView();
    const match = view.match;
    if (match === null) throw new TypeError('Test view requires a match.');
    const explosionView: GameView = {
      ...view,
      match: { ...match, endReason: 'explosion', endSeat: 2, finisher: null },
    };
    const markup = renderResults(explosionView);
    expect(markup).toContain(id.game.endReasonExplosion('Citra'));
    expect(markup).toContain(id.game.playerHandLabel('Ayu'));
  });
});
