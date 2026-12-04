import { XMLParser } from 'fast-xml-parser';

/**
 * Medium RSS (spec §4 "Blog"). Medium publishes every author's articles as an RSS feed at
 * `https://medium.com/feed/@username`. This file does two separate jobs:
 *   - `parseMediumFeed`        pure function: XML text -> a clean list of posts (easy to test)
 *   - `createMediumFeedClient` the network call: fetch with a timeout and a size cap, then parse
 */

/** What we keep from each feed item. Everything else (the full article HTML, tags...) is dropped. */
export interface MediumPost {
  title: string;
  url: string;
  publishedAt: Date;
}

// `ignoreAttributes`: we only need element text. `parseTagValue: false` keeps every value a string
// (otherwise a post titled "2024" would silently become the number 2024). CDATA sections, which
// Medium wraps titles in, are merged into the text by default. `isArray` guarantees `item` is
// always a list, even when a feed has exactly one post.
const parser = new XMLParser({
  ignoreAttributes: true,
  parseTagValue: false,
  trimValues: true,
  isArray: (_name, jpath) => jpath === 'rss.channel.item',
});

/**
 * Medium appends a tracking query to every link (`?source=rss-<id>------2`). Drop it, and the
 * fragment, so the same article always has the same URL (the `posts.url` column is unique and
 * is what upserts match on). Only https links are kept; anything else is not trustworthy enough
 * to render as a clickable link on the portfolio.
 */
function cleanLink(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:') return undefined;
  url.search = '';
  url.hash = '';
  return url.toString();
}

/**
 * Parse a Medium RSS document. Malformed items are skipped one by one (a single bad item should
 * not hide the rest). Throws only when the document is not an RSS feed at all, so the caller can
 * tell "feed is broken" apart from "feed is empty".
 */
export function parseMediumFeed(xml: string): MediumPost[] {
  let doc: unknown;
  try {
    doc = parser.parse(xml);
  } catch (error) {
    throw new Error(`Medium feed is not valid XML: ${(error as Error).message}`, { cause: error });
  }

  const channel = (doc as { rss?: { channel?: { item?: unknown[] } } }).rss?.channel;
  if (!channel) throw new Error('Medium feed has no <rss><channel> element');

  const posts: MediumPost[] = [];
  for (const item of channel.item ?? []) {
    if (typeof item !== 'object' || item === null) continue;
    const { title, link, pubDate } = item as Record<string, unknown>;

    const url = cleanLink(link);
    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    const publishedAt = typeof pubDate === 'string' ? new Date(pubDate) : undefined;
    if (!url || !cleanTitle || !publishedAt || Number.isNaN(publishedAt.getTime())) continue;

    posts.push({ title: cleanTitle, url, publishedAt });
  }
  return posts;
}

/** The feed is ~100 KB for 10 posts today; 2 MB leaves ample room and still bounds memory. */
const MAX_FEED_BYTES = 2 * 1024 * 1024;

export interface MediumFeedClient {
  /** Fetch and parse the feed. Rejects on network errors, non-2xx, oversize or malformed XML. */
  fetchPosts(): Promise<MediumPost[]>;
}

export function createMediumFeedClient(options: {
  username: string;
  /** Injectable for tests; defaults to the global `fetch`. */
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}): MediumFeedClient {
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 8_000;
  // `username` was validated by the env schema (letters, digits, . _ -), so it is URL-safe.
  const feedUrl = `https://medium.com/feed/@${options.username}`;

  return {
    async fetchPosts() {
      const response = await fetchFn(feedUrl, {
        headers: {
          // Some CDNs reject requests without a User-Agent.
          'user-agent': 'portfolio-api/1.0 (+rss reader)',
          accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.1',
        },
        // One signal covers connecting AND reading the body, so a slow-drip response can't hang us.
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw new Error(`Medium feed responded with HTTP ${response.status}`);

      return parseMediumFeed(await readCapped(response, MAX_FEED_BYTES));
    },
  };
}

/** Read a response body as text, aborting as soon as it exceeds `maxBytes`. */
async function readCapped(response: Response, maxBytes: number): Promise<string> {
  const tooBig = () => new Error(`Medium feed is larger than ${maxBytes} bytes`);

  // Cheap early exit when the server declares the size up front.
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) throw tooBig();

  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      throw tooBig();
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}
