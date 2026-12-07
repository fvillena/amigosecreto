import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Amigo Secreto',
    short_name: 'Amigo Secreto',
    description: 'Sorteo de amigo secreto online, gratis y sin registro.',
    start_url: '/',
    display: 'standalone',
    background_color: '#faf7f2',
    theme_color: '#b3261e',
    lang: 'es',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  };
}
