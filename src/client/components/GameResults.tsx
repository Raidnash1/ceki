import type { CardId } from '../../engine/cards.js';
import { rankedSeats } from '../../engine/game.js';
import type { GameView, MatchScore } from '../../shared/types.js';
import { id } from '../i18n/id.js';
import { GameControls } from './GameControls.js';
import { cardLabel, PlayingCard } from './PlayingCard.js';

type MatchView = NonNullable<GameView['match']>;

interface GameResultsProps {
  view: GameView;
  match: MatchView;
}

function formatPoints(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function endReasonText(match: MatchView, playerName: string): string {
  switch (match.endReason) {
    case 'ceki':
      return id.game.endReasonCeki(playerName);
    case 'explosion':
      return id.game.endReasonExplosion(playerName);
    case 'deck_empty':
      return id.game.endReasonDeckEmpty;
    default:
      return id.game.endReasonUnavailable;
  }
}

function CardList({ cards, label }: { cards: readonly CardId[]; label: string }) {
  if (cards.length === 0) return <p className="result-no-cards">{id.game.noRemainingCards}</p>;
  return (
    <ul className="result-cards" aria-label={label}>
      {cards.map((card, index) => (
        <li key={`${card}-${index}`}>
          <span className="result-card" role="img" aria-label={cardLabel(card)}>
            <PlayingCard card={card} size="table" />
          </span>
        </li>
      ))}
    </ul>
  );
}

function ScoreCell({ label, value, total = false }: { label: string; value: number | null; total?: boolean }) {
  return (
    <div className={`result-score${total ? ' result-score--total' : ''}`}>
      <dt>{label}</dt>
      <dd>{value === null ? id.game.scoreUnavailable : formatPoints(value)}</dd>
    </div>
  );
}

function ScoreDetails({ score, gameTotal }: { score: MatchScore | undefined; gameTotal: number }) {
  return (
    <>
      <dl className="result-score-grid" aria-label={id.game.scoreBreakdown}>
        <ScoreCell label={id.game.scoreCombo} value={score?.combo ?? null} />
        <ScoreCell label={id.game.scoreFinisher} value={score?.finisher ?? null} />
        <ScoreCell label={id.game.scoreUnmatched} value={score?.unmatched ?? null} />
        {score?.joker ? <ScoreCell label={id.game.scoreJoker} value={score.joker} /> : null}
        <ScoreCell label={id.game.scoreTrap} value={score?.trap ?? null} />
        <ScoreCell label={id.game.scoreExplosion} value={score?.explosion ?? null} />
        <ScoreCell label={id.game.scoreMatchTotal} value={score?.total ?? null} total />
        <ScoreCell label={id.game.scoreGameTotal} value={gameTotal} total />
      </dl>
      {score?.groupedHand.length ? (
        <section className="result-hand-breakdown" aria-label={id.game.groupedHand}>
          <h3>{id.game.groupedHand}</h3>
          <ul className="result-combo-groups">
            {score.groupedHand.map((group, index) => (
              <li key={`${group.join('-')}-${index}`}>
                <span className="result-combo-label">{id.game.groupNumber(index + 1)}</span>
                <CardList cards={group} label={id.game.groupNumber(index + 1)} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {score?.unmatchedHand.length ? (
        <section className="result-hand-breakdown" aria-label={id.game.unmatchedHand}>
          <h3>{id.game.unmatchedHand}</h3>
          <CardList cards={score.unmatchedHand} label={id.game.unmatchedHand} />
        </section>
      ) : null}
      {score?.trapCards.length ? (
        <section className="result-hand-breakdown" aria-label={id.game.trapCards}>
          <h3>{id.game.trapCards}</h3>
          <CardList cards={score.trapCards} label={id.game.trapCards} />
        </section>
      ) : null}
    </>
  );
}

export function GameResults({ view, match }: GameResultsProps) {
  const ranking = rankedSeats({
    seats: view.players.map(({ seat }) => ({ seat })),
    totals: view.totals,
    reachedAt: view.reachedAt,
    totalsPrev: view.totalsPrev,
  });
  const playersBySeat = new Map(view.players.map((player) => [player.seat, player]));
  const endPlayer = match.endSeat === null ? undefined : playersBySeat.get(match.endSeat);
  const winner = view.winnerSeat === null ? undefined : playersBySeat.get(view.winnerSeat);
  const isFinalGame = view.status === 'finished';

  return (
    <div className="game-results">
      <header className="game-heading">
        <div>
          <p className="game-heading-kicker">{id.game.matchNumber(match.matchIndex)}</p>
          <h1>{isFinalGame ? id.game.finalGameTitle : id.game.matchResultsTitle}</h1>
          <p className="result-end-reason" role="status">{endReasonText(match, endPlayer?.name ?? id.game.unknownPlayer)}</p>
          {match.endReason === 'ceki' && match.finisher !== null && (
            <p className="result-finisher">
              <span>{id.game.finisherCard}</span>
              <span role="img" aria-label={cardLabel(match.finisher)}>
                <PlayingCard card={match.finisher} size="table" />
              </span>
            </p>
          )}
        </div>
        {isFinalGame && (
          <div className="game-turn-summary" role="status">
            <span className="game-turn-label">{id.game.gameWinnerLabel}</span>
            <strong>{winner?.name ?? id.game.winnerUnavailable}</strong>
          </div>
        )}
      </header>

      {isFinalGame && (
        <section className="result-winner" aria-labelledby="result-winner-title">
          <p className="section-kicker">{id.game.finalGameTitle}</p>
          <h2 id="result-winner-title">{winner ? id.game.winnerAnnouncement(winner.name) : id.game.winnerUnavailable}</h2>
          <p>{id.game.finalStandingsDescription}</p>
        </section>
      )}

      <section className="result-ranking" aria-labelledby="result-ranking-title">
        <header className="game-panel-heading">
          <div>
            <p className="section-kicker">{id.game.scoreBreakdown}</p>
            <h2 id="result-ranking-title">{isFinalGame ? id.game.finalRankTitle : id.game.matchRankTitle}</h2>
          </div>
        </header>
        <ol className="result-player-grid">
          {ranking.map((seat, index) => {
            const player = playersBySeat.get(seat);
            if (player === undefined) return null;
            const score = match.scores?.find((entry) => entry.seat === seat);
            const hand = player.hand;
            const isWinner = view.winnerSeat === seat;

            return (
              <li className={`result-player${isWinner ? ' result-player--winner' : ''}`} key={seat}>
                <article>
                  <header className="result-player-heading">
                    <span className="result-rank">{id.game.rankLabel(index + 1)}</span>
                    <h3>{player.name}</h3>
                    {view.overtaken.includes(seat) && (
                      <span className="result-overtaken">{id.game.overtakenLabel}</span>
                    )}
                  </header>

                  <section className="result-hand" aria-label={id.game.playerHandLabel(player.name)}>
                    <h4>{id.game.finalHand}</h4>
                    {hand === undefined
                      ? <p className="result-no-cards">{id.game.handUnavailable}</p>
                      : <CardList cards={hand} label={id.game.playerHandLabel(player.name)} />}
                  </section>

                  <ScoreDetails score={score} gameTotal={view.totals[seat] ?? 0} />
                </article>
              </li>
            );
          })}
        </ol>
      </section>

      <GameControls view={view} />
    </div>
  );
}
