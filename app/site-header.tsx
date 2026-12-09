'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Marca mínima que lleva al inicio. No se muestra en el inicio, donde sobra. */
export function SiteHeader() {
  const pathname = usePathname();
  if (pathname === '/') return null;
  return (
    <header className="site-header">
      <Link href="/" className="brand">
        <span aria-hidden="true">🎁</span> Amigo Secreto
      </Link>
    </header>
  );
}
