import { isIP } from 'node:net';
import type { IncomingHttpHeaders } from 'node:http';

/**
 * The visitor's address as written by the host's edge network into a single header, such as
 * Cloudflare's `CF-Connecting-IP`. Hosts with several layers of proxies (Render) make counting
 * `X-Forwarded-For` hops unreliable: too few and visitors share rate limits, too many and they
 * can fake their own address. A header the edge always overwrites avoids both.
 *
 * Returns undefined when the header is missing or isn't exactly one IP address, so the caller
 * falls back to the usual address.
 */
export function addressFromHeader(headers: IncomingHttpHeaders, name: string): string | undefined {
  const value = headers[name];
  return typeof value === 'string' && isIP(value) !== 0 ? value : undefined;
}
