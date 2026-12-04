import { describe, expect, it } from 'vitest';
import {
  bestMove,
  computerMove,
  emptyBoard,
  flipCard,
  isDraw,
  memoryWon,
  newMemory,
  seededRng,
  settleMemory,
  shuffle,
  winnerOf,
  type Board,
} from './games';

describe('seededRng / shuffle', () => {
  it('gives the same numbers for the same seed, and different ones for another', () => {
    const a = seededRng(7);
    const b = seededRng(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(seededRng(7)()).not.toBe(seededRng(8)());
  });

  it('keeps every item exactly once and leaves the input alone', () => {
    const input = [1, 2, 3, 4, 5, 6];
    const out = shuffle(input, seededRng(3));
    expect([...out].sort()).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('memory match', () => {
  const state = () => newMemory(3, seededRng(1));
  const partnerOf = (s: ReturnType<typeof state>, id: number) =>
    s.cards.find((c) => c.id !== id && c.pair === s.cards[id]!.pair)!.id;
  const strangerOf = (s: ReturnType<typeof state>, id: number) =>
    s.cards.find((c) => c.pair !== s.cards[id]!.pair)!.id;

  it('deals two of each pair', () => {
    const s = state();
    expect(s.cards).toHaveLength(6);
    for (const pair of [0, 1, 2]) {
      expect(s.cards.filter((c) => c.pair === pair)).toHaveLength(2);
    }
  });

  it('keeps a matching pair face up and counts one move', () => {
    let s = state();
    s = flipCard(s, 0);
    s = flipCard(s, partnerOf(s, 0));
    expect(s.cards.filter((c) => c.matched)).toHaveLength(2);
    expect(s.open).toEqual([]);
    expect(s.moves).toBe(1);
  });

  it('shows a wrong pair until it is settled, and blocks a third card meanwhile', () => {
    let s = state();
    s = flipCard(s, 0);
    const wrong = strangerOf(s, 0);
    s = flipCard(s, wrong);
    expect(s.open).toEqual([0, wrong]);
    expect(s.moves).toBe(1);

    const third = s.cards.find((c) => !s.open.includes(c.id))!.id;
    expect(flipCard(s, third)).toBe(s);

    s = settleMemory(s);
    expect(s.open).toEqual([]);
    expect(s.cards.some((c) => c.matched)).toBe(false);
  });

  it('ignores flipping the same card twice or a matched card', () => {
    let s = state();
    s = flipCard(s, 0);
    expect(flipCard(s, 0)).toBe(s);
    s = flipCard(s, partnerOf(s, 0));
    expect(flipCard(s, 0)).toBe(s);
  });

  it('is won when every pair is matched', () => {
    let s = state();
    expect(memoryWon(s)).toBe(false);
    for (const pair of [0, 1, 2]) {
      const [a, b] = s.cards.filter((c) => c.pair === pair);
      s = flipCard(flipCard(s, a!.id), b!.id);
    }
    expect(memoryWon(s)).toBe(true);
    expect(s.moves).toBe(3);
  });
});

describe('tic-tac-toe', () => {
  const board = (rows: string): Board =>
    [...rows.replace(/\s/g, '')].map((ch) => (ch === 'X' || ch === 'O' ? ch : null));

  it('finds winning lines and draws', () => {
    expect(winnerOf(board('XXX ... ...'))?.mark).toBe('X');
    expect(winnerOf(board('O.. O.. O..'))?.line).toEqual([0, 3, 6]);
    expect(winnerOf(board('X.. .X. ..X'))?.mark).toBe('X');
    expect(winnerOf(emptyBoard())).toBeNull();
    expect(isDraw(board('XOX XOO OXX'))).toBe(true);
    expect(isDraw(board('XXX OO. ...'))).toBe(false);
  });

  it('takes a win when there is one', () => {
    expect(bestMove(board('OO. XX. X..'), 'O')).toBe(2);
  });

  it('blocks the opponent when it cannot win', () => {
    expect(bestMove(board('XX. O.. ...'), 'O')).toBe(2);
  });

  it('never loses when it plays the best move every time, whatever the opponent does', () => {
    // Try every possible human reply tree, with the computer (O) always playing its best move.
    function humanCannotWin(b: Board, humanToMove: boolean): boolean {
      const won = winnerOf(b);
      if (won) return won.mark !== 'X';
      if (isDraw(b)) return true;
      if (humanToMove) {
        return b.every((cell, i) => cell !== null || humanCannotWin(b.with(i, 'X'), false));
      }
      return humanCannotWin(b.with(bestMove(b, 'O'), 'O'), true);
    }
    expect(humanCannotWin(emptyBoard(), true)).toBe(true);
  });

  it('computerMove plays the best move when it makes no mistake, and a free cell when it does', () => {
    const b = board('OO. XX. X..');
    expect(computerMove(b, 'O', () => 0.9)).toBe(2); // 0.9 >= 0.25: no mistake
    const rolls = [0.1, 0]; // a mistake, then the first free cell
    expect(computerMove(b, 'O', () => rolls.shift() ?? 0)).toBe(2); // first free cell is index 2
    const rolls2 = [0.1, 0.99];
    expect(computerMove(b, 'O', () => rolls2.shift() ?? 0)).toBe(8); // last free cell
    expect(computerMove(board('XOX XOO OXX'), 'O', () => 0.5)).toBe(-1);
  });
});
