import type { Metadata } from 'next';

export const SITE_NAME = 'Amigo Secreto';

/** Metadatos para la vista previa de links (WhatsApp, Telegram, etc.). */
export function pageMeta(title: string, description: string): Metadata {
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: SITE_NAME,
      type: 'website',
      locale: 'es_CL',
      images: [{ url: '/og.jpg', width: 1200, height: 630, alt: SITE_NAME }],
    },
    twitter: { card: 'summary_large_image', title, description, images: ['/og.jpg'] },
  };
}
