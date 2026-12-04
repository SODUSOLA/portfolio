import { serializeJsonLd } from '@/lib/site';

/** Structured data for search engines (not visible on the page). */
export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
