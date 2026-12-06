import type { Metadata, Viewport } from 'next';
import { ToastProvider } from './components';
import './globals.css';

export const metadata: Metadata = {
  title: 'Amigo Secreto',
  description: 'Organiza tu amigo secreto sin registrarte.',
  robots: { index: false, follow: false },
};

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
          <main className="container">{children}</main>
        </ToastProvider>
      </body>
    </html>
  );
}
