import type { MetadataRoute } from 'next';
import { getBaseUrl } from '@/lib/url';

// Solo la página de inicio es pública: los juegos son privados.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = await getBaseUrl();
  return [{ url: `${base}/`, changeFrequency: 'monthly', priority: 1 }];
}
