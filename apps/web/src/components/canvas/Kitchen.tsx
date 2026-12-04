'use client';

import { useEffect, useRef, useState } from 'react';
import {
  computerMove,
  emptyBoard,
  flipCard,
  isDraw,
  memoryWon,
  newMemory,
  seededRng,
  settleMemory,
  winnerOf,
  type Board,
  type MemoryState,
} from '@/lib/games';
import { NOTE_BG, noteColor } from './Frame';

/**
 * The games in the canvas "Kitchen" frame. The rules live in `lib/games.ts`; this file is only the
 * look and the clicking. Everything here is a plain <button>, so the games work with a keyboard
 * and a screen reader too. Each game sits inside a `nodrag nopan nowheel` wrapper (with
 * `data-no-zoom`), so playing never drags the frame, pans the board or flies the camera.
 */

const PAIRS = ['API', 'SQL', 'Git', 'Cache', 'Queue', 'Test'];
/** How long a wrong pair stays visible before it turns back over. */
const PEEK_MS = 900;
/** Pause before the computer answers, so its move is noticed. */
const THINK_MS = 450;

const buttonClass =
  'rounded-md border border-cv-line px-4 py-1.5 text-sm font-bold hover:bg-cv-bg focus-visible:outline-2 focus-visible:outline-offset-2';

/** The deal when the page loads is fixed, so the server and the browser agree; "New game" is random. */
const firstDeal = () => newMemory(PAIRS.length, seededRng(2026));

function GamePanel({
  title,
  status,
  onRestart,
  children,
}: {
  title: string;
  status: string;
  onRestart: () => void;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      data-no-zoom
      className="nodrag nopan nowheel flex flex-col gap-3 rounded-xl border border-cv-line bg-cv-bg p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-2xl font-extrabold">{title}</h3>
        <button type="button" onClick={onRestart} className={buttonClass}>
          New game
        </button>
      </div>
      <p role="status" className="min-h-6 text-cv-muted">
        {status}
      </p>
      {children}
    </section>
  );
}

// ---------- memory match ----------

export function MemoryGame() {
  const [state, setState] = useState<MemoryState>(firstDeal);
  const won = memoryWon(state);

  // A wrong pair is shown for a moment, then turned back over.
  const showing = state.open.length === 2;
  useEffect(() => {
    if (!showing) return;
    const timer = setTimeout(() => setState(settleMemory), PEEK_MS);
    return () => clearTimeout(timer);
  }, [showing]);

  const status = won
    ? `All matched in ${state.moves} moves.`
    : state.moves === 0
      ? 'Find the six pairs.'
      : `${state.moves} ${state.moves === 1 ? 'move' : 'moves'} so far.`;

  return (
    <GamePanel
      title="Memory match"
      status={status}
      onRestart={() => setState(newMemory(PAIRS.length, Math.random))}
    >
      <ul className="grid grid-cols-4 gap-2">
        {state.cards.map((card) => {
          const faceUp = card.matched || state.open.includes(card.id);
          const label = PAIRS[card.pair]!;
          return (
            <li key={card.id}>
              <button
                type="button"
                onClick={() => setState((current) => flipCard(current, card.id))}
                aria-label={faceUp ? label : `Card ${card.id + 1}, face down`}
                className={`grid aspect-square w-full place-items-center rounded-lg border-2 text-base font-extrabold focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  faceUp
                    ? `${NOTE_BG[noteColor(card.pair)]} border-cv-note-ink text-cv-note-ink ${card.matched ? 'opacity-90' : ''}`
                    : 'border-cv-line bg-cv-frame hover:bg-cv-line'
                }`}
              >
                {faceUp ? label : ''}
              </button>
            </li>
          );
        })}
      </ul>
    </GamePanel>
  );
}

// ---------- tic-tac-toe ----------

const markCount = (board: Board, mark: 'X' | 'O') => board.filter((cell) => cell === mark).length;

export function TicTacToe() {
  const [board, setBoard] = useState<Board>(emptyBoard);
  const [tally, setTally] = useState({ you: 0, computer: 0, draws: 0 });
  // Which finished game has been counted, so a result is only added to the tally once.
  const counted = useRef<Board | null>(null);

  const win = winnerOf(board);
  const draw = isDraw(board);
  const over = win !== null || draw;
  // You are X and always start, so it is the computer's turn when X has one more mark than O.
  const computersTurn = !over && markCount(board, 'X') > markCount(board, 'O');

  useEffect(() => {
    if (!computersTurn) return;
    const timer = setTimeout(() => {
      setBoard((current) => {
        const cell = computerMove(current, 'O', Math.random);
        return cell < 0 ? current : current.with(cell, 'O');
      });
    }, THINK_MS);
    return () => clearTimeout(timer);
  }, [computersTurn, board]);

  useEffect(() => {
    if (!over || counted.current === board) return;
    counted.current = board;
    setTally((current) =>
      draw
        ? { ...current, draws: current.draws + 1 }
        : win!.mark === 'X'
          ? { ...current, you: current.you + 1 }
          : { ...current, computer: current.computer + 1 },
    );
  }, [over, draw, win, board]);

  const play = (index: number) => {
    if (over || computersTurn || board[index] !== null) return;
    setBoard((current) => current.with(index, 'X'));
  };

  const status = win
    ? win.mark === 'X'
      ? 'You win.'
      : 'The computer wins.'
    : draw
      ? "It's a draw."
      : computersTurn
        ? 'The computer is thinking.'
        : 'Your move: you are X.';

  return (
    <GamePanel title="Tic-tac-toe" status={status} onRestart={() => setBoard(emptyBoard())}>
      <div role="group" aria-label="Board" className="grid grid-cols-3 gap-2">
        {board.map((cell, index) => {
          const row = Math.floor(index / 3) + 1;
          const column = (index % 3) + 1;
          const inLine = win?.line.includes(index) ?? false;
          return (
            <button
              key={index}
              type="button"
              onClick={() => play(index)}
              disabled={over || computersTurn || cell !== null}
              aria-label={`Row ${row}, column ${column}, ${cell ?? 'empty'}`}
              className={`grid aspect-square place-items-center rounded-lg border-2 text-4xl font-extrabold focus-visible:outline-2 focus-visible:outline-offset-2 ${
                inLine
                  ? 'border-cv-note-ink bg-cv-accent text-cv-note-ink'
                  : cell === null
                    ? 'border-cv-line bg-cv-frame enabled:hover:bg-cv-line'
                    : 'border-cv-line bg-cv-frame'
              } ${cell === 'O' ? 'text-cv-accent' : ''} ${inLine ? '!text-cv-note-ink' : ''}`}
            >
              {cell}
            </button>
          );
        })}
      </div>
      <p className="text-sm text-cv-muted">
        You {tally.you} · Computer {tally.computer} · Draws {tally.draws}
      </p>
    </GamePanel>
  );
}
