import type { MetadataRoute } from 'next';
import { getBaseUrl } from '@/lib/url';

// No se bloquea /p/ ni /admin/ aquí: esas páginas llevan "noindex" (cabecera y meta), y los
// buscadores solo lo respetan si pueden leerlas. Bloquearlas además rompería algunas vistas previas.
export default async function robots(): Promise<MetadataRoute.Robots> {
  const base = await getBaseUrl();
  return {
    rules: { userAgent: '*', allow: '/' },
    sitemap: `${base}/sitemap.xml`,
  };
}
