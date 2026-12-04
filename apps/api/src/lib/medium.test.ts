import { describe, expect, it, vi } from 'vitest';
import { createMediumFeedClient, parseMediumFeed } from './medium.js';

/** Shaped like the real feed (checked against https://medium.com/feed/@medium), trimmed down. */
const item = (parts: { title?: string; link?: string; pubDate?: string; extra?: string }) => `
  <item>
    ${parts.title === undefined ? '' : `<title><![CDATA[${parts.title}]]></title>`}
    ${parts.link === undefined ? '' : `<link>${parts.link}</link>`}
    <guid isPermaLink="false">https://medium.com/p/62edea66ffa4</guid>
    <category><![CDATA[rules]]></category>
    <dc:creator><![CDATA[Daniel]]></dc:creator>
    ${parts.pubDate === undefined ? '' : `<pubDate>${parts.pubDate}</pubDate>`}
    <atom:updated>2023-06-28T18:01:22.039Z</atom:updated>
    <content:encoded><![CDATA[<h3>Big article body</h3><p>ignored &amp; large</p>${parts.extra ?? ''}]]></content:encoded>
  </item>`;

const feed = (...items: string[]) => `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom" version="2.0">
  <channel>
    <title><![CDATA[Stories by Daniel on Medium]]></title>
    <link>https://medium.com/@daniel?source=rss-504c7870fdb6------2</link>
    ${items.join('\n')}
  </channel>
</rss>`;

describe('parseMediumFeed', () => {
  it('extracts title, clean link and date from each item', () => {
    const posts = parseMediumFeed(
      feed(
        item({
          title: 'Updating Our Rules — June 2023',
          link: 'https://medium.com/blog/updating-our-rules-62edea66ffa4?source=rss-504c7870fdb6------2',
          pubDate: 'Wed, 28 Jun 2023 18:01:22 GMT',
        }),
      ),
    );
    expect(posts).toEqual([
      {
        title: 'Updating Our Rules — June 2023',
        url: 'https://medium.com/blog/updating-our-rules-62edea66ffa4',
        publishedAt: new Date('2023-06-28T18:01:22.000Z'),
      },
    ]);
  });

  it('strips the tracking query and any fragment from links', () => {
    const [post] = parseMediumFeed(
      feed(
        item({
          title: 'T',
          link: 'https://medium.com/@d/x-1?source=rss-1#top',
          pubDate: 'Wed, 28 Jun 2023 18:01:22 GMT',
        }),
      ),
    );
    expect(post?.url).toBe('https://medium.com/@d/x-1');
  });

  it('handles a feed with a single item (not an array) and an empty feed', () => {
    const one = parseMediumFeed(
      feed(
        item({
          title: 'Only',
          link: 'https://medium.com/@d/only',
          pubDate: 'Wed, 28 Jun 2023 18:01:22 GMT',
        }),
      ),
    );
    expect(one).toHaveLength(1);
    expect(parseMediumFeed(feed())).toEqual([]);
  });

  it('keeps titles as text even when they look like numbers or contain entities', () => {
    const posts = parseMediumFeed(
      feed(
        item({
          title: '2024',
          link: 'https://medium.com/@d/a',
          pubDate: 'Wed, 28 Jun 2023 18:01:22 GMT',
        }),
        item({
          title: 'Cats & <Dogs>',
          link: 'https://medium.com/@d/b',
          pubDate: 'Wed, 28 Jun 2023 18:01:22 GMT',
        }),
      ),
    );
    expect(posts.map((p) => p.title)).toEqual(['2024', 'Cats & <Dogs>']);
  });

  it('skips items that are missing fields, have a bad date, or a non-https link', () => {
    const good = item({
      title: 'Good',
      link: 'https://medium.com/@d/good',
      pubDate: 'Wed, 28 Jun 2023 18:01:22 GMT',
    });
    const posts = parseMediumFeed(
      feed(
        item({ link: 'https://medium.com/@d/no-title', pubDate: 'Wed, 28 Jun 2023 18:01:22 GMT' }),
        item({ title: 'No link', pubDate: 'Wed, 28 Jun 2023 18:01:22 GMT' }),
        item({ title: 'No date', link: 'https://medium.com/@d/no-date' }),
        item({
          title: 'Bad date',
          link: 'https://medium.com/@d/bad-date',
          pubDate: 'last tuesday',
        }),
        item({
          title: 'Plain http',
          link: 'http://medium.com/@d/http',
          pubDate: 'Wed, 28 Jun 2023 18:01:22 GMT',
        }),
        item({
          title: 'Script',
          link: 'javascript:alert(1)',
          pubDate: 'Wed, 28 Jun 2023 18:01:22 GMT',
        }),
        good,
      ),
    );
    expect(posts.map((p) => p.title)).toEqual(['Good']);
  });

  it('throws when the document is not an RSS feed', () => {
    expect(() => parseMediumFeed('<html><body>Blocked</body></html>')).toThrow(/channel/);
  });
});

describe('createMediumFeedClient', () => {
  const okFeed = feed(
    item({
      title: 'Hello',
      link: 'https://medium.com/@daniel/hello-1?source=rss',
      pubDate: 'Wed, 28 Jun 2023 18:01:22 GMT',
    }),
  );

  it('requests the user feed with a User-Agent and returns parsed posts', async () => {
    const fetchFn = vi.fn(async () => new Response(okFeed, { status: 200 }));
    const client = createMediumFeedClient({ username: 'daniel', fetchFn });

    const posts = await client.fetchPosts();

    expect(posts.map((p) => p.url)).toEqual(['https://medium.com/@daniel/hello-1']);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://medium.com/feed/@daniel');
    expect((init.headers as Record<string, string>)['user-agent']).toBeTruthy();
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('rejects on a non-2xx response', async () => {
    const fetchFn = vi.fn(async () => new Response('nope', { status: 503 }));
    await expect(createMediumFeedClient({ username: 'd', fetchFn }).fetchPosts()).rejects.toThrow(
      /503/,
    );
  });

  it('rejects when the network call fails', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(createMediumFeedClient({ username: 'd', fetchFn }).fetchPosts()).rejects.toThrow(
      /fetch failed/,
    );
  });

  it('rejects a body larger than the cap, declared or streamed', async () => {
    const declared = vi.fn(
      async () =>
        new Response('x', { status: 200, headers: { 'content-length': String(10 * 1024 * 1024) } }),
    );
    await expect(
      createMediumFeedClient({ username: 'd', fetchFn: declared }).fetchPosts(),
    ).rejects.toThrow(/larger than/);

    // No content-length header: the cap must still stop a body that keeps streaming.
    const chunk = new Uint8Array(512 * 1024).fill(97);
    const endless = vi.fn(async () => {
      let sent = 0;
      return new Response(
        new ReadableStream({
          pull(controller) {
            if (sent++ < 10) controller.enqueue(chunk);
            else controller.close();
          },
        }),
        { status: 200 },
      );
    });
    await expect(
      createMediumFeedClient({ username: 'd', fetchFn: endless }).fetchPosts(),
    ).rejects.toThrow(/larger than/);
  });

  it('rejects when Medium returns something that is not an RSS feed', async () => {
    const fetchFn = vi.fn(
      async () => new Response('<html>Just a moment...</html>', { status: 200 }),
    );
    await expect(createMediumFeedClient({ username: 'd', fetchFn }).fetchPosts()).rejects.toThrow(
      /channel/,
    );
  });
});
