/**
 * Pure helpers for the canvas mini browser: turning what a visitor types into a safe address,
 * knowing which sites refuse to be shown inside another page, and the back/forward history.
 * No React or DOM here, so all of it is easy to test.
 */

/**
 * Turn whatever the visitor typed into an http(s) address, or `null` if it isn't one.
 * "github.com/x" becomes "https://github.com/x". Anything that is not http or https
 * (javascript:, data:, file:, ...) is refused, so the address bar can't be used to run code.
 */
export function parseAddress(input: string): string | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  // Has a scheme already ("mailto:", "javascript:", "https://")? Only http(s) is allowed.
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/]*:\d+(\/|$)/.test(text);
  const candidate = hasScheme ? text : `https://${text}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    // "https://nonsense" has no dot: almost certainly a typo, not a website (localhost is fine).
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;
    return url.href;
  } catch {
    return null;
  }
}

/**
 * Sites that send headers telling browsers "never show me inside another page". An iframe of
 * these would only be blank or an error, so the window explains that and offers a new tab
 * instead. (Other sites may refuse too; the window always keeps an "Open in new tab" button.)
 */
const BLOCKS_EMBEDDING = [
  'github.com',
  'linkedin.com',
  'medium.com',
  'x.com',
  'twitter.com',
  'facebook.com',
  'instagram.com',
  'google.com',
  'youtube.com',
];

export function blocksEmbedding(address: string): boolean {
  try {
    const host = new URL(address).hostname.replace(/^www\./, '');
    return BLOCKS_EMBEDDING.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
  } catch {
    return false;
  }
}

/** The site's name for titles and messages: "github.com". */
export function hostOf(address: string): string {
  try {
    return new URL(address).hostname.replace(/^www\./, '');
  } catch {
    return address;
  }
}

// ---------- history (our own: a cross-origin iframe doesn't let us read its history) ----------

export interface BrowserState {
  history: string[];
  index: number;
  /** Bumped by "Reload" so the iframe is created afresh. */
  reloads: number;
}

export type BrowserAction =
  | { type: 'open'; address: string }
  | { type: 'back' }
  | { type: 'forward' }
  | { type: 'reload' }
  | { type: 'close' };

/** `null` = the window is closed. */
export function browserReducer(
  state: BrowserState | null,
  action: BrowserAction,
): BrowserState | null {
  if (action.type === 'open') {
    // A new address drops any "forward" entries, like a real browser. Same address twice: no-op.
    if (state && state.history[state.index] === action.address) return state;
    const kept = state ? state.history.slice(0, state.index + 1) : [];
    return { history: [...kept, action.address], index: kept.length, reloads: state?.reloads ?? 0 };
  }
  if (!state || action.type === 'close') return null;
  switch (action.type) {
    case 'back':
      return { ...state, index: Math.max(0, state.index - 1) };
    case 'forward':
      return { ...state, index: Math.min(state.history.length - 1, state.index + 1) };
    case 'reload':
      return { ...state, reloads: state.reloads + 1 };
  }
}

/**
 * The address of the link the visitor just clicked, if the mini browser should handle it.
 * Not for: modified clicks (new tab / new window as usual), downloads, mailto:/tel:, links to
 * this same site, or links inside the browser window itself.
 */
export function linkForBrowser(
  event: Pick<MouseEvent, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'target'>,
  currentOrigin: string,
): string | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return null;
  }
  const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
  if (!anchor || anchor.hasAttribute('download') || anchor.closest('[data-mini-browser]')) {
    return null;
  }
  try {
    const url = new URL(anchor.href);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.origin === currentOrigin) return null;
    return url.href;
  } catch {
    return null;
  }
}
