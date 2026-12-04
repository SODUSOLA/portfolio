import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

/** The site is one page (both views live at `/`), so the sitemap is one entry. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: SITE_URL, changeFrequency: 'monthly', priority: 1 }];
}
