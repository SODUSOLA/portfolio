import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newMemory, seededRng } from '@/lib/games';
import { MemoryGame, TicTacToe } from './Kitchen';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('<MemoryGame>', () => {
  // The first deal is fixed (so the server and the browser agree), which lets the test know it.
  const deal = newMemory(6, seededRng(2026)).cards;
  const card = (id: number) => screen.getByRole('button', { name: `Card ${id + 1}, face down` });
  const partner = (id: number) => deal.find((c) => c.id !== id && c.pair === deal[id]!.pair)!.id;
  const stranger = (id: number) => deal.find((c) => c.pair !== deal[id]!.pair)!.id;

  it('deals 12 face-down cards', () => {
    render(<MemoryGame />);
    expect(screen.getAllByRole('button', { name: /face down/ })).toHaveLength(12);
    expect(screen.getByRole('status').textContent).toBe('Find the six pairs.');
  });

  it('keeps a matching pair face up', () => {
    render(<MemoryGame />);
    fireEvent.click(card(0));
    fireEvent.click(card(partner(0)));
    expect(screen.getAllByRole('button', { name: /face down/ })).toHaveLength(10);
    expect(screen.getByRole('status').textContent).toBe('1 move so far.');
  });

  it('shows a wrong pair for a moment, then turns it back over', () => {
    render(<MemoryGame />);
    fireEvent.click(card(0));
    fireEvent.click(card(stranger(0)));
    expect(screen.getAllByRole('button', { name: /face down/ })).toHaveLength(10);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getAllByRole('button', { name: /face down/ })).toHaveLength(12);
  });

  it('announces the win and starts over on "New game"', () => {
    render(<MemoryGame />);
    for (const pair of [0, 1, 2, 3, 4, 5]) {
      const [a, b] = deal.filter((c) => c.pair === pair);
      fireEvent.click(card(a!.id));
      fireEvent.click(card(b!.id));
    }
    expect(screen.getByRole('status').textContent).toBe('All matched in 6 moves.');
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(screen.getAllByRole('button', { name: /face down/ })).toHaveLength(12);
    expect(screen.getByRole('status').textContent).toBe('Find the six pairs.');
  });

  it('is marked so playing it never drags the frame or flies the camera', () => {
    render(<MemoryGame />);
    const panel = screen.getByRole('region', { name: 'Memory match' });
    expect(panel.hasAttribute('data-no-zoom')).toBe(true);
    for (const cls of ['nodrag', 'nopan', 'nowheel'])
      expect(panel.classList.contains(cls)).toBe(true);
  });
});

describe('<TicTacToe>', () => {
  const cell = (row: number, column: number) =>
    screen.getByRole('button', { name: new RegExp(`^Row ${row}, column ${column},`) });

  // Row and column of the one cell that is still free and clickable.
  const freeCell = () => {
    const open = screen.getAllByRole('button', { name: /empty$/ });
    expect(open).toHaveLength(1);
    const [, row, column] = open[0]!.getAttribute('aria-label')!.match(/Row (\d), column (\d)/)!;
    return [Number(row), Number(column)];
  };

  it('puts your X down, then the computer answers with an O after a moment', () => {
    // Random 0.9: the computer never makes a "mistake" and plays its best reply (the centre).
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    render(<TicTacToe />);
    fireEvent.click(cell(1, 1));
    expect(cell(1, 1).getAttribute('aria-label')).toBe('Row 1, column 1, X');
    expect(screen.getByRole('status').textContent).toBe('The computer is thinking.');
    // You can't move twice in a row.
    expect((cell(1, 2) as HTMLButtonElement).disabled).toBe(true);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(cell(2, 2).getAttribute('aria-label')).toBe('Row 2, column 2, O');
    expect(screen.getByRole('status').textContent).toBe('Your move: you are X.');
    vi.restoreAllMocks();
  });

  it('plays a game to the end, counts the result once, and resets on "New game"', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    render(<TicTacToe />);
    const play = (row: number, column: number) => {
      fireEvent.click(cell(row, column));
      act(() => {
        vi.advanceTimersByTime(600);
      });
    };
    // The computer (never "mistaking" here) takes the centre, then blocks every threat: a draw.
    play(1, 1); // O takes the centre
    play(1, 2); // O blocks the top row at (1,3)
    play(3, 1); // O blocks the left column at (2,1)
    play(2, 3); // you block O's middle row; O takes one of the last two cells
    play(...(freeCell() as [number, number])); // you take the last one
    expect(screen.getByRole('status').textContent).toBe("It's a draw.");
    expect(screen.getByText('You 0 · Computer 0 · Draws 1')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(screen.getByRole('status').textContent).toBe('Your move: you are X.');
    expect(screen.getAllByRole('button', { name: /empty$/ })).toHaveLength(9);
    // The tally is kept across games.
    expect(screen.getByText('You 0 · Computer 0 · Draws 1')).toBeTruthy();
    vi.restoreAllMocks();
  });
});
