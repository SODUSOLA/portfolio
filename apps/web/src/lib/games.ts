/**
 * The rules of the two games in the canvas "Kitchen" frame: memory match and tic-tac-toe.
 * Plain functions, no React or DOM, and every random choice takes the random number generator as
 * a parameter, so the tests can play whole games deterministically.
 */

export type Rng = () => number;

/** A small seeded generator (mulberry32). The same seed always gives the same deal. */
export function seededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

// ---------- memory match ----------

export interface MemoryCard {
  /** Unique per card. */
  id: number;
  /** Two cards with the same `pair` are a match. */
  pair: number;
  matched: boolean;
}

export interface MemoryState {
  cards: MemoryCard[];
  /** Ids of the cards turned face up and not matched yet (0, 1 or 2). */
  open: number[];
  moves: number;
}

export function newMemory(pairs: number, rng: Rng): MemoryState {
  const pairIds = Array.from({ length: pairs }, (_, index) => index);
  const cards = shuffle([...pairIds, ...pairIds], rng).map((pair, id) => ({
    id,
    pair,
    matched: false,
  }));
  return { cards, open: [], moves: 0 };
}

export const memoryWon = (state: MemoryState) => state.cards.every((card) => card.matched);

/** True while two unmatched cards are showing and the player has to see them before moving on. */
export const memoryNeedsReset = (state: MemoryState) => state.open.length === 2;

/**
 * Turn a card over. Turning a card that is already up, already matched, or a third card while two
 * are showing does nothing (call `settleMemory` first).
 */
export function flipCard(state: MemoryState, id: number): MemoryState {
  const card = state.cards.find((candidate) => candidate.id === id);
  if (!card || card.matched || state.open.includes(id) || state.open.length >= 2) return state;

  const open = [...state.open, id];
  if (open.length < 2) return { ...state, open };

  const first = state.cards.find((candidate) => candidate.id === open[0])!;
  if (first.pair === card.pair) {
    // A match: both stay up for good.
    return {
      cards: state.cards.map((c) => (c.pair === card.pair ? { ...c, matched: true } : c)),
      open: [],
      moves: state.moves + 1,
    };
  }
  // No match: both stay showing until `settleMemory` turns them back over.
  return { ...state, open, moves: state.moves + 1 };
}

/** Turn a showing, non-matching pair face down again. */
export function settleMemory(state: MemoryState): MemoryState {
  return state.open.length === 2 ? { ...state, open: [] } : state;
}

// ---------- tic-tac-toe ----------

export type Mark = 'X' | 'O';
export type Cell = Mark | null;
/** Nine cells, row by row. */
export type Board = Cell[];

const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
] as const;

export const emptyBoard = (): Board => Array<Cell>(9).fill(null);

export function winnerOf(board: Board): { mark: Mark; line: readonly number[] } | null {
  for (const line of LINES) {
    const [a, b, c] = line;
    const mark = board[a!];
    if (mark && mark === board[b!] && mark === board[c!]) return { mark, line };
  }
  return null;
}

export const isDraw = (board: Board) => !winnerOf(board) && board.every((cell) => cell !== null);

const other = (mark: Mark): Mark => (mark === 'X' ? 'O' : 'X');

/** Minimax score for `mark` to move: +1 if `me` ends up winning, -1 if losing, 0 for a draw. */
function score(board: Board, toMove: Mark, me: Mark, depth: number): number {
  const won = winnerOf(board);
  if (won) return (won.mark === me ? 10 : -10) - (won.mark === me ? depth : -depth);
  if (board.every((cell) => cell !== null)) return 0;
  const scores = board.flatMap((cell, index) =>
    cell === null ? [score(board.with(index, toMove), other(toMove), me, depth + 1)] : [],
  );
  return toMove === me ? Math.max(...scores) : Math.min(...scores);
}

/** The best cell for `mark` (never loses; wins whenever the other side lets it). */
export function bestMove(board: Board, mark: Mark): number {
  let best = -1;
  let bestScore = -Infinity;
  board.forEach((cell, index) => {
    if (cell !== null) return;
    const value = score(board.with(index, mark), other(mark), mark, 1);
    if (value > bestScore) {
      bestScore = value;
      best = index;
    }
  });
  return best;
}

/**
 * The computer's move. It plays the best move most of the time, but with chance `mistakes` it
 * plays a random free cell instead, so a careful player can beat it.
 */
export function computerMove(board: Board, mark: Mark, rng: Rng, mistakes = 0.25): number {
  const free = board.flatMap((cell, index) => (cell === null ? [index] : []));
  if (free.length === 0) return -1;
  if (rng() < mistakes) return free[Math.floor(rng() * free.length)]!;
  return bestMove(board, mark);
}
