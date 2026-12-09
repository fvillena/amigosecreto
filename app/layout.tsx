import type { Metadata, Viewport } from 'next';
import { ToastProvider } from './components';
import { SiteHeader } from './site-header';
import { getBaseUrl } from '@/lib/url';
import { pageMeta } from '@/lib/meta';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(await getBaseUrl()),
    applicationName: 'Amigo Secreto',
    // Por defecto nada se indexa (links secretos, paneles). La página de inicio lo habilita.
    robots: { index: false, follow: false },
    ...pageMeta(
      'Amigo Secreto',
      'Organiza tu amigo secreto sin registrarte: sorteo, reglas especiales y sugerencias de regalo.',
    ),
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#b3261e',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <ToastProvider>
          <main className="container">
            <SiteHeader />
            {children}
          </main>
        </ToastProvider>
      </body>
    </html>
  );
}
