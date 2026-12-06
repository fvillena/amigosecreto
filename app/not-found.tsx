import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="card center" style={{ marginTop: 40 }}>
      <h1>Link no válido</h1>
      <p className="muted">
        Este link no existe o fue regenerado. Si eres participante, pídele tu link actualizado a quien organiza el juego.
      </p>
      <p>
        <Link href="/">Ir al inicio</Link>
      </p>
    </div>
  );
}
